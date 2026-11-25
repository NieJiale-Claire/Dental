import {mkdtempSync,rmSync,mkdirSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {performance} from 'node:perf_hooks';
import {createApplication} from '../server/main.mjs';
import {ROOT} from '../server/db.mjs';
const dir=mkdtempSync(join(tmpdir(),'adc-benchmark-')),app=createApplication({databasePath:join(dir,'benchmark.sqlite')});
const s=app.store;
try{
 s.tx(()=>{
  s.run('DELETE FROM 通知');s.run('DELETE FROM 预约');s.run('DELETE FROM 班次');
  const shift=s.db.prepare("INSERT INTO 班次(诊所ID,医生ID,开始时间,结束时间,当前状态) VALUES (?,?,?,?,'已发布')");
  const appointment=s.db.prepare("INSERT INTO 预约(患者ID,班次ID,运营策略ID,预约时间,预计结束时间,治疗意向,特殊需求,取消或未到诊说明,已就诊,当前状态,请求标识) VALUES (?,?,1,?,?,'虚构基准测试',NULL,NULL,0,'已预约',?)");
  let count=0;
  for(let d=0;count<100000;d++){
   const dt=new Date(Date.UTC(2020,0,1+d)).toISOString().slice(0,10);
   for(let doc=1;doc<=2&&count<100000;doc++){
    const clinic=(d*2+doc-1)%15+1,id=Number(shift.run(clinic,doc,dt+'T09:00:00',dt+'T17:00:00').lastInsertRowid);
    for(let slot=0;slot<16&&count<100000;slot++){
     const hour=9+Math.floor(slot/2),minute=slot%2?'30':'00',endHour=9+Math.floor((slot+1)/2),endMinute=(slot+1)%2?'30':'00';
     appointment.run((slot+doc)%3+1,id,dt+'T'+String(hour).padStart(2,'0')+':'+minute+':00',dt+'T'+String(endHour).padStart(2,'0')+':'+endMinute+':00','benchmark-'+count++);
    }
   }
  }
 });
 await new Promise(r=>app.server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+app.server.address().port;
 const log=async name=>{const r=await fetch(base+'/api/auth/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({login:name,password:'Demo@12345',audience:name==='patient1'?'patient':'staff'})});return (await r.json()).token;};
 const patient=await log('patient1'),reception=await log('reception');
 const request=async(path,token,p)=>{const start=performance.now(),r=await fetch(base+path,{method:p?'POST':'GET',headers:{authorization:'Bearer '+token,'content-type':'application/json'},body:p?JSON.stringify(p):undefined});const data=await r.json();if(!r.ok)throw new Error(JSON.stringify(data));return performance.now()-start;};
 const readTimes=await Promise.all(Array.from({length:50},(_,i)=>request('/api/uc/UC27?page='+(i+1),patient)));
 const writes=[];
 for(let i=0;i<50;i++){
  const dt=new Date(Date.UTC(2030,0,1+i)).toISOString().slice(0,10);
  const pid=s.insert('患者',{姓名:'基准患者'+i,出生日期:'1995-01-01',账单地址:'虚构',电话:'1380001'+String(i).padStart(4,'0'),邮箱:null,紧急联系人姓名:'家属',紧急联系电话:'1390001'+String(i).padStart(4,'0')});
  const sh=s.insert('班次',{诊所ID:1,医生ID:1,开始时间:dt+'T09:00:00',结束时间:dt+'T17:00:00',当前状态:'已发布'});
  writes.push({患者ID:pid,班次ID:sh,预约时间:dt+'T10:00:00',预计结束时间:dt+'T10:30:00',治疗意向:'基准测试',request_id:'load-submit-'+i});
 }
 const writeTimes=await Promise.all(writes.map(p=>request('/api/uc/UC07',reception,p)));
 const summary=values=>{const sorted=[...values].sort((a,b)=>a-b);return {samples:values.length,p50_ms:+sorted[Math.ceil(values.length*.5)-1].toFixed(2),p95_ms:+sorted[Math.ceil(values.length*.95)-1].toFixed(2),max_ms:+sorted.at(-1).toFixed(2)};};
 const result={date:'2026-10-31',runtime:process.version,fixture:{clinics:15,appointments:100000,concurrentRequests:50},read:{operation:'UC27 本人预约分页查询',...summary(readTimes)},write:{operation:'UC07 接待建立不同患者预约',...summary(writeTimes)},limits:'本机同进程HTTP测试；不是云服务器或微信真机的网络性能。仅代表这两个场景。'};
 result.read.targetPass=result.read.p95_ms<2000;result.write.targetPass=result.write.p95_ms<3000;
 mkdirSync(resolve(ROOT,'artifacts'),{recursive:true});writeFileSync(resolve(ROOT,'artifacts/benchmark.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result,null,2));
}finally{await app.close();if(!dir.startsWith(join(tmpdir(),'adc-benchmark-')))throw new Error('临时目录校验失败');rmSync(dir,{recursive:true,force:true});}
