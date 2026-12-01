# 阅读档案管理

公开站点仍由 GitHub Pages 提供，所有数据仍是仓库里的 JSON，不使用 D1 或数据库。`curioflow-admin.<your-domain>` 只承载管理界面：

- Cloudflare Access 要求邮箱登录，策略只允许档案所有者。
- 本地 Node 服务校验 Access 签发的 JWT 后再读写 GitHub。
- 标记已读/待读更新 `docs/data/library.json` 或 `docs/articles/index.json`；删除扩展收藏时同时移除正文文件。
- 每次变更用 GraphQL 单次提交，遇到分支并发更新会基于新版本重试。

## 运行

服务只监听 `127.0.0.1:39292`，Cloudflare Tunnel 提供 HTTPS 入口。运行文件放在 `~/.local/share/curioflow-archive-admin/current/`，配置放在 `~/.config/curioflow-archive-admin/`（`0700`，文件 `0600`）：

| 变量 | 说明 |
| --- | --- |
| `ADMIN_EMAIL` | 唯一允许登录的邮箱 |
| `ACCESS_ISSUER` | `https://<team>.cloudflareaccess.com` |
| `ACCESS_AUDIENCE` | Access 应用的 Audience (AUD) 标签 |
| `ADMIN_ORIGIN` | 管理站 HTTPS 源，用于同源校验 |
| `ARCHIVE_URL` | 公开阅读站地址 |
| `ARCHIVE_REPO` / `ARCHIVE_BRANCH` | 目标仓库与分支 |

GitHub 凭据沿用本机 credential helper；服务不把令牌发给浏览器。测试令牌只用于验证，验证后应删除对应的 Access 策略与服务令牌。

## 边界

管理站写入 GitHub 后，Pages 还需要一次部署；页面会提示“已提交”。删除只影响当前 JSON 和正文文件，Git 历史与缓存仍可能保留旧内容。
