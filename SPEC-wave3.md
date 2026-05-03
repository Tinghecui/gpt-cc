# reclaude-clone — Wave 3 SPEC（账号池 + 代理池 + 设备配额）

> Wave 3 焦点 = Claude Max 账号池管理 + 出口/跳板代理轮转 + 用户设备配额。
> 唯一权威文档，所有 agent 严格按此实现。Wave 1/2 SPEC 已完成，本 SPEC 增量补充。

## 目标

把 reclaude-clone 从"透传用户 APIKey 到 OpenAI/Anthropic"升级为"维护自有 Claude Max 账号池，按需分配给用户请求"。这是 reclaude.ai 的核心商业模式。

## 架构变化

```
                                      ┌─────────────────────────────────────┐
                                      │           账号池 (accounts)          │
                                      │  Claude Max OAuth tokens × N        │
                                      └───────────┬─────────────────────────┘
                                                  │ 轮转选择
                                                  ▼
浏览器 ──→ Vite :5173 ──/api/*──→ FastAPI :8000 ─┬─→ SQLite
                                                  │
Claude Code CLI ──Bearer rcl_xxx──→ LiteLLM :4000 │
                    │                             │
                    └── verify-key ───────────────┘
                              │
                              ▼ 分配账号 + 代理
                    ┌─────────────────────────────┐
                    │        代理池 (proxies)      │
                    │  出口代理 / 跳板代理 × M     │
                    └─────────────────────────────┘
                              │
                              ▼
                    Anthropic API (claude.ai)
```

**关键变化**：
1. 用户的 `rcl_xxx` APIKey 不再直接调 Anthropic API
2. 后端维护一个 Claude Max 账号池，每个账号有 OAuth session token
3. 请求到来时，选择一个可用账号 + 可用代理，转发到 claude.ai
4. 账号/代理的健康状态实时监控，失效自动踢出轮转

## 数据库 schema 增量

### `claude_accounts`（Claude Max 账号池）

| 列 | 类型 | 约束 | 说明 |
|---|---|---|---|
| id | INTEGER | PK | |
| email | TEXT | UNIQUE NOT NULL | Claude 账号邮箱 |
| display_name | TEXT | | 备注名 |
| session_token | TEXT | NOT NULL | OAuth session token（加密存储） |
| organization_id | TEXT | | Claude org ID（如有） |
| status | TEXT | NOT NULL DEFAULT 'active' | active / suspended / revoked / cooldown |
| tier | TEXT | NOT NULL DEFAULT 'max' | max / pro（决定模型权限） |
| daily_limit | INTEGER | DEFAULT 0 | 每日请求限额（0=无限） |
| daily_used | INTEGER | DEFAULT 0 | 今日已用 |
| daily_reset_at | DATETIME | | 下次重置时间 |
| last_used_at | DATETIME | | |
| last_error | TEXT | | 最近一次错误信息 |
| error_count | INTEGER | DEFAULT 0 | 连续错误计数 |
| cooldown_until | DATETIME | | 冷却结束时间 |
| created_at | DATETIME | NOT NULL | |
| updated_at | DATETIME | NOT NULL | |

**status 状态机**：
- `active` → 可用于请求
- `suspended` → 管理员手动暂停
- `revoked` → token 失效（需重新登录获取）
- `cooldown` → 触发限流/错误，临时冷却中

### `proxies`（代理池）

| 列 | 类型 | 约束 | 说明 |
|---|---|---|---|
| id | INTEGER | PK | |
| name | TEXT | NOT NULL | 备注名 |
| type | TEXT | NOT NULL | egress / hop | 出口代理 / 跳板代理 |
| protocol | TEXT | NOT NULL | http / https / socks5 |
| host | TEXT | NOT NULL | |
| port | INTEGER | NOT NULL | |
| username | TEXT | | 认证用户名（可空） |
| password | TEXT | | 认证密码（加密存储） |
| status | TEXT | NOT NULL DEFAULT 'active' | active / suspended / dead |
| priority | INTEGER | DEFAULT 100 | 优先级（越大越优先） |
| region | TEXT | | 地区标签（us / eu / asia） |
| last_used_at | DATETIME | | |
| last_check_at | DATETIME | | 健康检查时间 |
| last_error | TEXT | | |
| error_count | INTEGER | DEFAULT 0 | |
| created_at | DATETIME | NOT NULL | |
| updated_at | DATETIME | NOT NULL | |

**type 说明**：
- `egress`：出口代理，直接连 claude.ai
- `hop`：跳板代理，先连跳板再连出口（规避 IP 封禁）

### `devices`（用户设备）

| 列 | 类型 | 约束 | 说明 |
|---|---|---|---|
| id | INTEGER | PK | |
| user_id | INTEGER | FK→users.id NOT NULL | |
| api_key_id | INTEGER | FK→api_keys.id | 关联的 APIKey（可空，CLI 授权时填） |
| device_name | TEXT | NOT NULL | 设备名 |
| device_fingerprint | TEXT | | 设备指纹（可选） |
| last_ip | TEXT | | 最后使用 IP |
| last_used_at | DATETIME | | |
| created_at | DATETIME | NOT NULL | |

索引：`(user_id, device_name)` UNIQUE

### `request_logs`（请求日志，扩展 usage_records）

| 列 | 类型 | 约束 | 说明 |
|---|---|---|---|
| id | INTEGER | PK | |
| user_id | INTEGER | FK NOT NULL | |
| api_key_id | INTEGER | FK | |
| account_id | INTEGER | FK→claude_accounts.id | 使用的账号 |
| proxy_id | INTEGER | FK→proxies.id | 使用的代理 |
| model | TEXT | NOT NULL | |
| input_tokens | INTEGER | DEFAULT 0 | |
| output_tokens | INTEGER | DEFAULT 0 | |
| cache_read_tokens | INTEGER | DEFAULT 0 | |
| cache_write_tokens | INTEGER | DEFAULT 0 | |
| latency_ms | INTEGER | | |
| status | TEXT | NOT NULL | ok / error / rate_limited / account_error |
| error_code | TEXT | | 错误码 |
| error_message | TEXT | | |
| client_ip | TEXT | | |
| created_at | DATETIME | NOT NULL | |

### `users` 表增量字段

| 列 | 类型 | 说明 |
|---|---|---|
| max_devices | INTEGER DEFAULT 3 | 最大设备数 |
| subscription_expires_at | DATETIME | 订阅到期时间（null=永久/free） |

## 账号选择算法

```python
def select_account(model: str, user_plan: str) -> ClaudeAccount | None:
    """
    选择一个可用账号。
    
    策略：
    1. 过滤：status=active, not in cooldown, daily_used < daily_limit
    2. 如果 model 需要 max tier，过滤 tier='max'
    3. 按 (daily_used / daily_limit) 升序（负载均衡）
    4. 同等负载时，按 last_used_at 升序（轮转）
    5. 返回第一个
    """
```

## 代理选择算法

```python
def select_proxy(account: ClaudeAccount, region_hint: str = None) -> Proxy | None:
    """
    选择一个可用代理。
    
    策略：
    1. 过滤：status=active
    2. 如果有 region_hint，优先匹配 region
    3. 按 priority DESC, last_used_at ASC
    4. 返回第一个
    
    如果账号需要跳板（IP 被盯上），先选 hop 再选 egress。
    """
```

## API 端点

### 管理端点（prefix `/api/admin`，需要 admin JWT）

#### `GET /api/admin/accounts`
响应：`{ "data": [{ id, email, display_name, status, tier, daily_limit, daily_used, ... }] }`

#### `POST /api/admin/accounts`
请求：`{ "email": "...", "session_token": "...", "tier": "max", "daily_limit": 0 }`
响应：`{ "data": { id, ... } }`

#### `PATCH /api/admin/accounts/{id}`
请求：`{ "status"?: "...", "daily_limit"?: 100, "session_token"?: "..." }`
响应：`{ "data": account }`

#### `DELETE /api/admin/accounts/{id}`
响应：`{ "data": null }`

#### `POST /api/admin/accounts/{id}/refresh`
逻辑：尝试用当前 session_token 刷新，更新 token 或标记 revoked
响应：`{ "data": { status: "active" | "revoked" } }`

#### `GET /api/admin/proxies`
响应：`{ "data": [...] }`

#### `POST /api/admin/proxies`
请求：`{ "name": "...", "type": "egress", "protocol": "http", "host": "...", "port": 8080, ... }`

#### `PATCH /api/admin/proxies/{id}`
#### `DELETE /api/admin/proxies/{id}`

#### `POST /api/admin/proxies/{id}/check`
逻辑：测试代理可用性
响应：`{ "data": { "reachable": true, "latency_ms": 234 } }`

#### `GET /api/admin/stats`
响应：汇总统计（总请求、账号状态分布、代理状态分布、今日 token 用量）

### 用户端点增量（prefix `/api/app`）

#### `GET /api/app/devices`
响应：`{ "data": [{ id, device_name, last_ip, last_used_at, created_at }] }`

#### `DELETE /api/app/devices/{id}`
响应：`{ "data": null }`

#### `GET /api/app/devices/quota`
响应：`{ "data": { "used": 2, "max": 3 } }`

### 内部端点增量（prefix `/internal`）

#### `POST /internal/acquire-session`
请求：`{ "user_id": 1, "model": "claude-sonnet-4", "client_ip": "..." }`
响应（成功）：
```json
{ "data": {
  "account_id": 5,
  "session_token": "sk-ant-...",
  "proxy": { "protocol": "http", "host": "...", "port": 8080, "auth": "user:pass" }
}}
```
响应（失败）：`{ "error": { "code": "no_available_account", "message": "..." } }`

#### `POST /internal/release-session`
请求：`{ "account_id": 5, "success": true, "tokens_used": 1234, "error_code"?: "..." }`
响应：`{ "data": null }`
逻辑：更新 daily_used，如果 error 则增加 error_count，必要时触发 cooldown

## 错误码增量

| code | http | 说明 |
|---|---|---|
| no_available_account | 503 | 账号池耗尽或全部冷却中 |
| account_token_revoked | 502 | 账号 token 失效 |
| device_limit_reached | 403 | 用户设备数超限 |
| gateway_request_failed | 502 | 上游请求失败 |
| proxy_unreachable | 502 | 代理不可达 |
| subscription_expired | 403 | 用户订阅已过期 |

## 配置增量（`app/config.py`）

```python
# 账号池
account_cooldown_seconds: int = 300  # 错误后冷却时间
account_max_errors: int = 3  # 连续错误次数触发 revoked 状态
account_encryption_key: str = ""  # session_token 加密密钥（Fernet）

# 代理
proxy_check_timeout: int = 10  # 健康检查超时秒
proxy_check_interval: int = 60  # 健康检查间隔秒

# 设备
default_max_devices: int = 3  # 默认设备配额
```

## 前端增量

### 管理后台路由（`/admin/*`，需要 admin 角色）

```
/admin/accounts      ← 账号池管理
/admin/proxies       ← 代理池管理
/admin/stats         ← 运营统计仪表盘
```

### 账号池管理页 `pages/admin/AccountsPage.tsx`

- 表格列：邮箱、状态（带颜色徽章）、tier、今日用量/限额（进度条）、最后使用、最后错误、操作
- 操作：刷新 token、暂停/恢复、编辑、删除
- 新增对话框：邮箱 + session_token（大文本框）+ tier 下拉 + daily_limit
- 批量操作：批量暂停、批量刷新

### 代理池管理页 `pages/admin/ProxiesPage.tsx`

- 表格列：名称、类型、地址、状态、优先级、地区、延迟、操作
- 操作：测试连通、暂停/恢复、编辑、删除
- 新增对话框：name + type + protocol + host:port + auth（可选）+ region + priority

### 统计仪表盘 `pages/admin/StatsPage.tsx`

- 卡片：总账号数 / 活跃 / 冷却 / 失效
- 卡片：总代理数 / 活跃 / 死亡
- 卡片：今日请求数 / 成功率 / 总 token
- 折线图：过去 7 天请求量趋势
- 饼图：模型分布

### 用户设备页增量 `pages/app/DevicesPage.tsx`

- 表格列：设备名、最后 IP、最后使用、创建时间、操作
- 配额显示：`2 / 3 devices used`
- 操作：删除设备（释放配额）

### i18n 增量

```json
{
  "admin.accounts.title": "Account Pool",
  "admin.accounts.add": "Add Account",
  "admin.accounts.refresh": "Refresh Token",
  "admin.accounts.status.active": "Active",
  "admin.accounts.status.suspended": "Suspended",
  "admin.accounts.status.revoked": "Revoked",
  "admin.accounts.status.cooldown": "Cooldown",
  "admin.proxies.title": "Proxy Pool",
  "admin.proxies.add": "Add Proxy",
  "admin.proxies.test": "Test Connection",
  "admin.stats.title": "Dashboard",
  "app.devices.title": "My Devices",
  "app.devices.quota": "{{used}} / {{max}} devices used",
  "errors.no_available_account": "Service temporarily unavailable",
  "errors.device_limit_reached": "Device limit reached",
  "errors.subscription_expired": "Subscription expired"
}
```

## LiteLLM Hook 变化

原 Wave 1 的 `verify_api_key` + `record_usage` 流程变为：

```python
# 请求开始
session = await acquire_session(user_id, model, client_ip)
# session 包含：account_id, session_token, proxy 信息

# 使用 session.session_token 作为 Authorization
# 使用 session.proxy 作为 HTTP 代理
# 转发请求到 claude.ai

# 请求结束
await release_session(account_id, success, tokens_used, error_code)
```

## 健康检查后台任务

```python
async def health_check_loop():
    """每分钟执行一次"""
    # 1. 检查所有 active 代理的连通性
    # 2. 检查 cooldown 账号是否可以恢复
    # 3. 重置到期的 daily_used 计数
```

用 FastAPI `on_startup` 启动后台 asyncio task。

## 验收标准

1. 管理员能添加 Claude Max 账号，填入 session_token
2. 管理员能添加代理，测试连通性
3. 用户请求时，后端自动选择账号 + 代理转发
4. 账号错误时自动冷却，冷却结束后恢复
5. 用户设备数超限时拒绝新设备
6. 统计仪表盘显示实时数据

## 不做的（明确排除）

- 不做账号自动注册/购买
- 不做 session_token 自动获取（需手动从浏览器复制）
- 不做代理自动发现
- 单管理员模式，不做权限分级
- 不做计费/订单（Wave 4）
- 不做 MFA（Wave 4）

## Agent 分工建议（4 agent 并行）

| Agent | 职责 | 关键文件 |
|---|---|---|
| **Backend-Models** | 数据模型 + 选择算法 | `models/claude_account.py`, `models/proxy.py`, `models/device.py`, `core/pool.py` |
| **Backend-API** | 管理端点 + 内部端点 | `api/admin.py`, `api/devices.py`, 修改 `api/internal.py` |
| **Frontend-Admin** | 管理后台 3 页面 | `pages/admin/*.tsx`, `api/adminQueries.ts` |
| **Frontend-User** | 用户设备页 + 配额 | `pages/app/DevicesPage.tsx`, 修改 `queries.ts` |

各 agent 完成后，由主进程合并并启动审查。
