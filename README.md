# 安德鲁牙科连锁管理系统   期末课程作业
信管T2401 聂嘉乐 8214240424

系统分析与设计课程项目。工作人员使用五个岗位网页，患者使用原生微信小程序。业务逻辑按课程设计书实现，使用SQLite关系数据库及Docker部署。

**[微信小程序体验](#微信小程序体验入口) · [最新版课程说明书 PDF](docs/source/安德鲁牙科系统分析与设计说明书.pdf) · [小程序界面预览](#小程序界面预览)**

## 访问入口

- 网页总入口 https://adcdentaldemo.com/
- 医生端 /doctor/，前台端 /reception/，财务端 /finance/，门店主管端 /manager/，总部端 /headquarters/
- 小程序源码位于 miniprogram，云端已部署并通过接口检查。

## 微信小程序体验入口

微信扫码进入 **系统分析与设计作业展示体验版**。本次体验版本为 **2026.11.28.11**。

<p align="left"><img src="docs/experience/wechat-trial-20261128.png" alt="系统分析与设计作业展示体验版二维码，12月5日前有效" width="300"></p>

二维码标注 **2026年12月5日前有效**。如提示无体验权限，请联系管理员添加体验成员。

患者可预约就诊、调整或取消预约，查看医生发布的治疗计划、本人历史账单，以及姓名、电话、邮箱、联系地址和过敏相关记录。

## 课程设计文档（最新版）

**[点击查看《安德鲁牙科系统分析与设计说明书》PDF · 219页](docs/source/安德鲁牙科系统分析与设计说明书.pdf)**

[下载最新版 PDF](docs/source/安德鲁牙科系统分析与设计说明书.pdf?raw=true)

此处提供本次提交的最新版完整说明书，可按目录查阅需求、用例及分析设计图。

## 小程序界面预览

以下图片截取自当前版本在微信开发者工具中的原生预览，使用课程患者账号（patient1、patient2）连接同一套线上服务；不是界面设计稿，手机显示以实际体验为准。

| 首页与服务入口 | 预约就诊 | 治疗计划 |
| --- | --- | --- |
| <img src="docs/experience/mini-20261128-home.png" alt="小程序首页：诊室配图和服务入口" width="230"> | <img src="docs/experience/mini-20261128-booking.png" alt="小程序预约：门店、日期和医生时段" width="230"> | <img src="docs/experience/mini-20261128-plan.png" alt="小程序治疗计划：医生方案和预估费用" width="230"> |
| **历史账单** | **本人资料** | **体验说明** |
| <img src="docs/experience/mini-20261128-bills.png" alt="小程序历史账单：实际项目与收款明细" width="230"> | <img src="docs/experience/mini-20261128-profile.png" alt="小程序个人中心：本人基本资料与过敏记录" width="230"> | 方案展示预估费用，账单展示实际费用；仅能查看本人记录。演示账号见下方，数据均为课程案例。 |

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
| 患者小程序 | patient1、patient2 | Demo@12345 |

仅使用虚构患者和门店数据。新建本地库的演示班次以初始化日期生成，后续排班由主管维护。

## 小程序运行

在微信开发者工具导入miniprogram目录。自己的账号需要获得该AppID的开发权限，独立复用项目时填写自己的AppID。在对应微信后台将https://adcdentaldemo.com配置为request合法域名，使用自己的服务器时同时修改miniprogram/app.js中的apiBase。开发者工具上传代码后，管理员在版本管理中选为体验版本，并添加体验成员。

## 其他配套资料

- [原始设计书Markdown](docs/design/系统分析与设计说明书.md)
- [开发对应设计及交互附录](docs/design/设计说明书_开发对应版_20261103.md)
- [用例实现对应表](docs/用例实现对应表.md)
- [岗位操作说明](docs/操作与答辩说明.md)
- [Spec Kit规格、计划和任务](specs/001-adc-course-system/)
- [数据库建表SQL](database/schema.sql)
- [部署说明](deploy/README.md)

原设计用例编号包含UC01—UC47，缺UC36，共46项。治疗计划与患者账单的补充说明见[UC48—UC50说明](docs/治疗计划与患者账单新增用例_20261126.md)。其他配套资料用于说明实现与验证过程，课程说明书以页面上方的最新版PDF为准。

## 检查

```sh
node --test tests/*.test.mjs
node scripts/verify.mjs
```

自动化检查覆盖业务流程、权限、数据持久化及小程序页面逻辑。微信官方编译检查使用scripts/verify_wechat_compilers.py，工具路径可通过参数指定。手机显示效果及老师的实际体验权限需在微信中核验。


