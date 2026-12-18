require('dotenv').config();
const express = require('express');
const session = require('express-session');
const SQLiteStore = require('connect-sqlite3')(session);
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const path = require('path');
const fs = require('fs');
const db = require('./src/db');
const app = express();
const PORT = process.env.PORT || 3000;
const uploadDir = path.resolve(process.env.UPLOAD_DIR || './uploads');
fs.mkdirSync(uploadDir,{recursive:true});
app.use(helmet({contentSecurityPolicy:false}));
app.use(express.json({limit:'1mb'}));
app.use(express.urlencoded({extended:false}));
app.use(session({
 store:new SQLiteStore({db:'sessions.sqlite',dir:path.resolve(process.env.SESSION_DIR || './data')}),
 secret:process.env.SESSION_SECRET || 'development-only-change-me',
 resave:false,saveUninitialized:false,
 cookie:{httpOnly:true,sameSite:'lax',secure:process.env.NODE_ENV==='production',maxAge:1000*60*60*24*7}
}));
// Uploaded receipts are private; serve them only through authenticated routes.
app.use(express.static(path.join(__dirname,'public')));
const authLimiter=rateLimit({windowMs:15*60*1000,max:10,standardHeaders:true,legacyHeaders:false});
const clean=s=>String(s||'').trim();
const userSafe=u=>({id:u.id,minecraft_username:u.minecraft_username,phone:u.phone,role:u.role,created_at:u.created_at});
function auth(req,res,next){if(!req.session.userId)return res.status(401).json({error:'ابتدا وارد حساب شوید.'});const u=db.prepare('SELECT * FROM users WHERE id=?').get(req.session.userId);if(!u)return res.status(401).json({error:'نشست معتبر نیست.'});if(u.banned_until && new Date(u.banned_until)>new Date())return res.status(403).json({error:'حساب شما مسدود است.'});req.user=u;next();}
function admin(req,res,next){auth(req,res,()=>req.user.role==='admin'?next():res.status(403).json({error:'دسترسی مدیر لازم است.'}));}
function notify(uid,title,body){db.prepare('INSERT INTO notifications(user_id,title,body) VALUES(?,?,?)').run(uid,title,body);}
function audit(req,action,details=''){db.prepare('INSERT INTO audit_logs(admin_id,action,details) VALUES(?,?,?)').run(req.user.id,action,details);}
function setting(k){return db.prepare('SELECT value FROM settings WHERE key=?').get(k)?.value||'';}
function error(res,e){console.error(e);res.status(400).json({error:e.message||'خطای درخواست'});}
app.get('/api/me',(req,res)=>{if(!req.session.userId)return res.json({user:null});const u=db.prepare('SELECT * FROM users WHERE id=?').get(req.session.userId);res.json({user:u?userSafe(u):null});});
app.post('/api/register',authLimiter,(req,res)=>{try{
 const mc=clean(req.body.minecraft_username),phone=clean(req.body.phone),pw=String(req.body.password||'');
 if(!/^[A-Za-z0-9_]{3,16}$/.test(mc))throw Error('نام ماینکرفت باید ۳ تا ۱۶ کاراکتر انگلیسی، عدد یا _ باشد.');
 if(!/^[0-9+]{8,15}$/.test(phone))throw Error('شماره موبایل معتبر نیست.');
 if(pw.length<10)throw Error('رمز عبور باید حداقل ۱۰ کاراکتر باشد.');
 if(pw!==req.body.confirm_password)throw Error('تکرار رمز عبور مطابقت ندارد.');
 const hash=require('bcryptjs').hashSync(pw,12);
 const info=db.prepare('INSERT INTO users(minecraft_username,phone,password_hash) VALUES(?,?,?)').run(mc,phone,hash);
 req.session.userId=info.lastInsertRowid;res.json({user:{id:info.lastInsertRowid,minecraft_username:mc,phone,role:'user'}});
 }catch(e){error(res,e);}});
app.post('/api/login',authLimiter,(req,res)=>{try{
 const phone=clean(req.body.phone),pw=String(req.body.password||'');
 const u=db.prepare('SELECT * FROM users WHERE phone=?').get(phone);
 if(!u||!require('bcryptjs').compareSync(pw,u.password_hash))return res.status(401).json({error:'شماره یا رمز عبور اشتباه است.'});
 if(u.banned_until&&new Date(u.banned_until)>new Date())return res.status(403).json({error:'حساب شما مسدود است.'});
 req.session.regenerate(err=>{if(err)return error(res,err);req.session.userId=u.id;res.json({user:userSafe(u)});});
 }catch(e){error(res,e);}});
app.post('/api/logout',auth,(req,res)=>req.session.destroy(()=>res.json({ok:true})));
app.post('/api/password',auth,(req,res)=>{try{const {old_password,new_password}=req.body;if(!require('bcryptjs').compareSync(String(old_password||''),req.user.password_hash))throw Error('رمز فعلی اشتباه است.');if(String(new_password||'').length<10)throw Error('رمز جدید حداقل ۱۰ کاراکتر باشد.');db.prepare('UPDATE users SET password_hash=? WHERE id=?').run(require('bcryptjs').hashSync(new_password,12),req.user.id);res.json({ok:true});}catch(e){error(res,e);}});
app.get('/api/server-status',async(req,res)=>{try{const ip=setting('server_ip')||'DashaghSMPSchool.aternos.me';const r=await fetch('https://api.mcstatus.io/v2/status/java/'+encodeURIComponent(ip),{signal:AbortSignal.timeout(5000)});if(!r.ok)throw Error('status unavailable');const d=await r.json();res.json({available:true,online:!!d.online,players:d.players?.online??0,max:d.players?.max??0,version:d.version?.name_clean||'نامشخص',list:(d.players?.list||[]).map(x=>x.name_clean||x.name||'').filter(Boolean)});}catch{res.json({available:false,online:false,message:'وضعیت سرور در حال حاضر قابل دریافت نیست.'});}});
app.get('/api/public',(req,res)=>res.json({ip:setting('server_ip'),telegram:setting('telegram_url'),discord:setting('discord_url'),news:db.prepare('SELECT id,title,body,image,important,created_at FROM news WHERE published=1 ORDER BY id DESC LIMIT 8').all(),reviews:db.prepare('SELECT author,body,created_at FROM reviews WHERE approved=1 ORDER BY id DESC LIMIT 8').all(),ranks:db.prepare('SELECT id,name,price,color,description,features,permanent,featured,image FROM ranks WHERE enabled=1 ORDER BY price').all()}));
app.get('/api/dashboard',auth,(req,res)=>{const u=req.user;res.json({
 user:userSafe(u),rank:null,
 orders:db.prepare('SELECT id,rank_name,amount,status,created_at FROM orders WHERE user_id=? ORDER BY id DESC LIMIT 10').all(u.id),
 tickets:db.prepare('SELECT * FROM tickets WHERE user_id=? ORDER BY id DESC').all(u.id),
 notifications:db.prepare('SELECT * FROM notifications WHERE user_id=? ORDER BY id DESC LIMIT 20').all(u.id),
 requests:db.prepare('SELECT * FROM username_requests WHERE user_id=? ORDER BY id DESC').all(u.id),
 unread:db.prepare('SELECT COUNT(*) n FROM notifications WHERE user_id=? AND is_read=0').get(u.id).n
});});
app.post('/api/notifications/read',auth,(req,res)=>{db.prepare('UPDATE notifications SET is_read=1 WHERE user_id=?').run(req.user.id);res.json({ok:true});});
app.post('/api/orders',auth,(req,res)=>{try{
 const rank=db.prepare('SELECT * FROM ranks WHERE id=? AND enabled=1').get(Number(req.body.rank_id));if(!rank)throw Error('رنک در دسترس نیست.');
 if(!req.body.terms_accepted)throw Error('ابتدا قوانین خرید را بپذیرید.');
 let amount=rank.price,discount=0,code=clean(req.body.coupon_code).toUpperCase();
 if(code){const c=db.prepare('SELECT * FROM coupons WHERE code=? AND enabled=1').get(code);if(!c|| (c.expires_at&&new Date(c.expires_at)<new Date()) || (c.max_uses&&c.uses>=c.max_uses))throw Error('کد تخفیف معتبر نیست.');discount=Math.floor(amount*c.percent/100);amount-=discount;db.prepare('UPDATE coupons SET uses=uses+1 WHERE id=?').run(c.id);}
 const info=db.prepare("INSERT INTO orders(user_id,rank_id,rank_name,amount,coupon_code,discount_amount,terms_accepted) VALUES(?,?,?,?,?,?,1)").run(req.user.id,rank.id,rank.name,amount,code||null,discount);
 res.json({order_id:info.lastInsertRowid,amount,card_number:setting('card_number'),cardholder:setting('cardholder'),instructions:setting('payment_instructions')});
 }catch(e){error(res,e);}});
const multer=require('multer');
const storage=multer.diskStorage({destination:(req,file,cb)=>cb(null,uploadDir),filename:(req,file,cb)=>cb(null,Date.now()+'-'+Math.random().toString(36).slice(2)+path.extname(file.originalname).toLowerCase())});
const receiptUpload=multer({storage,limits:{fileSize:3*1024*1024},fileFilter:(req,file,cb)=>cb(null,['image/png','image/jpeg','application/pdf'].includes(file.mimetype))});
app.post('/api/orders/:id/receipt',auth,receiptUpload.single('receipt'),(req,res)=>{try{const o=db.prepare('SELECT * FROM orders WHERE id=? AND user_id=?').get(req.params.id,req.user.id);if(!o)throw Error('سفارش پیدا نشد.');if(!req.file)throw Error('فایل رسید معتبر نیست (PNG/JPG/PDF، حداکثر ۳ مگابایت).');db.prepare("UPDATE orders SET receipt_path=?,status='Under Review' WHERE id=?").run(req.file.filename,o.id);notify(req.user.id,'رسید دریافت شد','رسید پرداخت شما برای بررسی مدیر ارسال شد.');res.json({ok:true});}catch(e){error(res,e);}});
app.get('/api/orders/:id/invoice',auth,(req,res)=>{const o=db.prepare('SELECT * FROM orders WHERE id=? AND user_id=?').get(req.params.id,req.user.id);if(!o)return res.sendStatus(404);const PDFDocument=require('pdfkit');res.setHeader('Content-Type','application/pdf');res.setHeader('Content-Disposition',`attachment; filename=dashagh-invoice-${o.id}.pdf`);const doc=new PDFDocument();doc.pipe(res);doc.fontSize(22).text('DASHAGH SMP',{align:'center'});doc.moveDown().fontSize(13).text(`Order #${o.id}`).text(`Minecraft username: ${req.user.minecraft_username}`).text(`Rank: ${o.rank_name}`).text(`Amount: ${o.amount.toLocaleString('en-US')}`).text(`Date: ${o.created_at}`).text(`Status: ${o.status}`);doc.end();});
app.post('/api/tickets',auth,(req,res)=>{try{const subject=clean(req.body.subject),message=clean(req.body.message);if(subject.length<3||message.length<3)throw Error('موضوع و پیام را کامل وارد کنید.');const id=db.prepare('INSERT INTO tickets(user_id,subject) VALUES(?,?)').run(req.user.id,subject).lastInsertRowid;db.prepare('INSERT INTO ticket_messages(ticket_id,sender_id,message) VALUES(?,?,?)').run(id,req.user.id,message);res.json({id});}catch(e){error(res,e);}});
app.get('/api/tickets/:id',auth,(req,res)=>{const t=db.prepare('SELECT * FROM tickets WHERE id=? AND (user_id=? OR ?="admin")').get(req.params.id,req.user.id,req.user.role);if(!t)return res.sendStatus(404);res.json({ticket:t,messages:db.prepare('SELECT m.*,u.minecraft_username,u.role FROM ticket_messages m JOIN users u ON u.id=m.sender_id WHERE ticket_id=? ORDER BY m.id').all(t.id)});});
app.post('/api/tickets/:id/reply',auth,(req,res)=>{try{const t=db.prepare('SELECT * FROM tickets WHERE id=?').get(req.params.id);if(!t|| (t.user_id!==req.user.id&&req.user.role!=='admin'))throw Error('تیکت پیدا نشد.');const msg=clean(req.body.message);if(msg.length<2)throw Error('پیام کوتاه است.');db.prepare('INSERT INTO ticket_messages(ticket_id,sender_id,message) VALUES(?,?,?)').run(t.id,req.user.id,msg);if(req.user.role==='admin')notify(t.user_id,'پاسخ پشتیبانی','پاسخ جدیدی برای تیکت شما ثبت شد.');res.json({ok:true});}catch(e){error(res,e);}});
app.post('/api/reviews',auth,(req,res)=>{try{const body=clean(req.body.body);if(body.length<8||body.length>600)throw Error('متن نظر باید بین ۸ تا ۶۰۰ کاراکتر باشد.');db.prepare('INSERT INTO reviews(user_id,author,body) VALUES(?,?,?)').run(req.user.id,req.user.minecraft_username,body);res.json({ok:true});}catch(e){error(res,e);}});
app.post('/api/username-request',auth,(req,res)=>{try{const n=clean(req.body.new_username);if(!/^[A-Za-z0-9_]{3,16}$/.test(n))throw Error('نام کاربری جدید معتبر نیست.');db.prepare('INSERT INTO username_requests(user_id,old_username,new_username) VALUES(?,?,?)').run(req.user.id,req.user.minecraft_username,n);res.json({ok:true});}catch(e){error(res,e);}});
app.get('/api/admin/summary',admin,(req,res)=>res.json({
 users:db.prepare('SELECT COUNT(*) n FROM users WHERE role="user"').get().n,
 orders:db.prepare('SELECT COUNT(*) n FROM orders').get().n,
 pending:db.prepare("SELECT COUNT(*) n FROM orders WHERE status IN ('Pending Payment','Under Review')").get().n,
 sales:db.prepare("SELECT COALESCE(SUM(amount),0) n FROM orders WHERE status='Approved'").get().n,
 tickets:db.prepare("SELECT COUNT(*) n FROM tickets WHERE status='Open'").get().n
}));
app.get('/api/admin/orders',admin,(req,res)=>res.json(db.prepare('SELECT o.*,u.minecraft_username,u.phone FROM orders o JOIN users u ON u.id=o.user_id ORDER BY o.id DESC').all()));
app.get('/api/admin/receipt/:id',admin,(req,res)=>{const o=db.prepare('SELECT receipt_path FROM orders WHERE id=?').get(req.params.id);if(!o?.receipt_path)return res.sendStatus(404);res.sendFile(path.join(uploadDir,o.receipt_path));});
app.post('/api/admin/orders/:id/status',admin,(req,res)=>{try{const status=clean(req.body.status);if(!['Approved','Rejected','Completed'].includes(status))throw Error('وضعیت نامعتبر است.');const o=db.prepare('SELECT * FROM orders WHERE id=?').get(req.params.id);if(!o)throw Error('سفارش پیدا نشد.');db.prepare('UPDATE orders SET status=?,completed_at=CASE WHEN ?="Completed" THEN CURRENT_TIMESTAMP ELSE completed_at END WHERE id=?').run(status,status,o.id);notify(o.user_id,'به‌روزرسانی سفارش',`وضعیت سفارش شماره ${o.id}: ${status}`);audit(req,'order_status',`${o.id}:${status}`);res.json({ok:true});}catch(e){error(res,e);}});
app.get('/api/admin/users',admin,(req,res)=>res.json(db.prepare('SELECT id,minecraft_username,phone,role,banned_until,created_at FROM users ORDER BY id DESC').all()));
app.post('/api/admin/users/:id/ban',admin,(req,res)=>{const until=req.body.until||'2099-12-31T23:59:59Z';db.prepare('UPDATE users SET banned_until=?,ban_reason=? WHERE id=? AND role="user"').run(until,clean(req.body.reason),req.params.id);audit(req,'ban_user',String(req.params.id));res.json({ok:true});});
app.post('/api/admin/users/:id/unban',admin,(req,res)=>{db.prepare('UPDATE users SET banned_until=NULL,ban_reason=NULL WHERE id=?').run(req.params.id);res.json({ok:true});});
app.get('/api/admin/ranks',admin,(req,res)=>res.json(db.prepare('SELECT * FROM ranks ORDER BY price').all()));
app.post('/api/admin/ranks',admin,(req,res)=>{try{const b=req.body;if(!clean(b.name))throw Error('نام رنک لازم است.');const info=db.prepare('INSERT INTO ranks(name,price,color,description,features,duration_days,permanent,enabled,featured) VALUES(?,?,?,?,?,?,?,?,?)').run(clean(b.name),Number(b.price)||0,clean(b.color)||'#a855f7',clean(b.description),JSON.stringify(Array.isArray(b.features)?b.features:[]),b.duration_days||null,b.permanent?1:0,b.enabled===false?0:1,b.featured?1:0);audit(req,'create_rank',b.name);res.json({id:info.lastInsertRowid});}catch(e){error(res,e);}});
app.put('/api/admin/ranks/:id',admin,(req,res)=>{try{const b=req.body;db.prepare('UPDATE ranks SET name=?,price=?,color=?,description=?,features=?,duration_days=?,permanent=?,enabled=?,featured=? WHERE id=?').run(clean(b.name),Number(b.price)||0,clean(b.color),clean(b.description),JSON.stringify(Array.isArray(b.features)?b.features:[]),b.duration_days||null,b.permanent?1:0,b.enabled?1:0,b.featured?1:0,req.params.id);audit(req,'edit_rank',String(req.params.id));res.json({ok:true});}catch(e){error(res,e);}});
app.delete('/api/admin/ranks/:id',admin,(req,res)=>{try{const used=db.prepare('SELECT COUNT(*) n FROM orders WHERE rank_id=?').get(req.params.id).n;if(used)throw Error('این رنک در سوابق سفارش استفاده شده؛ آن را غیرفعال کنید.');db.prepare('DELETE FROM ranks WHERE id=?').run(req.params.id);res.json({ok:true});}catch(e){error(res,e);}});
app.get('/api/admin/tickets',admin,(req,res)=>res.json(db.prepare('SELECT t.*,u.minecraft_username FROM tickets t JOIN users u ON u.id=t.user_id ORDER BY t.id DESC').all()));
app.post('/api/admin/tickets/:id/close',admin,(req,res)=>{db.prepare('UPDATE tickets SET status="Closed" WHERE id=?').run(req.params.id);res.json({ok:true});});
app.get('/api/admin/reviews',admin,(req,res)=>res.json(db.prepare('SELECT * FROM reviews ORDER BY id DESC').all()));
app.post('/api/admin/reviews/:id/moderate',admin,(req,res)=>{db.prepare('UPDATE reviews SET approved=? WHERE id=?').run(req.body.approved?1:0,req.params.id);res.json({ok:true});});
app.get('/api/admin/news',admin,(req,res)=>res.json(db.prepare('SELECT * FROM news ORDER BY id DESC').all()));
app.post('/api/admin/news',admin,(req,res)=>{try{const b=req.body;if(clean(b.title).length<3)throw Error('عنوان خبر لازم است.');const id=db.prepare('INSERT INTO news(title,body,important,published) VALUES(?,?,?,?)').run(clean(b.title),clean(b.body),b.important?1:0,b.published===false?0:1).lastInsertRowid;audit(req,'create_news',b.title);res.json({id});}catch(e){error(res,e);}});
app.delete('/api/admin/news/:id',admin,(req,res)=>{db.prepare('DELETE FROM news WHERE id=?').run(req.params.id);res.json({ok:true});});
app.get('/api/admin/settings',admin,(req,res)=>res.json({server_ip:setting('server_ip'),card_number:setting('card_number'),cardholder:setting('cardholder'),payment_instructions:setting('payment_instructions'),telegram_url:setting('telegram_url'),discord_url:setting('discord_url'),maintenance:setting('maintenance'),maintenance_text:setting('maintenance_text')}));
app.put('/api/admin/settings',admin,(req,res)=>{for(const [k,v] of Object.entries(req.body)){if(['server_ip','card_number','cardholder','payment_instructions','telegram_url','discord_url','maintenance','maintenance_text'].includes(k))db.prepare('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(k,String(v));}audit(req,'settings_update');res.json({ok:true});});
app.get('/api/admin/coupons',admin,(req,res)=>res.json(db.prepare('SELECT * FROM coupons ORDER BY id DESC').all()));
app.post('/api/admin/coupons',admin,(req,res)=>{try{const b=req.body;const p=Number(b.percent);if(!/^[A-Z0-9_-]{3,24}$/.test(clean(b.code).toUpperCase())||p<1||p>90)throw Error('کد یا درصد تخفیف نامعتبر است.');const id=db.prepare('INSERT INTO coupons(code,percent,expires_at,max_uses) VALUES(?,?,?,?)').run(clean(b.code).toUpperCase(),p,b.expires_at||null,b.max_uses||null).lastInsertRowid;res.json({id});}catch(e){error(res,e);}});
app.get('/api/admin/audit',admin,(req,res)=>res.json(db.prepare('SELECT * FROM audit_logs ORDER BY id DESC LIMIT 100').all()));
app.get('/api/health',(req,res)=>res.json({ok:true}));
app.listen(PORT,()=>console.log(`DASHAGH SMP running at http://localhost:${PORT}`));
