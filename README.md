# LabFlow Web — 校园课题组与课程项目协作知识平台

> 《Internet应用开发》（课程号 `23306046`，2026 年秋季学期）**作业 1** 现代全栈动态网站项目。  
> 技术主线：**Next.js 16 (App Router) + React 19 + TypeScript (`strict: true`) + Prisma 6.19.3 + SQLite + Tailwind CSS v4**。

---

## 一、界面实机效果预览

| 首页（纯 SSG `○ Static`） | 课题组展示（实时 SSR `ƒ Dynamic`） |
| :---: | :---: |
| ![首页预览](docs/screenshots/01-home.png) | ![课题组 SSR 预览](docs/screenshots/02-teams-ssr.png) |

| 协作工作台（三列任务看板、编辑弹窗与逾期提醒） | Markdown 知识文档（SSR 安全渲染） |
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
| **认证成员（`MEMBER`）** | 注册时必选所属课题组；登录后进入 `/workspace` 管理本组任务看板（新建、完整编辑、状态流转、删除本人创建任务）、撰写与管理本人 Markdown 文档（浏览他人文档自动进入只读预览模式） |
| **系统管理员（`ADMIN`）** | 全局管理权限：课题组 CRUD（受数据库 `Restrict` 约束仅允许删除空组）、按课题组/优先级跨组筛选并管理全部任务与知识文档 |

---

## 三、方案设计

### 3.1 系统分层架构（对照讲义 3.7.6 三层同构）

```mermaid
flowchart TB
    Browser["浏览器客户端 (SSR HTML + CSR 交互岛)"]
    Agent["外部客户端 / 作业 2 MCP Server (Bearer JWT)"]

    subgraph NextApp["Next.js 16 App Router 全栈单体"]
        Pages["View 层: SSG / · SSR /teams /docs · CSR /workspace"]
        Routes["Controller 层: /api/v1/* Route Handlers + 严格 Zod 校验"]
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
| `/` | **SSG** | `○ (Static)` | 根 `layout.tsx` 与 `Navbar` 骨架绝不调用 `cookies()`，路由高亮（`NavLinks.tsx`）与登录态（`AuthNavStatus.tsx`）拆入微型客户端岛，确保首页构建期一次输出纯 HTML |
| `/teams`、`/docs`、`/docs/[slug]` | **SSR** | `ƒ (Dynamic)` | 显式声明 `export const dynamic = "force-dynamic"`，避免构建期冻结数据；右键“查看网页源代码”可直接看到服务端直出的真实业务 HTML |
| `/workspace` | **SSR 鉴权 + CSR 交互岛** | `ƒ (Dynamic)` | 服务端校验 Cookie 未登录即重定向 `/login?next=/workspace`；任务看板状态流转/完整编辑弹窗、防抖搜索与安全 Markdown 编辑/预览在客户端水合执行 |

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
1. **密码与认证**：`bcryptjs` 加盐哈希；JWT 载荷仅存 `{ sub: String(user.id) }`，验签后实时回查 SQLite 获取最新角色与组归属，彻底消除 24h 脏权限窗口；`JWT_SECRET` 强校验 `>= 32` 位并对占位符告警。
2. **双通道隔离与加固 CSRF 防护**：浏览器默认仅种 `HttpOnly; SameSite=Lax` Cookie，不暴露明文 JWT；请求携带 `Authorization` 头时严格仅走 Bearer 通道，绝不静默回退 Cookie；Cookie 写操作与 `/auth/logout` 无条件强制精确同源 `Origin/Referer` 校验，默认直连模式绝不信任未授权的 `X-Forwarded-Host`/`X-Forwarded-Proto`（仅在 `TRUST_PROXY=true` 时启用）。
3. **RBAC 与防 IDOR**：注册硬编码 `role = "MEMBER"` 防提权；普通成员跨组写任务/文档或查他组成员一致返回 `403`；删除任务仅限创建者或管理员；列表接口对私有文档严格隔离并仅返回 200 字 `excerpt`。
4. **防注入、XSS 与数据边界**：Prisma 全参数化查询 + 严格整数校验（拦截 `boolean` 强转 ID）；`MarkdownView` 禁用 `rehype-raw`、`urlTransform` 白名单拦截 `javascript:`/`data:`/`//evil.com` 协议相对外链，标题降一级保持全页唯一 `<h1>`；SQLite 查询显式实现 `dueDate NULLS LAST` 与单飞 WAL 初始化锁。
5. **作业 2 契约预留**：冻结统一错误码枚举，支持 Bearer Token、`dueBefore`/`updatedAfter` 增量检索、不可变加密随机 ASCII `slug` 与 `DELETE` 审计回执。

### 3.5 项目目录结构

```text
labflow-web/
├── prisma/
│   ├── schema.prisma            # 4 表 Restrict 数据模型
│   ├── migrations/              # 版本化 SQL 迁移历史
│   └── seed.ts                  # 幂等演示数据（tsx 执行）
├── scripts/
│   ├── unit.test.ts             # Node 原生单元测试（校验器与 URL 白名单）
│   └── verify-e2e.mjs           # 20 项实机端到端安全与功能回归测试
├── src/
│   ├── types/api.ts             # 前后端共享纯 TS DTO
│   ├── lib/                     # prisma 单飞 WAL / auth / validators / api-response / markdown-url
│   ├── services/                # team / task / doc 业务逻辑层（server-only）
│   ├── components/              # Navbar / NavLinks / AuthNavStatus / TaskBoard / TeamManager / DocEditor / MarkdownView
│   └── app/                     # SSG 首页 / SSR teams & docs / workspace / not-found / api/v1/*
├── docs/
│   ├── api.http                 # REST Client / JetBrains HTTP Client 全量契约测试集
│   ├── ai-audit-log.md          # 多轮对抗审查与实机修 Bug 留痕
│   └── screenshots/             # 4 张实机页面截图
├── .env.example
├── LICENSE                      # MIT
├── README.md
└── AI_USAGE.md
```

---

## 四、RESTful API 契约速查

| 方法 | 路径 | 权限 | 说明 |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/health` | 公开 | SQLite 连通性与基础统计探针 |
| `POST` | `/api/v1/auth/register` | 公开 | 注册成员（必选 `teamId`，强制 `MEMBER`） |
| `POST` | `/api/v1/auth/login` | 公开 | 登录种 `HttpOnly` Cookie；传 `includeToken: true` 同返 Bearer JWT |
| `POST` | `/api/v1/auth/logout` | 同源 | 清除会话 Cookie（无条件受 CSRF 同源校验保护） |
| `GET` | `/api/v1/auth/me` | 登录 | 实时返回当前登录用户信息 |
| `GET` | `/api/v1/users` | 登录 | `ADMIN` 返全员、`MEMBER` 仅返同组脱敏成员（跨组 `teamId` 返 `403`） |
| `GET` / `POST` | `/api/v1/teams` | 公开 / `ADMIN` | 课题组列表（单查询 `_count` 零 N+1）/ 新增课题组 |
| `PUT` / `DELETE` | `/api/v1/teams/[id]` | `ADMIN` | 幂等更新 / 安全删除空组（非空返 `409`） |
| `GET` / `POST` | `/api/v1/tasks` | 登录 | 按组隔离筛选（支持 `mine`/`overdue`/`dueBefore`/`updatedAfter` 与 `NULLS LAST`）/ 新增任务 |
| `PATCH` / `DELETE` | `/api/v1/tasks/[id]` | 授权成员 | 局部编辑与推进状态 / 仅创建者或管理员可删（返审计回执） |
| `GET` / `POST` | `/api/v1/docs` | 公开+隔离 / 登录 | 检索文档摘要（支持 `q`/`tag`/`updatedAfter`）/ 发布文档 |
| `GET` / `PATCH` / `DELETE` | `/api/v1/docs/[slug]` | 公开+隔离 / 作者 | 详情全文 / 更新（冻结 `slug` 不可变）/ 删除 |

完整可点击执行测试集见 [docs/api.http](docs/api.http)。

---

## 五、本地运行与自动化验证说明

### 5.1 环境要求
- Node.js `>= 22.x`（推荐 24.x LTS）与 `npm`
- 无需安装 MySQL/PostgreSQL，SQLite 驱动随 Prisma 6 自带

### 5.2 四步一键启动

```bash
# 1. 安装依赖（国内网络建议先配置 npm config set registry https://registry.npmmirror.com）
npm install

# 2. 准备环境变量（Windows PowerShell / Linux / macOS 用 cp；Windows CMD 用 copy .env.example .env）
cp .env.example .env
# 可选：用一行 Node 命令生成 64 位随机十六进制密钥填入 .env 的 JWT_SECRET
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"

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

### 5.4 一键自动化验证（可完全复现）

```bash
# 1. 类型检查 + 单元测试（校验器边界与 Markdown URL 白名单）
npm run typecheck
npm test

# 2. 生产构建（确认路由表 / 与 /login 为 ○ Static，/teams 与 /docs 为 ƒ Dynamic）
npm run build

# 3. 启动生产服务后，另开终端运行 20 项实机端到端安全与功能回归测试
npm run start
# 在新终端执行：
npm run test:e2e
```

也可在 VS Code（REST Client 插件）或 JetBrains IDE 中直接打开 [docs/api.http](docs/api.http) 逐条点击发送。

---

## 六、AI 协作与工程规范说明

- 完整提交历史按 `main` + `feature/*` 分支与约定式提交（Conventional Commits）分阶段推进，`.env` 与 `prisma/*.db*` 严格排除在版本控制之外。
- 项目经历了**编码前设计红队审查 + 生产实机 E2E 回归 + Round 1 全库对抗代码审计与加固**三轮闭环审查，完整记录于 [docs/ai-audit-log.md](docs/ai-audit-log.md) 与根目录 [AI_USAGE.md](AI_USAGE.md)。
