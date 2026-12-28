// يبني SQL لإضافة حساب الأدمن بكلمة سر عشوائية (كلمة السر تتكتب في ملف، مش على الشاشة)
import crypto from 'node:crypto';
import fs from 'node:fs';

const rounds = 100000;
const password = process.argv[2] || crypto.randomBytes(9).toString('base64url');
const saltHex = crypto.randomBytes(16).toString('hex');
const hash = crypto.pbkdf2Sync(password, Buffer.from(saltHex, 'hex'), rounds, 32, 'sha256').toString('hex');
const id = crypto.randomUUID();
const now = new Date().toISOString();
const expiry = '2027-12-31';

const sql = `INSERT INTO users (id, username, pass_hash, salt, role, page_name, remaining, license_expiry, active, created_at)
VALUES ('${id}', 'amir', '${hash}', '${saltHex}', 'admin', 'مركز قدرة للعلاج الطبيعي', 5000, '${expiry}', 1, '${now}');`;

fs.writeFileSync('/workspace/mc/seed.sql', sql + '\n');
fs.writeFileSync('/workspace/mc/.adminpass', password);
console.log('seed.sql written; admin username=amir');
