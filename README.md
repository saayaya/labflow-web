# LabFlow Web — 校园课题组与课程项目协作知识平台

> 《Internet应用开发》（课程号 `23306046`，2026 年秋季学期）**作业 1** 现代全栈动态网站项目。  
> 技术主线：**Next.js 16 (App Router) + React 19 + TypeScript (`strict: true`) + Prisma 6.19.3 + SQLite + Tailwind CSS v4**。

---

## 一、界面实机效果预览

> 以下 4 张截图均于本地生产构建（`next build && next start`）在统一 `1440×900` 桌面视口下实机采集。

| 首页（纯 SSG `○ Static`） | 课题组展示（实时 SSR `ƒ Dynamic`） |
| :---: | :---: |
| ![首页预览](docs/screenshots/01-home.png) | ![课题组 SSR 预览](docs/screenshots/02-teams-ssr.png) |

| 协作工作台（统计概览、三列任务看板与无障碍弹窗） | Markdown 知识文档（SSR 安全渲染） |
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
| **认证成员（`MEMBER`）** | 注册时必选所属课题组；登录后进入 `/workspace` 管理本组任务看板（统计概览、新建、完整编辑、状态流转、删除本人创建任务）、撰写与管理本人 Markdown 文档（浏览他人文档自动进入只读预览模式） |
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
        Routes["Controller 层: /api/v1/* Route Handlers + Zod / 256KB 限体 / 限流"]
        Auth["安全层: 恒定时间 bcrypt + 瘦身 JWT 实时回表 + 封闭式 CSRF"]
        Services["Service 层: team / task / doc 事务化纯函数业务逻辑"]
        ORM["DAO 层: Prisma 6.19.3 参数化查询 + SQLite WAL + RBAC 索引"]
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
| `/`、`/login` | **SSG** | `○ (Static)` | 根 `layout.tsx` 与 `Navbar` 骨架绝不调用 `cookies()`，路由高亮（`NavLinks.tsx`）与登录态（`AuthNavStatus.tsx`）拆入微型客户端岛，构建期一次输出纯 HTML |
| `/teams`、`/docs`、`/docs/[slug]` | **SSR** | `ƒ (Dynamic)` | 显式声明 `export const dynamic = "force-dynamic"`，避免构建期冻结数据；动态 `generateMetadata` 输出页面标题；缺失文档返回标准 HTTP `404`；右键“查看网页源代码”可直接看到服务端直出 HTML |
| `/workspace` | **SSR 鉴权 + CSR 交互岛** | `ƒ (Dynamic)` | 服务端校验 Cookie 未登录即返回标准 HTTP `307` 重定向至 `/login?next=/workspace`；工作台 Tab 与 URL `?tab=` 同步，任务统计栏/三列看板/焦点捕获弹窗与安全 Markdown 编辑器在客户端水合执行 |

### 3.3 数据库 ER 模型（4 表 `onDelete: Restrict` 防误删 + RBAC 复合索引）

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
1. **密码、防枚举与双层限流**：`bcryptjs` 恒定时间验证（不存在账号执行 `DUMMY_PASSWORD_HASH` 消除时序侧信道）并按 UTF-8 72 字节防截断；登录与注册使用隔离的**纯 IP + (IP, email) 双层抗驱逐滑动窗口限流**（`429` + `Retry-After`），纯 IP 限流前置在请求体解析前执行；瘦身 JWT（附带 `iss`/`aud` 校验，仅存 `sub`）每次验签实时回表 SQLite；生产环境严格拒绝占位符、公开 CI 或低熵 `JWT_SECRET`。
2. **双通道隔离、HTTP 安全头与封闭式 CSRF**：浏览器仅种 `HttpOnly; SameSite=Lax` Cookie；携带 `Authorization` 头时严格走 Bearer 通道绝不静默回退 Cookie；公开读接口对失效 Cookie 安全降级为访客视图而不破坏体验；Cookie 写操作与 `/auth/logout` 强制精确同源 `Origin/Referer` 校验（非本机 `APP_ORIGIN` 独占白名单，`TRUST_PROXY=false` 时不信 `X-Forwarded-Host`/`X-Forwarded-Proto` 及框架注入协议）；全局响应注入 `X-Frame-Options: DENY`、`X-Content-Type-Options: nosniff`、`Referrer-Policy`、`Permissions-Policy`、`CSP frame-ancestors 'none'`，关闭 `X-Powered-By`，`/api/v1/*` 强制 `Cache-Control: no-store`。
3. **RBAC、事务一致性与防注入/DoS**：注册硬编码 `role = "MEMBER"` 防提权；普通成员跨组写任务/指派跨组负责人/查他组成员/改删他人文档一致返回 `403`；关键读写操作包入 `prisma.$transaction` 并建立 `creatorId`/`assigneeId`/`authorId`/`[isPublic, updatedAt]` 索引；JSON 请求体通过 `ReadableStream` 流式逐块计字节硬限 `256KB`（`413`，防无 `Content-Length` 分块 OOM），严格 Int32 边界与 ISO-8601 校验拦截 `boolean` 强转与整型溢出。
4. **防存储型 XSS、ReDoS 与无障碍前端**：`MarkdownView` 禁用 `rehype-raw`、剥离 HAST `node` 杂散属性、自适应标题降级（杜绝 `h1->h3` 跳级且全页唯一 `<h1>`）；`safeUrlTransform` + `sanitizeNextPath` 统一阻断 `javascript:`/`data:`/`//evil.com`/`/\evil.com`/`/%5Cevil.com`/`/.//evil.com` 点段折叠与控制字符；线性时间 `makeExcerpt` 根除大文档 ReDoS；全站采用稳定无障碍 `useModalDialog` + `ConfirmDialog`（内联错误展示、WCAG AA 对比度）、`TaskStatsBar`、Skip Link、全局 `:focus-visible`、未保存草稿跨 Tab/刷新提醒与 `error.tsx` 容错边界。
5. **作业 2 契约预留与 CI 自动化**：冻结统一错误码与 `meta.total` / `meta.hasMore` 分页元信息，支持 Bearer Token、`dueBefore`/`updatedAfter` 增量检索、不可变加密随机 ASCII `slug` 与 `DELETE` 审计回执；配置 `.github/workflows/ci.yml` 自动执行类型检查、ESLint、单元测试、数据库迁移、生产构建与实机端到端回归。

### 3.5 项目目录结构

```text
labflow-web/
├── .github/workflows/
│   └── ci.yml                   # GitHub Actions 全链路自动化验证流水线
├── prisma/
│   ├── schema.prisma            # 4 表 Restrict 数据模型与 RBAC 索引
│   ├── migrations/              # 版本化 SQL 迁移历史
│   └── seed.ts                  # 幂等演示数据（含生产环境防误播保护）
├── scripts/
│   ├── unit.test.ts             # 14 项 Node 原生单元测试（校验器/ReDoS/URL/限流器/流式限体/CSRF）
│   └── verify-e2e.mjs           # 22 组实机端到端安全与功能回归测试
├── src/
│   ├── types/api.ts             # 前后端共享纯 TS DTO 与错误码枚举
│   ├── lib/                     # prisma 单例 WAL / auth / security-core / rate-limit / validators / api-response / markdown-url
│   ├── services/                # team / task / doc 事务化业务逻辑层（server-only）
│   ├── components/
│   │   ├── tasks/               # TaskStatsBar / TaskFilterBar / TaskCreateForm / TaskCard / TaskEditModal / task-utils
│   │   ├── useModalDialog.ts    # 稳定无障碍弹窗焦点捕获与滚动锁 Hook
│   │   ├── ConfirmDialog.tsx    # 无障碍自定义危险操作确认弹窗（支持内联报错）
│   │   ├── ToastBanner.tsx      # 轻量操作反馈条
│   │   └── ...                  # Navbar / NavLinks / AuthNavStatus / WorkspaceClient / TaskBoard / TeamManager / DocEditor / MarkdownView
│   └── app/                     # SSG 首页 & 登录 / SSR teams & docs / workspace / error & not-found / api/v1/*
├── docs/
│   ├── api.http                 # VS Code REST Client 全量契约测试集
│   ├── ai-audit-log.md          # 多轮对抗审查与实机修 Bug 留痕
│   └── screenshots/             # 4 张统一 1440×900 实机页面截图
├── eslint.config.mjs            # Next.js 16 + React 19 ESLint 9 Flat Config
├── .env.example
├── LICENSE                      # MIT
├── README.md
└── AI_USAGE.md
```

---

## 四、RESTful API 契约速查

| 方法 | 路径 | 权限 | 说明 |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/health` | 公开 | SQLite 连通性与基础统计探针（数据库异常返回 `503`） |
| `POST` | `/api/v1/auth/register` | 公开（限流） | 注册成员（必选 `teamId`，强制 `MEMBER`，重复邮箱 `409`） |
| `POST` | `/api/v1/auth/login` | 公开（限流） | 恒定时间验密种 `HttpOnly` Cookie；传 `includeToken: true` 同返 Bearer JWT |
| `POST` | `/api/v1/auth/logout` | 同源 | 清除会话 Cookie（无条件受 CSRF 同源校验保护） |
| `GET` | `/api/v1/auth/me` | 登录 | 实时返回当前登录用户信息 |
| `GET` | `/api/v1/users` | 登录 | `ADMIN` 返全员、`MEMBER` 仅返同组脱敏成员（跨组 `teamId` 返 `403`） |
| `GET` / `POST` | `/api/v1/teams` | 公开 / `ADMIN` | 课题组列表（单查询 `_count` 零 N+1）/ 新增课题组 |
| `PUT` / `DELETE` | `/api/v1/teams/[id]` | `ADMIN` | 幂等更新 / 事务安全删除空组（非空返 `409`） |
| `GET` / `POST` | `/api/v1/tasks` | 登录 | 按组隔离筛选（支持 `mine`/`overdue`/`dueBefore`/`updatedAfter`、`NULLS LAST` 与 `meta.total`/`hasMore`）/ 新增任务 |
| `PATCH` / `DELETE` | `/api/v1/tasks/[id]` | 授权成员 | 局部编辑与推进状态 / 仅创建者或管理员可删（返审计回执） |
| `GET` / `POST` | `/api/v1/docs` | 公开+隔离 / 登录 | 检索文档摘要（支持 `q`/`tag`/`updatedAfter` 与 `meta.total`/`hasMore`）/ 发布文档 |
| `GET` / `PATCH` / `DELETE` | `/api/v1/docs/[slug]` | 公开+隔离 / 作者 | 详情全文 / 更新（冻结 `slug` 不可变）/ 删除 |

完整可点击执行测试集见 [docs/api.http](docs/api.http)。

---

## 五、本地运行与自动化验证说明

### 5.1 环境要求
- Node.js `>= 22.9.0`（已在 `package.json#engines` 声明，支持 `--env-file-if-exists`，推荐 22.9+ / 24 LTS）与 `npm`
- 无需安装 MySQL/PostgreSQL，SQLite 驱动随 Prisma 6 自带

### 5.2 四步一键启动

```bash
# 1. 安装依赖（国内网络建议先配置 npm config set registry https://registry.npmmirror.com）
npm install

# 2. 准备环境变量并生成真实随机 JWT_SECRET（必填！生产模式会拒绝占位符密钥）
cp .env.example .env
# 用一行 Node 命令生成 64 位随机十六进制密钥，将其替换填入 .env 的 JWT_SECRET：
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"

# 3. 执行数据库迁移并写入幂等演示数据（可重复执行不报错）
npx prisma migrate dev
npx prisma db seed

# 4. 启动开发服务器（或先 npm run build && npm run start 验证生产构建）
npm run dev
```

*(Windows CMD 环境请将第 2 步 `cp .env.example .env` 替换为 `copy .env.example .env`。)*  
打开浏览器访问 `http://localhost:3000`。

### 5.3 内置演示账号（密码均经 bcrypt 加盐入库）
- **系统管理员 (`ADMIN`)**：`admin@shu.edu.cn` / `Admin123!`
- **课题组成员 (`MEMBER`, `COMM-01`)**：`student@shu.edu.cn` / `Student123!`
- **作业 2 Agent 最小权限成员 (`MEMBER`, `AI-02`)**：`agent@shu.edu.cn` / `Agent123!`

*(注：登录页的快捷填充按钮由 `NEXT_PUBLIC_DEMO_MODE=true` 控制，部署生产环境时将其设为 `false` 即可彻底隐藏；同时 `prisma/seed.ts` 在 `NODE_ENV=production` 下默认拒绝写入演示账号，避免误播生产库。)*

### 5.4 一键自动化验证（可完全复现）

```bash
# 1. 类型检查 + ESLint 静态检查 + 14 项单元测试
npm run typecheck
npm run lint
npm test

# 2. 生产构建（确认路由表 / 与 /login 为 ○ Static，/teams /docs /workspace 为 ƒ Dynamic）
npm run build

# 3. 启动生产服务后，另开终端运行 22 组实机端到端安全与功能回归测试
npm run start
# 在新终端执行：
npm run test:e2e
```

也可在 VS Code（安装 REST Client 插件）中直接打开 [docs/api.http](docs/api.http) 逐条点击发送。

---

## 六、开发过程、CI 与 AI 协作规范说明

- 完整提交历史按 `main` + `feature/*` 分支与约定式提交（Conventional Commits）分阶段推进，`.env` 与 `prisma/*.db*` 严格排除在版本控制之外。
- 仓库已接入 GitHub Actions CI（[.github/workflows/ci.yml](.github/workflows/ci.yml)），每次推送自动复现类型检查、ESLint、单元测试、数据库迁移与全量实机 E2E 回归。
- 项目经历了编码前架构红队评审、生产实机边界排障与多轮独立代码/安全/交互审查闭环，完整审计留痕见 [docs/ai-audit-log.md](docs/ai-audit-log.md)，AI 工具使用情况如实声明于根目录 [AI_USAGE.md](AI_USAGE.md)。
