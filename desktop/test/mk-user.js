// ينشئ باسورد قوي في ملف (من غير طباعة) + يحسب hash PBKDF2 بنفس طريقة الـworker
const crypto = require('crypto');
const fs = require('fs');

const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
let pw = '';
while (pw.length < 20) {
  const b = crypto.randomBytes(1)[0];
  if (b < 248) pw += alphabet[b % alphabet.length];
}
pw = 'A' + pw.slice(1); // يبدأ بحرف كبير
fs.writeFileSync('/downloads/amir-pw.txt', pw, { mode: 0o600 });

const salt = crypto.randomBytes(16).toString('hex');
const hash = crypto.pbkdf2Sync(pw, Buffer.from(salt, 'hex'), 100000, 32, 'sha256').toString('hex');
const id = crypto.randomUUID();
const now = new Date().toISOString();

const sql = `INSERT INTO users (id, username, pass_hash, salt, role, page_name, remaining, license_expiry, active, created_at, full_name, channel)
VALUES ('${id}', 'Amir', '${hash}', '${salt}', 'user', '', 0, NULL, 1, '${now}', 'Amir', 'facebook');`;
fs.writeFileSync('/downloads/mk-amir.sql', sql);
console.log(JSON.stringify({ id, hash_len: hash.length, salt_len: salt.length, pw_len: pw.length }));
