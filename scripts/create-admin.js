require('dotenv').config();
const db = require('../src/db');
const bcrypt = require('bcryptjs');
const username = process.env.ADMIN_USERNAME || 'admin';
const password = process.env.ADMIN_PASSWORD;
if (!password || password.length < 12) {
  console.error('Set ADMIN_PASSWORD in .env to at least 12 characters.');
  process.exit(1);
}
const hash = bcrypt.hashSync(password, 12);
const existing = db.prepare("SELECT id FROM users WHERE role='admin'").get();
if (existing) {
  db.prepare("UPDATE users SET phone=?, password_hash=? WHERE id=?")
    .run('admin-account', hash, existing.id);
  console.log('Existing admin password updated.');
} else {
  db.prepare("INSERT INTO users (minecraft_username, phone, password_hash, role) VALUES (?, ?, ?, 'admin')")
    .run(username, 'admin-account', hash);
  console.log('Admin account created.');
}
