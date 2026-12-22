import { createServer } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { mkdirSync, readFileSync } from 'node:fs';

const now = () => new Date().toISOString();
const id = () => randomBytes(16).toString('hex').toUpperCase();
const port = Number(process.env.PORT || 8080);
if (!process.env.CV_DB) mkdirSync('data',{recursive:true});
const db = new DatabaseSync(process.env.CV_DB || 'data/credvault.sqlite');
db.exec(readFileSync(new URL('./schema.sql',import.meta.url),'utf8'));
const run = (sql,...args) => db.prepare(sql).run(...args);
const one = (sql,...args) => db.prepare(sql).get(...args);
const username = process.env.ADMIN_USERNAME || 'admin';
if (!one('SELECT 1 FROM admins WHERE username=?', username)) {
  const salt = id();
  const password = process.env.ADMIN_PASSWORD || 'ChangeMe123!';
  run('INSERT INTO admins VALUES (?,?,?)',username,salt,scryptSync(password,salt,64));
}
const sessions = new Map();
const failures = new Map();
setInterval(() => {
  for (const [key,expiry] of sessions) if (expiry <= Date.now()) sessions.delete(key);
  for (const [key,f] of failures) if (f.until <= Date.now()) failures.delete(key);
},60000).unref();

function fail(code,message) { throw Object.assign(new Error(message),{status:code}); }
async function body(req) {
  const parts = [];
  let size = 0;
  for await (const part of req) {
    if ((size += part.length)>16384) fail(413,'Request too large');
    parts.push(part);
  }
  let value;
  try { value = JSON.parse(Buffer.concat(parts).toString() || '{}'); }
  catch { fail(400,'Invalid JSON'); }
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail(400,'Expected a JSON object');
  return value;
}
function field(data,key,max=100) {
  const v = data[key];
  if (typeof v !== 'string' || !v.trim() || v.length>max) fail(400,'Invalid '+key);
  return v.trim();
}
function login(req,data) {
  const ip=req.socket.remoteAddress;
  const prior=failures.get(ip);
  const counter=prior?.until>Date.now()?prior:{count:0,until:Date.now()+60000};
  if (counter.count>=8) fail(429,'Please retry in a minute');
  const user=one('SELECT * FROM admins WHERE username=?',field(data,'username'));
  const password=data.password;
  if (typeof password!=='string'||!password||password.length>256) fail(400,'Invalid password');
  const hash=scryptSync(password,user?.salt || 'missing',64);
  if (!user || !timingSafeEqual(hash,user.password)) {
    counter.count++;
    failures.set(ip,counter);
    fail(401,'Invalid credentials');
  }
  failures.delete(ip);
  const token=randomBytes(32).toString('hex');
  sessions.set(token,Date.now()+3600000);
  return {success:true,message:'Signed in',token};
}
function decide(app,action,reason) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const record=one('SELECT status FROM applications WHERE applicationId=?',app);
    if (!record) fail(404,'Application not found');
    if (record.status!=='Pending') fail(409,'Application already decided');
    const status=action==='approve'?'Approved':'Rejected';
    run('UPDATE applications SET status=?,reason=? WHERE applicationId=?',status,reason,app);
    const result={success:true,applicationId:app,status,message:'Application '+status.toLowerCase()};
    if (status==='Approved') {
      result.certificateId='CERT-'+id();
      run("INSERT INTO certificates VALUES (?,?,?,'Valid')",result.certificateId,app,now());
    }
    db.exec('COMMIT');
    return result;
  } catch (error) { db.exec('ROLLBACK'); throw error; }
}
const server=createServer(async (req,res)=>{
  const send=(code,value)=>{res.writeHead(code);res.end(JSON.stringify(value));};
  res.setHeader('Content-Type','application/json; charset=utf-8');
  res.setHeader('Cache-Control','no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Access-Control-Allow-Origin',process.env.CORS_ORIGIN || 'http://localhost:5173');
  res.setHeader('Access-Control-Allow-Headers','Content-Type, Authorization');
  res.setHeader('Access-Control-Allow-Methods','GET, POST, PATCH, OPTIONS');
  try {
    const method=req.method;
    const path=req.url.split('?')[0];
    if (method==='OPTIONS') return send(204,{});
    if (method==='GET' && path==='/') {
      res.setHeader('Content-Type','text/html; charset=utf-8');
      return res.end(readFileSync(new URL('./demo.html',import.meta.url)));
    }
    if (method==='POST' && path==='/api/applications') {
      const data=await body(req);
      const phone=field(data,'phone',20);
      if (!/^\+?[0-9]{7,15}$/.test(phone)) fail(400,'Enter 7 to 15 phone digits');
      const applicationId='APP-'+id();
      run("INSERT INTO applications VALUES (?,?,?,?,?,?,'Pending',?,NULL)",applicationId,
          field(data,'name',120),phone,field(data,'gender',30),field(data,'city'),field(data,'state'),now());
      return send(201,{success:true,message:'Application submitted',applicationId,status:'Pending'});
    }
    let match=path.match(/^\/api\/applications\/track\/([^/]+)$/);
    if (method==='GET' && match) return send(200,one('SELECT applicationId,name,status,submittedAt FROM applications WHERE applicationId=?',match[1]) || fail(404,'Application not found'));
    match=path.match(/^\/api\/certificates\/verify\/([^/]+)$/);
    if (method==='GET' && match) return send(200,one('SELECT certificateId,name,phone,issuedOn,c.status FROM certificates c JOIN applications USING(applicationId) WHERE certificateId=?',match[1]) || fail(404,'Certificate not found'));
    if (method==='POST' && path==='/api/admin/login') return send(200,login(req,await body(req)));
    if (path.startsWith('/api/admin/')) {
      const token=req.headers.authorization?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];
      if (!(sessions.get(token)>Date.now())) fail(401,'Please sign in');
      if (method==='GET' && path==='/api/admin/applications') return send(200,db.prepare('SELECT * FROM applications ORDER BY submittedAt DESC').all());
      if (method==='GET' && path==='/api/admin/certificates') return send(200,db.prepare('SELECT c.*,a.name,a.phone FROM certificates c JOIN applications a USING(applicationId) ORDER BY issuedOn DESC').all());
      match=path.match(/^\/api\/admin\/applications\/([^/]+)\/(approve|reject)$/);
      if (method==='PATCH' && match) {
        const data=await body(req);
        const reason=match[2]==='reject' && data.reason!=null && data.reason!==''?field(data,'reason',500):null;
        return send(200,decide(match[1],match[2],reason));
      }
      match=path.match(/^\/api\/admin\/certificates\/([^/]+)\/revoke$/);
      if (method==='GET' && match) {
        if (!run("UPDATE certificates SET status='Revoked' WHERE certificateId=? AND status='Valid'",match[1]).changes) {
          if (!one('SELECT 1 FROM certificates WHERE certificateId=?',match[1])) fail(404,'Certificate not found');
          fail(409,'Already revoked');
        }
        return send(200,{success:true,message:'Certificate revoked',status:'Revoked'});
      }
    }
    fail(404,'Route not found');
  } catch (err) {
    if (!err.status) console.error(err);
    send(err.status||500,{success:false,message:err.status?err.message:'Server error'});
  }
});
server.listen(port,'127.0.0.1',()=>console.log('CredVault http://127.0.0.1:'+server.address().port));
export {server,db};
