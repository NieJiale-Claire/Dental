# Quickstart

前提：Node.js 24。无需安装npm依赖。

1. `node server/main.mjs`，首次启动建立SQLite及虚构演示数据。
2. 浏览器打开 http://localhost:3210，按演示账号说明登录对应岗位。
3. `node --test tests/*.test.mjs` 检查事务、权限及用例路径。
4. 微信开发工具导入miniprogram，配置开发接口；真实AppID和真机网络需另行准备。
5. 有Docker后 `docker compose up -d --build`，持久目录挂载到/data。

验收必须完成预约签到、治疗开单及收款；患者隔离；失败改约保留；签署后追加更正；退款上限；月度分摊及季度基金；重启记录保留。公网、小程序真机和Docker未实测时单独列待办。
