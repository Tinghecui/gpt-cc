# reclaude-clone — Wave 2 SPEC（CLI 设备授权流）

> Wave 2 焦点 = OAuth 2.0 Device Authorization Grant 风格的 CLI 登录流程。
> 唯一权威文档，所有 agent 严格按此实现。Wave 1（SPEC.md）已完成，本 SPEC 增量补充。

## 目标

Claude Code CLI 启动时打开浏览器让用户登录授权 → 后端自动给该设备签发一把 APIKey → CLI 拿到 token 写入本地配置。免去用户手动复制粘贴 APIKey。

## 流程图

```
CLI 启动                    后端                       浏览器
   │                         │                          │
   ├─ POST /init ───────────→│                          │
   │                         │ 创建 session             │
   │                         │ device_code / user_code  │
   │←──── 200 ───────────────┤                          │
   │ open browser(uri) ──────────────────────────────→ │
   │                         │                          │ 看 user_code
   │ poll(device_code)──────→│                          │ 用户登录
   │                         │ status=pending           │ 同意按钮
   │                    ┌── ←┼─── POST /describe ─────┤
   │                    │    │ 返 device_name 等        │
   │                    │   ←┼─── POST /approve ──────┤  (Bearer JWT)
   │                    │    │ 创建 APIKey             │
   │                    │    │ status=approved         │
   │                    │    │ issued_token=plain key  │
   │ poll(device_code)──┴───→│                          │
   │                         │ status=approved         │
   │←─ 200 token+user ───────┤ status→consumed         │
   │ 写本地 ~/.claude/config │                          │
```

## 端点（4 个，prefix `/api/cli/auth`）

### 1. `POST /api/cli/auth/init` — CLI 第一步（无需认证）

**Request**:
```json
{ "device_name": "MacBook-Pro", "client_version": "claude-code/1.2.3" }
```

**Response**:
```json
{ "data": {
  "device_code": "<64 char hex>",
  "user_code": "ABCD-1234",
  "verification_uri": "http://localhost:5173/cli-auth?code=ABCD-1234",
  "expires_in": 600,
  "interval": 2
}}
```

**Logic**:
- `device_name` 非空 ≤64 字符；`client_version` ≤64 字符可空字符串
- 生成 `device_code` = `secrets.token_hex(32)` (64 位十六进制)
- 生成 `user_code` = 8 个字母数字（去掉易混 `0/O/1/I/L`），格式 `ABCD-1234`，**全表唯一**（如冲突重新生成最多 5 次）
- 写一条 `cli_auth_session` 记录，`status='pending'`，`expires_at = now + 10min`
- `verification_uri` 用 `settings.frontend_origin` + `/cli-auth?code=<user_code>` 拼接
- `interval` 固定 2（CLI 轮询间隔秒）

### 2. `POST /api/cli/auth/poll` — CLI 轮询（无需认证）

**Request**:
```json
{ "device_code": "<64 char hex>" }
```

**Response (pending)**: HTTP 400
```json
{ "error": { "code": "authorization_pending", "message": "User has not yet approved" } }
```

**Response (approved → consumed)**: HTTP 200
```json
{ "data": {
  "token": "rcl_<32 base32>",
  "user": { "id": 1, "email": "...", "display_name": "...", "plan": "free" }
}}
```

**Response (denied)**: HTTP 403 → `{ "error": { "code": "cli_session_denied", ... } }`
**Response (expired)**: HTTP 400 → `{ "error": { "code": "cli_session_expired", ... } }`
**Response (not found)**: HTTP 404 → `{ "error": { "code": "cli_session_not_found", ... } }`
**Response (consumed already)**: HTTP 400 → `{ "error": { "code": "cli_session_already_consumed", ... } }`

**Logic**:
- 找 session by `device_code`
- 检查 `expires_at`，过期 → 标记 status=expired 并返
- 根据 status 分支返
- 如果 status=approved 且 `issued_token` 不为空：
  - 返 token + user
  - 把 status 改成 `consumed`、`consumed_at=now`、`issued_token=NULL`（一次性）
  - 注：APIKey 已在 approve 时落库，poll 只是把 plain token 交给 CLI

### 3. `POST /api/cli/auth/describe` — 前端授权页打开时调（无需认证）

**Request**:
```json
{ "user_code": "ABCD-1234" }
```

**Response**: HTTP 200
```json
{ "data": {
  "user_code": "ABCD-1234",
  "device_name": "MacBook-Pro",
  "client_version": "claude-code/1.2.3",
  "status": "pending",
  "expires_at": "2026-04-30T12:34:56Z",
  "created_at": "2026-04-30T12:24:56Z"
}}
```

**Logic**:
- 找 session by `user_code`（不区分大小写，去掉 `-`）
- 过期 → 标 expired 再返
- 返公开元信息让用户在浏览器看到"哪个设备在请求授权"
- **不返** `device_code` / `issued_token` / 关联的 user_id
- 找不到 → `cli_session_not_found` (404)

### 4. `POST /api/cli/auth/approve` — 前端用户同意/拒绝（**需 Bearer JWT**）

**Request**:
```json
{ "user_code": "ABCD-1234", "decision": "approve" }
```
或
```json
{ "user_code": "ABCD-1234", "decision": "deny" }
```

**Response (approve)**: HTTP 200
```json
{ "data": { "user_code": "ABCD-1234", "status": "approved" } }
```

**Response (deny)**: HTTP 200
```json
{ "data": { "user_code": "ABCD-1234", "status": "denied" } }
```

**Logic (approve)**:
- 必须 Bearer JWT 有效，否则 `unauthorized` (401)
- 找 session by `user_code`，过期 → `cli_session_expired` (400)
- 如果 status 已经不是 pending → `cli_session_already_consumed` (400)
- 自动创建一把 APIKey：
  - `name` = `f"CLI: {device_name}"` (如名字过长截断到 64)
  - `user_id` = 当前用户
  - 跟 Wave 1 的 keys 创建逻辑完全一致（生成 plain key、存 hash、masked、prefix）
- 更新 session：`user_id`, `api_key_id`, `status='approved'`, `approved_at=now`, `issued_token=<plain>`
- **不**直接返 plain token；CLI 通过 poll 拿（确保只有持 device_code 的设备能取）

**Logic (deny)**:
- 必须 Bearer JWT（防止匿名 DoS）
- 找 session，未过期 pending → status='denied'，approved_at 不填
- 已 consumed/expired 也允许设 denied 但 idempotent（直接返当前状态）

## 数据库 schema 增量

新增表 `cli_auth_sessions`：

| 列 | 类型 | 约束 | 说明 |
|---|---|---|---|
| id | INTEGER | PK | |
| device_code | TEXT | UNIQUE NOT NULL | CLI 持有，64 hex |
| user_code | TEXT | UNIQUE NOT NULL | 用户输入，`ABCD-1234` 形式（存归一化无 `-` 大写） |
| device_name | TEXT | NOT NULL | |
| client_version | TEXT | | 可空 |
| user_id | INTEGER | FK→users.id | approve 后填 |
| api_key_id | INTEGER | FK→api_keys.id | approve 后填 |
| issued_token | TEXT | | approve 时填 plain key，poll 后清空 |
| status | TEXT | NOT NULL DEFAULT 'pending' | pending / approved / denied / expired / consumed |
| expires_at | DATETIME | NOT NULL | now + 10min |
| approved_at | DATETIME | | |
| consumed_at | DATETIME | | poll 拿到 token 后 |
| created_at | DATETIME | NOT NULL | |

**注意**：`user_code` 数据库存归一化形式（去 `-`、大写），输入时归一化、输出时插 `-`。例：DB 存 `ABCD1234`，前端展示 `ABCD-1234`。

## 错误码增量（追加 `app/core/errors.py`）

| code | http | factory |
|---|---|---|
| authorization_pending | 400 | `authorization_pending(message="...")` |
| cli_session_not_found | 404 | `cli_session_not_found(...)` |
| cli_session_expired | 400 | `cli_session_expired(...)` |
| cli_session_denied | 403 | `cli_session_denied(...)` |
| cli_session_already_consumed | 400 | `cli_session_already_consumed(...)` |

`main.py` 的 `code_map` 不用动（403/404 已映射；400 默认走 `validation_error` 不准，改成走 `AppError` 路径就行——`AppError` 走 `handle_app_error` handler，不进 starlette `code_map`，所以**不影响**）。

## 配置增量（`app/config.py`）

新增字段：
```python
frontend_origin: str = "http://localhost:5173"  # 用于拼 verification_uri
```
环境变量 `FRONTEND_ORIGIN`。

## 前端增量

### 1. 新增路由 `/cli-auth`

- 不进 `RequireAuth`、不进 `RedirectIfAuthed`：未登录用户也能看授权页（看到设备信息后引导登录）。
- 但点"同意"按钮时，如果未登录 → 跳 `/login?redirect=/cli-auth?code=ABCD-1234`，登录后回跳。
- 路径参数：`?code=ABCD-1234`，去 `-` 大写后传给 describe API。

### 2. 新增页面 `pages/CliAuthPage.tsx`（独立路由，**不进 AppLayout / AuthLayout**，单独居中卡片）

UX：
- 顶部 logo + 标题 `t('cli_auth.title')` "CLI 授权请求"
- 卡片显示：
  - 设备名 `device_name`
  - 客户端版本 `client_version`
  - 创建时间（dayjs fromNow）
  - 过期时间（倒计时，每秒刷新）
  - **大号 user_code 显示** `ABCD-1234`，提示用户确认 CLI 上看到的是这个 code
- 两个按钮：
  - **同意并授权**（主色 #EC7E5B）→ 调 approve(decision='approve')，未登录则先跳登录
  - **拒绝**（次要按钮）→ 调 approve(decision='deny')
- 状态：
  - `pending` → 显示按钮
  - `approved` → 显示绿色"已授权，请回到 CLI"，按钮消失
  - `denied` → 显示灰色"已拒绝该请求"
  - `expired` → 显示红色"会话已过期，请在 CLI 重新发起"
  - `consumed` → "授权已被使用"
- 错误处理：`cli_session_not_found` → "无效或已失效的授权码"

### 3. `api/queries.ts` 增量

- `useCliAuthDescribe(userCode)` — react-query GET（轮询每 3 秒，stop on terminal status）
- `useCliAuthApprove()` — mutation，post 到 approve

### 4. `api/client.ts` 不需要改（已支持 envelope）

### 5. `i18n/{en,zh}.json` 增 `cli_auth.*` key 集

```
cli_auth.title           "CLI Authorization" / "CLI 授权请求"
cli_auth.device_name     "Device" / "设备"
cli_auth.client_version  "Client" / "客户端"
cli_auth.user_code       "Verification code" / "验证码"
cli_auth.expires_in      "Expires in {{seconds}}s" / "{{seconds}} 秒后过期"
cli_auth.approve         "Approve" / "同意并授权"
cli_auth.deny            "Deny" / "拒绝"
cli_auth.must_login      "Please sign in to approve" / "请登录后授权"
cli_auth.status_pending  "Pending your decision" / "待您确认"
cli_auth.status_approved "Approved — return to your CLI" / "已授权，请回到 CLI"
cli_auth.status_denied   "Denied" / "已拒绝"
cli_auth.status_expired  "Session expired" / "会话已过期"
cli_auth.status_consumed "Authorization already used" / "授权已被使用"
cli_auth.not_found       "Invalid or expired code" / "无效或已失效的授权码"
errors.authorization_pending "Awaiting approval" / "等待用户确认"
errors.cli_session_not_found "Invalid authorization code" / "授权码无效"
errors.cli_session_expired "Authorization expired" / "授权已过期"
errors.cli_session_denied "Authorization denied" / "授权被拒绝"
errors.cli_session_already_consumed "Already used" / "授权已被使用"
```

### 6. `pages/auth/LoginPage.tsx` 增量

读 `searchParams.get('redirect')`，登录成功后 `navigate(redirect ?? '/dashboard')`。如果 redirect 不是 `/cli-auth?...` 之类的内部路径，忽略并去 `/dashboard`（防 open redirect）。

### 7. `router.tsx` 改动

在 `/login` 等 auth route 旁边、`RequireAuth` 之外，加：
```tsx
<Route path="/cli-auth" element={<CliAuthPage />} />
```

完全独立路由（不嵌 layout）。

## 验收

1. 后端 `uvicorn` 启动看到新增 4 个端点（`/docs` 可见）
2. `curl POST /api/cli/auth/init` → 返 device_code/user_code/verification_uri
3. 浏览器打开 verification_uri → 看到设备信息卡片
4. 浏览器登录后点"同意" → 看到 approved 状态
5. `curl POST /api/cli/auth/poll` 用 device_code → 返 token + user，response 一次后再 poll → `cli_session_already_consumed`
6. 用拿到的 token 调 `/api/app/me` → 200 用户信息（要求该 APIKey 也能用作 Bearer JWT? **不**——APIKey 是 LiteLLM 用的，前端登录用 JWT。CLI 拿到的"token"也是 APIKey 用于 LiteLLM 调用，不是给前端用的 JWT）

**注**：CLI 拿到的 token 是 `rcl_xxx` APIKey 格式，用于跑 `claude` 命令时设 `ANTHROPIC_API_KEY`。验证可通过 `/internal/verify-key` 端点。

## 不做的（明确排除）

- 不做 PKCE（device flow 不需要）
- 不做刷新 token / 撤销端点（用户在 /keys 页面手动撤销同名 key 即可）
- 不做 device 唯一性检查（同一设备名可反复授权，列表里靠时间区分）
- 不做 IP/UA 风控
- 不限制每用户活跃 session 数（Wave 3 加 device quota）
- CLI 端实际写本地配置不做（不在 reclaude-clone 范围，是 gpt-cc 的事）
