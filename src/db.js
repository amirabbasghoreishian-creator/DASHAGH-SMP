const Database = require('better-sqlite3');
const fs = require('fs');
const path = require('path');
const dbPath = process.env.DATABASE_PATH || './data/dashagh.sqlite';
fs.mkdirSync(path.dirname(path.resolve(dbPath)), { recursive: true });
const db = new Database(dbPath);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
db.exec(`
CREATE TABLE IF NOT EXISTS users (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 minecraft_username TEXT NOT NULL UNIQUE,
 phone TEXT NOT NULL UNIQUE,
 password_hash TEXT NOT NULL,
 role TEXT NOT NULL DEFAULT 'user',
 banned_until TEXT,
 ban_reason TEXT,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS ranks (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 name TEXT NOT NULL UNIQUE, price INTEGER NOT NULL DEFAULT 0,
 color TEXT NOT NULL DEFAULT '#a855f7', description TEXT NOT NULL DEFAULT '',
 features TEXT NOT NULL DEFAULT '[]', duration_days INTEGER,
 permanent INTEGER NOT NULL DEFAULT 0, enabled INTEGER NOT NULL DEFAULT 1,
 featured INTEGER NOT NULL DEFAULT 0, image TEXT
);
CREATE TABLE IF NOT EXISTS orders (
 id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL REFERENCES users(id),
 rank_id INTEGER NOT NULL REFERENCES ranks(id), rank_name TEXT NOT NULL,
 amount INTEGER NOT NULL, coupon_code TEXT, discount_amount INTEGER NOT NULL DEFAULT 0,
 status TEXT NOT NULL DEFAULT 'Pending Payment', receipt_path TEXT,
 terms_accepted INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 completed_at TEXT
);
CREATE TABLE IF NOT EXISTS coupons (
 id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT NOT NULL UNIQUE,
 percent INTEGER NOT NULL, expires_at TEXT, max_uses INTEGER, uses INTEGER NOT NULL DEFAULT 0,
 enabled INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS tickets (
 id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL REFERENCES users(id),
 subject TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'Open',
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS ticket_messages (
 id INTEGER PRIMARY KEY AUTOINCREMENT, ticket_id INTEGER NOT NULL REFERENCES tickets(id),
 sender_id INTEGER NOT NULL REFERENCES users(id), message TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS notifications (
 id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL REFERENCES users(id),
 title TEXT NOT NULL, body TEXT NOT NULL, is_read INTEGER NOT NULL DEFAULT 0,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS reviews (
 id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER REFERENCES users(id),
 author TEXT NOT NULL, body TEXT NOT NULL, approved INTEGER NOT NULL DEFAULT 0,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS news (
 id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, body TEXT NOT NULL,
 image TEXT, important INTEGER NOT NULL DEFAULT 0, published INTEGER NOT NULL DEFAULT 1,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS username_requests (
 id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL REFERENCES users(id),
 old_username TEXT NOT NULL, new_username TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'Pending', created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS audit_logs (
 id INTEGER PRIMARY KEY AUTOINCREMENT, admin_id INTEGER, action TEXT NOT NULL,
 details TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS sessions (
 sid TEXT PRIMARY KEY, sess TEXT NOT NULL, expired INTEGER NOT NULL
);
`);
const count = db.prepare('SELECT COUNT(*) AS n FROM ranks').get().n;
if (!count) {
 const ins = db.prepare('INSERT INTO ranks (name,price,color,description,features,permanent,featured) VALUES (?,?,?,?,?,?,?)');
 [
  ['VIP',50000,'#38bdf8','شروع ویژه در DASHAGH SMP',['نشان VIP','دسترسی‌های ویژه'],0,0],
  ['VIP+',90000,'#22d3ee','امکانات بیشتر برای بازیکنان فعال',['تمام امکانات VIP','مزایای اضافه'],0,0],
  ['MVP',140000,'#a78bfa','یک تجربه ممتاز در سرور',['نشان MVP','امکانات اختصاصی'],0,0],
  ['MVP+',190000,'#c084fc','انتخابی برجسته برای بازیکنان',['تمام امکانات MVP','مزایای بیشتر'],0,1],
  ['LEGEND',280000,'#f59e0b','برای بازیکنان افسانه‌ای',['نشان LEGEND','امکانات ویژه'],0,0],
  ['GOD',400000,'#fb7185','بالاترین جایگاه در سرور',['نشان GOD','بالاترین سطح مزایا'],1,0]
 ].forEach(r=>ins.run(r[0],r[1],r[2],r[3],JSON.stringify(r[4]),r[5],r[6]));
}
const defaults = {
 server_ip:'DashaghSMPSchool.aternos.me',
 card_number:'اطلاعات کارت در پنل مدیریت تنظیم شود',
 cardholder:'نام صاحب کارت',
 payment_instructions:'پس از واریز، تصویر رسید را در سفارش بارگذاری کنید.',
 telegram_url:'#', discord_url:'#', maintenance:'0', maintenance_text:'سایت موقتاً در حال به‌روزرسانی است.'
};
const put = db.prepare('INSERT OR IGNORE INTO settings(key,value) VALUES (?,?)');
Object.entries(defaults).forEach(([k,v])=>put.run(k,v));
module.exports = db;
