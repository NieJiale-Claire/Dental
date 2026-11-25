import {businessHelp} from './business-help.mjs';
export const fieldLabel=name=>({预约额度:'每名患者待就诊预约上限（笔）',改约取消期限:'自助改约取消须提前（分钟）',通知重试限制:'单条通知失败重试上限（次）',患者ID:'患者',医生ID:'医生',员工ID:'员工',诊所ID:'门店',班次ID:'医生班次',预约ID:'预约记录',就诊ID:'就诊记录',治疗ID:'实际治疗记录',治疗项目ID:'治疗项目',资格ID:'资格类别',有效价格ID:'原收费价格',结算ID:'结算单',收款ID:'原收款凭据',退款ID:'待执行退款',材料ID:'材料',账号ID:'账号',角色ID:'岗位角色',角色ID列表:'岗位角色',医生ID列表:'参与医生',月度费用ID:'原费用凭据',通知ID:'通知任务',资料请求ID:'资料申请',故障补录ID:'故障记录',核验患者ID:'核验患者档案编号',授权诊所ID列表:'授权门店编号范围'}[name]||name);
export function formHelp(id){return businessHelp[id]||'核对并保存本次业务资料。';}
export function defaultValue(f,value,now){if(value!==undefined&&value!==null)return f.type==='date'?String(value).slice(0,10):f.type==='datetime-local'?String(value).replace(' ','T').slice(0,19):value;if(f.optional)return '';if(f.type==='date')return f.name==='出生日期'?'':now.slice(0,10);if(f.name==='单位数量')return 1;if(f.type==='datetime-local')return /签到|实施|发生|退款/.test(f.name)?now:'';if(f.type==='month')return now.slice(0,7);if(f.name==='季度')return now.slice(0,4)+'-Q'+Math.ceil(+now.slice(5,7)/3);return '';}
export function applyFormPolicy(form,id){const op=form.elements.操作?.value;const rules={
 UC01:{诊所ID:op!=='新增',地址:op!=='停用',主管姓名:op!=='停用',电话:op!=='停用',邮箱:op!=='停用',面积:op!=='停用'},
 UC02:{账号ID:op==='授权财务价格维护',有效开始:op==='授权财务价格维护',有效结束:op==='授权财务价格维护',员工ID:!['维护岗位范围','授权财务价格维护'].includes(op),登录名:!['维护岗位范围','授权财务价格维护'].includes(op),密码:op==='开通',角色ID列表:['开通','修改角色'].includes(op),角色ID:op==='维护岗位范围',授权诊所ID列表:op==='维护岗位范围',决策确认依据:['维护岗位范围','授权财务价格维护'].includes(op),工号:op==='开通',姓名:op==='开通',出生日期:op==='开通',家庭住址:op==='开通',电话:op==='开通',邮箱:op==='开通'},
 UC03:{治疗项目ID:['发布价格','停用项目'].includes(op),有效价格ID:op==='结束原价格',名称:op==='新增项目',标准单位:op==='新增项目',单位价格:['新增项目','发布价格'].includes(op),生效开始:['新增项目','发布价格'].includes(op),生效结束:op!=='停用项目'},
 UC12:{治疗ID:op==='修改未签署治疗',更正原因:op==='修改未签署治疗'},
 UC17:{月度费用ID:op==='更正',更正原因:op==='更正'},
 UC28:{材料ID:op==='维护成本',名称:op==='维护成本',计量单位:op==='维护成本',单位成本:op==='维护成本',成本有效开始:op==='维护成本',成本有效结束:op==='维护成本',治疗项目ID:op==='发布收费',有效价格ID:op==='结束原价格',单位价格:op==='发布收费',生效开始:op==='发布收费',生效结束:['发布收费','结束原价格'].includes(op)},
 UC39:{预约ID:op!=='加号',患者ID:op==='加号',治疗意向:op==='加号',特殊需求:op==='加号'},UC40:{追加内容:op==='追加更正',原因:op==='追加更正'},
 UC41:{收款ID:op!=='冲销',退款ID:op!=='冲销',实际退款时间:op==='执行退款'},
 UC43:{类型:op!=='撤销',请求范围:op!=='撤销',资料请求ID:op==='撤销'},
 UC45:{故障补录ID:op==='核对',故障开始:op!=='核对',故障结束:op!=='核对',实际发生时间:op!=='核对',凭据说明:op!=='核对'}}[id];
 for(const [key,show]of Object.entries(rules||{})){const label=form.querySelector(`[data-field="${key}"]`);if(label){label.hidden=!show;label.querySelectorAll('input,select,textarea').forEach(el=>el.disabled=!show);}}
 const need=(name,value)=>{const el=form.elements[name];if(el&&typeof el.required==='boolean')el.required=value&&!el.disabled;};
 if(id==='UC03')need('生效结束',op==='结束原价格');
 if(id==='UC02'){need('员工ID',op!=='开通'&&!['维护岗位范围','授权财务价格维护'].includes(op));for(const n of ['登录名','密码','工号','姓名','出生日期','家庭住址','电话','邮箱'])need(n,op==='开通'||n==='登录名');for(const n of ['账号ID','有效开始','有效结束','决策确认依据'])need(n,op==='授权财务价格维护'||n==='决策确认依据'&&op==='维护岗位范围');}
 if(id==='UC12'){need('治疗ID',op==='修改未签署治疗');need('更正原因',op==='修改未签署治疗');}
 if(id==='UC17'){need('月度费用ID',op==='更正');need('更正原因',op==='更正');}
 if(id==='UC41'){need('实际退款时间',op==='执行退款');need('收款ID',op!=='冲销'&&!form.elements.退款ID?.value);}
 if(id==='UC28'){for(const n of ['单位成本','成本有效开始'])need(n,op==='维护成本');for(const n of ['治疗项目ID','单位价格','生效开始'])need(n,op==='发布收费');need('有效价格ID',op==='结束原价格');need('生效结束',op==='结束原价格');need('名称',op==='维护成本'&&!form.elements.材料ID.value);need('计量单位',op==='维护成本'&&!form.elements.材料ID.value);}
 if(id==='UC31'){const qualification=!!(form.elements.资格ID.value||form.elements.资格名称.value.trim());for(const n of ['证书编号','取得日期','到期日期'])need(n,qualification);}
 if(id==='UC05'){need('确认说明',!!form.elements.过敏症名称.value.trim());need('确认来源',!!form.elements.过敏症名称.value.trim());}
 for(const field of form.querySelectorAll('[data-field]')){const el=field.querySelector('input,select,textarea'),caption=field.querySelector(':scope > span');if(!el||!caption||field.hidden||['checkbox','roles','doctors'].includes(el.type)||field.querySelector('fieldset'))continue;caption.textContent=fieldLabel(field.dataset.field)+(field.dataset.field==='实际用量'&&form.dataset.materialUnit?'（'+form.dataset.materialUnit+'）':'')+(el.required?'':'（可选）');if(el.tagName==='SELECT'&&el.options[0]?.value==='')el.options[0].textContent=field.dataset.field==='治疗意向'?(el.required?'请选择治疗项目':'不限项目 / 先咨询'):(el.required?'请选择':'不选择 / 新增');}
}
export function prefillSelection(form,id,name,catalog){const mapping={班次ID:'shifts',预约ID:'appointments',就诊ID:'visits',治疗ID:'treatments',结算ID:'bills',月度费用ID:'costs',员工ID:'employees',材料ID:'materials'};if(!mapping[name])return;const value=form.elements[name]?.value,row=catalog?.[mapping[name]]?.find(v=>String(v.value)===String(value))?.record;if(!row)return;
 if(id==='UC16'&&name==='材料ID'){const unit=row.计量单位||'份',fraction=['克','毫升','g','ml','mL'].includes(unit);form.dataset.materialUnit=unit;const amount=form.elements.实际用量;amount.step=fraction?'0.1':'1';amount.min=amount.step;amount.value='1';}
 const set=(key,value)=>{const el=form.elements[key];if(el&&value!==undefined&&value!==null&&key!==name)el.value=String(value);};
 if(name==='班次ID'){if(id==='UC06')for(const key of ['医生ID','诊所ID','开始时间','结束时间'])set(key,row[key]);else {set('预约时间',row.开始时间);const ms=Date.parse(row.开始时间+'+08:00')+30*60000;const end=new Date(ms+8*3600000).toISOString().slice(0,19);set('预计结束时间',end<row.结束时间?end:row.结束时间);}}
 if(name==='结算ID'&&id==='UC15')set('金额',row.可收余额);
 if(name==='材料ID'&&id==='UC28')for(const key of ['名称','计量单位','单位成本','成本有效开始','成本有效结束'])set(key,row[key]);
 if(name==='月度费用ID'&&id==='UC17')for(const key of ['诊所ID','月份','类别','金额','凭据来源'])set(key,row[key]);
 if(name==='员工ID'&&id==='UC31')for(const key of ['姓名','出生日期','家庭住址','电话','邮箱'])set(key,row[key]);
 if(name==='治疗ID'){const visit=catalog?.visits?.find(v=>String(v.value)===String(row.就诊ID))?.record;set('临床说明',visit?.临床说明);}
 if(name==='预约ID'&&id==='UC10')set('核验患者ID',row.患者ID);
 if(name!=='班次ID')for(const key of ['患者ID','班次ID','预约时间','预计结束时间','治疗意向','就诊ID','治疗项目ID','单位数量','实施时间','临床说明'])set(key,row[key]);
}
export function collectPayload(form,fields){const data=new FormData(form),p=Object.fromEntries(data);for(const f of fields){if(['roles','doctors'].includes(f.type))p[f.name]=data.getAll(f.name).join(',');if(f.type==='checkbox'&&!form.elements[f.name]?.disabled)p[f.name]=form.elements[f.name].checked;}for(const key of Object.keys(p))if(p[key]==='')delete p[key];return p;}
