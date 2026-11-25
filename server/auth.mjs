import {randomBytes,scryptSync,timingSafeEqual,createHash} from 'node:crypto';
import {requireThat,hashPassword,now,day} from './db.mjs';
export const digest=x=>createHash('sha256').update(x).digest('hex');
export function verifyPassword(password,stored){if(!stored||!password)return false;const [salt,hash]=stored.split(':');if(!hash)return false;const a=Buffer.from(hash,'hex'),b=scryptSync(password,salt,64);return a.length===b.length&&timingSafeEqual(a,b);}
export function principal(s,account,roleName=null){
  const roles=s.all('SELECT r.* FROM 角色 r JOIN 账号角色 ar ON ar.角色ID=r.角色ID WHERE ar.账号ID=?',account.账号ID).filter(r=>!roleName||r.名称===roleName);
  let scope=new Set();let all=false;
  roles.forEach(r=>{try{const c=JSON.parse(r.授权范围).clinicIds;if(c==='all')all=true;else(c||[]).forEach(id=>scope.add(+id));}catch{}});
  return {id:account.账号ID,employeeId:account.员工ID,patientId:account.患者ID,login:account.登录名,
    name:account.员工ID?s.get('员工',account.员工ID).姓名:s.get('患者',account.患者ID).姓名,
    roles:roles.map(r=>r.名称),clinicIds:all?'all':[...scope]};
}
export function login(s,{login,password,audience}){
  requireThat(typeof login==='string'&&typeof password==='string','请输入账号和密码');
  const a=s.one('SELECT * FROM 账号 WHERE 登录名=?',login);
  requireThat(a&&verifyPassword(password,a.密码摘要)&&a.当前状态==='启用'&&(!a.启用开始||a.启用开始<=day())&&(!a.启用结束||a.启用结束>day()),'账号或密码错误，或账号不可用',401);
  requireThat(audience==='patient'?!!a.患者ID:!!a.员工ID,'请使用对应的患者或工作人员入口',403);
  const user=principal(s,a);requireThat(user.roles.length>0,'账号尚未取得岗位授权',403);
  const token=randomBytes(32).toString('hex');
  const expires=now(new Date(Date.now()+8*3600000));
  s.insert('访问授权',{账号ID:a.账号ID,有效开始:now(),有效结束:expires,授权范围:JSON.stringify({tokenHash:digest(token)}),当前状态:'有效'});
  s.insert('审计轨迹',{账号ID:a.账号ID,操作时间:now(),操作类型:a.患者ID?'UC46 登录':'UC32 登录',对象摘要:JSON.stringify({accountId:a.账号ID}),核验依据:'口令验证'});
  return {token,user};
}
export function authenticate(s,token){
  requireThat(token&&/^[a-f0-9]{64}$/.test(token),'请先登录',401);
  const h=digest(token),sessions=s.all('SELECT * FROM 访问授权 WHERE 当前状态=? AND 有效结束>?','有效',now());
  const session=sessions.find(x=>{try{return JSON.parse(x.授权范围).tokenHash===h;}catch{return false;}});
  requireThat(session,'登录已失效，请重新登录',401);
  const a=s.get('账号',session.账号ID);requireThat(a.当前状态==='启用'&&(!a.启用结束||a.启用结束>day()),'账号不可用',401);
  const user=principal(s,a);requireThat(user.roles.length>0,'岗位授权已撤销',403);return {...user,sessionId:session.访问授权ID};
}
export function logout(s,user){s.update('访问授权',user.sessionId,{当前状态:'已撤销'});}
export function clinicAllowed(user,id){return user.clinicIds==='all'||user.clinicIds.includes(+id);}
export function assertClinic(user,id){requireThat(clinicAllowed(user,id),'无权操作该诊所资料',403);}
export function allowUsecase(user,uc,definitions){
  const d=definitions.find(x=>x.用例编号===uc);requireThat(d,'未定义的用例',404);
  const actor=d.执行者;
  requireThat(actor==='工作人员'?!!user.employeeId:user.roles.includes(actor),'当前角色无权办理此用例',403);
  return d;
}
export function passwordPolicy(p){requireThat(typeof p==='string'&&p.length>=10&&p.length<=128,'密码长度须为10—128位');return hashPassword(p);}
