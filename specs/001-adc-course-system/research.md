# Research decisions

1. Decision: Node24内置SQLite与HTTP。Rationale: 本机已实测可用；原文5.7明确附带SQL采用SQLite验证。Alternative: 独立MySQL增加课程环境负担，可后续迁移。
2. Decision: 原生微信小程序，与网页共用HTTP接口。Rationale: 明确满足教师的终端要求。Alternative: 手机网页只能作为本地联调，不计小程序真机完成。
3. Decision: 资金用BigInt缩放四位中间值及两位边界金额。Rationale: 快照精度及舍入可复核。Alternative: JS浮点直接累加不满足金额一致性。
4. Decision: 安全会话凭据摘要、数据库访问授权及服务端角色控制。Rationale: 对应UC32/46和账号角色表。
5. Decision: Docker Compose及Caddy HTTPS作为传统服务器部署方案。Rationale: 老师要求Docker及域名；现阶段用户无服务器，先提供可复现包，不假称上线。
6. Decision: 不沿用历史项目。Rationale: 本次46用例与历史59功能不同，需从原始规约逐条验证。
