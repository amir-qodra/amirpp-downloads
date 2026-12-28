/*
 * Amir++ Sender Campaigns — معاينة الرسالة على العميل (واجهة بس).
 * مفيش أي منطق إرسال أو محرك حملات هنا: التنفيذ كله على السيرفر (CampaignRunner).
 */
(function () {
  'use strict';

  function fillPlaceholders(text, contact, pageName) {
    return String(text || '')
      .replace(/\{الاسم\}|\{name\}/g, (contact && contact.name) || 'عميلنا العزيز')
      .replace(/\{الصفحة\}|\{page\}/g, pageName || '');
  }

  function pickVariant(scenario, index) {
    const variants = [scenario.text || '', ...(scenario.spins || [])].filter((t) => String(t).trim());
    if (!variants.length) return { text: '', variantIndex: -1 };
    const i = index % variants.length;
    return { text: variants[i], variantIndex: i };
  }

  function pickImage(scenario, index) {
    const custom = (scenario.customImages || []).filter(Boolean);
    if (custom.length) return custom[index % custom.length];
    return scenario.image || '';
  }

  function composeMessage(contact, scenario, index, pageName) {
    const v = pickVariant(scenario, index);
    return {
      text: fillPlaceholders(v.text, contact, pageName),
      variantIndex: v.variantIndex,
      image: pickImage(scenario, index),
      video: scenario.videoName || '',
    };
  }

  window.MessengerEngine = { version: '2.0-preview', composeMessage, fillPlaceholders };
})();
