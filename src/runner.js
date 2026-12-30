// Amir++ Sender Campaigns — منفّذ الحملة على السيرفر (Durable Object)
// كل خطوة (رسالة واحدة) بتحصل جوه الـ alarm، يعني الإرسال بيكمل والشاشة مقفولة والعميل مش متصل.
// "التسليم" نفسه لسه محاكاة: src/engine.js — ده المكان الوحيد اللي هيتغير للتنفيذ الحقيقي.

import { deliver, MODE } from './engine.js';

const jsonResponse = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });

export class CampaignRunner {
  constructor(state, env) {
    this.state = state;
    this.env = env;
  }

  async fetch(request) {
    const url = new URL(request.url);
    const body = await request.json().catch(() => ({}));
    const campaignId = body.campaignId;
    if (!campaignId) return jsonResponse({ error: 'campaignId required' }, 400);
    await this.state.storage.put('campaignId', campaignId);

    if (url.pathname === '/stop') {
      await this.state.storage.deleteAlarm();
      return jsonResponse({ ok: true });
    }
    await this.state.storage.setAlarm(Date.now() + 700);
    return jsonResponse({ ok: true });
  }

  async alarm() {
    const campaignId = await this.state.storage.get('campaignId');
    if (!campaignId) return;

    const c = await this.env.DB.prepare('SELECT * FROM campaigns WHERE id = ?').bind(campaignId).first();
    // awaiting_desktop كمان لازم ترجع تحاول — قبل كده كانت بتقف خالص
    if (!c || !['running', 'awaiting_desktop'].includes(c.status)) return;

    // المحاكاة اتقفلت: الرسالة لازم تتنفذ على جهاز المستخدم عن طريق الجسر.
    // قبل كده كنا بنحوّل الحملة لـ awaiting_desktop ونمسح الـ alarm — فمفيش حاجة كانت
    // بتتحط في الطابور اللي البرنامج بيقرا منه، والحملة كانت بتقف للأبد من غير أي إرسال.
    if (MODE === 'desktop') {
      let plan0 = [];
      try { plan0 = JSON.parse(c.plan || '[]'); } catch { plan0 = []; }
      if (!plan0.length) { await this.finish(campaignId); return; }
      const bridge0 = await this.env.DB.prepare(
        "SELECT * FROM wa_bridge WHERE user_id = ? AND status IN ('ready','pairing') ORDER BY (status = 'ready') DESC, last_seen DESC LIMIT 1",
      ).bind(c.user_id).first();
      const fresh0 = bridge0 && bridge0.last_seen && (Date.now() - new Date(bridge0.last_seen).getTime() < 120000);
      if (!fresh0) {
        // البرنامج مش متصل دلوقتي: نستنى ونحاول تاني كل ٣٠ ثانية، وبعد ١٥ دقيقة نتوقف
        const waited = Date.now() - new Date(c.created_at || Date.now()).getTime();
        if (waited > 15 * 60 * 1000) {
          await this.halt(campaignId, 'no_bridge', 'البرنامج مش فاتح على الجهاز — الحملة اتوقفت');
          return;
        }
        await this.env.DB.prepare("UPDATE campaigns SET status = 'awaiting_desktop', updated_at = ? WHERE id = ? AND status = 'running'")
          .bind(new Date().toISOString(), campaignId).run();
        await this.state.storage.setAlarm(Date.now() + 30000);
        return;
      }
      if (bridge0.status !== 'ready') {
        await this.env.DB.prepare("UPDATE wa_bridge SET status = 'ready', last_seen = ? WHERE token = ?")
          .bind(new Date().toISOString(), bridge0.token).run();
      }
      if (c.status === 'awaiting_desktop') {
        await this.env.DB.prepare("UPDATE campaigns SET status = 'running', updated_at = ? WHERE id = ?")
          .bind(new Date().toISOString(), campaignId).run();
      }
    }

    let plan = [];
    try {
      plan = JSON.parse(c.plan);
    } catch {
      await this.env.DB.prepare("UPDATE campaigns SET status='failed', error=?, updated_at=? WHERE id=?")
        .bind('خطة الحملة تالفة', new Date().toISOString(), campaignId)
        .run();
      return;
    }

    const index = c.cursor;
    if (index >= plan.length) {
      await this.finish(campaignId);
      return;
    }

    const item = plan[index];
    const now = new Date().toISOString();

    // ---- طبقة الحماية ----
    const user = await this.env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(c.user_id).first();
    if (!user) return;
    if (user.cooldown_until && new Date(user.cooldown_until).getTime() > Date.now()) {
      await this.halt(campaignId, 'cooldown', 'الحساب في فترة تهدئة — الإرسال اتوقف');
      return;
    }
    const hourAgo = new Date(Date.now() - 3600 * 1000).toISOString();
    const dayAgo = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
    const hourUse = await this.env.DB.prepare(
      `SELECT COUNT(*) AS n FROM campaign_log l JOIN campaigns c2 ON c2.id = l.campaign_id
       WHERE c2.user_id = ? AND l.ts >= ? AND l.status IN ('sent','seen','reply')`,
    ).bind(c.user_id, hourAgo).first();
    const dayUse = await this.env.DB.prepare(
      `SELECT COUNT(*) AS n FROM campaign_log l JOIN campaigns c2 ON c2.id = l.campaign_id
       WHERE c2.user_id = ? AND l.ts >= ? AND l.status IN ('sent','seen','reply')`,
    ).bind(c.user_id, dayAgo).first();
    const warmStart = user.warmup_start ? Math.max(0, Math.floor((Date.now() - new Date(user.warmup_start).getTime()) / 86400000)) : null;
    const dailyCap = warmStart === null ? Number(user.daily_limit || 300) : Math.min(Number(user.daily_limit || 300), 25 + warmStart * 25);
    if ((hourUse ? hourUse.n : 0) >= Number(user.hourly_limit || 40)) {
      await this.halt(campaignId, 'hourly_limit', 'وصل للحد بالساعة (' + user.hourly_limit + ')');
      return;
    }
    if ((dayUse ? dayUse.n : 0) >= dailyCap) {
      await this.halt(campaignId, 'daily_limit', 'وصل للحد اليومي (' + dailyCap + ')');
      return;
    }
    // ---- أرقام الواتساب: كل رقم له حدوده وحالته ----
    let sender = null;
    if (item.senderId) {
      sender = await this.env.DB.prepare('SELECT * FROM senders WHERE id = ?').bind(item.senderId).first();
      if (!sender || !(await this.senderOk(sender))) {
        if (sender) await this.parkSender(sender, 'وصل لحدوده أو اتحط في تهدئة');
        const alt = await this.pickSender(c.user_id, sender ? sender.id : null);
        if (!alt) {
          await this.halt(campaignId, 'no_senders', 'كل أرقام الواتساب وصلت حدودها أو اتوقفت — الحملة اتوقفت');
          return;
        }
        sender = alt;
        item.senderId = alt.id;
      }
    }

    // قائمة المنع
    const key = String(item.handle || item.name || '').trim();
    const blocked = await this.env.DB.prepare('SELECT 1 AS x FROM blocklist WHERE user_id = ? AND contact_key = ?').bind(c.user_id, key).first();
    if (blocked) {
      await this.env.DB.prepare(
        "INSERT INTO campaign_log (campaign_id, ts, name, status, note, sender_id) VALUES (?, ?, ?, 'skipped', 'في قائمة المنع', ?)",
      ).bind(campaignId, now, item.name, item.senderId || null).run();
      await this.env.DB.prepare('UPDATE campaigns SET cursor = cursor + 1, updated_at = ? WHERE id = ?').bind(now, campaignId).run();
      const nx = await this.env.DB.prepare('SELECT cursor, total, interval_min, interval_max FROM campaigns WHERE id = ?').bind(campaignId).first();
      if (!nx || nx.cursor >= nx.total) { await this.finish(campaignId); return; }
      const lo2 = Math.max(1, nx.interval_min || 8);
      const hi2 = Math.max(lo2, nx.interval_max || lo2);
      await this.state.storage.setAlarm(Date.now() + Math.round((lo2 + Math.random() * (hi2 - lo2)) * 1000));
      return;
    }

    try {
      let result = null;
      // واتساب من المتصفح: لو فيه جسر جاهز على جهاز المستخدم، الرسالة تتنفذ هناك بجد
      if (String(item.channel || c.channel || '').startsWith('whatsapp')) {
        const bridge = await this.env.DB.prepare(
          "SELECT * FROM wa_bridge WHERE user_id = ? AND status IN ('ready','pairing') ORDER BY (status = 'ready') DESC, last_seen DESC LIMIT 1",
        ).bind(c.user_id).first();
        if (bridge) {
          result = await this.bridgeDeliver(bridge, c, item, campaignId);
          if (result.fatal) {
            await this.halt(campaignId, 'whatsapp_bridge', result.note || 'جسر واتساب وقف');
            return;
          }
        }
      }
      if (!result && MODE === 'desktop' && String(item.channel || c.channel || '').startsWith('whatsapp')) {
        // مفيش جسر فعليًا: منعملش محاكاة ومنحسبهاش مرسلة
        result = { status: 'failed', note: 'مفيش جسر واتساب متصل — البرنامج مش ساحب الرسالة', real: true };
      }
      if (!result) result = await deliver({ name: item.name, handle: item.handle }, { text: item.text });
      const failed = result.status === 'failed' ? 1 : 0;
      const sent = failed ? 0 : 1;
      const seen = !failed && !result.real && Math.random() < 0.78 ? 1 : 0;
      const reply = seen && Math.random() < 0.24 ? 1 : 0;

      await this.env.DB.batch([
        this.env.DB.prepare(
          'UPDATE campaigns SET cursor = cursor + 1, sent = sent + ?, seen = seen + ?, reply = reply + ?, failed = failed + ?, fail_streak = ?, updated_at = ? WHERE id = ?',
        ).bind(sent, seen, reply, failed, failed ? (c.fail_streak || 0) + 1 : 0, now, campaignId),
        this.env.DB.prepare(
          'INSERT INTO contact_touch (user_id, contact_key, last_sent_at) VALUES (?, ?, ?) ON CONFLICT(user_id, contact_key) DO UPDATE SET last_sent_at = excluded.last_sent_at',
        ).bind(c.user_id, key, now),
        this.env.DB.prepare('INSERT INTO campaign_log (campaign_id, ts, name, status, note, sender_id, channel) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(
          campaignId,
          now,
          item.name,
          result.status,
          result.note || '',
          item.senderId || null,
          item.channel || c.channel || null,
        ),
      ]);
    } catch (err) {
      await this.env.DB.prepare("UPDATE campaigns SET status='failed', error=?, updated_at=? WHERE id=?")
        .bind(String((err && err.message) || err).slice(0, 300), now, campaignId)
        .run();
      return;
    }

    if (failed && (c.fail_streak || 0) + 1 >= 5) {
      await this.halt(campaignId, 'failure_streak', '٥ رسايل فشلت ورا بعض — إيقاف تلقائي');
      return;
    }
    if (!result.real && reply && Math.random() < 0.03) {
      await this.env.DB.prepare('INSERT OR REPLACE INTO blocklist (user_id, contact_key, reason, created_at) VALUES (?, ?, ?, ?)')
        .bind(c.user_id, key, 'رد بإلغاء (opt-out)', now)
        .run();
      await this.env.DB.prepare('INSERT INTO protection_log (user_id, kind, detail, created_at) VALUES (?, ?, ?, ?)')
        .bind(c.user_id, 'opt_out', 'العميل ' + item.name + ' طلب إلغاء — اتحط في قائمة المنع', now)
        .run();
    }

    const fresh = await this.env.DB.prepare('SELECT cursor, total, interval_min, interval_max FROM campaigns WHERE id = ?').bind(campaignId).first();
    if (!fresh || fresh.cursor >= fresh.total) {
      await this.finish(campaignId);
      return;
    }
    const lo = Math.max(1, c.interval_min || 8);
    const hi = Math.max(lo, c.interval_max || lo);
    const delay = lo + Math.random() * (hi - lo);
    await this.state.storage.setAlarm(Date.now() + Math.round(delay * 1000));
  }

  // تسليم رسالة واتساب عبر الجسر: نحطها في الطابور ونستنى المتصفح ينفذها
  async bridgeDeliver(bridge, campaign, item, campaignId) {
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    await this.env.DB.prepare(
      `INSERT INTO wa_queue (id, campaign_id, user_id, sender_id, contact_key, name, handle, body, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)`,
    )
      .bind(id, campaignId, campaign.user_id, bridge.sender_id, String(item.handle || item.name || ''), item.name || '', item.handle || '', item.text, now)
      .run();
    for (let i = 0; i < 20; i++) {
      await new Promise((r) => setTimeout(r, 2000));
      const row = await this.env.DB.prepare('SELECT status, note FROM wa_queue WHERE id = ?').bind(id).first();
      if (row && ['sent', 'failed', 'skipped'].includes(row.status)) {
        return { status: row.status, note: row.note || '', real: true };
      }
      const st = await this.env.DB.prepare('SELECT status FROM wa_bridge WHERE token = ?').bind(bridge.token).first();
      if (!st) return { status: 'failed', note: 'الجسر اتفصل', real: true, fatal: true };
      if (st.status === 'blocked') return { status: 'failed', note: 'واتساب بعت تحذير — وقفنا فورًا', real: true, fatal: true };
    }
    return { status: 'failed', note: 'المتصفح مردش في الوقت — اتأكد إن البرنامج مفتوح على الجهاز', real: true, fatal: true };
  }

  async senderUsage(senderId) {
    const hourAgo = new Date(Date.now() - 3600 * 1000).toISOString();
    const dayAgo = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
    const hour = await this.env.DB.prepare(
      "SELECT COUNT(*) AS n FROM campaign_log WHERE sender_id = ? AND ts >= ? AND status IN ('sent','seen','reply')",
    ).bind(senderId, hourAgo).first();
    const day = await this.env.DB.prepare(
      "SELECT COUNT(*) AS n FROM campaign_log WHERE sender_id = ? AND ts >= ? AND status IN ('sent','seen','reply')",
    ).bind(senderId, dayAgo).first();
    return { hour: hour ? hour.n : 0, day: day ? day.n : 0 };
  }

  async senderOk(sender) {
    if (!sender || !sender.active || sender.status === 'stopped') return false;
    if (sender.cooldown_until && new Date(sender.cooldown_until).getTime() > Date.now()) return false;
    const u = await this.senderUsage(sender.id);
    const warmDays = sender.warmup_start ? Math.max(0, Math.floor((Date.now() - new Date(sender.warmup_start).getTime()) / 86400000)) : null;
    const dailyCap = warmDays === null ? Number(sender.daily_limit || 100) : Math.min(Number(sender.daily_limit || 100), 20 + warmDays * 20);
    return u.hour < Number(sender.hourly_limit || 20) && u.day < dailyCap;
  }

  async pickSender(userId, excludeId) {
    const rows = await this.env.DB.prepare(
      "SELECT * FROM senders WHERE user_id = ? AND active = 1 AND status != 'stopped' ORDER BY created_at ASC",
    ).bind(userId).all();
    for (const s of rows.results || []) {
      if (excludeId && s.id === excludeId) continue;
      if (await this.senderOk(s)) return s;
    }
    return null;
  }

  async parkSender(sender, reason) {
    const now = new Date().toISOString();
    const cooldown = new Date(Date.now() + 24 * 3600 * 1000).toISOString();
    await this.env.DB.batch([
      this.env.DB.prepare("UPDATE senders SET status = 'risk', cooldown_until = ? WHERE id = ?").bind(cooldown, sender.id),
      this.env.DB.prepare('INSERT INTO protection_log (user_id, kind, detail, created_at) VALUES (?, ?, ?, ?)').bind(
        sender.user_id, 'sender_limit', 'الرقم ' + (sender.phone || sender.label || sender.id) + ': ' + reason, now,
      ),
    ]);
  }

  async halt(campaignId, reason, detail) {
    const now = new Date().toISOString();
    const c = await this.env.DB.prepare('SELECT * FROM campaigns WHERE id = ?').bind(campaignId).first();
    if (!c || c.status !== 'running') return;
    const cooldown = new Date(Date.now() + 24 * 3600 * 1000).toISOString();
    await this.env.DB.batch([
      this.env.DB.prepare("UPDATE campaigns SET status='stopped', stopped_reason=?, updated_at=? WHERE id=?").bind(reason, now, campaignId),
      this.env.DB.prepare("UPDATE users SET status='risk', cooldown_until=? WHERE id=?").bind(cooldown, c.user_id),
      this.env.DB.prepare('INSERT INTO protection_log (user_id, kind, detail, created_at) VALUES (?, ?, ?, ?)').bind(c.user_id, reason, detail || '', now),
    ]);
    await this.state.storage.deleteAlarm();
  }

  async finish(campaignId) {
    const now = new Date().toISOString();
    const c = await this.env.DB.prepare('SELECT * FROM campaigns WHERE id = ?').bind(campaignId).first();
    if (!c || c.status !== 'running') return;
    await this.env.DB.prepare("UPDATE campaigns SET status='done', updated_at=? WHERE id=?").bind(now, campaignId).run();

    // حملة واتساب بالوضع الآمن: الحد اليومي بيزيد ٥٠٪ بعد ما تخلص
    try {
      const chans = String(c.channels || c.channel || '');
      if (chans.indexOf('whatsapp') >= 0 && Number(c.safe_mode || 0) === 1) {
        const u = await this.env.DB.prepare('SELECT wa_daily_limit, wa_campaigns_done FROM users WHERE id = ?').bind(c.user_id).first();
        const cur = parseInt(u && u.wa_daily_limit, 10) || 100;
        const next = Math.round(cur * 1.5);
        await this.env.DB.prepare('UPDATE users SET wa_daily_limit = ?, wa_campaigns_done = COALESCE(wa_campaigns_done, 0) + 1 WHERE id = ?')
          .bind(next, c.user_id)
          .run();
      }
    } catch (e) { /* ignore */ }

    const statsRow = await this.env.DB.prepare("SELECT value FROM user_data WHERE user_id = ? AND key = 'stats'")
      .bind(c.user_id)
      .first();
    let stats = { sent: 0, seen: 0, reply: 0, failed: 0 };
    if (statsRow) {
      try {
        stats = { ...stats, ...JSON.parse(statsRow.value) };
      } catch {
        /* ignore */
      }
    }
    stats.sent += c.sent;
    stats.seen += c.seen;
    stats.reply += c.reply;
    stats.failed += c.failed;
    await this.env.DB.prepare(
      `INSERT INTO user_data (user_id, key, value, updated_at) VALUES (?, 'stats', ?, ?)
       ON CONFLICT(user_id, key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
    )
      .bind(c.user_id, JSON.stringify(stats), now)
      .run();
  }
}
