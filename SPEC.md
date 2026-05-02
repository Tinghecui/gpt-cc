# reclaude-clone — Wave 1 MVP 规格

> 这是 Wave 1 的**唯一权威设计文档**。所有 agent 必须严格按此实现，不要发明额外字段或路径。

## 目标

把 `gpt-cc`（LiteLLM 代理）包装成一个多租户 SaaS：用户能注册、登录、生成自己的 APIKey，用这个 key 让 Claude Code CLI 通过 LiteLLM 走 OpenAI/Anthropic 模型。

## 整体架构

```
浏览器 ──→ Vite Dev :5173 ──/api/*──→ FastAPI :8000 ─→ SQLite
                                          │
Claude Code CLI ──Bearer──→ LiteLLM :4000 ──校验/记账──→ FastAPI :8000
                              │
                              └─→ OpenAI / Anthropic
```

- **Frontend** Vite dev server :5173（开发期把 `/api/*` 代理到 :8000）
- **Backend** FastAPI :8000（业务 + 数据库 + 内部端点）
- **LiteLLM** 沿用 :4000（不动它本身，只加一个 hook 调 :8000 的内部端点）

## 技术栈

### Backend
- Python 3.11+ (gpt-cc 已要求 ≥3.8.1)
- **FastAPI** + **SQLModel**（SQLAlchemy 2 ORM 风格 + Pydantic v2 模型）
- **SQLite** (`reclaude-clone/backend/data/app.db`)，自动建表
- **passlib[argon2]** 密码哈希（argon2id）
- **python-jose[cryptography]** JWT（HS256）
- **httpx** 给内部调用用
- 邮件验证码 MVP 阶段**只打印到控制台**（不接 SMTP），返回结构里给一个 `dev_code` 字段方便前端联调（生产关掉）

### Frontend
- **Vite** + **React 18** + **TypeScript**
- **MUI v6** + **@mui/icons-material**
- **react-router-dom v6**
- **i18next** + **react-i18next**（语言：en / zh-CN，初始即可）
- **zustand** （auth store）
- **@tanstack/react-query** v5（接口请求缓存）
- **axios**（带拦截器自动加 Authorization）
- **react-hook-form** + **zod**（表单验证）
- **dayjs**（时间格式）

### 主题
- 主色：`#EC7E5B`（来自 reclaude.ai 的 `theme-color`）
- 暗色模式默认开启，但允许切换
- 字体：Inter / 系统字体

## 数据库 schema（SQLite）

所有表都用 `INTEGER PRIMARY KEY AUTOINCREMENT` 当 id（除非另说），所有时间字段统一 `DATETIME`，存 UTC ISO8601。

### `users`
| 列 | 类型 | 约束 | 说明 |
|---|---|---|---|
| id | INTEGER | PK | |
| email | TEXT | UNIQUE NOT NULL | 小写存储 |
| password_hash | TEXT | NOT NULL | argon2id |
| display_name | TEXT | | 默认 email 前缀 |
| avatar_url | TEXT | | |
| status | TEXT | NOT NULL DEFAULT 'active' | active / banned |
| plan | TEXT | NOT NULL DEFAULT 'free' | free / pro / max（MVP 不用） |
| created_at | DATETIME | NOT NULL | |
| updated_at | DATETIME | NOT NULL | |

### `email_codes`
| 列 | 类型 | 约束 | 说明 |
|---|---|---|---|
| id | INTEGER | PK | |
| email | TEXT | NOT NULL | 索引 |
| purpose | TEXT | NOT NULL | register / forgot_password |
| code_hash | TEXT | NOT NULL | sha256(code) |
| expires_at | DATETIME | NOT NULL | |
| consumed_at | DATETIME | | |
| created_at | DATETIME | NOT NULL | |

唯一约束：同 (email, purpose) 同一时间只允许一条 active（每次签发先把旧的 consumed_at 设为 NOW）。

### `api_keys`
| 列 | 类型 | 约束 | 说明 |
|---|---|---|---|
| id | INTEGER | PK | |
| user_id | INTEGER | FK→users.id NOT NULL | |
| name | TEXT | NOT NULL | 用户起的名字 |
| key_hash | TEXT | NOT NULL UNIQUE | sha256(plain key) |
| key_prefix | TEXT | NOT NULL | 前 8 位明文，列表展示 |
| masked | TEXT | NOT NULL | "rcl_xxxx…xxxx" 形式 |
| revoked_at | DATETIME | | |
| last_used_at | DATETIME | | |
| created_at | DATETIME | NOT NULL | |

明文 key 格式：`rcl_<32 个 base32 字符>`（例：`rcl_AAAABBBBCCCCDDDDEEEEFFFFGGGGHHHH`）。**只在创建时返回一次，落库只存 hash**。

### `usage_records`
| 列 | 类型 | 约束 | 说明 |
|---|---|---|---|
| id | INTEGER | PK | |
| user_id | INTEGER | FK NOT NULL | |
| api_key_id | INTEGER | FK | |
| requested_model | TEXT | NOT NULL | 客户端请求的模型名 |
| target_model | TEXT | | 实际调用模型 |
| input_tokens | INTEGER | NOT NULL DEFAULT 0 | |
| output_tokens | INTEGER | NOT NULL DEFAULT 0 | |
| cache_read_input_tokens | INTEGER | NOT NULL DEFAULT 0 | |
| cache_creation_input_tokens | INTEGER | NOT NULL DEFAULT 0 | |
| latency_ms | INTEGER | | |
| status | TEXT | NOT NULL DEFAULT 'ok' | ok / error |
| created_at | DATETIME | NOT NULL | |

## API 详细规格

**所有响应**统一信封：`{ "data": <T> | null, "error": null | { "code": "...", "message": "..." } }`，HTTP 状态码遵守语义（401/403/404/422/429/500）但 body 也要带 error。

**错误码集（首版）**：
- `validation_error`（422）
- `email_taken`（409）
- `invalid_credentials`（401）
- `email_code_invalid`（400）
- `email_code_expired`（400）
- `email_code_too_frequent`（429）
- `unauthorized`（401）
- `forbidden`（403）
- `not_found`（404）
- `internal_error`（500）
- `invalid_api_key`（401，仅内部端点）

### 用户侧 API（前端用，prefix `/api`）

#### 1. `POST /api/auth/register/email-code`
请求：`{ "email": "user@x.com" }`
响应：`{ "data": { "ttl": 600, "dev_code": "123456" } }`（dev_code 只在 `APP_ENV=dev` 返）
逻辑：
- 校验邮箱格式
- 60 秒内同邮箱重复请求 → `email_code_too_frequent`
- 生成 6 位数字验证码，sha256 入库，TTL 10 分钟
- 控制台 print `[EMAIL] register code for x@x.com: 123456`

#### 2. `POST /api/auth/register`
请求：`{ "email": "...", "code": "123456", "password": "..." }`
响应：`{ "data": { "token": "<jwt>", "user": { id, email, display_name, avatar_url, plan, created_at } } }`
逻辑：
- 校验 password ≥ 8 字符
- 校验邮箱不存在
- 校验 code 与 email_codes 表匹配（未过期、未消费）
- 创建 user，consume code
- 返回 JWT（payload: `{ sub, email, iat, exp }`，exp = 7 天）

#### 3. `POST /api/auth/login`
请求：`{ "email": "...", "password": "..." }`
响应：同上
逻辑：邮箱+密码匹配 → 返 JWT。错 → `invalid_credentials`。

#### 4. `POST /api/auth/logout`
请求：（无 body）
响应：`{ "data": null }`
逻辑：MVP 阶段无服务端会话表，前端清 token 即可。后端只是 200 响应。

#### 5. `GET /api/app/me`
认证：`Authorization: Bearer <jwt>`
响应：`{ "data": user }`

#### 6. `PATCH /api/app/me`
请求：`{ "display_name"?: "...", "avatar_url"?: "..." }`
响应：`{ "data": user }`

#### 7. `GET /api/app/api-keys`
响应：`{ "data": [{ id, name, masked, key_prefix, last_used_at, created_at }] }`（不返 plain key、不返 hash）

#### 8. `POST /api/app/api-keys`
请求：`{ "name": "..." }`
响应：`{ "data": { id, name, key: "rcl_…明文", masked, key_prefix, created_at } }`（**仅这一次给明文**）

#### 9. `DELETE /api/app/api-keys/{id}`
响应：`{ "data": null }`
逻辑：软删（设 revoked_at），不物理删除（保留 usage 关联）。

#### 10. `GET /api/app/usage/me?period=7d`
查询 period: `7d` / `30d` / `today`
响应：
```json
{ "data": {
  "summary": {
    "total_requests": 123,
    "input_tokens": 4500,
    "output_tokens": 1200,
    "cache_read_input_tokens": 8800,
    "cache_creation_input_tokens": 2200
  },
  "daily": [{ "date": "2026-04-30", "requests": 12, "input_tokens": 400, ... }]
}}
```

### 内部端点（LiteLLM 用，prefix `/internal`，不暴露给浏览器）

通过 header `X-Internal-Token: <env>` 鉴权（共享密钥）。

#### `POST /internal/verify-key`
请求：`{ "key": "rcl_..." }`
响应（成功）：`{ "data": { "user_id": 1, "plan": "free", "allowed": true } }`
响应（失败）：`{ "error": { "code": "invalid_api_key", "message": "..." } }`，HTTP 401

#### `POST /internal/record-usage`
请求：
```json
{ "user_id": 1, "api_key_id": 5,
  "requested_model": "claude-sonnet-4",
  "target_model": "openai/gpt-5-codex",
  "input_tokens": 100, "output_tokens": 50,
  "cache_read_input_tokens": 0, "cache_creation_input_tokens": 0,
  "latency_ms": 3200, "status": "ok" }
```
响应：`{ "data": null }`

## 前端路由

```
/                         → 重定向 (登录跳 /dashboard，未登录跳 /login)
/login
/register
/forgot-password           ← 占位即可，MVP 不实现完整流程
/dashboard                 ← 用户首页：欢迎语 + 用量摘要卡片
/keys                      ← APIKey 列表 + 创建对话框
/profile                   ← 个人信息修改
```

布局：左侧固定 240px sidebar（logo + nav），顶部 64px topbar（用户菜单 + 语言切换 + 暗色切换）。Auth 页（login/register/forgot）独立无 sidebar 的居中布局。

## i18n

两份字典：`src/i18n/en.json` / `src/i18n/zh.json`，扁平 key（如 `auth.login.title`）。所有文案通过 `t()` 调用，**不要硬编码任何用户可见字符串**。

## 启动方式（README 必须能跑通）

```bash
# 一次性
cd reclaude-clone/backend && uv venv && uv pip install -e . && cd ..
cd reclaude-clone/frontend && npm i && cd ..

# 三个终端
cd reclaude-clone/backend && uv run uvicorn app.main:app --reload --port 8000
cd reclaude-clone/frontend && npm run dev          # :5173
cd gpt-cc && ./uv-run.sh                            # :4000（已存在）
```

打开浏览器 `http://localhost:5173` → 注册（控制台看 dev_code） → 登录 → 创建 APIKey。
然后用这个 APIKey 跑：`ANTHROPIC_API_KEY=rcl_xxx ANTHROPIC_BASE_URL=http://localhost:4000 claude`。

## LiteLLM 集成（最小侵入）

在 `gpt-cc/claude_code_proxy/auth_hook.py` 加一个轻量模块：
- 读 env `RECLAUDE_BACKEND_URL=http://localhost:8000` 和 `RECLAUDE_INTERNAL_TOKEN=...`
- 提供两个函数：`verify_api_key(key) -> (user_id, api_key_id) | raise` 和 `record_usage(...)`
- 在 `claude_code_router.py` 的 completion/streaming 入口处调 `verify_api_key`，结束处调 `record_usage`
- 失败时直接 raise ProxyError 让 LiteLLM 返 401

> **注意**：MVP 阶段如果 `RECLAUDE_BACKEND_URL` 未配置，hook 静默 noop，让 gpt-cc 仍能独立运行。

## 验收标准（Wave 1 完成定义）

1. 后端 `uvicorn` 启动无报错，访问 `http://localhost:8000/docs` 看到 Swagger
2. 前端 `npm run dev` 启动无报错，`http://localhost:5173` 显示登录页
3. 浏览器走完：注册（控制台看验证码） → 登录 → 进 dashboard → 创建 APIKey → 看到 plain key 弹窗 → 列表显示 masked
4. 切换 zh / en 语言，所有文案变化
5. 切换暗色模式生效
6. 用创建出来的 APIKey 调 LiteLLM（`/v1/messages`），后端 usage_records 多一条
