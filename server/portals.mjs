import {requireThat,hashPassword} from './db.mjs';
import {principal} from './auth.mjs';

// These are entry points for the original actors, not additional business roles.
export const portals=[
 {id:'doctor',name:'医生端',role:'医生',home:'clinical',description:'本人接诊、实际治疗、材料耗用及签署更正',login:'doctor.web',password:'Doctor@12345',sourceLogin:'doctor'},
 {id:'reception',name:'前台端',role:'接待人员',home:'appointments',description:'患者建档、预约到诊、结算单及通知核对',login:'reception.web',password:'Reception@12345',sourceLogin:'reception'},
 {id:'finance',name:'财务端',role:'财务人员',home:'finance',description:'实际收退款、材料成本及月度费用分摊',login:'finance.web',password:'Finance@12345',sourceLogin:'finance'},
 {id:'manager',name:'门店主管端',role:'诊所主管',home:'scheduling',description:'营业时间、跨店班次及现场接诊安排',login:'manager.web',password:'Manager@12345',sourceLogin:'manager'},
 {id:'headquarters',name:'总部端',role:'总部管理人员',home:'reports',description:'连锁门店、人员授权、策略及季度核算',login:'headquarters.web',password:'Headquarters@12345',sourceLogin:'headquarters'},
];
export function getPortal(id){const p=portals.find(p=>p.id===id);requireThat(p,'未知岗位入口',400);return p;}
export function assertPortal(user,id){if(!id)return;const p=getPortal(id);requireThat(!!user.employeeId&&user.roles.includes(p.role),`此账号无权进入${p.name}，请使用对应岗位账号`,403);}
export function portalPrincipal(store,user,id){if(!id)return user;assertPortal(user,id);return {...user,...principal(store,store.get('账号',user.id),getPortal(id).role)};}
export function publicPortals(demo=false){return {demo,portals:portals.map(({password,login,sourceLogin,...p})=>({...p,path:`/${p.id}/`,...(demo?{demoAccount:{login,password}}:{})}))};}
export function ensurePortalDemoAccounts(store){
 if(store.one('SELECT value FROM _meta WHERE key=?','demo')?.value!=='true')return;
 store.tx(()=>{for(const p of portals){
  if(store.one('SELECT 账号ID FROM 账号 WHERE 登录名=?',p.login))continue;
  const source=store.one('SELECT * FROM 账号 WHERE 登录名=?',p.sourceLogin),role=store.one('SELECT 角色ID FROM 角色 WHERE 名称=?',p.role);
  if(!source||!role)continue;
  const id=store.insert('账号',{员工ID:source.员工ID,患者ID:null,登录名:p.login,凭据验证说明:'分岗位网页课程演示账号',启用开始:'2020-01-01',启用结束:null,当前状态:'启用',密码摘要:hashPassword(p.password)});
  store.insert('账号角色',{账号ID:id,角色ID:role.角色ID});
 }});
}
