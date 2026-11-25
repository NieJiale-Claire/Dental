// Every command belongs to the unique actor in the source specification.
const f=(name,type='text',options={})=>({name,type,...options});
const id=(name,ref,optional=false)=>f(name,'select',{ref,optional});
const choice=(name,values)=>f(name,'select',{values});
const note=f('核验依据','textarea');
const period=[f('开始时间','datetime-local'),f('结束时间','datetime-local')];
const pat=[f('姓名'),f('出生日期','date'),f('账单地址'),f('电话','tel'),f('邮箱','email',{optional:true}),f('紧急联系人姓名'),f('紧急联系电话','tel')];
const booking=[id('患者ID','patients'),id('班次ID','shifts'),f('预约时间','datetime-local'),f('预计结束时间','datetime-local'),id('治疗意向','intents'),f('特殊需求','text',{optional:true})];
const move=[id('预约ID','appointments'),id('班次ID','shifts'),f('预约时间','datetime-local'),f('预计结束时间','datetime-local'),f('原因')];
export const forms={
 UC01:{fields:[choice('操作',['新增','修改','停用']),id('诊所ID','clinics',true),f('地址'),f('主管姓名'),f('电话'),f('邮箱','email'),f('面积','number',{step:'0.01'})]},
 UC02:{fields:[choice('操作',['开通','修改角色','停用','维护岗位范围','授权财务价格维护']),id('账号ID','financeAccounts',true),f('有效开始','date',{optional:true}),f('有效结束','date',{optional:true}),id('员工ID','employees',true),f('登录名','text',{optional:true}),f('密码','password',{optional:true}),f('角色ID列表','roles',{optional:true}),f('角色ID','number',{optional:true}),f('授权诊所ID列表','text',{optional:true,hint:'如1,2,3；all表示全部。调整将影响该岗位所有账号。'}),f('决策确认依据','textarea',{optional:true}),f('工号','text',{optional:true}),f('姓名','text',{optional:true}),f('出生日期','date',{optional:true}),f('家庭住址','text',{optional:true}),f('电话','tel',{optional:true}),f('邮箱','email',{optional:true})]},
 UC03:{fields:[choice('操作',['新增项目','发布价格','结束原价格','停用项目']),id('治疗项目ID','items',true),id('有效价格ID','prices',true),f('名称','text',{optional:true}),f('标准单位','text',{optional:true}),f('单位价格','number',{step:'0.01'}),f('生效开始','datetime-local'),f('生效结束','datetime-local',{optional:true})]},
 UC04:{fields:pat},
 UC05:{fields:[id('患者ID','patients'),f('电话','tel'),f('邮箱','email',{optional:true}),f('账单地址'),f('紧急联系人姓名','text',{optional:true}),f('紧急联系电话','tel',{optional:true}),f('过敏症名称','text',{optional:true}),f('确认说明','textarea',{optional:true}),f('确认来源','text',{optional:true,hint:'例如患者本人陈述、既往病历'}),note]},
 UC06:{fields:[id('班次ID','shifts',true),id('医生ID','doctors'),id('诊所ID','clinics'),...period,f('技能要求','text',{optional:true,hint:'选择班次ID为调整，留空为新增'})]},
 UC07:{fields:booking},UC08:{fields:move},
 UC09:{fields:[id('预约ID','appointments'),f('原因')]},
 UC10:{fields:[id('预约ID','appointments'),f('核验患者ID','number'),f('签到时间','datetime-local'),note]},
 UC11:{fields:[id('预约ID','appointments'),f('说明')]},
 UC12:{fields:[choice('操作',['新增治疗','修改未签署治疗']),id('治疗ID','treatments',true),f('更正原因','textarea',{optional:true}),id('就诊ID','visits'),id('治疗项目ID','items'),f('单位数量','number',{step:'1',min:1,hint:'按所选项目的计价单位填写整数，例如1次或2颗牙。'}),f('实施时间','datetime-local'),f('临床说明','textarea')]},
 UC13:{fields:[id('就诊ID','visits'),f('确认完整','checkbox')]},
 UC14:{fields:[id('结算ID','bills'),choice('操作',['查询','生成打印内容']),f('输出结果','text',{optional:true,hint:'打印后可登记成功或失败原因'})]},
 UC15:{fields:[id('结算ID','bills'),f('金额','number',{step:'0.01'}),choice('方式',['现金','银行卡','线下已收转账']),f('实际发生时间','datetime-local'),f('凭据编号')]},
 UC16:{fields:[id('治疗ID','treatments'),id('材料ID','materials'),f('实际用量','number',{step:'1',min:1,hint:'按材料计量单位登记：套、支、份填整数；克、毫升可填一位小数。'}),f('发生时间','datetime-local'),f('核实单位成本','number',{step:'0.01',min:0,optional:true,hint:'单位：元/材料计量单位，精确到分。仅跨成本有效期时按凭据填写；有效期内自动采用材料成本。'}),note]},
 UC17:{fields:[choice('操作',['新增','更正']),id('月度费用ID','costs',true),id('诊所ID','clinics'),f('月份','month'),f('类别'),f('金额','number',{step:'0.01'}),f('凭据来源'),f('更正原因','text',{optional:true})]},
 UC18:{fields:[f('季度','text',{hint:'例如 2026-Q4'}),choice('操作',['建立草稿','计算','发布']),f('确认资料完整','checkbox'),f('基金口径确认','checkbox')]},
 UC19:{fields:[id('诊所ID','clinics'),f('开始日期','date'),f('结束日期','date')]},
 UC20:{fields:[f('技能','text',{optional:true}),f('查询日期','date')]},
 UC21:{fields:[f('开始日期','date'),f('结束日期','date'),f('用途'),choice('操作',['查询','导出'])]},
 UC22:{fields:[f('登录名'),f('密码','password'),...pat,f('联系验证码')]},
 UC23:{fields:[id('诊所ID','clinics'),f('日期','date'),id('治疗意向','intents',true)]},
 UC24:{fields:booking.filter(x=>x.name!=='患者ID')},UC25:{fields:move},UC26:{fields:[id('预约ID','appointments'),f('原因')]},UC27:{fields:[]},
 UC28:{fields:[choice('操作',['维护成本','核对收费','发布收费','结束原价格']),id('治疗项目ID','items',true),id('有效价格ID','prices',true),f('单位价格','number',{step:'0.01',optional:true}),f('生效开始','datetime-local',{optional:true}),f('生效结束','datetime-local',{optional:true}),id('材料ID','materials',true),f('名称','text',{optional:true}),f('计量单位','text',{optional:true}),f('单位成本','number',{step:'0.01',min:0,optional:true}),f('成本有效开始','date',{optional:true}),f('成本有效结束','date',{optional:true})]},
 UC29:{fields:[id('诊所ID','clinics'),f('月份','month'),f('医生ID列表','doctors',{ref:'doctors'}),note]},
 UC30:{fields:[id('账号ID','patientAccounts'),id('患者ID','patients'),note]},
 UC31:{fields:[id('员工ID','employees'),f('姓名','text',{optional:true}),f('出生日期','date',{optional:true}),f('家庭住址','text',{optional:true}),f('电话','tel',{optional:true}),f('邮箱','email',{optional:true}),id('资格ID','qualifications',true),f('资格名称','text',{optional:true}),f('专业类别','text',{optional:true}),f('证书编号','text',{optional:true}),f('取得日期','date',{optional:true}),f('到期日期','date',{optional:true})]},
 UC32:{fields:[]},
 UC33:{fields:[id('诊所ID','clinics'),f('星期','number',{hint:'0周日，1周一，…6周六'}),f('营业开始','time'),f('营业结束','time'),f('有效开始','date'),f('有效结束','date',{optional:true}),f('最终确认','checkbox')]},
 UC34:{fields:[id('诊所ID','clinics'),f('例外日期','date'),f('营业开始','time',{optional:true}),f('营业结束','time',{optional:true}),f('休息','checkbox'),f('最终确认','checkbox')]},
 UC35:{fields:[id('诊所ID','clinics'),f('例外日期','date'),f('营业开始','time',{optional:true}),f('营业结束','time',{optional:true}),f('休息','checkbox'),f('受影响处理','textarea',{hint:'JSON数组：[{"预约ID":1,"操作":"取消","原因":"停诊"}]'}),f('最终确认','checkbox')]},
 UC37:{fields:[f('预约额度','number'),f('改约取消期限','number',{hint:'分钟'}),f('通知重试限制','number'),f('生效开始','date'),f('生效结束','date',{optional:true}),f('迟到处理规则','textarea',{hint:'填写经核准的迟到处理规则；不能自行放宽已有预约承诺'}),f('决策确认依据')]},
 UC38:{fields:[...booking,f('代理人姓名'),f('关系说明'),f('有效开始','date'),f('有效结束','date'),f('可代理范围','text',{hint:'填写“预约”'}),note]},
 UC39:{fields:[choice('操作',['加号','迟到','延长']),...booking,id('预约ID','appointments',true),f('医生已确认','checkbox'),f('影响说明')]},
 UC40:{fields:[id('就诊ID','visits'),choice('操作',['签署','追加更正']),f('追加内容','textarea',{optional:true}),f('原因','text',{optional:true})]},
 UC41:{fields:[id('结算ID','bills'),choice('操作',['冲销','登记待退','执行退款']),id('收款ID','receipts',true),id('退款ID','refunds',true),f('金额','number',{step:'0.01'}),f('原因'),f('实际退款时间','datetime-local',{optional:true}),f('凭据编号'),note]},
 UC42:{fields:[id('通知ID','notifications'),choice('操作',['人工已联系','发送失败','受理无回执']),f('联系或回执依据')]},
 UC43:{fields:[choice('操作',['提交','撤销']),choice('类型',['访问','导出','注销']),f('请求范围','textarea',{optional:true}),id('资料请求ID','requests',true)]},
 UC44:{fields:[id('账号ID','recoveryAccounts'),f('新密码','password'),note]},
 UC45:{fields:[choice('操作',['登记','核对']),id('故障补录ID','offline',true),id('就诊ID','visits',true),f('故障开始','datetime-local'),f('故障结束','datetime-local'),f('实际发生时间','datetime-local'),f('凭据说明'),f('核对差异','textarea',{optional:true}),f('已核验','checkbox')]},
 UC46:{fields:[]},
 UC47:{fields:[id('资料请求ID','requests'),choice('操作',['办理','待补充核验']),f('可提供范围','textarea',{hint:'本人资料，或基本资料、过敏、预约、就诊、治疗、结算、账号访问等以逗号分隔'}),f('保留说明','textarea'),note]},
};
export const groups=[
 {name:'接待与患者',icon:'calendar',ids:['UC04','UC05','UC07','UC08','UC09','UC10','UC11','UC20','UC30','UC38','UC42','UC44','UC45','UC47']},
 {name:'临床工作台',icon:'tooth',ids:['UC12','UC13','UC16','UC40']},
 {name:'收费与成本',icon:'wallet',ids:['UC14','UC15','UC17','UC28','UC29','UC41']},
 {name:'营业与排班',icon:'clock',ids:['UC06','UC33','UC34','UC35','UC39']},
 {name:'总部管理',icon:'building',ids:['UC01','UC02','UC03','UC18','UC19','UC21','UC31','UC37']},
 {name:'患者自助',icon:'user',ids:['UC23','UC24','UC25','UC26','UC27','UC43']},
];
