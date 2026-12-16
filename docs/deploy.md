# EasyRSS 生产部署指南（Docker Compose）

## 1. 部署架构

EasyRSS 采用单容器一体化生产架构，基于 Node 24（`node:24-bookworm-slim`）多阶段构建：

- **构建阶段（`build`）**：使用 `pnpm` 工作区编译 `@easy-rss/shared`、`@easy-rss/web`（Vite 静态产物 + PWA 资源）与 `@easy-rss/server`（Hono API 服务），并编译 `better-sqlite3` 原生模块、剥离开发期依赖。
- **运行阶段（`runtime`）**：由单一 Node 24 进程同时托管 `/api/*` JSON 接口与 `/app/apps/web/dist` 前端静态资源（含 SPA 回退），监听 `8780` 端口。
- **数据持久化**：SQLite 数据库（WAL 模式）存放于容器 `/data/easy-rss.db`，通过宿主机 `./data:/data` 目录挂载持久化（包含阅读进度、文章缓存、译文缓存、Anki 句子复习卡与 MarginNote 脑图画板）。
- **健康检查**：容器内置 `HEALTHCHECK`，每 15 秒探测 `GET /api/health`（校验 HTTP 200 与 SQLite 读写连通性）。

---

## 2. 环境变量说明

在服务器部署目录（如 `/opt/easy-rss-read/.env`）创建运行时配置（**请勿将 `.env` 提交至代码仓库**）：

| 变量名 | 默认值 | 必填 | 说明 |
|---|---|---|---|
| `PORT` | `8780` | 否 | 服务监听端口（与 `docker-compose.yml` 映射端口一致） |
| `DB_PATH` | `/data/easy-rss.db` | 否 | 容器内 SQLite 数据库存储路径 |
| `WEB_DIST` | `/app/apps/web/dist` | 否 | 前端构建产物目录 |
| `FRESHRSS_URL` | `https://rss.spiralpuff.com` | 是 | FreshRSS 实例根地址 |
| `FRESHRSS_USER` | `""` | 是 | FreshRSS 登录用户名 / 邮箱 |
| `FRESHRSS_PASS` | `""` | 是 | FreshRSS HTTP Basic 登录密码 |
| `FRESHRSS_API_PASS` | `""` | 否 | 可选；填写后自动启用 FreshRSS Google Reader API 模式 |
| `AI_BASE_URL` | `""` | 否 | 可选；OpenAI 兼容接口地址（未配置时自动启用内置确定性清洗与翻译回退） |
| `AI_API_KEY` | `""` | 否 | 可选；OpenAI 兼容接口密钥 |
| `AI_MODEL` | `gpt-4o-mini` | 否 | 可选；LLM 模型名称 |

`.env` 示例模板：

```dotenv
PORT=8780
DB_PATH=/data/easy-rss.db
FRESHRSS_URL=https://rss.example.com
FRESHRSS_USER=reader@example.com
FRESHRSS_PASS=replace_with_your_password
```

---

## 3. 一键部署步骤

1. **同步代码至服务器**（例如 `/opt/easy-rss-read`）：

   ```bash
   rsync -az --delete \
     --exclude node_modules \
     --exclude '**/node_modules' \
     --exclude dist \
     --exclude '**/dist' \
     --exclude data \
     --exclude .env \
     --exclude e2e-artifacts \
     --exclude prototypes \
     ./ root@<SERVER_IP>:/opt/easy-rss-read/
   ```

2. **创建远端 `.env` 并放行防火墙端口**：

   ```bash
   ssh root@<SERVER_IP> 'cat > /opt/easy-rss-read/.env <<EOF
   PORT=8780
   DB_PATH=/data/easy-rss.db
   FRESHRSS_URL=https://rss.example.com
   FRESHRSS_USER=reader@example.com
   FRESHRSS_PASS=replace_with_your_password
   EOF
   chmod 600 /opt/easy-rss-read/.env
   ufw allow 8780/tcp || true'
   ```

3. **构建并后台启动容器**：

   ```bash
   ssh root@<SERVER_IP> 'cd /opt/easy-rss-read && docker compose up -d --build'
   ```

4. **验证健康状态与首轮同步**：

   ```bash
   docker compose ps
   curl -fsS http://<SERVER_IP>:8780/api/health
   curl -fsS -X POST http://<SERVER_IP>:8780/api/feeds/sync
   ```

---

## 4. 日常运维与升级命令

- **平滑升级（保留 `./data` SQLite 数据）**：

  ```bash
  cd /opt/easy-rss-read
  docker compose up -d --build
  docker image prune -f
  ```

- **查看实时日志**：

  ```bash
  cd /opt/easy-rss-read && docker compose logs -f --tail=100
  ```

- **备份 SQLite 数据**：

  ```bash
  cp -a /opt/easy-rss-read/data /opt/easy-rss-read/data.bak-$(date +%Y%m%d)
  ```
