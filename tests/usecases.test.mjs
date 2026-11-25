import test from 'node:test';
import assert from 'node:assert/strict';
import {Store,seed,definitions,now,day} from '../server/db.mjs';
import {Service} from '../server/service.mjs';
import {login} from '../server/auth.mjs';

test('remaining use-case paths preserve specified actors and data',()=>{
 const s=new Store(':memory:');seed(s);const svc=new Service(s),users={};let request=0;
 const evidence=[];
 for(const name of ['headquarters','reception','finance','manager','doctor','patient1','patient2'])users[name]=s.tx(()=>login(s,{login:name,password:'Demo@12345',audience:name.startsWith('patient')?'patient':'staff'})).user;
 const command=(uc,p,role='headquarters')=>s.tx(()=>{const result=svc.execute(users[role],uc,p,'unit-'+(++request));evidence.push(uc);return result;});
 const future=n=>{const x=new Date();x.setDate(x.getDate()+n);return now(x).slice(0,10);};
 try{
  const clinic=command('UC01',{操作:'新增',地址:'测试新门店',主管姓名:'主管',电话:'02088888888',邮箱:'new@example.test',面积:'120.00'}).诊所ID;
  command('UC01',{操作:'修改',诊所ID:clinic,地址:'测试地址更正',主管姓名:'主管',电话:'02088888888',邮箱:'new@example.test',面积:'125.00'});
  command('UC01',{操作:'停用',诊所ID:clinic});assert.ok(svc.stopped('诊所',clinic));
  const a=command('UC02',{操作:'开通',登录名:'new.employee',密码:'Course@12345',角色ID列表:'2',工号:'R009',姓名:'新增接待',出生日期:'1995-01-01',家庭住址:'虚构地址',电话:'13800000009',邮箱:'new@example.test'}).账号ID;
  const emp=s.get('账号',a).员工ID;command('UC02',{操作:'修改角色',员工ID:emp,登录名:'new.employee',角色ID列表:'2,5'});command('UC02',{操作:'停用',员工ID:emp,登录名:'new.employee'});
  command('UC02',{操作:'维护岗位范围',角色ID:2,授权诊所ID列表:'1,2',决策确认依据:'总部确认岗位范围'});
  const item=command('UC03',{操作:'新增项目',名称:'测试项目',标准单位:'次',单位价格:'12.34',生效开始:'2020-01-01T00:00:00'}).治疗项目ID;
  assert.throws(()=>command('UC03',{操作:'发布价格',治疗项目ID:item,单位价格:'30',生效开始:'2021-01-01T00:00:00'}),/重叠/);
  command('UC03',{操作:'结束原价格',有效价格ID:s.one('SELECT 有效价格ID FROM 有效价格 WHERE 治疗项目ID=?',item).有效价格ID,生效结束:future(30)+'T00:00:00'});
  command('UC03',{操作:'发布价格',治疗项目ID:item,单位价格:'15.00',生效开始:future(30)+'T00:00:00'});
  const pid=command('UC04',{姓名:'测试患者甲',出生日期:'1998-01-01',账单地址:'虚构地址',电话:'13800000008',紧急联系人姓名:'家属甲',紧急联系电话:'13900000008'},'reception').患者ID;
  command('UC05',{患者ID:pid,电话:'13800000008',账单地址:'新地址',过敏症名称:'测试过敏',确认说明:'自述',核验依据:'核对'},'reception');assert.equal(s.one('SELECT COUNT(*) n FROM 患者过敏 WHERE 患者ID=?',pid).n,1);
  const dt=future(20);command('UC33',{诊所ID:1,星期:new Date(dt+'T12:00:00+08:00').getUTCDay(),营业开始:'08:00',营业结束:'19:00',有效开始:dt,最终确认:true},'manager');
  const shift=command('UC06',{医生ID:1,诊所ID:1,开始时间:dt+'T09:00',结束时间:dt+'T17:00'},'manager').班次ID;
  command('UC34',{诊所ID:2,例外日期:dt,营业开始:'10:00',营业结束:'16:00',最终确认:true},'manager');
  const booking={患者ID:pid,班次ID:shift,预约时间:dt+'T10:00',预计结束时间:dt+'T10:30',治疗意向:'检查'};
  const aid=command('UC07',booking,'reception').预约ID;
  command('UC08',{...booking,预约ID:aid,预约时间:dt+'T11:00',预计结束时间:dt+'T11:30',原因:'患者提出'},'reception');
  command('UC09',{预约ID:aid,原因:'患者取消'},'reception');
  const sh=s.one('SELECT * FROM 班次 WHERE 诊所ID=1 AND 开始时间 LIKE ?',future(-1)+'%');
  const walk=command('UC39',{操作:'加号',患者ID:pid,班次ID:sh.班次ID,预约时间:future(-1)+'T14:00',预计结束时间:future(-1)+'T14:30',治疗意向:'现场咨询',医生已确认:true,影响说明:'测试安排'},'manager').预约ID;
  command('UC11',{预约ID:walk,说明:'核对未到店'},'reception');
  const stats=command('UC19',{诊所ID:1,开始日期:future(-2),结束日期:future(25)});assert.equal(stats.未到诊,1);
  assert.ok(command('UC20',{查询日期:day(),技能:'口腔'},'reception').length);
  assert.ok(Array.isArray(command('UC21',{开始日期:day(),结束日期:day(),用途:'课程验收',操作:'导出'})));
  command('UC28',{操作:'维护成本',材料ID:1,单位成本:'30.0000',成本有效开始:day()},'finance');assert.equal(s.get('材料',1).单位成本,30);
  assert.throws(()=>command('UC28',{操作:'发布收费',单位成本:'10'},'finance'),/价格维护授权/);
  const spare=s.insert('患者',{姓名:'旧演示档案',出生日期:'1991-01-01',账单地址:'旧地址',电话:'13800000999',邮箱:null,紧急联系人姓名:'家属',紧急联系电话:'13900000999'});
  const pa=s.one("SELECT 账号ID FROM 账号 WHERE 登录名='patient2'").账号ID;command('UC30',{账号ID:pa,患者ID:spare,核验依据:'本人证据核对'},'reception');assert.equal(s.get('账号',pa).患者ID,spare);
  command('UC31',{员工ID:1,资格名称:'新资格演示',专业类别:'口腔',证书编号:'TEST-CERT',取得日期:day(),到期日期:future(365)});
  command('UC37',{预约额度:3,改约取消期限:30,通知重试限制:2,生效开始:future(30),决策确认依据:'Andrew确认测试规则'});
  const guard=command('UC38',{...booking,预约时间:dt+'T12:00',预计结束时间:dt+'T12:30',代理人姓名:'监护人甲',关系说明:'父母',有效开始:day(),有效结束:future(40),可代理范围:'预约',核验依据:'关系材料'},'reception');assert.ok(guard.监护授权ID);
  command('UC35',{诊所ID:1,例外日期:dt,休息:true,最终确认:true,受影响处理:[{预约ID:guard.预约ID,操作:'取消',原因:'临时停诊'}]},'manager');assert.equal(s.get('预约',guard.预约ID).当前状态,'已取消');
  const pat=s.one("SELECT 账号ID FROM 账号 WHERE 登录名='patient1'").账号ID;command('UC44',{账号ID:pat,新密码:'Changed@12345',核验依据:'本人恢复核验'},'reception');
  const r=command('UC45',{故障开始:future(-1)+'T10:00',故障结束:future(-1)+'T12:00',实际发生时间:future(-1)+'T11:00',凭据说明:'OFFLINE-1',核对差异:'金额未核实'},'reception');assert.equal(r.状态,'待核对');
  assert.throws(()=>command('UC38',{...booking,预约时间:dt+'T13:00',预计结束时间:dt+'T13:30',代理人姓名:'某人',关系说明:'不明',有效开始:'2020-01-01',有效结束:'2020-12-31',可代理范围:'预约',核验依据:'过期'},'reception'),/到期/);
  for(const uc of definitions){const actor=uc.执行者,role=actor==='总部管理人员'?'headquarters':actor==='接待人员'?'reception':actor==='财务人员'?'finance':actor==='诊所主管'?'manager':actor==='医生'?'doctor':actor==='患者'?'patient1':'reception';assert.ok(Array.isArray(svc.list(users[role],uc.用例编号)));}
 }finally{s.close();}
});

test('equal allocation keeps remainder and supersedes all previous participants',()=>{
 const s=new Store(':memory:');seed(s);const svc=new Service(s),hq=login(s,{login:'headquarters',password:'Demo@12345',audience:'staff'}).user,finance=login(s,{login:'finance',password:'Demo@12345',audience:'staff'}).user;let n=0;
 const c=(u,p,who=hq)=>s.tx(()=>svc.execute(who,u,p,'allocation-'+(++n)));
 try{
  s.insert('医生',{员工ID:3});const month=day().slice(0,7),quarter=month.slice(0,4)+'-Q'+Math.ceil(+month.slice(5)/3);
  c('UC18',{季度:quarter,操作:'建立草稿'});c('UC17',{诊所ID:1,月份:month,类别:'测试',金额:'100.00',凭据来源:'ROUND-1'},finance);
  const first=c('UC29',{诊所ID:1,月份:month,医生ID列表:'1,2,3',核验依据:'名单核对'},finance);assert.equal(first.舍入差额,'0.01');assert.equal(first.核对合计,'100.00');
  const revised=c('UC29',{诊所ID:1,月份:month,医生ID列表:'1,2',核验依据:'修正参与名单'},finance);assert.equal(revised.核对合计,'100.00');assert.equal(s.one("SELECT COUNT(*) n FROM 费用分摊 WHERE 当前状态='已确认'").n,2);assert.equal(s.one("SELECT COUNT(*) n FROM 费用分摊 WHERE 当前状态='已替代'").n,3);
 }finally{s.close();}
});
