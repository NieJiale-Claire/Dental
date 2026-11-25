import {fieldLabel} from './form-policy.mjs';
const records={患者ID:['DA','档案编号','patients'],预约ID:['YY','预约编号','appointments'],就诊ID:['JZ','就诊编号','visits'],治疗ID:['ZL','治疗编号','treatments'],结算ID:['JS','结算编号','bills'],收款ID:['SK','收款编号','receipts'],退款ID:['TK','退款编号','refunds'],医生ID:['YS','医生编号','doctors'],员工ID:['YG','员工编号','employees'],诊所ID:['MD','门店编号','clinics'],班次ID:['BC','班次编号','shifts'],材料ID:['CL','材料编号','materials'],治疗项目ID:['XM','项目编号','items'],资格ID:['ZG','资格编号','qualifications'],资料请求ID:['SQ','申请编号','requests'],通知ID:['TZ','通知编号','notifications'],故障补录ID:['GZ','故障编号','offline'],月度费用ID:['FY','费用编号','costs'],账号ID:['ZH','账号编号','recoveryAccounts']};
export const recordCode=(key,value)=>value==null||value===''?'—':records[key]?records[key][0]+'-'+String(value).padStart(6,'0'):String(value);
export const columnLabel=key=>records[key]?.[1]||fieldLabel(key);
export const canReadPublication=row=>Number.isInteger(Number(row.资料请求ID))&&Number(row.资料请求ID)>0&&row.当前状态==='已办理'&&['访问','导出'].includes(row.类型);
export function displayValue(key,value,row={},catalog={}){
 if(value==null||value==='')return '—';
 if(key==='已就诊')return Number(value)?'已签到':'尚未签到';
 const spec=records[key];if(!spec)return /时间/.test(key)?String(value).replace('T',' '):String(value);
 if(key==='医生ID'&&row.医生姓名)return row.医生姓名+' · '+recordCode(key,value);
 if(key==='患者ID'&&(row.患者姓名||row.姓名))return (row.患者姓名||row.姓名)+' · '+recordCode(key,value);
 if(key==='诊所ID'&&row.门店)return row.门店+' · '+recordCode(key,value);
 const option=catalog[spec[2]]?.find(x=>String(x.value)===String(value));
 if(option&&['医生ID','员工ID','诊所ID','材料ID','治疗项目ID','资格ID'].includes(key))return option.label.replace(/^\d+\s*·\s*/,'')+' · '+recordCode(key,value);
 return recordCode(key,value);
}
