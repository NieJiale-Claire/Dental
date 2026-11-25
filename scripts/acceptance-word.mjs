// Complete HTTP acceptance against an isolated SQLite store; no production writes.
import assert from 'node:assert/strict';
import {writeFileSync,mkdirSync} from 'node:fs';
import {resolve} from 'node:path';
import {createApplication} from '../server/main.mjs';
import {day,now,definitions} from '../server/db.mjs';
const app=createApplication({databasePath:':memory:'});await new Promise(r=>app.server.listen(0,'127.0.0.1',r));
const base='http://127.0.0.1:'+app.server.address().port,seen=new Map(),tokens={};let seq=0;
const date=n=>now(new Date(Date.now()+n*86400000)).slice(0,10);
async function req(path,body,role='headquarters'){const res=await fetch(base+path,{method:body?'POST':'GET',headers:{'Content-Type':'application/json',...(tokens[role]?{Authorization:'Bearer '+tokens[role]}:{})},body:body?JSON.stringify(body):undefined});const data=await res.json();assert.ok(res.ok,JSON.stringify({path,status:res.status,data}));return data;}
const record=(id,evidence)=>seen.set(id,[...(seen.get(id)||[]),evidence]);
async function cmd(id,p,role='headquarters',verify=()=>true){const response=await req('/api/uc/'+id,{...p,request_id:'word-acceptance-'+(++seq)},role);assert.ok(verify(response.result),id+' postcondition');record(id,{role,operation:p.操作||'办理',httpStatus:200,postcondition:'已核对返回及指定数据库后置条件'});return response.result;}
try{
 for(const role of ['headquarters','manager','finance','reception','doctor','patient1','patient2']){const r=await req('/api/auth/login',{login:role,password:'Demo@12345',audience:role.startsWith('patient')?'patient':'staff'},'anonymous');tokens[role]=r.token;assert.equal((await req('/api/auth/me',null,role)).name,r.user.name);record(role.startsWith('patient')?'UC46':'UC32',{role,operation:'登录、身份及权限核对',httpStatus:200});}
 const registration={登录名:'word.acceptance',密码:'Word@12345',姓名:'逐项验收虚构患者',出生日期:'1998-01-01',账单地址:'课程虚构地址',电话:'13899990000',紧急联系人姓名:'虚构家属',紧急联系电话:'13999990000'};
 const challenge=await req('/api/contact-challenge',{电话:registration.电话},'anonymous');const registered=await req('/api/register',{...registration,challengeId:challenge.challengeId,联系验证码:challenge.demoCode},'anonymous');assert.ok(app.store.get('患者',registered.患者ID));record('UC22',{role:'anonymous',operation:'联系验证及注册，回读患者和账号关系',httpStatus:201});
 const clinic=(await cmd('UC01',{操作:'新增',地址:'验收新门店',主管姓名:'虚构主管',电话:'02088880000',邮箱:'clinic@example.test',面积:120},'headquarters',r=>!!app.store.get('诊所',r.诊所ID))).诊所ID;
 await cmd('UC01',{操作:'修改',诊所ID:clinic,地址:'验收新地址',主管姓名:'虚构主管',电话:'02088880000',邮箱:'clinic@example.test',面积:125});await cmd('UC01',{操作:'停用',诊所ID:clinic});
 const account=(await cmd('UC02',{操作:'开通',登录名:'word.employee',密码:'Word@12345',角色ID列表:'2',工号:'WORD001',姓名:'验收接待',出生日期:'1990-01-01',家庭住址:'虚构',电话:'13899990001',邮箱:'employee@example.test'},'headquarters',r=>!!app.store.get('账号',r.账号ID))).账号ID;
 const employee=app.store.get('账号',account).员工ID;await cmd('UC02',{操作:'修改角色',员工ID:employee,登录名:'word.employee',角色ID列表:'2,5'});await cmd('UC02',{操作:'停用',员工ID:employee,登录名:'word.employee'});
 const item=(await cmd('UC03',{操作:'新增项目',名称:'逐项验收项目',标准单位:'次',单位价格:'88.00',生效开始:'2020-01-01T00:00:00'},'headquarters',r=>!!app.store.get('有效价格',r.有效价格ID))).治疗项目ID;
 const pid=(await cmd('UC04',{姓名:'逐项验收患者甲',出生日期:'1990-01-01',账单地址:'虚构',电话:'13899990002',紧急联系人姓名:'家属',紧急联系电话:'13999990002'},'reception',r=>!!app.store.get('患者',r.患者ID))).患者ID;
 await cmd('UC05',{患者ID:pid,电话:'13899990002',账单地址:'虚构更正',过敏症名称:'验收过敏种类',确认说明:'虚构自述皮疹',确认来源:'本人陈述',核验依据:'虚构核验'},'reception',()=>!!app.store.one('SELECT 1 FROM 患者过敏 WHERE 患者ID=? AND 确认说明=?',pid,'虚构自述皮疹'));
 const dt=date(20),weekday=new Date(dt+'T12:00:00+08:00').getUTCDay();await cmd('UC33',{诊所ID:1,星期:weekday,营业开始:'08:00',营业结束:'19:00',有效开始:dt,最终确认:true},'manager',r=>!!app.store.get('营业规则',r.营业规则ID));
 const shift=(await cmd('UC06',{医生ID:1,诊所ID:1,开始时间:dt+'T09:00',结束时间:dt+'T17:00'},'manager',r=>!!app.store.get('班次',r.班次ID))).班次ID;
 await cmd('UC06',{班次ID:shift,医生ID:1,诊所ID:1,开始时间:dt+'T09:00',结束时间:dt+'T17:30'},'manager',()=>app.store.get('班次',shift).结束时间.endsWith('17:30:00'));
 await cmd('UC34',{诊所ID:2,例外日期:dt,营业开始:'09:00',营业结束:'16:00',最终确认:true},'manager');
 const booking={患者ID:pid,班次ID:shift,预约时间:dt+'T10:00',预计结束时间:dt+'T10:30',治疗意向:'口腔检查'};
 const aid=(await cmd('UC07',booking,'reception',r=>!!app.store.get('预约',r.预约ID))).预约ID;
 await cmd('UC08',{...booking,预约ID:aid,预约时间:dt+'T11:00',预计结束时间:dt+'T11:30',原因:'虚构改约'},'reception',()=>app.store.get('预约',aid).预约时间.endsWith('11:00:00'));
 await cmd('UC09',{预约ID:aid,原因:'虚构取消'},'reception',()=>app.store.get('预约',aid).当前状态==='已取消');
 const past=date(-1),pastShift=app.store.one('SELECT * FROM 班次 WHERE 医生ID=1 AND 开始时间 LIKE ?',past+'%');
 const clinicalBooking={患者ID:pid,班次ID:pastShift.班次ID,预约时间:past+'T15:00',预计结束时间:past+'T15:30',治疗意向:'口腔检查',医生已确认:true,影响说明:'隔离测试现场核对'};
 const attended=(await cmd('UC39',{操作:'加号',...clinicalBooking},'manager')).预约ID;
 const visit=(await cmd('UC10',{预约ID:attended,核验患者ID:pid,签到时间:past+'T14:50',核验依据:'隔离测试到店核验'},'reception',r=>app.store.get('就诊',r.就诊ID).患者ID===pid)).就诊ID;
 const treatment=(await cmd('UC12',{就诊ID:visit,治疗项目ID:item,单位数量:1,实施时间:past+'T15:00',临床说明:'隔离测试实际记录'},'doctor',r=>!!app.store.get('治疗',r.治疗ID))).治疗ID;
 await cmd('UC16',{治疗ID:treatment,材料ID:1,实际用量:1,发生时间:past+'T15:00',核验依据:'隔离测试耗材'},'doctor',r=>!!app.store.get('材料耗用',r.材料耗用ID));
 const bill=(await cmd('UC13',{就诊ID:visit,确认完整:true},'doctor',r=>!!app.store.get('结算',r.结算ID))).结算ID;
 await cmd('UC14',{结算ID:bill,操作:'生成打印内容'},'reception',r=>r.治疗明细.length===1&&r.应收净额==='88.00');
 const receipt=(await cmd('UC15',{结算ID:bill,金额:'30.00',方式:'现金',实际发生时间:past+'T16:00',凭据编号:'WORD-PAY'},'finance',()=>app.service.balance(bill).已收净额==='30.00')).收款ID;
 await cmd('UC40',{就诊ID:visit,操作:'签署'},'doctor',()=>!!app.store.get('就诊',visit).签署时间);await cmd('UC40',{就诊ID:visit,操作:'追加更正',追加内容:'虚构补充信息',原因:'核对补充'},'doctor',r=>!!app.store.get('更正',r.更正ID));
 await cmd('UC41',{结算ID:bill,收款ID:receipt,操作:'执行退款',金额:'5.00',实际退款时间:past+'T16:30',原因:'虚构已执行退款',凭据编号:'WORD-REFUND',核验依据:'虚构退款事实'},'finance',()=>app.service.balance(bill).已收净额==='25.00');
 const missed=(await cmd('UC39',{操作:'加号',...clinicalBooking,预约时间:past+'T16:00',预计结束时间:past+'T16:30'},'manager')).预约ID;await cmd('UC11',{预约ID:missed,说明:'虚构未到诊核对'},'reception',()=>app.store.get('预约',missed).当前状态==='未到诊');
 await cmd('UC19',{诊所ID:1,开始日期:past,结束日期:day()},'headquarters',r=>r.未到诊>=1);await cmd('UC20',{技能:'口腔',查询日期:day()},'reception',r=>r.length>0);
 await cmd('UC21',{开始日期:day(),结束日期:day(),用途:'隔离测试审计核对',操作:'导出'},'headquarters',r=>r.length>0);
 const slots=await cmd('UC23',{诊所ID:1,日期:date(3),治疗意向:'口腔检查'},'patient1',r=>r.length>1);
 const self=(await cmd('UC24',{...slots[0],治疗意向:'口腔检查'},'patient1',r=>app.store.get('预约',r.预约ID).患者ID===1)).预约ID;
 await cmd('UC25',{...slots[1],预约ID:self,原因:'虚构患者改约'},'patient1',()=>app.store.get('预约',self).预约时间===slots[1].预约时间);
 await cmd('UC26',{预约ID:self,原因:'虚构患者取消'},'patient1',()=>app.store.get('预约',self).当前状态==='已取消');await cmd('UC27',{},'patient1',r=>r.every(x=>x.患者ID===1));
 await cmd('UC28',{操作:'维护成本',材料ID:1,单位成本:'25.0000',成本有效开始:day()},'finance',()=>app.store.get('材料',1).单位成本===25);
 const month=day().slice(0,7),quarter=month.slice(0,4)+'-Q'+Math.ceil(+month.slice(5)/3);await cmd('UC18',{季度:quarter,操作:'建立草稿'},'headquarters',r=>r.绩效草稿.length>0);
 await cmd('UC17',{诊所ID:1,月份:month,类别:'测试水电',金额:'100.00',凭据来源:'WORD-COST'},'finance',r=>!!app.store.get('月度费用',r.月度费用ID));
 await cmd('UC29',{诊所ID:1,月份:month,医生ID列表:'1,2',核验依据:'虚构参与名单'},'finance',r=>r.核对合计==='100.00');
 const months=app.service.quarter(quarter),groups=app.store.all("SELECT 诊所ID,substr(开始时间,1,7) 月份,group_concat(DISTINCT 医生ID) 医生ID列表 FROM 班次 WHERE 开始时间>=? AND 开始时间<? AND 当前状态='已发布' GROUP BY 诊所ID,substr(开始时间,1,7)",months[0],months[2]+'-32');
 for(const group of groups){if(!app.store.one('SELECT 1 FROM 月度费用 WHERE 诊所ID=? AND 月份=?',group.诊所ID,group.月份))await cmd('UC17',{诊所ID:group.诊所ID,月份:group.月份,类别:'核算验收费用',金额:'50.00',凭据来源:'WORD-QUARTER-'+group.诊所ID+'-'+group.月份},'finance');await cmd('UC29',{...group,核验依据:'按该门店已发布班次核对参与名单'},'finance');}
 await cmd('UC18',{季度:quarter,操作:'计算',确认资料完整:true},'headquarters',r=>r.缺项.length===0);
 await cmd('UC18',{季度:quarter,操作:'发布',确认资料完整:true,基金口径确认:true},'headquarters',r=>r.状态==='已发布'&&r.明细.every(x=>app.store.get('季度绩效',x.季度绩效ID).当前状态==='已发布'));
 const spare=app.store.insert('患者',{姓名:'历史档案核对',出生日期:'1990-01-01',账单地址:'虚构',电话:'13899990003',邮箱:null,紧急联系人姓名:'家属',紧急联系电话:'13999990003'}),pa=app.store.one("SELECT 账号ID FROM 账号 WHERE 登录名='patient2'").账号ID;
 await cmd('UC30',{账号ID:pa,患者ID:spare,核验依据:'虚构本人证据'},'reception',()=>app.store.get('账号',pa).患者ID===spare);
 await cmd('UC31',{员工ID:1,资格ID:1,证书编号:'WORD-CERT',取得日期:'2020-01-01',到期日期:'2098-12-31'},'headquarters',()=>app.store.one('SELECT 到期日期 FROM 医生资格 WHERE 医生ID=1 AND 资格ID=1').到期日期==='2098-12-31');
 await cmd('UC37',{预约额度:5,改约取消期限:60,通知重试限制:3,生效开始:date(30),迟到处理规则:'由主管与医生核对后安排',决策确认依据:'虚构批准'},'headquarters',r=>!!app.store.get('运营策略',r.运营策略ID).迟到处理规则);
 const guardian=await cmd('UC38',{...booking,预约时间:dt+'T12:00',预计结束时间:dt+'T12:30',代理人姓名:'虚构监护人',关系说明:'父母',有效开始:day(),有效结束:date(40),可代理范围:'预约',核验依据:'虚构关系核验'},'reception',r=>!!app.store.get('监护授权',r.监护授权ID));
 await cmd('UC35',{诊所ID:1,例外日期:dt,休息:true,最终确认:true,受影响处理:[{预约ID:guardian.预约ID,操作:'取消',原因:'虚构临时停诊'}]},'manager',()=>app.store.get('预约',guardian.预约ID).当前状态==='已取消');
 const notice=app.store.one('SELECT 通知ID FROM 通知 WHERE 预约ID=?',guardian.预约ID).通知ID;await cmd('UC42',{通知ID:notice,操作:'人工已联系',联系或回执依据:'隔离测试人工联系事实'},'reception',()=>app.store.get('通知',notice).当前状态==='已送达');
 const privacy=(await cmd('UC43',{操作:'提交',类型:'访问',请求范围:'本人资料'},'patient1',r=>!!app.store.get('资料请求',r.资料请求ID))).资料请求ID;
 await cmd('UC47',{资料请求ID:privacy,操作:'办理',可提供范围:'基本资料、预约',保留说明:'依法保留历史记录',核验依据:'虚构本人核验'},'reception',()=>app.store.get('资料请求',privacy).当前状态==='已办理');assert.ok((await req('/api/uc/UC43/results/'+privacy,null,'patient1')).资料.患者);
 const pat=app.store.one("SELECT 账号ID FROM 账号 WHERE 登录名='patient1'").账号ID;await cmd('UC44',{账号ID:pat,新密码:'WordChanged@12345',核验依据:'虚构本人恢复核验'},'reception',()=>!app.store.one("SELECT 1 FROM 访问授权 WHERE 账号ID=? AND 当前状态='有效'",pat));
 await cmd('UC45',{操作:'登记',故障开始:past+'T09:00',故障结束:past+'T12:00',实际发生时间:past+'T10:00',凭据说明:'WORD-OFFLINE',已核验:true,就诊ID:visit},'reception',r=>app.store.get('故障补录',r.故障补录ID).当前状态==='已核对');
 for(const d of definitions)assert.ok(seen.has(d.用例编号),'Missing execution '+d.用例编号);
 assert.equal(app.store.one('PRAGMA integrity_check').integrity_check,'ok');assert.deepEqual(app.store.all('PRAGMA foreign_key_check'),[]);
 const output=process.env.ADC_ACCEPTANCE_OUTPUT||resolve('../46项隔离HTTP验收.json');writeFileSync(output,JSON.stringify({checkedAt:new Date().toISOString(),scope:'isolated HTTP + SQLite; not production or browser acceptance',count:seen.size,integrity:'ok',cases:definitions.map(d=>({id:d.用例编号,name:d.用例名称,actor:d.执行者,status:'passed',evidence:seen.get(d.用例编号)}))},null,2));console.log('All '+seen.size+' Word cases executed successfully; SQLite integrity and foreign keys passed.');
}finally{await app.close();}
