import {definitions,requireThat,RuleError,now,day,scaled,cents,decimal,lineCents,cost4,roundDivide,sumCents} from './db.mjs';
import {allowUsecase,assertClinic,clinicAllowed,passwordPolicy} from './auth.mjs';
import {forms} from './forms.mjs';

const required=(p,k)=>{requireThat(p[k]!==undefined&&p[k]!==null&&String(p[k]).trim()!=='',`请填写${k}`);return p[k];};
const num=(p,k)=>{const n=Number(required(p,k));requireThat(Number.isFinite(n),`${k}必须为数字`);return n;};
const ids=v=>[...new Set((Array.isArray(v)?v:String(v??'').split(',')).map(Number))].filter(x=>Number.isInteger(x)&&x>0);
const timestamp=v=>{requireThat(typeof v==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(v)&&!isNaN(Date.parse(v+'+08:00')),'日期时间格式无效');date(v.slice(0,10));return v.length===16?v+':00':v;};
const date=v=>{requireThat(typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&!isNaN(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v,'日期格式无效');return v;};
const positive=(v,scale=4)=>{const n=scaled(v,scale);requireThat(n>0n,'金额或数量必须为正');return decimal(n,scale);};
const nonnegative=(v,scale=4)=>{const n=scaled(v,scale);requireThat(n>=0n,'金额或数量不能为负');return decimal(n,scale);};
const overlap=(a,b,c,d)=>a<d&&b>c;
const json=v=>{try{return typeof v==='string'?JSON.parse(v):v;}catch{throw new RuleError('请输入有效的JSON数组');}};
function redactAccount(a){const {密码摘要,凭据验证说明,...safe}=a;return safe;}

export class Service {
 constructor(store){this.s=store;}
 audit(user,uc,object,evidence=null){this.s.insert('审计轨迹',{账号ID:user.id,操作时间:now(),操作类型:uc,对象摘要:JSON.stringify(object),核验依据:evidence});}
 stopped(table,id){return !!this.s.one('SELECT 审计轨迹ID FROM 审计轨迹 WHERE 操作类型=? AND json_extract(对象摘要,\'$.id\')=? LIMIT 1',table==='诊所'?'UC01 停用':'UC03 停用',+id);}
 actor(user,uc){return allowUsecase(user,uc,definitions);}
 scope(user,clinic){if(user.patientId)return;assertClinic(user,clinic);}
 visit(user,id){const v=this.s.get('就诊',+id);if(user.patientId)requireThat(v.患者ID===user.patientId,'只能访问本人就诊',403);else {this.scope(user,v.诊所ID);if(user.roles.includes('医生'))requireThat(v.医生ID===user.employeeId,'只能处理本人接诊记录',403);}return v;}
 appointment(user,id){const a=this.s.get('预约',+id),sh=this.s.get('班次',a.班次ID);if(user.patientId)requireThat(a.患者ID===user.patientId,'只能访问本人预约',403);else this.scope(user,sh.诊所ID);return {...a,诊所ID:sh.诊所ID,医生ID:sh.医生ID};}
 bill(user,id){const b=this.s.get('结算',+id),v=this.visit(user,b.就诊ID);return {...b,...this.balance(b.结算ID),患者ID:v.患者ID,医生ID:v.医生ID,患者姓名:this.s.get('患者',v.患者ID).姓名,医生姓名:this.s.get('员工',v.医生ID).姓名};}
 balance(id){
  const b=this.s.get('结算',id);const lines=this.s.all('SELECT * FROM 治疗 WHERE 就诊ID=?',b.就诊ID);
  const gross=lines.reduce((a,r)=>a+lineCents(r.单位数量,r.执行时单价),0n);
  const reversed=sumCents(this.s.all('SELECT 金额 FROM 冲销 WHERE 结算ID=?',id));
  const paid=sumCents(this.s.all('SELECT 金额 FROM 收款 WHERE 结算ID=?',id));
  const refunded=sumCents(this.s.all('SELECT f.金额 FROM 退款 f JOIN 收款 r ON r.收款ID=f.收款ID WHERE r.结算ID=? AND f.当前状态=?',id,'已执行'));
  const net=gross-reversed,received=paid-refunded;
  return {治疗总额:decimal(gross,2),已冲销:decimal(reversed,2),应收净额:decimal(net,2),已收净额:decimal(received,2),已执行退款:decimal(refunded,2),可收余额:decimal(net>received?net-received:0n,2)};
 }
 intentSkill(intent=''){
  const text=String(intent).trim();if(!text)return '';
  if(this.s.one('SELECT 治疗项目ID FROM 治疗项目 WHERE 名称=?',text)||/^(检查|口腔检查|洗牙|洁牙|超声洗牙|超声洁牙|洗牙咨询|洁牙咨询|补牙|树脂充填|补牙咨询|根管|根管治疗|全景片检查|窝沟封闭|牙周基础治疗|牙齿美白)$/.test(text.replace(/\s+/g,'')))return '口腔';
  return text;
 }
 qualified(doctor,when,skill=''){
  const list=this.s.all('SELECT q.*,dq.证书编号,dq.取得日期,dq.到期日期 FROM 医生资格 dq JOIN 资格 q ON q.资格ID=dq.资格ID WHERE dq.医生ID=?',doctor);
  return list.filter(x=>(!x.有效开始||x.有效开始<=when)&&(!x.有效结束||x.有效结束>=when)&&(!x.取得日期||x.取得日期<=when)&&(!x.到期日期||x.到期日期>=when)&&(!skill||(x.名称+' '+x.专业类别).includes(skill)));
 }
 openAt(clinic,start,end){
  if(this.stopped('诊所',clinic))return false;
  if(start.slice(0,10)!==end.slice(0,10))return false;
  const dt=start.slice(0,10),weekday=new Date(dt+'T12:00:00+08:00').getUTCDay();
  const rs=this.s.all('SELECT * FROM 营业规则 WHERE 诊所ID=? AND 当前状态=? AND (有效开始 IS NULL OR 有效开始<=?) AND (有效结束 IS NULL OR 有效结束>=?) ORDER BY 营业规则ID DESC',clinic,'已发布',dt,dt);
  const special=rs.filter(x=>x.例外日期===dt);const weekly=rs.filter(x=>!x.例外日期&&x.星期===weekday);
  const choices=special.length?[special[0]]:weekly.filter(x=>x.有效开始===weekly[0]?.有效开始);
  return choices.some(x=>x.营业开始&&x.营业结束&&start.slice(11,16)>=x.营业开始&&end.slice(11,16)<=x.营业结束);
 }
 policy(when=day()){const p=this.s.one('SELECT * FROM 运营策略 WHERE 生效开始<=? AND (生效结束 IS NULL OR 生效结束>?) ORDER BY 生效开始 DESC,运营策略ID DESC LIMIT 1',when,when);requireThat(p,'尚未发布适用的运营策略');return p;}
 notify(appointment,content){const a=this.s.get('预约',appointment),p=this.s.get('患者',a.患者ID);this.s.insert('通知',{预约ID:appointment,内容摘要:content,收件联系方式:p.电话,发送时间:null,失败原因:null,重试次数:0,当前状态:'待发送',下次重试时间:null});}
 checkSlot(user,p,exclude=null,{past=false}={}){
  const sh=this.s.get('班次',num(p,'班次ID')),start=timestamp(required(p,'预约时间')),end=timestamp(required(p,'预计结束时间'));
  this.scope(user,sh.诊所ID);requireThat(start<end,'预计结束时间必须晚于预约时间');
  requireThat(past||start>now(),'不能预约过去时段');requireThat(sh.当前状态==='已发布'&&start>=sh.开始时间&&end<=sh.结束时间,'预约必须在已发布班次内');
  requireThat(this.openAt(sh.诊所ID,start,end),'所选时段不在有效营业范围');
  requireThat(this.qualified(sh.医生ID,start.slice(0,10)).length,'医生资格不在有效期');if(p.治疗意向&&!(user.roles?.includes('诊所主管')&&p.医生已确认===true))requireThat(this.qualified(sh.医生ID,start.slice(0,10),this.intentSkill(p.治疗意向)).length,'所选医生当前没有该项目的有效资格，请更换医生或由门店核对资格资料');
  const pid=user.patientId||num(p,'患者ID');this.s.get('患者',pid);
  const conflict=this.s.one("SELECT a.预约ID FROM 预约 a INDEXED BY idx_appointment_end JOIN 班次 s ON s.班次ID=a.班次ID WHERE a.预计结束时间>? AND a.预约时间<? AND a.当前状态 IN ('已预约','已签到') AND a.预约ID!=? AND (s.医生ID=? OR a.患者ID=?) LIMIT 1",start,end,exclude||0,sh.医生ID,pid);
  requireThat(!conflict,'医生或患者时段已占用',409);
  const policy=this.policy(start.slice(0,10));
  const pending=this.s.one("SELECT COUNT(*) n FROM 预约 WHERE 患者ID=? AND 当前状态='已预约' AND 预约时间>=? AND 预约ID!=?",pid,now(),exclude||0).n;
  requireThat(pending<policy.预约额度,'已达到当前有效预约额度');
  return {sh,start,end,pid,policy};
 }
 makeBooking(user,p,request,options={}){const {sh,start,end,pid,policy}=this.checkSlot(user,p,null,options);const id=this.s.insert('预约',{患者ID:pid,班次ID:sh.班次ID,运营策略ID:policy.运营策略ID,预约时间:start,预计结束时间:end,治疗意向:required(p,'治疗意向'),特殊需求:p.特殊需求||null,取消或未到诊说明:null,已就诊:0,当前状态:'已预约',请求标识:request});this.notify(id,'预约已建立，请核对时间及门店');return {预约ID:id,状态:'已预约'};}
 changeBooking(user,p){const a=this.appointment(user,num(p,'预约ID'));requireThat(a.当前状态==='已预约','仅可调整有效未签到预约');required(p,'原因');
  if(user.patientId)requireThat(Date.parse(a.预约时间+'+08:00')-Date.now()>=this.s.get('运营策略',a.运营策略ID).改约取消期限*60000,'已超过原预约策略允许的改约期限');
  const check=this.checkSlot(user,{...p,患者ID:a.患者ID,治疗意向:a.治疗意向},a.预约ID);this.s.update('预约',a.预约ID,{班次ID:check.sh.班次ID,预约时间:check.start,预计结束时间:check.end});this.notify(a.预约ID,'预约已调整：'+p.原因);return {预约ID:a.预约ID,原时间:a.预约时间,新时间:check.start,原因:p.原因};
 }
 cancelBooking(user,p,{override=false}={}){const a=this.appointment(user,num(p,'预约ID'));if(a.当前状态==='已取消')return {预约ID:a.预约ID,状态:'已取消'};requireThat(a.当前状态==='已预约'&&!this.s.one('SELECT 就诊ID FROM 就诊 WHERE 预约ID=?',a.预约ID),'存在就诊或预约状态不允许取消');
  if(user.patientId&&!override)requireThat(Date.parse(a.预约时间+'+08:00')-Date.now()>=this.s.get('运营策略',a.运营策略ID).改约取消期限*60000,'已超过原预约策略允许的取消期限，请联系门店');
  this.s.update('预约',a.预约ID,{当前状态:'已取消',取消或未到诊说明:required(p,'原因')});this.notify(a.预约ID,'预约已取消：'+p.原因);return {预约ID:a.预约ID,状态:'已取消'};
 }
 createPatient(p){
  const v={};for(const k of ['姓名','出生日期','账单地址','电话','紧急联系人姓名','紧急联系电话'])v[k]=String(required(p,k)).trim();
  date(v.出生日期);requireThat(v.出生日期<=day(),'出生日期不能在未来');
  requireThat(/^[+\d\s-]{6,40}$/.test(v.电话)&&/^[+\d\s-]{6,40}$/.test(v.紧急联系电话),'电话格式无效');
  const dup=this.s.one('SELECT 患者ID FROM 患者 WHERE 姓名=? AND 出生日期=? AND 电话=?',v.姓名,v.出生日期,v.电话);requireThat(!dup,'发现可能既有档案，请由接待人员核验关联',409);
  v.邮箱=p.邮箱||null;if(v.邮箱)requireThat(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.邮箱),'邮箱格式无效');return this.s.insert('患者',v);
 }
 servicePrice(user,p){let result;
   if(p.操作==='结束原价格'){const old=this.s.get('有效价格',num(p,'有效价格ID')),end=timestamp(required(p,'生效结束'));requireThat(end>old.生效开始&&end>=now(),'原价格结束不能早于开始或追溯修改历史有效期');requireThat(!this.s.all('SELECT * FROM 有效价格 WHERE 治疗项目ID=? AND 有效价格ID!=?',old.治疗项目ID,old.有效价格ID).some(x=>overlap(old.生效开始,end,x.生效开始,x.生效结束||'9999')),'调整后价格期间与其他版本重叠',409);this.s.update('有效价格',old.有效价格ID,{生效结束:end});result={有效价格ID:old.有效价格ID,生效结束:end,说明:'执行时单价快照不变，可从此时刻发布新价格'};return result;}
   if(p.操作==='停用项目'){const id=num(p,'治疗项目ID');this.s.get('治疗项目',id);this.audit(user,'UC03 停用',{id});result={治疗项目ID:id,状态:'停用，历史保留'};return result;}
   let item=+p.治疗项目ID;if(p.操作==='新增项目')item=this.s.insert('治疗项目',{名称:required(p,'名称'),标准单位:required(p,'标准单位')});else{requireThat(p.操作==='发布价格','未知操作');this.s.get('治疗项目',item);}
   const start=timestamp(required(p,'生效开始')),end=p.生效结束?timestamp(p.生效结束):null;requireThat(!end||end>start,'生效结束必须晚于开始');
   const old=this.s.all('SELECT * FROM 有效价格 WHERE 治疗项目ID=?',item);requireThat(!old.some(x=>overlap(start,end||'9999',x.生效开始,x.生效结束||'9999')),'价格生效区间重叠',409);
   const id=this.s.insert('有效价格',{治疗项目ID:item,单位价格:nonnegative(p.单位价格,2),生效开始:start,生效结束:end});result={治疗项目ID:item,有效价格ID:id};return result;
 }
 execute(user,uc,p,request){
  this.actor(user,uc);let result;
  switch(uc){
  case 'UC01':{
   const op=required(p,'操作');if(op==='停用'){const id=num(p,'诊所ID');this.s.get('诊所',id);requireThat(!this.s.one("SELECT a.预约ID FROM 预约 a JOIN 班次 b ON a.班次ID=b.班次ID WHERE b.诊所ID=? AND a.当前状态='已预约' AND a.预约时间>?",id,now()),'尚有未来预约，先按UC35处理');this.audit(user,'UC01 停用',{id});result={诊所ID:id,状态:'已停用（保留历史）'};break;}
   const v={};for(const k of ['地址','主管姓名','电话','邮箱'])v[k]=String(required(p,k));v.面积=positive(p.面积,2);
   if(op==='修改'){this.s.get('诊所',num(p,'诊所ID'));this.s.update('诊所',+p.诊所ID,v);result={诊所ID:+p.诊所ID};}else{requireThat(op==='新增','未知操作');result={诊所ID:this.s.insert('诊所',v)};}break;}
  case 'UC02':{
   if(p.操作==='授权财务价格维护'){
    const aid=num(p,'账号ID'),account=this.s.get('账号',aid);requireThat(account.员工ID&&account.当前状态==='启用'&&this.s.one("SELECT 1 FROM 账号角色 a JOIN 角色 r ON r.角色ID=a.角色ID WHERE a.账号ID=? AND r.名称='财务人员'",aid),'请选择启用的财务账号');
    const start=date(required(p,'有效开始')),end=date(required(p,'有效结束'));requireThat(start<=end,'授权有效期起止倒置');
    const grant={accountId:aid,start,end,evidence:required(p,'决策确认依据'),approvedBy:user.id};
    this.s.run('INSERT INTO _meta(key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value','priceGrant:'+aid,JSON.stringify(grant));result={账号ID:aid,授权:'价格维护',有效开始:start,有效结束:end};break;
   }
   if(p.操作==='维护岗位范围'){const role=this.s.get('角色',num(p,'角色ID'));requireThat(role.名称!=='患者','患者范围由本人关系决定，不能扩大到门店');required(p,'决策确认依据');const scope=p.授权诊所ID列表==='all'?'all':ids(required(p,'授权诊所ID列表'));requireThat(scope==='all'||scope.length,'授权门店不能为空');if(scope!=='all')scope.forEach(id=>this.s.get('诊所',id));this.s.update('角色',role.角色ID,{授权范围:JSON.stringify({clinicIds:scope})});result={角色ID:role.角色ID,授权诊所:scope,说明:'该岗位所有账号在下次请求时使用新范围'};break;}
   let emp=p.员工ID?num(p,'员工ID'):null;
   if(emp)this.s.get('员工',emp);
   else {requireThat(p.操作==='开通','变更账号须先选择员工');const v={};for(const k of ['工号','姓名','出生日期','家庭住址','电话','邮箱'])v[k]=required(p,k);date(v.出生日期);emp=this.s.insert('员工',v);}
   const existing=this.s.one('SELECT * FROM 账号 WHERE 登录名=?',required(p,'登录名'));
   if(p.操作==='停用'){requireThat(existing&&existing.员工ID===emp,'员工账号不匹配');requireThat(existing.账号ID!==user.id,'不能停用当前登录账号');this.s.update('账号',existing.账号ID,{当前状态:'停用'});this.s.run("UPDATE 访问授权 SET 当前状态='已撤销' WHERE 账号ID=?",existing.账号ID);result={账号ID:existing.账号ID,状态:'停用'};break;}
   const rs=ids(p.角色ID列表);requireThat(rs.length>0,'请至少选择一个有效岗位角色');for(const rid of rs){const r=this.s.get('角色',rid);requireThat(r.名称!=='患者','员工账号不能授予患者角色');}
   let aid;if(p.操作==='开通'){requireThat(!existing,'登录名重复',409);aid=this.s.insert('账号',{员工ID:emp,患者ID:null,登录名:p.登录名,凭据验证说明:'本地密码',启用开始:day(),启用结束:null,当前状态:'启用',密码摘要:passwordPolicy(p.密码)});}else{requireThat(p.操作==='修改角色'&&existing?.员工ID===emp,'请选择正确员工账号');aid=existing.账号ID;requireThat(aid!==user.id||rs.includes(6),'不能移除当前账号的总部角色');this.s.run('DELETE FROM 账号角色 WHERE 账号ID=?',aid);}
   rs.forEach(角色ID=>this.s.insert('账号角色',{账号ID:aid,角色ID}));result={账号ID:aid,角色ID列表:rs};break;}
  case 'UC03':{
   result=this.servicePrice(user,p);break;}
  case 'UC04':result={患者ID:this.createPatient(p)};break;
  case 'UC05':{
   const id=num(p,'患者ID');this.s.get('患者',id);required(p,'核验依据');requireThat(/^[+\d\s-]{6,40}$/.test(required(p,'电话')),'电话格式无效');const contact={电话:p.电话,邮箱:p.邮箱||null,账单地址:required(p,'账单地址')};if(p.紧急联系人姓名||p.紧急联系电话){contact.紧急联系人姓名=required(p,'紧急联系人姓名');contact.紧急联系电话=required(p,'紧急联系电话');requireThat(/^[+\d\s-]{6,40}$/.test(p.紧急联系电话),'紧急联系电话格式无效');}this.s.update('患者',id,contact);
   if(p.过敏症名称){
    required(p,'确认说明');const source=p.确认来源||p.核验依据;
    const a=this.s.one('SELECT * FROM 过敏症 WHERE 名称=?',p.过敏症名称),aid=a?.过敏症ID||this.s.insert('过敏症',{名称:p.过敏症名称});
    const old=this.s.one('SELECT * FROM 患者过敏 WHERE 患者ID=? AND 过敏症ID=?',id,aid);
    if(old){this.audit(user,'UC05 原过敏确认',old,p.核验依据);this.s.run('UPDATE 患者过敏 SET 确认说明=?,确认来源=? WHERE 患者ID=? AND 过敏症ID=?',p.确认说明,source,id,aid);}
    else this.s.insert('患者过敏',{患者ID:id,过敏症ID:aid,确认说明:p.确认说明,确认来源:source});
   }
   result={患者ID:id,过敏提示:p.过敏症名称?'已记录患者陈述':'未确认不等于无过敏'};break;}
  case 'UC06':{
   const doctor=num(p,'医生ID'),clinic=num(p,'诊所ID'),start=timestamp(required(p,'开始时间')),end=timestamp(required(p,'结束时间'));this.scope(user,clinic);this.s.get('医生',doctor);requireThat(start<end&&this.openAt(clinic,start,end),'班次必须位于有效营业范围');requireThat(this.qualified(doctor,start.slice(0,10),p.技能要求||'').length,'医生无有效适配资格');
   requireThat(!this.s.all("SELECT * FROM 班次 WHERE 医生ID=? AND 当前状态='已发布' AND 班次ID!=?",doctor,+p.班次ID||0).some(x=>overlap(start,end,x.开始时间,x.结束时间)),'同一医生跨店班次重叠',409);
   const v={诊所ID:clinic,医生ID:doctor,开始时间:start,结束时间:end,当前状态:'已发布'};
   if(p.班次ID){const old=this.s.get('班次',+p.班次ID);this.scope(user,old.诊所ID);const a=this.s.all("SELECT * FROM 预约 WHERE 班次ID=? AND 当前状态 IN ('已预约','已签到')",+p.班次ID);requireThat(!a.length||old.医生ID===doctor&&old.诊所ID===clinic&&a.every(x=>x.预约时间>=start&&x.预计结束时间<=end),'调整影响已有预约，请先改约或停诊办理');this.s.update('班次',+p.班次ID,v);result={班次ID:+p.班次ID};}else result={班次ID:this.s.insert('班次',v)};break;}
  case 'UC07':case 'UC24':result=this.makeBooking(user,p,request);break;
  case 'UC08':case 'UC25':result=this.changeBooking(user,p);break;
  case 'UC09':case 'UC26':result=this.cancelBooking(user,p);break;
  case 'UC10':{
   const a=this.appointment(user,num(p,'预约ID'));requireThat(+p.核验患者ID===a.患者ID,'身份核验不符，不使用他人档案');required(p,'核验依据');
   const existing=this.s.one('SELECT * FROM 就诊 WHERE 预约ID=?',a.预约ID);if(existing){result={就诊ID:existing.就诊ID,重复:true};break;}
   requireThat(a.当前状态==='已预约','预约状态不允许签到');const at=timestamp(required(p,'签到时间'));requireThat(at<=now(),'不能登记未来签到事实');
   const v=this.s.insert('就诊',{预约ID:a.预约ID,患者ID:a.患者ID,医生ID:a.医生ID,诊所ID:a.诊所ID,签到时间:at,临床说明:null,完成时间:null,签署时间:null,当前状态:'接诊中'});this.s.update('预约',a.预约ID,{已就诊:1,当前状态:'已签到'});result={就诊ID:v};break;}
  case 'UC11':{
   const a=this.appointment(user,num(p,'预约ID'));requireThat(a.预约时间<now(),'预约尚未到期');requireThat(a.当前状态==='已预约'&&!a.已就诊,'已签到、取消或已核对预约不能标记未到诊');this.s.update('预约',a.预约ID,{当前状态:'未到诊',取消或未到诊说明:required(p,'说明')});result={预约ID:a.预约ID,状态:'未到诊'};break;}
  case 'UC12':{
   const v=this.visit(user,num(p,'就诊ID'));requireThat(v.当前状态==='接诊中'&&!v.签署时间,'已完诊或签署，不能覆盖原治疗');const item=num(p,'治疗项目ID');requireThat(!this.stopped('治疗项目',item),'项目已停用');this.s.get('治疗项目',item);
   const at=timestamp(required(p,'实施时间'));requireThat(at<=now(),'不能记录未来实际治疗');requireThat(at>=v.签到时间,'实施时间不能早于本次签到时间');const price=this.s.one('SELECT * FROM 有效价格 WHERE 治疗项目ID=? AND 生效开始<=? AND (生效结束 IS NULL OR 生效结束>?)',item,at,at);requireThat(price,'没有适用的执行时价格，不得按零价保存');
   const q=positive(p.单位数量);const unit=this.s.get('治疗项目',item).标准单位;if(['次','牙','颗','例'].includes(unit))requireThat(Number.isInteger(Number(q)),'该项目按'+unit+'计费，数量请填写正整数');const values={就诊ID:v.就诊ID,治疗项目ID:item,单位数量:q,执行时单价:decimal(scaled(price.单位价格)),实施时间:at};let id;
   if(p.操作==='修改未签署治疗'){
    const old=this.s.get('治疗',num(p,'治疗ID'));requireThat(old.就诊ID===v.就诊ID,'治疗不属于当前就诊',403);required(p,'更正原因');this.audit(user,'UC12 修改前治疗',old,p.更正原因);this.s.update('治疗',old.治疗ID,values);id=old.治疗ID;
   }else {requireThat(!p.操作||p.操作==='新增治疗','未知治疗操作');id=this.s.insert('治疗',values);}this.s.update('就诊',v.就诊ID,{临床说明:required(p,'临床说明')});result={治疗ID:id,执行时单价:price.单位价格,小计:decimal(lineCents(q,price.单位价格),2)};break;}
  case 'UC13':{
   const v=this.visit(user,num(p,'就诊ID')),exists=this.s.one('SELECT * FROM 结算 WHERE 就诊ID=?',v.就诊ID);if(exists){result={结算ID:exists.结算ID,重复:true};break;}
   requireThat(p.确认完整===true,'请核对并确认治疗完整');requireThat(v.临床说明&&this.s.one('SELECT 治疗ID FROM 治疗 WHERE 就诊ID=?',v.就诊ID),'实际治疗或说明不完整，不能生成零治疗结算');this.s.update('就诊',v.就诊ID,{当前状态:v.签署时间?'已签署':'已完成',完成时间:now()});
   const id=this.s.insert('结算',{就诊ID:v.就诊ID,单号:'ADC-'+day().replaceAll('-','')+'-'+v.就诊ID,开具时间:now(),费用说明:'按已记录实际治疗及执行时价格',当前状态:'有效'});result={结算ID:id,...this.balance(id)};break;}
  case 'UC14':{const b=this.bill(user,num(p,'结算ID'));requireThat(['查询','生成打印内容','登记输出结果'].includes(p.操作||'查询'),'结算输出操作无效');if(p.操作==='登记输出结果'){requireThat(['成功','失败','取消'].includes(p.输出状态),'请明确选择实际输出结果');required(p,'输出结果');}result={...b,治疗明细:this.s.all('SELECT t.*,i.名称 FROM 治疗 t JOIN 治疗项目 i ON i.治疗项目ID=t.治疗项目ID WHERE t.就诊ID=?',b.就诊ID).map(t=>({...t,项目小计:decimal(lineCents(t.单位数量,t.执行时单价),2)})),输出状态:p.输出状态||'未登记',输出说明:p.输出结果||'可生成打印内容；实际输出结果须另行确认'};break;}
  case 'UC15':{
   const b=this.bill(user,num(p,'结算ID')),amount=positive(p.金额,2);required(p,'凭据编号');
   const prior=this.findVoucher('UC15',p.凭据编号);if(prior){const old=this.s.get('收款',prior.收款ID);requireThat(old.结算ID===b.结算ID&&cents(old.金额)===cents(amount)&&old.方式===p.方式,'同一凭据内容不一致',409);result={收款ID:old.收款ID,重复:true,...this.balance(b.结算ID)};break;}
   requireThat(cents(amount)<=cents(b.可收余额),'金额超过当前可收余额');const at=timestamp(required(p,'实际发生时间'));requireThat(at<=now(),'只能登记已实际发生的收款');
   const id=this.s.insert('收款',{结算ID:b.结算ID,金额:amount,方式:required(p,'方式'),实际发生时间:at});result={收款ID:id,...this.balance(b.结算ID)};break;}
  case 'UC16':{
   const t=this.s.get('治疗',num(p,'治疗ID')),v=this.visit(user,t.就诊ID),m=this.s.get('材料',num(p,'材料ID')),at=timestamp(required(p,'发生时间'));requireThat(at<=now(),'不能登记未来实际耗材');requireThat(at>=t.实施时间,'材料发生时间不能早于对应实际治疗');requireThat(!v.签署时间,'已签署记录不能补改耗材，请走更正核对');required(p,'核验依据');let cost=m.单位成本;
   if((m.成本有效开始&&at.slice(0,10)<m.成本有效开始)||(m.成本有效结束&&at.slice(0,10)>m.成本有效结束)){requireThat(p.核实单位成本!==undefined&&p.核实单位成本!=='','不在当前成本期，请凭实际依据填写核实单位成本');cost=nonnegative(p.核实单位成本);}
   const id=this.s.insert('材料耗用',{治疗ID:t.治疗ID,材料ID:m.材料ID,实际用量:positive(p.实际用量),快照单位成本:cost,发生时间:at});result={材料耗用ID:id,快照单位成本:cost};break;}
  case 'UC17':{
   const clinic=num(p,'诊所ID');this.scope(user,clinic);requireThat(/^\d{4}-\d{2}$/.test(required(p,'月份')),'月份格式须为YYYY-MM');const voucher=required(p,'凭据来源');
   if(p.操作==='更正'){const old=this.s.get('月度费用',num(p,'月度费用ID'));requireThat(old.诊所ID===clinic&&old.月份===p.月份,'不能更改已归集费用的诊所与月份');required(p,'更正原因');this.audit(user,'UC17 更正原值',{原记录:old,原因:p.更正原因});this.s.update('月度费用',old.月度费用ID,{类别:required(p,'类别'),金额:positive(p.金额,2),凭据来源:voucher});const affected=this.s.all("SELECT f.费用分摊ID FROM 费用分摊 f JOIN 分摊依据 b ON b.费用分摊ID=f.费用分摊ID JOIN 季度绩效 q ON q.季度绩效ID=f.季度绩效ID WHERE b.月度费用ID=? AND q.当前状态!='已发布' AND f.当前状态='已确认'",old.月度费用ID);affected.forEach(x=>this.s.update('费用分摊',x.费用分摊ID,{当前状态:'待核对'}));result={月度费用ID:old.月度费用ID,需重核分摊数:affected.length,说明:'原值留审计；已发布季度快照不自动改写'};break;}
   requireThat(!this.s.one('SELECT 月度费用ID FROM 月度费用 WHERE 诊所ID=? AND 凭据来源=?',clinic,voucher),'存在重复凭据，请核对原条目',409);
   result={月度费用ID:this.s.insert('月度费用',{诊所ID:clinic,月份:p.月份,类别:required(p,'类别'),金额:positive(p.金额,2),凭据来源:voucher})};break;}
  case 'UC18':result=this.performance(user,p);break;
  case 'UC19':result=this.statistics(user,p);break;
  case 'UC20':{const when=date(required(p,'查询日期'));result=this.s.all('SELECT d.员工ID, e.姓名 FROM 医生 d JOIN 员工 e ON e.员工ID=d.员工ID').map(d=>({...d,资格:this.qualified(d.员工ID,when,p.技能||'')})).filter(d=>d.资格.length);break;}
  case 'UC21':{required(p,'用途');const start=date(required(p,'开始日期')),end=date(required(p,'结束日期'));requireThat(end>=start,'结束日期不能早于开始');result=this.s.all('SELECT a.*,u.登录名 FROM 审计轨迹 a JOIN 账号 u ON u.账号ID=a.账号ID WHERE a.操作时间>=? AND a.操作时间<? ORDER BY a.审计轨迹ID DESC LIMIT 1000',start,end+'T24:00:00');break;}
  case 'UC23':result=this.slots(user,p);break;
  case 'UC27':result=this.list(user,'UC27');break;
  case 'UC28':{
   if(['发布收费','结束原价格'].includes(p.操作)){
    let grant;try{grant=JSON.parse(this.s.one('SELECT value FROM _meta WHERE key=?','priceGrant:'+user.id)?.value||'null');}catch{}
    requireThat(grant&&grant.start<=day()&&grant.end>=day(),'未取得有效的价格维护授权，请由总部核准后办理',403);
    result=this.servicePrice(user,{...p,操作:p.操作==='发布收费'?'发布价格':p.操作});break;
   }
   if(p.操作==='核对收费'){result=this.s.all('SELECT i.名称,p.* FROM 有效价格 p JOIN 治疗项目 i ON i.治疗项目ID=p.治疗项目ID');break;}
   requireThat(p.操作==='维护成本','财务不能发布服务收费价格，请由总部按UC03办理');const v={单位成本:nonnegative(p.单位成本),成本有效开始:date(required(p,'成本有效开始')),成本有效结束:p.成本有效结束?date(p.成本有效结束):null};requireThat(!v.成本有效结束||v.成本有效结束>=v.成本有效开始,'成本日期起止倒置');
   if(p.材料ID){this.s.get('材料',+p.材料ID);this.s.update('材料',+p.材料ID,v);result={材料ID:+p.材料ID};}else result={材料ID:this.s.insert('材料',{...v,名称:required(p,'名称'),计量单位:required(p,'计量单位')})};break;}
  case 'UC29':result=this.allocate(user,p);break;
  case 'UC30':{
   const account=this.s.get('账号',num(p,'账号ID')),patient=this.s.get('患者',num(p,'患者ID'));requireThat(account.患者ID&& !account.员工ID,'只能关联患者账号');required(p,'核验依据');requireThat(!this.s.one('SELECT 账号ID FROM 账号 WHERE 患者ID=? AND 账号ID!=? AND 当前状态=?',patient.患者ID,account.账号ID,'启用'),'档案已关联其他账号，不能覆盖');this.s.update('账号',account.账号ID,{患者ID:patient.患者ID});result={账号ID:account.账号ID,患者ID:patient.患者ID};break;}
  case 'UC31':{
   const emp=num(p,'员工ID');this.s.get('员工',emp);
   if(!p.资格ID&&!p.资格名称){const values={};for(const k of ['姓名','家庭住址','电话','邮箱'])if(p[k]!==undefined&&p[k]!=='')values[k]=String(p[k]).trim();if(p.出生日期){values.出生日期=date(p.出生日期);requireThat(values.出生日期<=day(),'出生日期不能在未来');}requireThat(Object.keys(values).length,'请填写人员资料或选择资格');this.audit(user,'UC31 原人员资料',this.s.get('员工',emp));this.s.update('员工',emp,values);result={医生ID:emp,已保存:values};break;}
   let qid=p.资格ID?num(p,'资格ID'):null;this.s.get('员工',emp);if(qid)this.s.get('资格',qid);else qid=this.s.insert('资格',{名称:required(p,'资格名称'),专业类别:p.专业类别||null,有效开始:day(),有效结束:null});if(!this.s.one('SELECT * FROM 医生 WHERE 员工ID=?',emp))this.s.insert('医生',{员工ID:emp});
   const changes={};for(const key of ['姓名','家庭住址','电话','邮箱'])if(p[key]!==undefined&&p[key]!=='')changes[key]=String(p[key]).trim();
   if(p.出生日期){changes.出生日期=date(p.出生日期);requireThat(changes.出生日期<=day(),'出生日期不能在未来');}
   if(Object.keys(changes).length){this.audit(user,'UC31 原人员资料',this.s.get('员工',emp));this.s.update('员工',emp,changes);}
   const old=this.s.one('SELECT * FROM 医生资格 WHERE 医生ID=? AND 资格ID=?',emp,qid);
   const start=date(required(p,'取得日期')),end=date(required(p,'到期日期'));requireThat(end>=start,'资格到期日期早于取得日期');const certificate=required(p,'证书编号');
   if(old){this.audit(user,'UC31 原资格关系',old);this.s.run('UPDATE 医生资格 SET 证书编号=?,取得日期=?,到期日期=? WHERE 医生ID=? AND 资格ID=?',certificate,start,end,emp,qid);}
   else this.s.insert('医生资格',{医生ID:emp,资格ID:qid,证书编号:certificate,取得日期:start,到期日期:end});result={医生ID:emp,资格ID:qid};break;}
  case 'UC33':case 'UC34':case 'UC35':result=this.businessRules(user,uc,p);break;
  case 'UC37':{
   required(p,'决策确认依据');if(p.生效结束)requireThat(date(p.生效结束)>p.生效开始,'策略结束必须晚于开始');const start=date(required(p,'生效开始'));requireThat(start>=day(),'新策略不得追溯改变原预约承诺');for(const k of ['预约额度','改约取消期限','通知重试限制'])requireThat(Number.isInteger(+p[k])&&+p[k]>=0,`${k}必须是非负整数`);
   const same=this.s.one('SELECT 运营策略ID FROM 运营策略 WHERE 生效开始=?',start);requireThat(!same,'同一生效日期已有策略，不覆盖原版本',409);result={运营策略ID:this.s.insert('运营策略',{预约额度:+p.预约额度,改约取消期限:+p.改约取消期限,通知重试限制:+p.通知重试限制,生效开始:start,生效结束:p.生效结束?date(p.生效结束):null,迟到处理规则:p.迟到处理规则||null})};break;}
  case 'UC38':{
   const pid=num(p,'患者ID');this.s.get('患者',pid);const start=date(required(p,'有效开始')),end=date(required(p,'有效结束'));requireThat(start<=day()&&end>=day(),'代理授权未生效或已到期');requireThat(String(required(p,'可代理范围')).includes('预约'),'授权范围不包含预约');const basis=required(p,'核验依据');
   const id=this.s.insert('监护授权',{患者ID:pid,关系说明:required(p,'关系说明'),有效开始:start,有效结束:end,可代理范围:p.可代理范围,当前状态:'有效',代理人姓名:required(p,'代理人姓名'),核验依据:basis});result={监护授权ID:id,...this.makeBooking(user,p,request)};break;}
  case 'UC39':{
   requireThat(p.医生已确认===true,'须先与医生确认可接诊安排');required(p,'影响说明');if(p.操作==='加号'){result=this.makeBooking(user,p,request,{past:true});break;}
   const a=this.appointment(user,num(p,'预约ID'));requireThat(['已预约','已签到'].includes(a.当前状态),'预约状态不能调整');const check=this.checkSlot(user,{...p,患者ID:a.患者ID},a.预约ID,{past:true});requireThat(check.sh.医生ID===a.医生ID&&check.sh.诊所ID===a.诊所ID,'签到后的实际接诊事实不能跨店改写');this.s.update('预约',a.预约ID,{预约时间:check.start,预计结束时间:check.end});this.notify(a.预约ID,'现场安排调整：'+p.影响说明);result={预约ID:a.预约ID,状态:p.操作};break;}
  case 'UC40':{
   const v=this.visit(user,num(p,'就诊ID'));if(p.操作==='签署'){requireThat(v.临床说明&&this.s.one('SELECT 治疗ID FROM 治疗 WHERE 就诊ID=?',v.就诊ID),'缺少实际治疗或说明');if(!v.签署时间)this.s.update('就诊',v.就诊ID,{签署时间:now(),当前状态:'已签署'});result={就诊ID:v.就诊ID,状态:'已签署'};}
   else{requireThat(p.操作==='追加更正'&&v.签署时间,'先签署原记录，再追加更正');result={更正ID:this.s.insert('更正',{就诊ID:v.就诊ID,追加内容:required(p,'追加内容'),原因:required(p,'原因'),签署时间:now()})};}break;}
  case 'UC41':result=this.adjustBill(user,p);break;
  case 'UC42':{
   const n=this.s.get('通知',num(p,'通知ID'));this.appointment(user,n.预约ID);requireThat(n.当前状态!=='已送达','已送达任务不重复处理');const proof=required(p,'联系或回执依据');const pol=this.policy();let status;
   if(p.操作==='人工已联系'){status='已送达';this.s.update('通知',n.通知ID,{当前状态:status,发送时间:now(),失败原因:null});}
   else if(p.操作==='受理无回执'){status='待确认';this.s.update('通知',n.通知ID,{当前状态:status,发送时间:now()});}
   else{requireThat(p.操作==='发送失败','未知通知操作');requireThat(n.重试次数<pol.通知重试限制,'已达到重试上限，请人工联系');status=n.重试次数+1>=pol.通知重试限制?'待人工联系':'发送失败';this.s.update('通知',n.通知ID,{当前状态:status,重试次数:n.重试次数+1,失败原因:proof,下次重试时间:status==='待人工联系'?null:now(new Date(Date.now()+60000))});}
   result={通知ID:n.通知ID,状态:status,渠道:p.操作==='人工已联系'?'人工核验':'外部受理或失败记录，未自动接入短信服务'};break;}
  case 'UC43':{
   if(p.操作==='撤销'){const r=this.s.get('资料请求',num(p,'资料请求ID'));requireThat(r.患者ID===user.patientId,'只能撤销本人申请',403);requireThat(['待核验','待补充核验'].includes(r.当前状态),'已办理请求不能撤销');this.s.update('资料请求',r.资料请求ID,{当前状态:'已撤销'});result={资料请求ID:r.资料请求ID,状态:'已撤销'};break;}
   requireThat(['访问','导出','注销'].includes(required(p,'类型')),'未知申请类型');const existing=this.s.one("SELECT * FROM 资料请求 WHERE 患者ID=? AND 类型=? AND 当前状态 IN ('待核验','待补充核验')",user.patientId,p.类型);if(existing){requireThat(existing.请求范围===(p.请求范围||'本人资料'),'已有同类申请在办理中；如需变更范围，请先撤销原申请',409);result={资料请求ID:existing.资料请求ID,状态:existing.当前状态};break;}
   result={资料请求ID:this.s.insert('资料请求',{患者ID:user.patientId,类型:p.类型,请求范围:p.请求范围||'本人资料',申请时间:now(),处理说明:null,当前状态:'待核验'}),状态:'待核验'};break;}
  case 'UC44':{
   const a=this.s.get('账号',num(p,'账号ID'));requireThat((a.患者ID||a.员工ID)&&a.当前状态==='启用','已停用或注销账号不可直接恢复');required(p,'核验依据');this.s.update('账号',a.账号ID,{密码摘要:passwordPolicy(p.新密码)});this.s.run("UPDATE 访问授权 SET 当前状态='已撤销' WHERE 账号ID=?",a.账号ID);result={账号ID:a.账号ID,说明:'旧访问已撤销，请用新密码登录'};break;}
  case 'UC45':{
   if(p.操作==='核对'){
    const old=this.s.get('故障补录',num(p,'故障补录ID'));requireThat(old.当前状态!=='已核对','该凭据已完成核对，请保留原结果');
    if(p.就诊ID)this.visit(user,+p.就诊ID);requireThat(!p.已核验||p.就诊ID,'已核验必须关联正式就诊');
    const state=p.已核验&&!p.核对差异?'已核对':'待核对';this.s.update('故障补录',old.故障补录ID,{就诊ID:p.就诊ID?+p.就诊ID:null,核对差异:p.核对差异||null,当前状态:state});result={故障补录ID:old.故障补录ID,状态:state};break;
   }
   const start=timestamp(required(p,'故障开始')),end=timestamp(required(p,'故障结束')),at=timestamp(required(p,'实际发生时间'));requireThat(start<end&&at>=start&&at<=end&&end<=now(),'请核对故障期间与实际发生时间');const voucher=required(p,'凭据说明');const old=this.s.one('SELECT * FROM 故障补录 WHERE 凭据说明=?',voucher);if(old){result={故障补录ID:old.故障补录ID,状态:old.当前状态,说明:'已登记凭据，不重复补录'};break;}
   if(p.就诊ID)this.visit(user,+p.就诊ID);requireThat(!p.已核验||p.就诊ID,'已核验必须关联存在的正式就诊');const status=p.已核验&&!p.核对差异?'已核对':'待核对';result={故障补录ID:this.s.insert('故障补录',{就诊ID:p.就诊ID?+p.就诊ID:null,故障开始:start,故障结束:end,实际发生时间:at,补录时间:now(),凭据说明:voucher,核对差异:p.核对差异||null,当前状态:status}),状态:status,说明:'需按实际业务权限办理正式记录，不凭不明凭据虚构诊疗或收款'};break;}
  case 'UC47':result=this.handleRequest(user,p);break;
  default:throw new RuleError('该用例通过专用身份入口办理',400);
  }
  const auditResult=uc==='UC47'?{资料请求ID:result.资料请求ID,状态:result.状态}:result;
  this.audit(user,uc,{request_id:request,operation:p.操作||null,voucher:p.凭据编号||null,result:auditResult},p.核验依据||p.决策确认依据||null);
  return result;
 }
 findVoucher(uc,voucher){const row=this.s.one('SELECT 对象摘要 FROM 审计轨迹 WHERE 操作类型=? AND json_extract(对象摘要,\'$.voucher\')=? ORDER BY 审计轨迹ID LIMIT 1',uc,voucher);if(!row)return null;const parsed=JSON.parse(row.对象摘要);return {...parsed.result,_operation:parsed.operation};}
 checkVoucher(user,uc,voucher){requireThat(!this.findVoucher(uc,voucher),'凭据已经登记，请查询原记录',409);}
 slots(user,p){
  const dt=date(required(p,'日期')),clinic=num(p,'诊所ID');this.scope(user,clinic);const list=this.s.all("SELECT s.*,e.姓名 FROM 班次 s JOIN 员工 e ON e.员工ID=s.医生ID WHERE s.诊所ID=? AND s.开始时间 LIKE ? AND s.当前状态='已发布'",clinic,dt+'%');const out=[];
  for(const sh of list){if(p.医生ID&&sh.医生ID!==+p.医生ID)continue;if(!this.qualified(sh.医生ID,dt,this.intentSkill(p.治疗意向)).length)continue;const startMs=Date.parse(sh.开始时间+'+08:00'),endMs=Date.parse(sh.结束时间+'+08:00');for(let t=startMs;t+1800000<=endMs;t+=1800000){const start=now(new Date(t)),end=now(new Date(t+1800000));if(start<=now()||!this.openAt(clinic,start,end))continue;const conflict=this.s.one("SELECT a.预约ID FROM 预约 a JOIN 班次 s ON s.班次ID=a.班次ID WHERE s.医生ID=? AND a.当前状态 IN ('已预约','已签到') AND a.预约时间<? AND a.预计结束时间>?",sh.医生ID,end,start);if(!conflict)out.push({班次ID:sh.班次ID,诊所ID:clinic,医生ID:sh.医生ID,医生:sh.姓名,预约时间:start,预计结束时间:end});}}
  return out;
 }
 statistics(user,p){const start=date(required(p,'开始日期')),end=date(required(p,'结束日期'));requireThat(end>=start,'日期范围无效');const clinic=num(p,'诊所ID');this.scope(user,clinic);const a=this.s.all('SELECT a.* FROM 预约 a JOIN 班次 s ON s.班次ID=a.班次ID WHERE s.诊所ID=? AND a.预约时间>=? AND a.预约时间<? AND a.预约时间<=?',clinic,start,end+'T24:00:00',now());const n=a.length,c=a.filter(x=>x.当前状态==='已取消').length,no=a.filter(x=>x.当前状态==='未到诊').length;return {诊所ID:clinic,基数:n,已取消:c,未到诊:no,待核对:a.filter(x=>x.当前状态==='已预约').length,取消率:n?(c*100/n).toFixed(2)+'%':'不适用',未到诊率:n?(no*100/n).toFixed(2)+'%':'不适用',明细:a};}
 businessProposal(user,uc,p){
  const clinic=num(p,'诊所ID');this.scope(user,clinic);const special=uc!=='UC33';let dt=special?date(required(p,'例外日期')):null;
  const start=p.休息?null:required(p,'营业开始'),end=p.休息?null:required(p,'营业结束');requireThat(p.休息||(/^\d{2}:\d{2}$/.test(start)&&/^\d{2}:\d{2}$/.test(end)&&end>start),'营业时间起止无效');
  const effective=special?dt:date(required(p,'有效开始')),until=special?null:(p.有效结束?date(p.有效结束):null);requireThat(!until||until>effective,'有效结束必须晚于开始');const weekday=special?null:num(p,'星期');requireThat(special||(Number.isInteger(weekday)&&weekday>=0&&weekday<=6),'星期须为0至6');
  const affected=this.s.all("SELECT a.* FROM 预约 a JOIN 班次 s ON s.班次ID=a.班次ID WHERE s.诊所ID=? AND a.当前状态='已预约' AND a.预约时间>=?",clinic,effective).filter(a=>{
    const datePart=a.预约时间.slice(0,10);if(special&&datePart!==dt)return false;if(!special&&(until&&datePart>until||new Date(datePart+'T12:00:00+08:00').getUTCDay()!==weekday))return false;
    return !start||a.预约时间.slice(11,16)<start||a.预计结束时间.slice(11,16)>end;
  });
  return {clinic,dt,start,end,effective,until,weekday,affected};
 }
 businessImpact(user,p){
  this.actor(user,'UC35');const x=this.businessProposal(user,'UC35',p);
  const shifts=this.s.all("SELECT s.班次ID,s.医生ID,s.开始时间,s.结束时间,e.姓名 AS 医生姓名 FROM 班次 s JOIN 员工 e ON e.员工ID=s.医生ID WHERE s.诊所ID=? AND substr(s.开始时间,1,10)=? AND s.当前状态='已发布'",x.clinic,x.dt);
  const appointments=x.affected.map(a=>({...a,患者姓名:this.s.get('患者',a.患者ID).姓名,医生姓名:this.s.one('SELECT e.姓名 FROM 班次 s JOIN 员工 e ON e.员工ID=s.医生ID WHERE s.班次ID=?',a.班次ID).姓名}));
  return {诊所ID:x.clinic,日期:x.dt,班次:shifts,预约:appointments};
 }
 businessRules(user,uc,p){
  requireThat(p.最终确认===true,'请确认已核对营业安排及其影响');
  const {clinic,dt,start,end,effective,until,weekday,affected}=this.businessProposal(user,uc,p);
  if(uc==='UC35'){
    const actions=json(p.受影响处理||'[]');requireThat(Array.isArray(actions),'受影响处理须为数组');for(const a of affected){const action=actions.find(x=>+x.预约ID===a.预约ID);requireThat(action,'仍有预约未处理：'+a.预约ID);if(action.操作==='取消')this.cancelBooking(user,{预约ID:a.预约ID,原因:required(action,'原因')},{override:true});else if(action.操作==='改约')this.changeBooking(user,{...action,患者ID:a.患者ID});else throw new RuleError('受影响预约必须明确取消或改约');}
  }else requireThat(!affected.length,'仍有预约受影响，先按UC08或UC35处理：'+affected.map(x=>x.预约ID).join(','),409);
  if(uc==='UC34')requireThat(!this.s.one("SELECT 营业规则ID FROM 营业规则 WHERE 诊所ID=? AND 例外日期=? AND 当前状态='已发布'",clinic,dt),'同日已有例外安排，请核对后通过临时调整办理');
  const id=this.s.insert('营业规则',{诊所ID:clinic,星期:weekday,营业开始:start,营业结束:end,例外日期:dt,有效开始:effective,有效结束:until,当前状态:'已发布'});return {营业规则ID:id,处理预约数:affected.length};
 }
 quarter(q){requireThat(/^\d{4}-Q[1-4]$/.test(q),'季度格式须为YYYY-Q1至Q4');const y=q.slice(0,4),m=(+q.at(-1)-1)*3+1;return [0,1,2].map(i=>y+'-'+String(m+i).padStart(2,'0'));}
 performance(user,p){
  const q=required(p,'季度'),months=this.quarter(q),doctors=this.s.all('SELECT 员工ID FROM 医生').map(x=>x.员工ID);let rows=[];
  if(p.操作==='建立草稿'){
    for(const d of doctors){const last=this.s.one('SELECT * FROM 季度绩效 WHERE 医生ID=? AND 季度=? ORDER BY 发布版本 DESC LIMIT 1',d,q);if(last&&last.当前状态!=='已发布'){rows.push(last);continue;}
      const id=this.s.insert('季度绩效',{医生ID:d,季度:q,收入:'0.00',耗材成本:'0.0000',运营费用:'0.00',发布版本:(last?.发布版本||0)+1,当前状态:'待核对'});rows.push(this.s.get('季度绩效',id));}
    return {季度:q,绩效草稿:rows};
  }
  for(const d of doctors){const draft=this.s.one("SELECT * FROM 季度绩效 WHERE 医生ID=? AND 季度=? AND 当前状态!='已发布' ORDER BY 发布版本 DESC LIMIT 1",d,q);requireThat(draft,'请先建立或载入待核对季度草稿');rows.push(draft);}
  const missing=[];let company=0n;
  for(const row of rows){
    const visits=this.s.all('SELECT * FROM 就诊 WHERE 医生ID=? AND 完成时间>=? AND 完成时间<?',row.医生ID,months[0],months[2]+'-32');let revenue=0n,cost=0n;
    for(const v of visits){const bill=this.s.one('SELECT * FROM 结算 WHERE 就诊ID=?',v.就诊ID);if(!bill){missing.push('就诊'+v.就诊ID+'缺结算');continue;}revenue+=cents(this.balance(bill.结算ID).应收净额);
      const treatments=this.s.all('SELECT * FROM 治疗 WHERE 就诊ID=?',v.就诊ID);for(const t of treatments){const uses=this.s.all('SELECT * FROM 材料耗用 WHERE 治疗ID=?',t.治疗ID);if(!uses.length&&!p.确认资料完整)missing.push('治疗'+t.治疗ID+'耗材尚待核实（零耗用需明确确认）');for(const x of uses)cost+=cost4(x.实际用量,x.快照单位成本);}}
    const activeGroups=this.s.all("SELECT DISTINCT 诊所ID,substr(开始时间,1,7) 月份 FROM 班次 WHERE 医生ID=? AND 开始时间>=? AND 开始时间<? AND 当前状态='已发布'",row.医生ID,months[0],months[2]+'-32');
    for(const group of activeGroups){const ok=this.s.one("SELECT f.费用分摊ID FROM 费用分摊 f JOIN 分摊依据 b ON b.费用分摊ID=f.费用分摊ID JOIN 月度费用 c ON c.月度费用ID=b.月度费用ID WHERE f.季度绩效ID=? AND f.月份=? AND c.诊所ID=? AND f.当前状态='已确认'",row.季度绩效ID,group.月份,group.诊所ID);if(!ok)missing.push('医生'+row.医生ID+' '+group.诊所ID+'店'+group.月份+'缺已确认分摊');}
    const ops=this.s.all("SELECT 每人份额 FROM 费用分摊 WHERE 季度绩效ID=? AND 当前状态='已确认'",row.季度绩效ID).reduce((a,x)=>a+cents(x.每人份额),0n);
    this.s.update('季度绩效',row.季度绩效ID,{收入:decimal(revenue,2),耗材成本:decimal(cost),运营费用:decimal(ops,2)});company+=revenue-roundDivide(cost,100n)-ops;
  }
  if(p.操作==='发布'){
    requireThat(p.确认资料完整===true,'发布前须确认资料完整');requireThat(!missing.length,'不能发布，缺项：'+missing.join('；'));requireThat(p.基金口径确认===true,'公司净利润与10%基金口径须最终确认');
    for(const row of rows)this.s.update('季度绩效',row.季度绩效ID,{当前状态:'已发布'});
  }else requireThat(p.操作==='计算','未知绩效操作');
  const residual=rows.reduce((sum,row)=>sum+this.s.all("SELECT 舍入差额 FROM 费用分摊 WHERE 季度绩效ID=? AND 当前状态='已确认'",row.季度绩效ID).reduce((a,x)=>a+cents(x.舍入差额),0n),0n);company-=residual;
  return {季度:q,公司净利润:decimal(company,2),公司运营费用舍入差额:decimal(residual,2),基金10百分比口径:decimal(roundDivide(company,10n),2),说明:company<0n?'负利润如实展示，不自动分配奖金':'基金仅展示公司口径，不自动分配个人奖金',缺项:missing,状态:p.操作==='发布'?'已发布':'待核对',明细:rows.map(x=>this.s.get('季度绩效',x.季度绩效ID))};
 }
 allocate(user,p){
  const clinic=num(p,'诊所ID'),month=required(p,'月份');this.scope(user,clinic);requireThat(/^\d{4}-\d{2}$/.test(month),'月份格式无效');required(p,'核验依据');const doctors=ids(p.医生ID列表);requireThat(doctors.length>0,'参与人数不能为零');
  const costs=this.s.all('SELECT * FROM 月度费用 WHERE 诊所ID=? AND 月份=?',clinic,month);requireThat(costs.length>0,'缺少已核对月度费用依据');const total=sumCents(costs),count=BigInt(doctors.length),share=roundDivide(total,count),diff=total-share*count;
  const q=month.slice(0,4)+'-Q'+Math.ceil(+month.slice(5)/3);const result=[];
  const prior=this.s.all("SELECT DISTINCT f.费用分摊ID FROM 费用分摊 f JOIN 季度绩效 q ON q.季度绩效ID=f.季度绩效ID JOIN 分摊依据 b ON b.费用分摊ID=f.费用分摊ID JOIN 月度费用 c ON c.月度费用ID=b.月度费用ID WHERE c.诊所ID=? AND f.月份=? AND f.当前状态='已确认' AND q.当前状态!='已发布'",clinic,month);
  prior.forEach(x=>this.s.update('费用分摊',x.费用分摊ID,{当前状态:'已替代'}));
  for(const doctor of doctors){this.s.get('医生',doctor);const draft=this.s.one("SELECT * FROM 季度绩效 WHERE 医生ID=? AND 季度=? AND 当前状态!='已发布' ORDER BY 发布版本 DESC LIMIT 1",doctor,q);requireThat(draft,'先由总部按UC18建立季度待核对草稿');
    const old=this.s.all("SELECT DISTINCT f.* FROM 费用分摊 f JOIN 分摊依据 b ON b.费用分摊ID=f.费用分摊ID JOIN 月度费用 c ON c.月度费用ID=b.月度费用ID WHERE f.季度绩效ID=? AND f.月份=? AND c.诊所ID=? AND f.当前状态='已确认'",draft.季度绩效ID,month,clinic);
    old.forEach(x=>this.s.update('费用分摊',x.费用分摊ID,{当前状态:'已替代'}));
    const id=this.s.insert('费用分摊',{医生ID:doctor,季度绩效ID:draft.季度绩效ID,月份:month,参与人数:doctors.length,每人份额:decimal(share,2),舍入差额:decimal(result.length===0?diff:0n,2),当前状态:'已确认'});for(const c of costs)this.s.insert('分摊依据',{月度费用ID:c.月度费用ID,费用分摊ID:id});result.push({费用分摊ID:id,医生ID:doctor,每人份额:decimal(share,2)});
  }
  return {诊所ID:clinic,月份:month,费用总额:decimal(total,2),参与人数:doctors.length,舍入差额:decimal(diff,2),核对合计:decimal(share*count+diff,2),明细:result};
 }
 adjustBill(user,p){
  const b=this.bill(user,num(p,'结算ID')),amount=positive(p.金额,2);required(p,'原因');required(p,'核验依据');required(p,'凭据编号');
  const prior=this.findVoucher('UC41',p.凭据编号);if(prior){requireThat(prior._operation===p.操作,'同一凭据不能用于不同操作',409);if(prior.冲销ID){const old=this.s.get('冲销',prior.冲销ID);requireThat(old.结算ID===b.结算ID&&cents(old.金额)===cents(amount),'冲销凭据内容不一致',409);}else{const old=this.s.get('退款',prior.退款ID),paid=this.s.get('收款',old.收款ID);requireThat(paid.结算ID===b.结算ID&&cents(old.金额)===cents(amount),'退款凭据内容不一致',409);}const {_operation,...result}=prior;return {...result,重复:true,...this.balance(b.结算ID)};}
  if(p.操作==='冲销'){requireThat(cents(amount)<=cents(b.应收净额),'冲销超过应收净额');const id=this.s.insert('冲销',{结算ID:b.结算ID,金额:amount,原因:p.原因,确认时间:now()});return {冲销ID:id,...this.balance(b.结算ID)};}
  const receipt=this.s.get('收款',num(p,'收款ID'));requireThat(receipt.结算ID===b.结算ID,'收款不属于当前结算');const paidRefunds=sumCents(this.s.all("SELECT 金额 FROM 退款 WHERE 收款ID=? AND 当前状态='已执行'",receipt.收款ID));requireThat(cents(amount)<=cents(receipt.金额)-paidRefunds,'退款超过原收款可退余额');
  requireThat(['登记待退','执行退款'].includes(p.操作),'未知财务更正操作');const executed=p.操作==='执行退款';let at=null;if(executed){at=timestamp(required(p,'实际退款时间'));requireThat(at<=now(),'只能登记已实际发生的退款');}
  if(p.退款ID){const old=this.s.get('退款',+p.退款ID);requireThat(old.收款ID===receipt.收款ID&&old.当前状态==='待办理'&&cents(old.金额)===cents(amount),'原待退记录不匹配或已执行');this.s.update('退款',old.退款ID,{当前状态:executed?'已执行':'待办理',实际退款时间:at,办理说明:p.原因+'；凭据：'+p.凭据编号});return {退款ID:old.退款ID,...this.balance(b.结算ID)};}
  const id=this.s.insert('退款',{收款ID:receipt.收款ID,金额:amount,实际退款时间:at,办理说明:p.原因+'；凭据：'+p.凭据编号,当前状态:executed?'已执行':'待办理'});return {退款ID:id,...this.balance(b.结算ID)};
 }
 handleRequest(user,p){
  const r=this.s.get('资料请求',num(p,'资料请求ID'));if(r.当前状态==='已办理')return {资料请求ID:r.资料请求ID,状态:r.当前状态,说明:r.处理说明};requireThat(['待核验','待补充核验'].includes(r.当前状态),'申请已撤销或不可办理');
  if(p.操作==='待补充核验'){this.s.update('资料请求',r.资料请求ID,{当前状态:'待补充核验',处理说明:required(p,'可提供范围')});return {资料请求ID:r.资料请求ID,状态:'待补充核验'};}
  required(p,'核验依据');required(p,'可提供范围');required(p,'保留说明');let publication=null;
  if(r.类型==='注销'){const accounts=this.s.all('SELECT 账号ID FROM 账号 WHERE 患者ID=?',r.患者ID);for(const a of accounts){this.s.update('账号',a.账号ID,{当前状态:'已注销'});this.s.run("UPDATE 访问授权 SET 当前状态='已撤销' WHERE 账号ID=?",a.账号ID);}}
  else {
    const allowed=['基本资料','过敏','预约','就诊','治疗','结算'];
    const scope=String(p.可提供范围).trim();
    const requested=scope==='本人资料'?allowed:[...new Set(scope.split(/[,，、\s]+/).filter(Boolean))];
    requireThat(requested.length&&requested.every(x=>allowed.includes(x)),'核准范围须为基本资料、过敏、预约、就诊、治疗、结算或本人资料');
    const all=this.patientExport(r.患者ID),map={基本资料:'患者',过敏:'过敏症',预约:'预约',就诊:'就诊',治疗:'治疗',结算:'结算'};
    publication=Object.fromEntries(requested.map(x=>[map[x],all[map[x]]]));
    this.s.run('INSERT INTO _request_publications (request_id,payload) VALUES (?,?)',r.资料请求ID,JSON.stringify(publication));
  }
  const explanation=JSON.stringify({可提供范围:p.可提供范围,保留说明:p.保留说明,办理时间:now()});this.s.update('资料请求',r.资料请求ID,{当前状态:'已办理',处理说明:explanation});return {资料请求ID:r.资料请求ID,状态:'已办理',导出:r.类型==='导出'?publication:null,说明:r.类型==='注销'?'已撤销账号访问，必要医疗结算记录保留':'已公布本次核准资料'};
 }
 publishedRequest(user,id){
  this.actor(user,'UC43');
  const r=this.s.one('SELECT 资料请求ID,类型,当前状态 FROM 资料请求 WHERE 资料请求ID=? AND 患者ID=?',id,user.patientId);
  requireThat(r,'未找到本人的资料申请',404);
  requireThat(r.当前状态==='已办理'&&['访问','导出'].includes(r.类型),'本申请没有可查看的资料结果',409);
  const row=this.s.one('SELECT payload FROM _request_publications WHERE request_id=?',id);
  requireThat(row,'这笔历史申请未保存可查看的资料，请重新提交访问申请',404);
  return {资料请求ID:id,类型:r.类型,资料:JSON.parse(row.payload)};
 }
 patientExport(pid){const patient=this.s.one('SELECT 患者ID,姓名,出生日期,账单地址,电话,邮箱 FROM 患者 WHERE 患者ID=?',pid);return {患者:patient,过敏症:this.s.all('SELECT a.名称,p.确认说明,p.确认来源 FROM 患者过敏 p JOIN 过敏症 a ON a.过敏症ID=p.过敏症ID WHERE p.患者ID=?',pid),预约:this.s.all('SELECT * FROM 预约 WHERE 患者ID=?',pid),就诊:this.s.all('SELECT * FROM 就诊 WHERE 患者ID=?',pid),治疗:this.s.all('SELECT t.* FROM 治疗 t JOIN 就诊 v ON v.就诊ID=t.就诊ID WHERE v.患者ID=?',pid),结算:this.s.all('SELECT b.* FROM 结算 b JOIN 就诊 v ON v.就诊ID=b.就诊ID WHERE v.患者ID=?',pid).map(b=>({...b,...this.balance(b.结算ID)}))};}
 catalog(user){
  const needed=new Set(definitions.filter(d=>d.执行者==='工作人员'?!!user.employeeId:user.roles.includes(d.执行者)).flatMap(d=>(forms[d.用例编号]?.fields||[]).map(f=>f.ref).filter(Boolean)));
  const clinics=this.s.all('SELECT * FROM 诊所').filter(c=>user.patientId||clinicAllowed(user,c.诊所ID));
  const shifts=this.s.all(`SELECT s.*,e.姓名 FROM 班次 s JOIN 员工 e ON e.员工ID=s.医生ID WHERE s.当前状态='已发布' ORDER BY CASE WHEN s.结束时间>=? THEN 0 ELSE 1 END,CASE WHEN s.结束时间>=? THEN s.开始时间 END ASC,s.开始时间 DESC`,now(),now()).filter(x=>user.patientId||clinicAllowed(user,x.诊所ID)).slice(0,3000);
  const appointments=this.listAppointments(user);const visits=this.listVisits(user),visitMap=new Map(visits.map(v=>[v.就诊ID,v]));const bids=this.s.all('SELECT * FROM 结算').filter(b=>visitMap.has(b.就诊ID)),billIds=new Set(bids.map(b=>b.结算ID));
  const result={clinics:clinics.map(c=>({value:c.诊所ID,label:`${String(c.诊所ID).padStart(2,'0')} · ${c.地址}`})),
    doctors:this.s.all('SELECT e.员工ID,e.姓名 FROM 医生 d JOIN 员工 e ON e.员工ID=d.员工ID').map(d=>({value:d.员工ID,label:d.员工ID+' · '+d.姓名})),
    shifts:shifts.map(s=>({value:s.班次ID,label:`${s.姓名} · ${s.开始时间.replace('T',' ')} / ${s.诊所ID}店`,record:s})),
    items:this.s.all('SELECT * FROM 治疗项目').map(x=>({value:x.治疗项目ID,label:x.名称+' · '+x.标准单位,record:x})),
    intents:this.s.all('SELECT * FROM 治疗项目').filter(x=>!this.stopped('治疗项目',x.治疗项目ID)).map(x=>({value:x.名称,label:x.名称+({'超声洁牙':'（洗牙）','树脂充填':'（补牙）'}[x.名称]||'')})),
    appointments:appointments.map(x=>({value:x.预约ID,label:`${x.患者姓名||''} · ${x.预约时间.replace('T',' ').slice(0,16)} · YY-${String(x.预约ID).padStart(6,'0')} · ${x.当前状态}`,record:x})),
    visits:visits.map(x=>({value:x.就诊ID,label:`${x.患者姓名||''} · ${x.签到时间.replace('T',' ').slice(0,16)} · JZ-${String(x.就诊ID).padStart(6,'0')} · ${x.当前状态}`,record:x})),
    bills:(needed.has('bills')?bids:[]).map(x=>({value:x.结算ID,label:(visitMap.get(x.就诊ID)?.患者姓名||'')+' · '+x.单号+' · 待收 ¥'+this.balance(x.结算ID).可收余额,record:{...x,...this.balance(x.结算ID)}})),requests:this.listRequests(user).map(x=>({value:x.资料请求ID,label:`#${x.资料请求ID} ${x.类型} ${x.当前状态}`}))};
  if(user.employeeId){Object.assign(result,{
    patients:this.s.all('SELECT 患者ID,姓名 FROM 患者').map(x=>({value:x.患者ID,label:x.患者ID+' · '+x.姓名})),
    employees:this.s.all('SELECT * FROM 员工').map(x=>({value:x.员工ID,label:x.姓名+' · YG-'+String(x.员工ID).padStart(6,'0'),record:x})),
    materials:this.s.all('SELECT * FROM 材料').map(x=>({value:x.材料ID,label:x.名称,record:x})),
    qualifications:this.s.all('SELECT 资格ID,名称 FROM 资格').map(x=>({value:x.资格ID,label:x.名称})),
    prices:this.s.all('SELECT p.*,i.名称 FROM 有效价格 p JOIN 治疗项目 i ON i.治疗项目ID=p.治疗项目ID').map(x=>({value:x.有效价格ID,label:`#${x.有效价格ID} ${x.名称} ${x.单位价格}元 ${x.生效开始}`})),
    costs:this.s.all('SELECT * FROM 月度费用').filter(x=>clinicAllowed(user,x.诊所ID)).map(x=>({value:x.月度费用ID,label:`#${x.月度费用ID} ${x.诊所ID}店 ${x.月份} ${x.类别} ${x.金额}元`,record:x})),
    treatments:(needed.has('treatments')?this.s.all('SELECT * FROM 治疗'):[]).filter(x=>visitMap.has(x.就诊ID)).map(x=>({value:x.治疗ID,label:(visitMap.get(x.就诊ID)?.患者姓名||'')+' · '+this.s.get('治疗项目',x.治疗项目ID).名称+' · ZL-'+String(x.治疗ID).padStart(6,'0')+' · JZ-'+String(x.就诊ID).padStart(6,'0'),record:x})),
    receipts:(needed.has('receipts')?this.s.all('SELECT * FROM 收款'):[]).filter(x=>billIds.has(x.结算ID)).map(x=>({value:x.收款ID,label:`#${x.收款ID} · ${x.金额}元`,record:x})),
    refunds:this.s.all('SELECT f.* FROM 退款 f JOIN 收款 p ON p.收款ID=f.收款ID').filter(x=>this.s.one('SELECT 结算ID FROM 收款 WHERE 收款ID=?',x.收款ID)&&bids.some(b=>b.结算ID===this.s.get('收款',x.收款ID).结算ID)).map(x=>({value:x.退款ID,label:`#${x.退款ID} · ${x.金额}元 ${x.当前状态}`})),
    notifications:this.s.all('SELECT * FROM 通知 ORDER BY 通知ID DESC LIMIT 200').filter(x=>appointments.some(a=>a.预约ID===x.预约ID)).map(x=>({value:x.通知ID,label:`#${x.通知ID} · 预约${x.预约ID} ${x.当前状态}`})),
    offline:this.s.all('SELECT 故障补录ID,当前状态 FROM 故障补录').map(x=>({value:x.故障补录ID,label:`#${x.故障补录ID} ${x.当前状态}`})),
  });if(user.roles.includes('接待人员')||user.roles.includes('总部管理人员')){result.recoveryAccounts=this.s.all("SELECT 账号ID,登录名,员工ID,患者ID FROM 账号 WHERE 当前状态='启用'").map(x=>({value:x.账号ID,label:x.登录名+' · '+(x.员工ID?'工作人员':'患者')}));result.financeAccounts=this.s.all("SELECT a.账号ID,a.登录名 FROM 账号 a JOIN 账号角色 ar ON ar.账号ID=a.账号ID JOIN 角色 r ON r.角色ID=ar.角色ID WHERE r.名称='财务人员' AND a.当前状态='启用'").map(x=>({value:x.账号ID,label:x.登录名}));}if(user.roles.includes('接待人员')||user.roles.includes('总部管理人员'))result.patientAccounts=this.s.all('SELECT 账号ID,登录名 FROM 账号 WHERE 患者ID IS NOT NULL').map(x=>({value:x.账号ID,label:x.账号ID+' · '+x.登录名}));}

  for(const key of Object.keys(result))if(!needed.has(key))delete result[key];
  return result;
 }
 appointmentScope(user){const where=[],params=[];if(user.patientId){where.push('a.患者ID=?');params.push(user.patientId);}else{if(user.clinicIds!=='all'){where.push(`s.诊所ID IN (${user.clinicIds.map(()=>'?').join(',')||'NULL'})`);params.push(...user.clinicIds);}if(user.roles.includes('医生')){where.push('s.医生ID=?');params.push(user.employeeId);}}return {where,params};}
 listAppointments(user,{q='',date:dateFilter='',offset=0,limit=1000}={}){const {where,params}=this.appointmentScope(user);if(q){where.push('(p.姓名 LIKE ? OR a.治疗意向 LIKE ? OR CAST(a.预约ID AS TEXT)=?)');params.push('%'+q+'%','%'+q+'%',q);}if(dateFilter){where.push('a.预约时间>=? AND a.预约时间<?');params.push(dateFilter,dateFilter+'T24:00:00');}return this.s.all('SELECT a.*,s.诊所ID,s.医生ID,e.姓名 医生姓名,p.姓名 患者姓名 FROM 预约 a JOIN 班次 s ON s.班次ID=a.班次ID JOIN 员工 e ON e.员工ID=s.医生ID JOIN 患者 p ON p.患者ID=a.患者ID'+(where.length?' WHERE '+where.join(' AND '):'')+' ORDER BY a.预约时间 DESC LIMIT ? OFFSET ?',...params,limit,offset);}
 listVisits(user){return this.s.all('SELECT v.*,p.姓名 患者姓名,e.姓名 医生姓名 FROM 就诊 v JOIN 患者 p ON p.患者ID=v.患者ID JOIN 员工 e ON e.员工ID=v.医生ID ORDER BY v.就诊ID DESC').filter(v=>user.patientId?v.患者ID===user.patientId:clinicAllowed(user,v.诊所ID)&&(!user.roles.includes('医生')||v.医生ID===user.employeeId));}
 listRequests(user){return this.s.all('SELECT * FROM 资料请求 ORDER BY 资料请求ID DESC').filter(x=>!user.patientId||x.患者ID===user.patientId);}
 list(user,uc,options={}){
  this.actor(user,uc);
  if(['UC07','UC08','UC09','UC10','UC11','UC19','UC24','UC25','UC26','UC27','UC38','UC39'].includes(uc))return this.listAppointments(user,options);
  if(['UC12','UC13','UC40','UC16'].includes(uc))return this.listVisits(user).map(v=>({...v,治疗:this.s.all('SELECT t.*,i.名称 FROM 治疗 t JOIN 治疗项目 i ON i.治疗项目ID=t.治疗项目ID WHERE t.就诊ID=?',v.就诊ID),更正:this.s.all('SELECT * FROM 更正 WHERE 就诊ID=?',v.就诊ID)}));
  if(['UC14','UC15','UC41'].includes(uc)){const visits=new Map(this.listVisits(user).map(v=>[v.就诊ID,v]));return this.s.all('SELECT * FROM 结算 ORDER BY 结算ID DESC').filter(b=>visits.has(b.就诊ID)).map(b=>{const v=visits.get(b.就诊ID),balance=this.balance(b.结算ID);return {...b,...balance,患者姓名:v.患者姓名,医生姓名:v.医生姓名,结算状态:cents(balance.可收余额)===0n?'已结清':'待结清',收款:this.s.all('SELECT * FROM 收款 WHERE 结算ID=?',b.结算ID)};});}
  if(['UC04','UC05','UC30'].includes(uc))return this.s.all('SELECT * FROM 患者').map(p=>({...p,过敏确认:this.s.all('SELECT a.名称,p.确认说明,p.确认来源 FROM 患者过敏 p JOIN 过敏症 a ON a.过敏症ID=p.过敏症ID WHERE p.患者ID=?',p.患者ID),过敏症:this.s.all('SELECT a.名称 FROM 患者过敏 x JOIN 过敏症 a ON a.过敏症ID=x.过敏症ID WHERE x.患者ID=?',p.患者ID).map(x=>x.名称).join('、')||'未确认'}));
  const tables={UC01:'诊所',UC02:'账号',UC03:'有效价格',UC06:'班次',UC17:'月度费用',UC18:'季度绩效',UC20:'医生资格',UC21:'审计轨迹',UC23:'班次',UC28:'材料',UC29:'费用分摊',UC31:'医生资格',UC33:'营业规则',UC34:'营业规则',UC35:'营业规则',UC37:'运营策略',UC42:'通知',UC43:'资料请求',UC44:'账号',UC45:'故障补录',UC47:'资料请求'};
  const table=tables[uc];if(!table)return [];
  let rows=this.s.all(`SELECT * FROM "${table}"`);
  if(uc==='UC33')rows=rows.filter(x=>x.例外日期===null);
  if(['UC34','UC35'].includes(uc))rows=rows.filter(x=>x.例外日期!==null);
  if(table==='账号')rows=rows.map(redactAccount).filter(x=>uc==='UC02'?!!x.员工ID:!!(x.患者ID||x.员工ID));
  if(table==='资料请求')rows=rows.filter(x=>!user.patientId||x.患者ID===user.patientId);
  if(table==='诊所'||rows[0]?.诊所ID)rows=rows.filter(x=>user.patientId||clinicAllowed(user,x.诊所ID));
  if(table==='通知'){const a=this.listAppointments(user);rows=rows.filter(x=>a.some(y=>y.预约ID===x.预约ID));}
  if(table==='季度绩效')rows=rows.map(x=>({...x,净利润:decimal(cents(x.收入)-roundDivide(scaled(x.耗材成本),100n)-cents(x.运营费用),2)}));
  return rows;
 }
 dashboard(user){
  const visits=this.listVisits(user),today=day(),todays=this.listAppointments(user,{date:today});
  const visitIds=new Set(visits.map(v=>v.就诊ID)),bills=this.s.all('SELECT * FROM 结算').filter(b=>visitIds.has(b.就诊ID)),balances=bills.map(b=>this.balance(b.结算ID));let received=0n,outstanding=0n;
  balances.forEach(n=>{received+=cents(n.已收净额);outstanding+=cents(n.可收余额);});
  return {日期:today,今日预约:todays.length,待接诊:visits.filter(v=>v.当前状态==='接诊中'&&v.签到时间.startsWith(today)).length,累计就诊:visits.length,已收净额:decimal(received,2),待收金额:decimal(outstanding,2),患者数:user.patientId?1:this.s.one('SELECT COUNT(*) n FROM 患者').n,医生数:this.s.one('SELECT COUNT(*) n FROM 医生').n,已结清:balances.filter(b=>cents(b.可收余额)===0n).length,诊所数:user.clinicIds==='all'?this.s.one('SELECT COUNT(*) n FROM 诊所').n:user.clinicIds.length,今日安排:todays,最近就诊:visits.slice(0,5),演示数据:true};
 }
}
