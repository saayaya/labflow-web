# LabFlow Web — 校园课题组与课程项目协作知识平台

> 《Internet应用开发》（课程号 `23306046`，2026 年秋季学期）**作业 1** 现代全栈动态网站项目。
> 技术主线：**Next.js 16 (App Router) + React 19 + TypeScript (`strict: true`) + Prisma 6 + SQLite + Tailwind CSS v4**。

---

## 一、界面实机效果预览

| 首页（纯 SSG `○ Static`） | 课题组展示（实时 SSR `ƒ Dynamic`） |
| :---: | :---: |
| ![首页预览](docs/screenshots/01-home.png) | ![课题组 SSR 预览](docs/screenshots/02-teams-ssr.png) |

| 协作工作台（三列任务看板与逾期提醒） | Markdown 知识文档（SSR 安全渲染） |
| :---: | :---: |
| ![任务看板预览](docs/screenshots/03-workspace-board.png) | ![Markdown 文档预览](docs/screenshots/04-doc-detail.png) |

---

## 二、需求分析

### 2.1 业务背景与痛点
高校课程小组与科研课题组在协作推进项目时，常见痛点包括：任务分工散落在聊天记录中难以追踪逾期状态、实验踩坑与课程笔记零散在个人本地文件夹缺乏统一检索与权限边界。

本项目从课程讲义 3.7 节“部门管理系统（`dept`）”演进升级而来，将单表增删改查扩展为贴合校园真实场景的四表协同动态网站，并为后续作业 2（AI Agent / MCP 工具链）预留稳定的 RESTful API 契约。

### 2.2 用户角色与权限边界（RBAC）

| 角色 | 业务权限范围 |
| :--- | :--- |
| **访客（未登录）** | 浏览静态首页 `/`、公开课题组 `/teams`（SSR）、公开技术文档 `/docs` 及详情 `/docs/[slug]`（SSR）；**不可查看内部任务，不可执行任何写操作** |
| **认证成员（`MEMBER`）** | 注册时必选所属课题组；登录后进入 `/workspace` 管理本组任务看板（创建/推进状态/删除本人创建任务）、撰写与管理 Markdown 文档（支持公开与组内私有切换） |
| **系统管理员（`ADMIN`）** | 全局管理权限：课题组 CRUD（受数据库 `Restrict` 约束仅允许删除空组）、查看与管理全部课题组任务与知识文档 |

---

## 三、方案设计

### 3.1 系统分层架构（对照讲义 3.7.6 三层同构）

```mermaid
flowchart TB
    Browser["浏览器客户端 (SSR HTML + CSR 交互岛)"]
    Agent["外部客户端 / 作业 2 MCP Server (Bearer JWT)"]

    subgraph NextApp["Next.js 16 App Router 全栈单体"]
        Pages["View 层: SSG / · SSR /teams /docs · CSR /workspace"]
        Routes["Controller 层: /api/v1/* Route Handlers + Zod 校验"]
        Auth["安全层: bcrypt + 瘦身 JWT 实时回表 + 封闭式 CSRF"]
        Services["Service 层: team / task / doc 纯函数业务逻辑"]
        ORM["DAO 层: Prisma 6.19.3 参数化查询 + SQLite WAL"]
    end

    DB[("SQLite 数据库 (prisma/dev.db)")]

    Browser --> Pages
    Browser -- "HttpOnly Cookie + Origin 校验" --> Routes
    Agent -- "Authorization: Bearer" --> Routes
    Pages --> Services
    Routes --> Auth
    Routes --> Services
    Services --> ORM
    ORM --> DB
```

### 3.2 页面级渲染策略选型（新鲜度—速度—成本权衡）

| 路由 | 渲染策略 | `next build` 标志 | 设计依据与验证方式 |
| :--- | :--- | :--- | :--- |
| `/` | **SSG** | `○ (Static)` | 根 `layout.tsx` 与 `Navbar` 骨架绝不调用 `cookies()`，将登录态拆入微型客户端岛 `AuthNavStatus.tsx`，确保首页构建期一次输出纯 HTML |
| `/teams`、`/docs`、`/docs/[slug]` | **SSR** | `ƒ (Dynamic)` | 显式声明 `export const dynamic = "force-dynamic"`，避免构建期冻结数据；右键“查看网页源代码”可直接看到服务端直出的真实业务 HTML |
| `/workspace` | **SSR 鉴权 + CSR 交互岛** | `ƒ (Dynamic)` | 服务端校验 Cookie 未登录即重定向 `/login?next=/workspace`；看板拖拽推进与 Markdown 编辑/预览在客户端水合执行 |

### 3.3 数据库 ER 模型（4 表 `onDelete: Restrict` 防误删）

```mermaid
erDiagram
    Team ||--o{ User : "members (Restrict)"
    Team ||--o{ Task : "tasks (Restrict)"
    Team ||--o{ KnowledgeDoc : "docs (Restrict)"
    User ||--o{ Task : "createdTasks (Restrict)"
    User ||--o{ Task : "assignedTasks (SetNull)"
    User ||--o{ KnowledgeDoc : "authoredDocs (Restrict)"

    Team {
        Int id PK
        String code UK
        String name
        String location
        String description
    }
    User {
        Int id PK
        String email UK
        String name
        String passwordHash
        String role "MEMBER | ADMIN"
        Int teamId FK
    }
    Task {
        Int id PK
        String title
        String status "TODO | IN_PROGRESS | DONE"
        String priority "LOW | MEDIUM | HIGH"
        DateTime dueDate
        Int teamId FK
        Int creatorId FK
        Int assigneeId FK
    }
    KnowledgeDoc {
        Int id PK
        String slug UK "ASCII 不可变标识"
        String title
        String contentMd
        String tags "包裹格式 ,tag1,tag2,"
        Boolean isPublic
        Int teamId FK
        Int authorId FK
    }
```

### 3.4 纵深安全与工程加固清单
1. **密码与认证**：`bcryptjs` 加盐哈希；JWT 载荷仅存 `{ sub: String(user.id) }`，验签后实时回查 SQLite 获取最新角色与组归属，彻底消除 24h 脏权限窗口；`JWT_SECRET` 强校验 `>= 32` 位无弱默认值。
2. **双通道隔离与 CSRF 防护**：浏览器默认仅种 `HttpOnly; SameSite=Lax` Cookie，不暴露明文 JWT；请求携带 `Authorization` 头时严格仅走 Bearer 通道，失败直接返回 `401` 绝不静默回退 Cookie；Cookie 写操作强制要求 `Origin`/`Referer` 精确同源且 `Content-Type: application/json`。
3. **RBAC 与防 IDOR**：注册接口硬编码 `role = "MEMBER"` 防提权；普通成员创建任务/文档强制限定本组；删除任务仅限创建者或管理员；列表接口对未登录与跨组私有文档严格隔离并仅返回 200 字 `excerpt`。
4. **防注入与 XSS**：Prisma 全参数化查询杜绝 SQL 注入；`MarkdownView` 禁用 `rehype-raw` 并配置 `urlTransform` 协议白名单拦截 `javascript:`/`data:`，正文上限 50,000 字符。
5. **作业 2 契约预留**：所有错误码冻结为固定枚举（`VALIDATION_ERROR` / `UNAUTHORIZED` / `TOKEN_EXPIRED` / `FORBIDDEN` / `NOT_FOUND` / `CONFLICT` / `INTERNAL_ERROR`）；任务与文档支持 `overdue` / `dueBefore` / `updatedAfter` 增量检索；删除接口返回审计回执供作业 2 HITL 确认留痕。

---

## 四、RESTful API 契约速查

| 方法 | 路径 | 权限 | 说明 |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/health` | 公开 | SQLite 连通性与基础统计探针 |
| `POST` | `/api/v1/auth/register` | 公开 | 注册成员（必选 `teamId`，强制 `MEMBER`） |
| `POST` | `/api/v1/auth/login` | 公开 | 登录种 `HttpOnly` Cookie；传 `includeToken: true` 同返 Bearer JWT |
| `POST` | `/api/v1/auth/logout` | 同源 | 清除会话 Cookie（受 CSRF Origin 校验保护） |
| `GET` | `/api/v1/auth/me` | 登录 | 实时返回当前登录用户信息 |
| `GET` | `/api/v1/users` | 登录 | `ADMIN` 返全员、`MEMBER` 仅返同组脱敏成员 |
| `GET` / `POST` | `/api/v1/teams` | 公开 / `ADMIN` | 课题组列表（单查询 `_count` 零 N+1）/ 新增课题组 |
| `PUT` / `DELETE` | `/api/v1/teams/[id]` | `ADMIN` | 幂等更新 / 安全删除空组（非空返 `409`） |
| `GET` / `POST` | `/api/v1/tasks` | 登录 | 按组隔离筛选（支持 `mine`/`overdue`/`dueBefore`/`updatedAfter`）/ 新增任务 |
| `PATCH` / `DELETE` | `/api/v1/tasks/[id]` | 授权成员 | 局部推进状态 / 仅创建者或管理员可删（返审计回执） |
| `GET` / `POST` | `/api/v1/docs` | 公开+隔离 / 登录 | 检索文档摘要（支持 `q`/`tag`/`updatedAfter`）/ 发布文档 |
| `GET` / `PATCH` / `DELETE` | `/api/v1/docs/[slug]` | 公开+隔离 / 作者 | 详情全文 / 更新（冻结 `slug` 不可变）/ 删除 |

完整可点击执行测试集见 [docs/api.http](docs/api.http)。

---

## 五、本地运行与验证说明

### 5.1 环境要求
- Node.js `>= 22.x`（推荐 24.x LTS）与 `npm`
- 无需安装 MySQL/PostgreSQL，SQLite 驱动随 Prisma 自带

### 5.2 四步一键启动

```bash
# 1. 安装依赖（国内网络建议先配置 npm config set registry https://registry.npmmirror.com）
npm install

# 2. 准备环境变量（将 JWT_SECRET 替换为 >= 32 位随机字符串）
cp .env.example .env

# 3. 执行数据库迁移并写入幂等演示数据（可重复执行不报错）
npx prisma migrate dev
npx prisma db seed

# 4. 启动开发服务器（或先 npm run build && npm run start 验证生产构建）
npm run dev
```

打开浏览器访问 `http://localhost:3000`。

### 5.3 内置演示账号（密码均经 bcrypt 加盐入库）
- **系统管理员 (`ADMIN`)**：`admin@shu.edu.cn` / `Admin123!`
- **课题组成员 (`MEMBER`, `COMM-01`)**：`student@shu.edu.cn` / `Student123!`
- **作业 2 Agent 最小权限成员 (`MEMBER`, `AI-02`)**：`agent@shu.edu.cn` / `Agent123!`

*(注：登录页的快捷填充按钮由 `NEXT_PUBLIC_DEMO_MODE=true` 控制，部署生产环境时将其设为 `false` 即可彻底隐藏。)*

### 5.4 验证清单
1. **SSG/SSR 验证**：运行 `npm run build` 观察路由表——`/` 为 `○ (Static)`，`/teams` 与 `/docs` 为 `ƒ (Dynamic)`；浏览器打开 `/teams` 右键“查看网页源代码”，可直接看到 `COMM-01`、`AI-02` 真实 HTML。
2. **接口与安全验证**：使用 VS Code REST Client 或 JetBrains HTTP Client 打开 `docs/api.http`，依次点击发送，验证 `401` 拦截、跨组投毒 `403`、非空课题组删除 `409` 及 XSS 脚本转义。

---

## 六、AI 协作与工程规范说明

- 完整提交历史按 `main` + `feature/*` 分支与约定式提交（Conventional Commits）分阶段推进，`.env` 与 `prisma/*.db*` 严格排除在版本控制之外。
- 编码前通过独立对抗式评审子代理完成安全、Next.js 16/SQLite 落地与防过度设计红队审阅，完整过程记录于 [docs/ai-audit-log.md](docs/ai-audit-log.md) 与根目录 [AI_USAGE.md](AI_USAGE.md)。
