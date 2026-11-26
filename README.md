# 安德鲁牙科连锁管理系统 · 期末课程作业

系统分析与设计课程项目。工作人员使用五个岗位网页，患者使用原生微信小程序。业务逻辑按课程设计书和原46项及新增3项用例实现，使用SQLite关系数据库及Docker部署。

## 访问入口

- 网页总入口 https://adcdentaldemo.com/
- 医生端 /doctor/，前台端 /reception/，财务端 /finance/，门店主管端 /manager/，总部端 /headquarters/
- 小程序源码位于 miniprogram，正式AppID为 wx39fe2d57e2b40a8a。新增治疗计划和账单版本为 0.1.20261126，云端已于2026年11月26日部署并通过接口检查，微信后台仍需将此版本选为体验版本，体验者由管理员在微信公众平台授权。

## 微信小程序体验入口

使用已获体验权限的微信账号扫码。二维码截图注明 **2026年12月2日前有效**，过期后需由管理员从微信公众平台获取并更新。

![系统分析与设计作业展示体验版二维码](docs/experience/wechat-trial-20261125.png)

扫码提示无权限时，请联系管理员添加体验成员。小程序仅包含课程虚构数据。

## 本地运行

安装Node.js 24及以上版本，在项目根目录运行

```sh
node server/main.mjs
```

打开 http://127.0.0.1:3210/。运行依赖使用Node.js内置模块，首次运行生成虚构课程数据，数据库保存在data目录。

Docker启动

```sh
docker compose up -d --build
```

配置公网域名时，将.env.example复制为.env，填写自己的域名，按部署说明启用gateway服务。更新应用时保留数据库数据卷。

## 演示账号

| 端 | 账号 | 密码 |
|---|---|---|
| 医生 | doctor.web | Doctor@12345 |
| 前台 | reception.web | Reception@12345 |
| 财务 | finance.web | Finance@12345 |
| 门店主管 | manager.web | Manager@12345 |
| 总部 | headquarters.web | Headquarters@12345 |
| 患者小程序 | patient1 | Demo@12345 |

仅使用虚构患者和门店数据。新建本地库的演示班次以初始化日期生成，后续排班由主管维护。

## 小程序运行

在微信开发者工具导入miniprogram目录。自己的账号需要获得该AppID的开发权限，独立复用项目时填写自己的AppID。在对应微信后台将https://adcdentaldemo.com配置为request合法域名，使用自己的服务器时同时修改miniprogram/app.js中的apiBase。开发者工具上传代码后，管理员在版本管理中选为体验版本，并添加体验成员。

## 文档

- [原始课程设计书Word](docs/source/design-20261030.docx)
- [原始设计书Markdown](docs/design/系统分析与设计说明书.md)
- [开发对应设计及交互附录](docs/design/设计说明书_开发对应版_20261103.md)
- [用例实现对应表](docs/用例实现对应表.md)
- [岗位操作说明](docs/操作与答辩说明.md)
- [Spec Kit规格、计划和任务](specs/001-adc-course-system/)
- [数据库建表SQL](database/schema.sql)
- [部署说明](deploy/README.md)

原编号包含UC01—UC47，缺UC36，共46项。本轮患者页面优化归入UC22—UC27、UC43和UC46。原Word与后续交互细化分别保存在以上对应文档中。

## 检查

```sh
node --test tests/*.test.mjs
node scripts/verify.mjs
```

自动化检查覆盖业务流程、权限、数据持久化及小程序页面逻辑。微信官方编译检查使用scripts/verify_wechat_compilers.py，工具路径可通过参数指定。手机显示效果及老师的实际体验权限需在微信中核验。

## 治疗计划与患者账单扩展

新增UC48医生制定并发布治疗计划、UC49患者查看并确认本人计划、UC50患者查看本人账单。原46项加扩展3项，共49项。增加care_plans及care_confirmations两张业务表，共38张。医生在临床工作台进入治疗计划，患者在小程序“我的—治疗计划与账单”操作。

[新增用例、数据模型及Word待补充内容](docs/治疗计划与患者账单新增用例_20261126.md)。原Word尚待合并此扩展。
