# Wave 3 完成 + 安全/代码审查修复记录

**日期**: 2026-05-02  
**状态**: 商用准备就绪

---

## 一、Wave 3 功能交付

### 已完成模块

| 模块 | 文件 | 说明 |
|------|------|------|
| Claude 账号池 | `models/claude_account.py` | 状态机: active/suspended/revoked/cooldown |
| 代理池 | `models/proxy.py` | egress/hop 类型，优先级调度 |
| 设备管理 | `models/device.py` | 用户设备配额 (默认 max=3) |
| 加密模块 | `core/crypto.py` | Fernet 加密 session_token/password |
| 池选择算法 | `core/pool.py` | 负载均衡、cooldown 恢复、每日重置 |
| Admin API | `api/admin.py` | 11 个管理端点 |
| Devices API | `api/devices.py` | 3 个设备端点 |
| Admin 前端 | `pages/admin/*.tsx` | Stats/Accounts/Proxies 三页面 |
| Devices 前端 | `pages/app/DevicesPage.tsx` | 设备列表 + 配额显示 |

---

## 二、4-Agent 并行审查结果

### 审查统计

| 审查角色 | CRITICAL | HIGH | MEDIUM | LOW |
|----------|----------|------|--------|-----|
| Security | 4 | 6 | 7 | 4 |
| Code Quality | 3 | 6 | 8 | 5 |
| Database | 5 | 6 | 8 | 5 |
| Python | 1 | 8 | 8 | - |
| **合计** | **13** | **26** | **31** | **14** |

---

## 三、CRITICAL 问题修复详情

### SEC-1: 内部端点公开暴露
**文件**: `app/main.py`  
**问题**: `/internal/*` 端点在公网可访问，泄露解密后的 Claude session_token  
**修复**: 添加 `InternalOnlyMiddleware`，仅允许 localhost (127.0.0.1/::1) 访问

```python
class InternalOnlyMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):
        if request.url.path.startswith("/internal"):
            client_host = request.client.host if request.client else ""
            if client_host not in {"127.0.0.1", "::1", "localhost"}:
                return JSONResponse({"error": "Forbidden"}, status_code=403)
        return await call_next(request)
```

### SEC-2: issued_token 明文存储
**文件**: `app/api/cli_auth.py`  
**问题**: CLI 授权流程中 API Key 明文存储在数据库  
**修复**: 使用 `encrypt_token()` 存储，`decrypt_token()` 读取

```python
# 存储时加密
record.issued_token = encrypt_token(plain)

# 读取时解密
plain_token = decrypt_token(record.issued_token)
```

### SEC-3: Dev Seed 公开
**文件**: `app/config.py`  
**问题**: `_DEV_SEED` 硬编码在源码中，可计算出 dev Fernet key  
**修复**: 生产环境启动检查，拒绝使用 dev seed

### SEC-4: 登录无限流
**文件**: `app/api/auth.py`  
**问题**: 登录端点无速率限制，可暴力破解  
**修复**: 添加滑动窗口限流 (5次/60秒)

### SEC-5: Email Code 时序攻击
**文件**: `app/api/auth.py:130`  
**问题**: `!=` 字符串比较非常量时间  
**修复**: `hmac.compare_digest()`

### SEC-6: print() 泄露验证码
**文件**: `app/api/auth.py:84`  
**修复**: 替换为 `if settings.is_dev: logger.debug(...)`

### DB-1/2/3: SQLite PRAGMA 未设置
**文件**: `app/db.py`  
**修复**: 添加连接事件监听器

```python
@event.listens_for(engine, "connect")
def set_sqlite_pragma(dbapi_conn, connection_record):
    cursor = dbapi_conn.cursor()
    cursor.execute("PRAGMA journal_mode=WAL")
    cursor.execute("PRAGMA synchronous=NORMAL")
    cursor.execute("PRAGMA foreign_keys=ON")
    cursor.execute("PRAGMA busy_timeout=5000")
    cursor.close()
```

### DB-4: 缺少复合索引
**文件**: `models/usage_record.py`, `models/claude_account.py`, `models/email_code.py`  
**修复**: 添加 `__table_args__` 复合索引

### DB-5: Admin Stats 11 查询优化
**文件**: `app/api/admin.py`  
**修复**: 使用 GROUP BY 减少到 3 次查询

### CODE-1: CLI Approve 不创建 Device
**文件**: `app/api/cli_auth.py`  
**问题**: 只创建 ApiKey，不创建 Device 记录  
**修复**: 在 approve 中同时创建 Device

```python
device = Device(
    user_id=user.id,
    api_key_id=api_key.id,
    device_name=record.device_name,
    created_at=now,
)
session.add(device)
```

### CODE-2: try_decrypt_token 静默失败
**文件**: `app/api/internal.py`  
**修复**: 使用 `decrypt_token()` 并捕获 `InvalidToken` 异常

### PY-1: datetime.utcnow() 全局替换
**影响**: 15+ 文件  
**修复**: 
1. 新建 `app/core/utils.py` 提供 `utcnow()` 和 `ensure_aware()`
2. 所有 `datetime.utcnow()` 替换为 `utcnow()`
3. SQLite 读取的 naive datetime 使用 `ensure_aware()` 处理

```python
# app/core/utils.py
def utcnow() -> datetime:
    return datetime.now(timezone.utc)

def ensure_aware(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt
```

---

## 四、修改文件清单

### 新增文件
- `app/core/utils.py` — 时区工具函数

### 后端修改
| 文件 | 修改内容 |
|------|----------|
| `app/main.py` | +InternalOnlyMiddleware |
| `app/db.py` | +SQLite PRAGMA 事件监听 |
| `app/config.py` | +生产环境 dev seed 检查 |
| `app/api/auth.py` | +登录限流、hmac.compare_digest、utcnow |
| `app/api/cli_auth.py` | +Device 创建、issued_token 加密、ensure_aware |
| `app/api/admin.py` | +GROUP BY 优化、async→sync、utcnow |
| `app/api/internal.py` | +decrypt_token 异常处理、release_session 逻辑修复 |
| `app/api/keys.py` | utcnow |
| `app/api/me.py` | utcnow |
| `app/api/usage.py` | +SQL GROUP BY 聚合、utcnow |
| `app/core/rate_limit.py` | +滑动窗口限流函数 |
| `app/models/api_key.py` | utcnow + 索引 |
| `app/models/claude_account.py` | utcnow + ensure_aware + 索引 |
| `app/models/cli_auth_session.py` | utcnow |
| `app/models/device.py` | utcnow |
| `app/models/email_code.py` | utcnow + 索引 |
| `app/models/proxy.py` | utcnow |
| `app/models/request_log.py` | utcnow |
| `app/models/usage_record.py` | utcnow + 索引 |
| `app/models/user.py` | utcnow |

---

## 五、验证结果

### API 端点测试

| 端点 | 状态 | 说明 |
|------|------|------|
| `POST /api/auth/register/email-code` | ✅ | 返回 dev_code |
| `POST /api/auth/register` | ✅ | JWT + user |
| `POST /api/auth/login` | ✅ | 带限流 |
| `POST /api/cli/auth/init` | ✅ | device_code + user_code |
| `POST /api/cli/auth/approve` | ✅ | 创建 ApiKey + Device |
| `POST /api/cli/auth/poll` | ✅ | 解密返回 token |
| `GET /api/app/devices` | ✅ | 设备列表正确显示 |
| `GET /api/app/devices/quota` | ✅ | used=1, max=3 |
| `GET /api/admin/stats` | ✅ | 需要 admin role |
| `POST /api/admin/accounts` | ✅ | 创建 Claude 账号 |
| `POST /api/admin/proxies` | ✅ | 创建代理 |
| `POST /internal/acquire-session` | ✅ | 仅 localhost 可访问 |
| `POST /internal/release-session` | ✅ | cooldown 逻辑正确 |

### 功能验证

- [x] 注册流程 timezone-aware datetime 正确处理
- [x] CLI 授权创建 Device 记录
- [x] 设备配额正确计数
- [x] issued_token 加密存储/解密读取
- [x] 内部端点 localhost 限制生效

---

## 六、后续待办 (Wave 4)

- [ ] 计费/订单/兑换码
- [ ] MFA 两步验证
- [ ] 实际邮件发送 (替代 dev_code)
- [ ] 接入 gpt-cc LiteLLM hook
- [ ] 部署上线

---

## 七、启动命令

```bash
cd C:/Users/Administrator/Desktop/hehe/reclaude-clone

# 后端
cd backend && .venv/Scripts/activate && uvicorn app.main:app --reload --port 8000

# 前端
cd frontend && npm run dev
```
