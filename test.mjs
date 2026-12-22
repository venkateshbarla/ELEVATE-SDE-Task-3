import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
process.env.PORT='0';
process.env.CV_DB=':memory:';
process.env.ADMIN_USERNAME='admin';
process.env.ADMIN_PASSWORD='test-only';
const {server,db}=await import('./server.mjs');
if(!server.listening) await once(server,'listening');
const base='http://127.0.0.1:'+server.address().port;
let token;
async function call(path,code=200,method='GET',data){
 const headers={'Content-Type':'application/json'};
 if(token) headers.Authorization='Bearer '+token;
 const r=await fetch(base+'/api/'+path,{method,headers,body:JSON.stringify(data)});
 const json=await r.json();
 assert.equal(r.status,code,path+' '+JSON.stringify(json));
 return json;
}
const sample={name:'Demo',phone:'9000000000',city:'Chennai',state:'Tamil Nadu',gender:'Other'};
test('CredVault HTTP workflow',async t=>{
 t.after(()=>{server.close();db.close()});
 assert.match(await (await fetch(base)).text(),/CredVault/);
 const apps='admin/applications',certs='admin/certificates';
 await t.test('validation, missing records and admin access',async()=>{
  await call('applications',400,'POST',{});
  await call('applications',400,'POST',{...sample,phone:'bad'});
  await call('applications/track/missing',404);
  await call('certificates/verify/missing',404);
  await call('admin/login',401,'POST',{username:'admin',password:'wrong'});
  for (const path of [apps,certs,certs+'/x/revoke'])await call(path,401);
  for(const action of ['approve','reject']) await call(apps+'/x/'+action,401,'PATCH');
 });
 const a=await call('applications',201,'POST',sample);
 const b=await call('applications',201,'POST',sample);
 assert.notEqual(a.applicationId,b.applicationId);
 const track='applications/track/'+a.applicationId;
 assert.equal((await call(track)).status,'Pending');
 token=(await call('admin/login',200,'POST',{username:'admin',password:'test-only'})).token;
 assert.equal((await call(apps)).length,2);
 await t.test('approval, verification and independent revocation',async()=>{
  const path=apps+'/'+a.applicationId+'/approve';
  const c=await call(path,200,'PATCH');
  await call(path,409,'PATCH');
  assert.equal((await call(certs)).length,1);
  const verify='certificates/verify/'+c.certificateId;
  assert.equal((await call(verify)).status,'Valid');
  const before=await call(track);
  assert.equal(before.status,'Approved');
  await call(certs+'/'+c.certificateId+'/revoke');
  assert.equal((await call(verify)).status,'Revoked');
  assert.deepEqual(await call(track),before);
  await call(certs+'/'+c.certificateId+'/revoke',409);
 });
 await t.test('rejection and reason',async()=>{
  await call(apps+'/'+b.applicationId+'/reject',200,'PATCH',{reason:'Incomplete'});
  assert.equal((await call('applications/track/'+b.applicationId)).status,'Rejected');
  assert.equal((await call(apps)).find(x=>x.applicationId===b.applicationId).reason,'Incomplete');
  await call(apps+'/'+b.applicationId+'/approve',409,'PATCH');
 });
});
