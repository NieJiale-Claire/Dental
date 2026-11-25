# HTTP Contract

- GET /api/health：服务及数据库状态，不泄露患者信息。
- POST /api/auth/login：login、password、audience(staff/patient)，返回受限会话；分别对应UC32/46。
- POST /api/auth/logout：撤销当前授权；GET /api/auth/me：当前身份及可用用例。
- POST /api/register：患者完整资料及联系验证，UC22；演示验证明确标识。
- GET /api/uc/{UC编号}：按角色及本人/门店范围查询用例数据。
- POST /api/uc/{UC编号}：按对应命令字段办理，必须request_id；事务写入业务及审计。
- GET /api/catalog：登录后可用的门店、医生、班次及服务目录，敏感字段按角色裁剪。
- GET /api/dashboard：当前身份范围的统计。
- GET /api/spec：用例目录与追踪状态，不返回原文私人资料。

命令返回JSON。400为字段或规则错误，401未登录，403权限不足，404对象不存在，409冲突。错误不产生部分业务。请求ID重用但内容不同必须拒绝。
会话通过HttpOnly Cookie或小程序Bearer传递；部署必须HTTPS。状态更改拒绝外站Origin。所有金额字段有明确单位，不能以客户端合计代替服务端计算。

## 分岗位入口与会话

- GET /api/portals：公开岗位路径、名称及职责；仅演示模式返回虚构演示凭据。
- 五个页面地址：/doctor/、/reception/、/finance/、/manager/、/headquarters/；总入口/保留。
- POST /api/auth/login可带portal；服务端校验原角色后发放adc_session_{portal}，失败时事务回滚不留会话。
- 岗位网页请求带X-ADC-Portal，读取对应HttpOnly Cookie并逐请求核验角色；不回退到其他端Cookie。Bearer仍有效，但也必须匹配所声明的岗位。
- /api/auth/logout只撤销当前端授权及对应Cookie。旧总入口adc_session及小程序接口兼容。

兼任多岗时，分端接口将principal限制为入口对应的原角色和该角色授权诊所，防止其他角色的门店范围混入当前岗位；综合入口仍按账号原有角色集合授权。

## 原UC35影响预览与UC14输出反馈

GET /api/scheduling/impact接收诊所ID、例外日期、营业开始/营业结束或休息=true，返回所选日期班次及受影响已预约记录。只允许原UC35执行者及授权诊所，预览不产生写入、审计或通知；最终POST UC35事务重新计算影响。

POST UC14支持原查询/生成打印内容，以及登记输出结果；登记时输出状态限成功、失败或取消并要求依据。项目小计由原执行时单价与单位数量按金额规则计算，结果留原审计，不新开结算。
