# Implementation Plan: ADC课程系统

**Branch**: 001-adc-course-system | **Date**: 2026-10-31 | **Spec**: spec.md

## Summary
从原文转换、SQL结构与46用例追踪开始；实现带身份、业务事务和历史保留的统一后端，工作人员网页及原生微信小程序。

## Technical Context
- Language/Version: Node.js 24，JavaScript ESM；原生WXML/WXSS小程序。
- Primary Dependencies: Node内置HTTP、crypto、node:sqlite；尽量减少安装依赖，便于课程复现。
- Storage: SQLite，36张业务表保留中文表及字段名；_requests、_meta仅为技术设施并单独记录。
- Testing: node:test，HTTP集成、并发、金额与权限验证；浏览器及小程序验证分开记录。
- Target Platform: Windows本地、Docker Linux；微信开发工具及账号在外部准备。
- Project Type: 模块化后端与网页、小程序共用接口。
- Performance Goals: 按设计书15店10万预约50并发进行独立基准测试。
- Constraints: 不锁定付费厂商，不把模拟通知或本地页面当作真实上线。
- Scale/Scope: 46用例、36业务表、15店案例演示。

## Constitution Check
原稿不修改；全部编号原样保留；角色、事务、金额、状态与外部能力边界均检查。无已知违例。

## Project Structure
server/ 业务控制、数据库映射、身份与HTTP服务；web/ 岗位网页；miniprogram/ 患者端；database/schema.sql；tests/；scripts/；docs/；deploy/。

## Phase 0 Research
见 research.md。已选择原文明确允许的SQLite，减少外部依赖；金额使用整数缩放计算，不依赖浮点累加。

## Phase 1 Design
data-model.md保留字段；contracts/api.md定义身份、列表与各用例命令；quickstart.md规定复现路径。模型与权限通过后进入任务实施。

## Complexity Tracking
不采用微服务；36表与角色数来自原文。_requests负责持久幂等，_meta记录版本和演示标识，不增加业务能力。

## 分岗位网页实现补充

server/portals.mjs描述原角色与五个URL的映射，采用相同静态组件按URL呈现独立岗位界面；HTTP登录和每次接口访问核验入口角色。采用分端HttpOnly Cookie，在同一浏览器保存独立登录。五个新增演示账号复用原员工和角色，已有账号及患者Bearer兼容，不改36张业务表。

## 20261103原用例交互细化

UC35复用businessProposal计算预览与事务范围，web/closure.mjs逐条收集原处理字段；UC14小计在服务端计算，实际输出由接待反馈留审计；UC43原生profile页填写范围并页内两步核对。表示层补充写入附录D，原模型不变。备份当前容器使用scripts/backup_docker.mjs，不将Windows旧库当作当前数据源。
