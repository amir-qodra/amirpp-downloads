// باسورد جديد لحساب المالك Amir — يتكتب في ملف من غير طباعة، ونحسب الهاش
const crypto = require('crypto');
const fs = require('fs');

const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
let pw = '';
while (pw.length < 22) {
  const b = crypto.randomBytes(1)[0];
  if (b < 248) pw += alphabet[b % alphabet.length];
}
pw = 'A' + pw.slice(1);
fs.writeFileSync('/downloads/amir-owner-pw.txt', pw, { mode: 0o600 });

const salt = crypto.randomBytes(16).toString('hex');
const hash = crypto.pbkdf2Sync(pw, Buffer.from(salt, 'hex'), 100000, 32, 'sha256').toString('hex');
const sql = `UPDATE users SET pass_hash = '${hash}', salt = '${salt}', session_version = COALESCE(session_version, 0) + 1 WHERE username = 'Amir';`;
fs.writeFileSync('/downloads/set-amir-pass.sql', sql);
console.log(JSON.stringify({ hash_len: hash.length, salt_len: salt.length, pw_len: pw.length }));
