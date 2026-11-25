// Runs against this project's real local container; creates one fictitious patient.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {writeFileSync,mkdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
const root=fileURLToPath(new URL('../',import.meta.url));
const out=resolve(root,'artifacts/docker-20261101');mkdirSync(out,{recursive:true});
const report={date:new Date().toISOString(),base:'http://127.0.0.1:3210',checks:[],pass:false,publicDeployment:false};
const save=()=>writeFileSync(resolve(out,'result.json'),JSON.stringify(report,null,2));
const mark=(name,details={})=>{report.checks.push({name,...details});save();console.log(name);};
function docker(args){const r=spawnSync('docker',args,{cwd:root,encoding:'utf8',timeout:120000,maxBuffer:4*1024*1024});assert.equal(r.status,0,r.stderr||String(r.error));return r.stdout.trim();}
function inspect(){const id=docker(['compose','ps','-q','app']);assert.ok(id);const x=JSON.parse(docker(['inspect',id]))[0];assert.equal(x.Config.Labels['com.docker.compose.project'],'try');return x;}
function database(){return JSON.parse(docker(['compose','exec','-T','app','node','--input-type=module','-e',`import {DatabaseSync} from 'node:sqlite';const d=new DatabaseSync('/data/adc.sqlite',{readOnly:true});console.log(JSON.stringify({demo:d.prepare('SELECT value FROM _meta WHERE key=?').get('demo')?.value,integrity:d.prepare('PRAGMA integrity_check').get().integrity_check,foreignKeys:d.prepare('PRAGMA foreign_key_check').all(),patients:d.prepare('SELECT COUNT(*) n FROM 患者').get().n,appointments:d.prepare('SELECT COUNT(*) n FROM 预约').get().n,patientRows:d.prepare('SELECT 患者ID,姓名 FROM 患者').all(),appointmentRows:d.prepare('SELECT 预约ID,当前状态 FROM 预约').all(),uid:process.getuid()}));d.close();`]))}
// Recreation deliberately destroys the server: don't reuse sockets to its old process.
async function call(path,{body,token,portal,cookie}={}){const res=await fetch(report.base+path,{method:body?'POST':'GET',headers:{connection:'close',...(body?{'content-type':'application/json'}:{}),...(token?{authorization:'Bearer '+token}:{}),...(portal?{'x-adc-portal':portal}:{}),...(cookie?{cookie}:{})},body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(10000)});const content=res.headers.get('content-type')||'';return {status:res.status,data:content.includes('json')?await res.json():await res.text(),cookie:res.headers.get('set-cookie')?.split(';')[0]};}
try{
 const original=inspect();assert.equal(original.State.Health.Status,'healthy');assert.equal(original.HostConfig.ReadonlyRootfs,true);assert.ok(original.HostConfig.CapDrop.includes('ALL'));assert.equal(original.HostConfig.PortBindings['3210/tcp'][0].HostIp,'127.0.0.1');
 report.image=original.Image;report.containerBefore=original.Id;report.volume=original.Mounts.find(x=>x.Destination==='/data').Name;
 const baseline=database();assert.equal(baseline.demo,'true');assert.equal(baseline.uid,1000);assert.equal(baseline.integrity,'ok');assert.deepEqual(baseline.foreignKeys,[]);assert.ok(baseline.appointments>=6);assert.equal(baseline.appointmentRows.find(x=>x.预约ID===6)?.当前状态,'已取消');
 mark('Container healthy; non-root/read-only/loopback; imported history intact',{patients:baseline.patients,appointments:baseline.appointments});
 const health=await call('/api/health');assert.equal(health.status,200);assert.equal(health.data.database,'connected');mark('Host HTTP reaches real container and database');
 assert.equal((await call('/api/dashboard')).status,401);
 const accounts=[['doctor','Doctor'],['reception','Reception'],['finance','Finance'],['manager','Manager'],['headquarters','Headquarters']];
 let reception;
 for(const [portal,title] of accounts){assert.equal((await call('/'+portal+'/')).status,200);const s=await call('/api/auth/login',{body:{login:portal+'.web',password:title+'@12345',audience:'staff',portal}});assert.equal(s.status,200,JSON.stringify(s.data));const me=await call('/api/auth/me',{portal,cookie:s.cookie});assert.equal(me.status,200);assert.equal(me.data.login,portal+'.web');assert.equal((await call('/api/workspaces',{portal,cookie:s.cookie})).status,200);if(portal==='reception')reception=s;else assert.equal((await call('/api/auth/logout',{portal,cookie:s.cookie,body:{}})).status,200);}
 mark('Five staff entry pages, distinct credentials and role workspaces pass');
 const denied=await call('/api/auth/login',{body:{login:'reception.web',password:'Reception@12345',audience:'staff',portal:'doctor'}});assert.equal(denied.status,403);mark('Wrong-role entry denied; unauthenticated business access denied');
 const marker='Docker持久化验收（虚构）-'+Date.now();
 const created=await call('/api/uc/UC04',{portal:'reception',cookie:reception.cookie,body:{姓名:marker,出生日期:'1998-01-02',账单地址:'课程虚构地址',电话:'13855550111',紧急联系人姓名:'虚构家属',紧急联系电话:'13955550111',request_id:'docker-persistence-'+Date.now()}});
 assert.equal(created.status,200,JSON.stringify(created.data));const patientId=created.data.result.患者ID;assert.ok(patientId);report.createdPatientId=patientId;report.marker=marker;
 assert.equal((await call('/api/auth/logout',{portal:'reception',cookie:reception.cookie,body:{}})).status,200);
 assert.equal((await call('/api/auth/me',{portal:'reception',cookie:reception.cookie})).status,401);mark('UC04 creates fictitious patient; logout revokes session',{patientId});
 docker(['compose','up','-d','--force-recreate','--no-build','--wait','--wait-timeout','90','app']);
 const rebuilt=inspect();assert.notEqual(rebuilt.Id,original.Id);assert.equal(rebuilt.State.Health.Status,'healthy');assert.equal(rebuilt.Mounts.find(x=>x.Destination==='/data').Name,report.volume);report.containerAfter=rebuilt.Id;
 const after=database();assert.equal(after.integrity,'ok');assert.deepEqual(after.foreignKeys,[]);assert.equal(after.patients,baseline.patients+1);assert.deepEqual(after.appointmentRows,baseline.appointmentRows);assert.equal(after.patientRows.find(x=>x.患者ID===patientId)?.姓名,marker);mark('Forced container recreation preserves new patient and all prior appointment states',{patients:after.patients,appointments:after.appointments});
 const relogin=await call('/api/auth/login',{body:{login:'reception.web',password:'Reception@12345',audience:'staff',portal:'reception'}});assert.equal(relogin.status,200);
 const rows=await call('/api/uc/UC04?q='+encodeURIComponent(marker),{portal:'reception',cookie:relogin.cookie});assert.equal(rows.status,200);assert.ok(rows.data.rows.some(x=>x.患者ID===patientId));assert.equal((await call('/api/auth/logout',{portal:'reception',cookie:relogin.cookie,body:{}})).status,200);mark('After recreation, login and original patient API find persistent record');
 docker(['compose','exec','-T','app','node','--input-type=module','-e',`import {DatabaseSync,backup} from 'node:sqlite';const d=new DatabaseSync('/data/adc.sqlite',{readOnly:true});await backup(d,'/data/docker-verified-backup.sqlite');d.close();const c=new DatabaseSync('/data/docker-verified-backup.sqlite',{readOnly:true});if(c.prepare('PRAGMA integrity_check').get().integrity_check!=='ok')process.exit(1);c.close();console.log('backup integrity ok');`]);
 docker(['compose','cp','app:/data/docker-verified-backup.sqlite',resolve(root,'data/backups/docker-verified-20261101.sqlite')]);mark('Live container SQLite backup exported; integrity ok');
 report.pass=true;save();console.log('Docker verification PASS');
}catch(e){report.error=e.message;save();console.error(e);process.exitCode=1;}
