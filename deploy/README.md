# 部署与数据维护

## Docker部署

在安装Docker Compose的服务器上传本仓库。复制.env.example为.env，设置DOMAIN为自己的域名并启用COOKIE_SECURE。确保域名已满足部署所在地的备案要求并解析到服务器。

```sh
docker compose --profile public up -d --build
```

Caddy代理到应用并管理HTTPS证书。应用的3210端口绑定127.0.0.1。数据库位于adc_data命名数据卷，更新时保持数据卷。

## 备份

使用SQLite在线备份接口取得一致副本，备份后检查integrity_check及foreign_key_check。scripts/backup.mjs用于本地库，scripts/backup_docker.mjs内的项目名校验为原开发环境try，在其他Compose项目使用时按实际项目名调整校验。

## 微信体验版更新

修改并验证代码后使用微信开发者工具上传。管理员在版本管理选取对应开发版本为体验版，按成员管理设置体验权限。微信后台配置服务器request合法域名。AppSecret和服务器登录凭据保存在各自平台，运行数据库和私密配置不提交到Git。
