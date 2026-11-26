import {requireThat,now,scaled,decimal,lineCents} from './db.mjs';

const text = (value, label, max = 2000) => {
 const result = typeof value === 'string' ? value.trim() : '';
 requireThat(result && result.length <= max, '请填写有效的' + label);
 return result;
};

export class CareService {
 constructor(service) { this.service = service; this.s = service.s; }
 patient(user) { requireThat(user.patientId, '仅患者本人可访问', 403); }
 doctor(user) { requireThat(user.roles.includes('医生') && user.employeeId, '仅医生可办理治疗计划', 403); }
 plans(user) {
  if (user.patientId) return this.s.all("SELECT p.*,e.姓名 doctor,c.confirmed_at FROM care_plans p JOIN 员工 e ON e.员工ID=p.doctor_id LEFT JOIN care_confirmations c ON c.plan_id=p.id WHERE p.patient_id=? AND p.status='published' ORDER BY p.id DESC", user.patientId).map(p => this.view(p));
  this.doctor(user);
  return this.s.all('SELECT p.*,e.姓名 doctor,c.confirmed_at FROM care_plans p JOIN 员工 e ON e.员工ID=p.doctor_id LEFT JOIN care_confirmations c ON c.plan_id=p.id WHERE p.doctor_id=? ORDER BY p.id DESC', user.employeeId).map(p => this.view(p));
 }
 view(plan) {
  const items = JSON.parse(plan.items_json);
  return {id:plan.id,visitId:plan.visit_id,title:plan.title,explanation:plan.explanation,
   doctor:plan.doctor,status:plan.status,createdAt:plan.created_at,publishedAt:plan.published_at,
   confirmedAt:plan.confirmed_at || null,items,total:decimal(items.reduce((sum,i)=>sum+lineCents(i.quantity,i.price),0n),2)};
 }
 create(user,p) {
  this.doctor(user);
  const visit=this.service.visit(user,Number(p.visitId));
  requireThat(visit.医生ID===user.employeeId,'只能为本人接诊制定计划',403);
  const title=text(p.title,'计划标题',200), explanation=text(p.explanation,'计划说明');
  requireThat(Array.isArray(p.items)&&p.items.length>0&&p.items.length<=50,'请填写1至50项计划项目');
  const items=p.items.map(item=>{
   const project=this.s.get('治疗项目',Number(item.itemId));
   requireThat(!this.service.stopped('治疗项目',project.治疗项目ID),'项目已停用');
   const quantity=String(item.quantity), price=String(item.price);
   requireThat(scaled(quantity)>0n&&scaled(price)>=0n,'数量须大于零，预估单价不能为负');
   return {itemId:project.治疗项目ID,name:project.名称,unit:project.标准单位,quantity:decimal(scaled(quantity),4),price:decimal(scaled(price),4),subtotal:decimal(lineCents(quantity,price),2)};
  });
  requireThat(new Set(items.map(item=>item.itemId)).size===items.length,'相同项目请合并数量');
  return this.s.tx(()=>{
   const result=this.s.run("INSERT INTO care_plans(visit_id,patient_id,doctor_id,title,explanation,items_json,status,created_at) VALUES(?,?,?,?,?,?,'draft',?)",visit.就诊ID,visit.患者ID,user.employeeId,title,explanation,JSON.stringify(items),now());
   const id=Number(result.lastInsertRowid);
   this.service.audit(user,'UC48 创建治疗计划',{planId:id,visitId:visit.就诊ID});
   return {id,status:'draft'};
  });
 }
 publish(user,id) {
  this.doctor(user);
  return this.s.tx(()=>{
   const plan=this.s.one('SELECT * FROM care_plans WHERE id=? AND doctor_id=?',id,user.employeeId);
   requireThat(plan,'未找到本人治疗计划',404);
   this.service.visit(user,plan.visit_id);
   if(plan.status==='draft') {
    this.s.run("UPDATE care_plans SET status='published',published_at=? WHERE id=?",now(),id);
    this.service.audit(user,'UC48 发布治疗计划',{planId:id});
   }
   return {id,status:'published'};
  });
 }
 confirm(user,id) {
  this.patient(user);
  return this.s.tx(()=>{
   const plan=this.s.one("SELECT id FROM care_plans WHERE id=? AND patient_id=? AND status='published'",id,user.patientId);
   requireThat(plan,'未找到本人已发布计划',404);
   const previous=this.s.one('SELECT confirmed_at FROM care_confirmations WHERE plan_id=?',id);
   if(previous)return {id,confirmedAt:previous.confirmed_at};
   const at=now();
   this.s.run('INSERT INTO care_confirmations VALUES(?,?,?)',id,user.id,at);
   this.service.audit(user,'UC49 确认治疗计划',{planId:id});
   return {id,confirmedAt:at};
  });
 }
 bills(user) {
  this.patient(user);
  return this.s.all('SELECT b.*,e.姓名 doctor FROM 结算 b JOIN 就诊 v ON v.就诊ID=b.就诊ID JOIN 员工 e ON e.员工ID=v.医生ID WHERE v.患者ID=? ORDER BY b.结算ID DESC',user.patientId).map(b=>({
   id:b.结算ID,number:b.单号,doctor:b.doctor,
   balance:this.service.balance(b.结算ID),
   items:this.s.all('SELECT t.单位数量 quantity,t.执行时单价 price,i.名称 name,i.标准单位 unit FROM 治疗 t JOIN 治疗项目 i ON i.治疗项目ID=t.治疗项目ID WHERE t.就诊ID=?',b.就诊ID).map(i=>({...i,subtotal:decimal(lineCents(i.quantity,i.price),2)})),
   receipts:this.s.all('SELECT 金额 amount FROM 收款 WHERE 结算ID=?',b.结算ID)
  }));
 }
}
