import test from 'node:test';
import assert from 'node:assert/strict';
import {createApplication} from '../server/main.mjs';
import {now,day} from '../server/db.mjs';
import {defaultValue} from '../web/form-policy.mjs';
import {DatabaseSync} from 'node:sqlite';
import {Store} from '../server/db.mjs';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const future=n=>now(new Date(Date.now()+n*86400000)).slice(0,10);
async function fixture(run){const app=createApplication({databasePath:':memory:'});await new Promise(r=>app.server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+app.server.address().port,tokens={};let seq=0;
 const request=async(path,body,role='reception')=>{const r=await fetch(base+path,{method:body?'POST':'GET',headers:{'Content-Type':'application/json',...(tokens[role]?{Authorization:'Bearer '+tokens[role]}:{})},body:body?JSON.stringify(body):undefined});return {status:r.status,data:await r.json()};};
 const command=(uc,p,role='reception',key)=>request('/api/uc/'+uc,{...p,request_id:key||'repair-test-'+(++seq)},role);
 const ok=async promise=>{const r=await promise;assert.equal(r.status,200,JSON.stringify(r.data));return r.data.result;};
 try{for(const role of ['reception','manager','headquarters','finance','doctor','doctor2','patient1','patient2']){const r=await request('/api/auth/login',{login:role,password:'Demo@12345',audience:role.startsWith('patient')?'patient':'staff'},'anonymous');assert.equal(r.status,200);tokens[role]=r.data.token;}await run({app,request,command,ok,tokens});}finally{await app.close();}}

test('Word UC05 allergy confirmations remain patient-specific with correction history',()=>fixture(async({app,command,ok})=>{
 for(const [id,note]of [[1,'皮疹'],[2,'呼吸困难']]){const p=app.store.get('患者',id);await ok(command('UC05',{患者ID:id,电话:p.电话,账单地址:p.账单地址,过敏症名称:'同名测试过敏',确认说明:note,确认来源:'本人病历'+id,核验依据:'虚构核验'}));}
 const rows=app.store.all('SELECT x.* FROM 患者过敏 x JOIN 过敏症 a ON a.过敏症ID=x.过敏症ID WHERE a.名称=? ORDER BY x.患者ID','同名测试过敏');assert.deepEqual(rows.map(x=>x.确认说明),['皮疹','呼吸困难']);assert.deepEqual(rows.map(x=>x.确认来源),['本人病历1','本人病历2']);
 const p=app.store.get('患者',1);await ok(command('UC05',{患者ID:1,电话:p.电话,账单地址:p.账单地址,过敏症名称:'同名测试过敏',确认说明:'复核为迟发皮疹',确认来源:'复核病历',核验依据:'更正依据'}));assert.ok(app.store.one("SELECT 1 FROM 审计轨迹 WHERE 操作类型='UC05 原过敏确认'"));assert.equal(app.service.patientExport(2).过敏症.find(x=>x.名称==='同名测试过敏').确认说明,'呼吸困难');
}));

test('Word UC23 works publicly, respects mapped intent, unknown intent and doctor choice',()=>fixture(async({request,command,ok})=>{
 const dt=future(3),path='/api/public/availability?'+new URLSearchParams({诊所ID:1,日期:dt,治疗意向:'口腔检查'});const publicResult=await request(path,null,'anonymous');assert.equal(publicResult.status,200);assert.ok(publicResult.data.result.length);assert.ok(!JSON.stringify(publicResult.data).includes('患者ID'));
 assert.deepEqual(await ok(command('UC23',{诊所ID:1,日期:dt,治疗意向:'不存在的专科'},'patient1')),[]);
 assert.deepEqual(await ok(command('UC23',{诊所ID:1,日期:dt,医生ID:2,治疗意向:'口腔检查'},'patient1')),[]);
 assert.equal((await command('UC24',{...publicResult.data.result[0],治疗意向:'不存在的专科'},'patient1')).status,400);
 assert.equal((await request('/api/catalog',null,'anonymous')).status,401);
}));

test('Word UC31 changes an existing certificate and personnel data rather than ignoring the input',()=>fixture(async({app,command,ok})=>{
 await ok(command('UC31',{员工ID:1,资格ID:1,姓名:'资格修订测试医生',证书编号:'REVISED',取得日期:'2020-01-01',到期日期:'2098-12-31'},'headquarters'));
 assert.equal(app.store.one('SELECT 到期日期 FROM 医生资格 WHERE 医生ID=1 AND 资格ID=1').到期日期,'2098-12-31');assert.equal(app.store.get('员工',1).姓名,'资格修订测试医生');assert.ok(app.store.one("SELECT 1 FROM 审计轨迹 WHERE 操作类型='UC31 原资格关系'"));
 await ok(command('UC31',{员工ID:1,电话:'13999999999'},'headquarters'));assert.equal(app.store.get('员工',1).电话,'13999999999');
}));

test('Word UC28 requires headquarters approval and uses the same price-period constraints as UC03',()=>fixture(async({app,command,ok,tokens})=>{
 const aid=app.store.one("SELECT 账号ID FROM 账号 WHERE 登录名='finance'").账号ID,at=future(3)+'T00:00:00';
 assert.equal((await command('UC28',{操作:'发布收费',治疗项目ID:1,单位价格:'100.00',生效开始:at},'finance')).status,403);
 await ok(command('UC02',{操作:'授权财务价格维护',账号ID:aid,有效开始:day(),有效结束:future(10),决策确认依据:'虚构总部批准'},'headquarters'));
 await ok(command('UC28',{操作:'结束原价格',有效价格ID:1,生效结束:at},'finance'));
 const result=await ok(command('UC28',{操作:'发布收费',治疗项目ID:1,单位价格:'100.00',生效开始:at},'finance'));assert.equal(app.store.get('有效价格',result.有效价格ID).单位价格,100);
 assert.equal((await command('UC28',{操作:'发布收费',治疗项目ID:1,单位价格:'200.00',生效开始:at},'finance')).status,409);
 assert.equal((await command('UC02',{操作:'授权财务价格维护',账号ID:aid,有效开始:day(),有效结束:future(10),决策确认依据:'自行授权'},'finance')).status,403);
}));

test('Word UC44 can recover an active employee account and revokes old sessions without changing links',()=>fixture(async({app,command,ok,request})=>{
 const a=app.store.one("SELECT * FROM 账号 WHERE 登录名='doctor'");await ok(command('UC44',{账号ID:a.账号ID,新密码:'Repaired@12345',核验依据:'虚构员工身份核验'}));
 assert.equal(app.store.get('账号',a.账号ID).员工ID,a.员工ID);assert.equal((await request('/api/auth/me',null,'doctor')).status,401);assert.equal((await request('/api/auth/login',{login:'doctor',password:'Repaired@12345',audience:'staff'},'anonymous')).status,200);
 app.store.update('账号',a.账号ID,{当前状态:'停用'});assert.equal((await command('UC44',{账号ID:a.账号ID,新密码:'Again@12345',核验依据:'不绕过停用'})).status,400);
}));

test('Reception check-in creates the selectable doctor visit; date filters and pre-signature time corrections persist',()=>fixture(async({app,command,ok,request})=>{
 const dt=future(-1),shift=app.store.one('SELECT * FROM 班次 WHERE 医生ID=1 AND 开始时间 LIKE ?',dt+'%');
 const aid=(await ok(command('UC39',{操作:'加号',患者ID:1,班次ID:shift.班次ID,预约时间:dt+'T15:00',预计结束时间:dt+'T15:30',治疗意向:'口腔检查',医生已确认:true,影响说明:'虚构验收患者'},'manager'))).预约ID;
 const checkin=dt+'T14:50:00';
 const vid=(await ok(command('UC10',{预约ID:aid,核验患者ID:1,签到时间:checkin,核验依据:'本人到店'}))).就诊ID;
 const catalog=(await request('/api/catalog',null,'doctor')).data;assert.ok(catalog.visits.some(x=>x.value===vid));assert.ok(!(await request('/api/catalog',null,'doctor2')).data.visits.some(x=>x.value===vid));
 const tid=(await ok(command('UC12',{就诊ID:vid,治疗项目ID:1,单位数量:1,实施时间:dt+'T15:00:00',临床说明:'虚构记录'},'doctor'))).治疗ID;
 
 await ok(command('UC12',{操作:'修改未签署治疗',治疗ID:tid,就诊ID:vid,治疗项目ID:1,单位数量:1,实施时间:dt+'T15:05:00',临床说明:'复核实施时间',更正原因:'录入分钟有误'},'doctor'));assert.equal(app.store.get('治疗',tid).实施时间,dt+'T15:05:00');assert.ok(app.store.one("SELECT 1 FROM 审计轨迹 WHERE 操作类型='UC12 修改前治疗'"));
 assert.ok((await request('/api/workspaces/clinical?date='+dt,null,'doctor')).data.datasets[0].rows.some(x=>x.就诊ID===vid));assert.equal((await request('/api/workspaces/clinical?date='+future(-2),null,'doctor')).data.datasets[0].rows.length,0);
 await ok(command('UC40',{就诊ID:vid,操作:'签署'},'doctor'));assert.equal((await command('UC12',{操作:'修改未签署治疗',治疗ID:tid,就诊ID:vid,治疗项目ID:1,单位数量:1,实施时间:dt+'T15:05:00',临床说明:'不能覆盖',更正原因:'测试'},'doctor')).status,400);
}));

test('Word UC37 stores late-handling and validity; specification prose is absent from public business metadata',()=>fixture(async({app,request,command,ok})=>{
 const id=(await ok(command('UC37',{预约额度:5,改约取消期限:60,通知重试限制:3,生效开始:future(2),生效结束:future(20),迟到处理规则:'迟到由主管与医生核对后重新安排',决策确认依据:'虚构批准'},'headquarters'))).运营策略ID;assert.equal(app.store.get('运营策略',id).迟到处理规则,'迟到由主管与医生核对后重新安排');assert.equal(app.store.get('运营策略',id).生效结束,future(20));
 const spec=(await request('/api/spec',null,'doctor')).data;assert.equal(spec.usecases.find(x=>x.用例编号==='UC32').用例名称,'验证工作人员身份');assert.ok(!JSON.stringify(spec).includes('涉众利益'));assert.ok(!JSON.stringify(spec).includes('基本路径'));
}));

test('Optional expiry fields do not silently become today; timestamps preserve editable seconds',()=>{
 assert.equal(defaultValue({name:'生效结束',type:'datetime-local',optional:true},undefined,'2026-11-23T20:20:20'),'');
 assert.equal(defaultValue({name:'实施时间',type:'datetime-local'},'2026-11-22T12:34:56','2026-11-23T20:20:20'),'2026-11-22T12:34:56');
});

test('Existing database migration preserves old records and leaves ambiguous global allergy notes unassigned',()=>{
 const dir=mkdtempSync(join(tmpdir(),'adc-migration-')),path=join(dir,'old.sqlite');let old=new DatabaseSync(path);
 old.exec(readFileSync(new URL('./fixtures/schema-20261030.sql',import.meta.url),'utf8'));
 old.prepare('INSERT INTO 患者(姓名,出生日期,账单地址,电话,紧急联系人姓名,紧急联系电话) VALUES (?,?,?,?,?,?)').run('迁移虚构患者','1990-01-01','虚构','13800000000','家属','13900000000');
 old.prepare('INSERT INTO 过敏症(名称,确认说明) VALUES (?,?)').run('历史过敏','未能逐人归属的旧说明');old.exec('INSERT INTO 患者过敏 VALUES (1,1)');old.close();let store;
 try{store=new Store(path);assert.equal(store.get('患者',1).姓名,'迁移虚构患者');assert.equal(store.one('SELECT 确认说明 FROM 过敏症 WHERE 过敏症ID=1').确认说明,'未能逐人归属的旧说明');assert.equal(store.one('SELECT 确认说明 FROM 患者过敏 WHERE 患者ID=1').确认说明,null);assert.ok(store.all('PRAGMA table_info(运营策略)').some(x=>x.name==='迟到处理规则'));assert.equal(store.one('PRAGMA integrity_check').integrity_check,'ok');assert.deepEqual(store.all('PRAGMA foreign_key_check'),[]);}finally{store?.close();rmSync(dir,{recursive:true,force:true});}
});
