# LabFlow Web — 校园课题组与课程项目协作知识平台

> 《Internet应用开发》（课程号 `23306046`，2026 年秋季学期）**作业 1** 现代全栈动态网站项目。  
> 技术主线：**Next.js 16 (App Router) + React 19 + TypeScript (`strict: true`) + Prisma 6.19.3 + SQLite + Tailwind CSS v4**。

---

## 一、界面实机效果预览

> 以下 6 张截图来自独立 SQLite 演示库和本地生产构建。使用 Playwright 与 Chromium 在 1440×900 视口采集，图片保持原尺寸。

| 首页（纯 SSG `○ Static`） | 课题组展示（实时 SSR `ƒ Dynamic`） |
| :---: | :---: |
| ![首页预览](docs/screenshots/01-home.png) | ![课题组 SSR 预览](docs/screenshots/02-teams-ssr.png) |

| 协作工作台（统计概览、三列任务看板与无障碍弹窗） | Markdown 知识文档（SSR 安全渲染） |
| :---: | :---: |
| ![任务看板预览](docs/screenshots/03-workspace-board.png) | ![Markdown 文档预览](docs/screenshots/04-doc-detail.png) |

| 文档编辑器与预览 | 管理员签发课题组邀请 |
| :---: | :---: |
| ![编辑本人知识文档](docs/screenshots/05-doc-editor.png) | ![按邮箱和课题组签发邀请](docs/screenshots/06-invitation.png) |

---

## 二、需求分析

### 2.1 业务背景与痛点
高校课程小组与科研课题组在协作推进项目时，常见痛点包括：任务分工散落在聊天记录中难以追踪逾期状态、实验踩坑与课程笔记零散在个人本地文件夹缺乏统一检索与权限边界。

本项目从课程讲义 3.7 节“部门管理系统（`dept`）”演进升级而来，将单表增删改查扩展为贴合校园真实场景的四表协同动态网站，并为后续作业 2（AI Agent / MCP 工具链）预留稳定的 RESTful API 契约。

### 2.2 用户角色与权限边界（RBAC）

| 角色 | 业务权限范围 |
| :--- | :--- |
| **访客（未登录）** | 浏览静态首页 `/`、公开课题组 `/teams`（SSR）、公开技术文档 `/docs` 及详情 `/docs/[slug]`（SSR）；可凭管理员邀请注册，无法读取或修改内部业务数据 |
| **认证成员（`MEMBER`）** | 注册需要与课题组及邮箱匹配的一次性邀请码。登录后进入 `/workspace` 管理本组任务看板（统计概览、新建、完整编辑、状态流转、删除本人创建任务）、撰写与管理本人 Markdown 文档（浏览他人文档自动进入只读预览模式） |
| **系统管理员（`ADMIN`）** | 签发成员邀请，管理课题组（受数据库 `Restrict` 约束仅允许删除空组）、按课题组/优先级跨组筛选并管理全部任务与知识文档 |

---

## 三、方案设计

### 3.1 系统分层架构（对照讲义 3.7.6 三层同构）

```mermaid
flowchart TB
    Browser["浏览器客户端 (SSR HTML + CSR 交互岛)"]
    Agent["外部客户端 / 作业 2 MCP Server (Bearer JWT)"]

    subgraph NextApp["Next.js 16 App Router 全栈单体"]
        Pages["View 层: SSG / · SSR /teams /docs · SSR 鉴权 + 交互岛 /workspace"]
        Routes["Controller 层: /api/v1/* Route Handlers + Zod / 256KB 限体 / 限流"]
        Auth["安全层: bcrypt 口令校验 + 瘦身 JWT 实时回表 + 封闭式 CSRF"]
        Services["Service 层: team / task / doc 事务与业务授权"]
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
        String invitationHash
        DateTime invitationExpiresAt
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
        String legacySlug UK
        String slug UK "ASCII 不可变标识"
        String title
        String contentMd
        String tags "包裹格式 ,tag1,tag2,"
        Boolean isPublic
        Int teamId FK
        Int authorId FK
    }
```

### 3.4 身份、安全与交互

- **注册**　管理员在工作台的「课题组管理 → 邀请新成员」指定组和邮箱。48 位随机码仅在签发时显示，数据库保留绑定组、邮箱的摘要与过期时间。每组只保留最新邀请，24 小时有效。注册事务消费邀请并创建 MEMBER，两个并发请求至多一个成功。
- **会话**　密码按 bcrypt 的 UTF-8 字节边界校验，未知邮箱也做一次口令比较。JWT 校验 HS256、签发者、受众及有效期，再回表读取当前权限。浏览器使用 HttpOnly、SameSite=Lax Cookie。显式 Bearer 校验失败时拒绝请求。基于 Cookie 的受保护写操作以及登出校验 Origin 或 Referer。
- **入口**　`npm start` 以 Node HTTP 包装 Next，覆盖客户端提供的内部来源头，按 socket 来源及来源与邮箱组合限流。仅在最后一跳反代可控且覆盖或正确追加 X-Forwarded-For 时启用 `TRUST_PROXY=true`。直接运行 `next dev` 或 `next start` 时同进程访客共用来源桶。多实例部署需入口统一限流。
- **请求和响应**　JSON 按块限制 256 KiB。Zod 拒绝非法整型、枚举和日期。生产页面通过 `src/proxy.ts` 对首页及登录页的内联脚本校验构建哈希，对动态页使用单次 nonce。样式仍允许内联，开发模式另有热更新例外。Markdown 禁止原始 HTML，限制 URL 协议并校正标题层级。
- **工作台**　写入期间锁定文档和工作台切换，避免旧响应覆盖另一份草稿。任务 PATCH 仅提交已改字段。标签支持方向键和 Home/End，弹窗管理焦点。自动化检查没有覆盖所有辅助技术。

关键文件包括 `src/app/api/v1/`、`src/services/`、`src/lib/validators.ts`、`src/lib/pagination.ts`、`prisma/schema.prisma` 及 `scripts/verify-ui.mjs`。首次迁移、权限索引和邀请及旧链接迁移均保留在 `prisma/migrations/`。

---

## 四、RESTful API 契约速查

| 方法 | 路径 | 权限 | 说明 |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/health` | 公开 | SQLite 连通性与基础统计探针（数据库异常返回 `503`） |
| `POST` | `/api/v1/auth/register` | 公开（限流） | 提交 `teamId`、`invitationCode`、邮箱、姓名和口令，服务器固定角色为 MEMBER |
| `POST` | `/api/v1/auth/login` | 公开（限流） | 校验口令并写入 `HttpOnly` Cookie；传 `includeToken: true` 同返 Bearer JWT |
| `POST` | `/api/v1/auth/logout` | 同源 | 清除会话 Cookie（无条件受 CSRF 同源校验保护） |
| `GET` | `/api/v1/auth/me` | 登录 | 实时返回当前登录用户信息 |
| `GET` | `/api/v1/users` | 登录 | `ADMIN` 返全员、`MEMBER` 仅返同组脱敏成员（跨组 `teamId` 返 `403`） |
| `GET` / `POST` | `/api/v1/teams` | 公开 / `ADMIN` | 课题组列表（单查询 `_count` 零 N+1）/ 新增课题组 |
| `POST` | `/api/v1/teams/[id]/invitations` | 管理员 | 提交 `email`，返回 `invitationCode` 和 `expiresAt` |
| `PUT` / `DELETE` | `/api/v1/teams/[id]` | `ADMIN` | 幂等更新 / 事务安全删除空组（非空返 `409`） |
| `GET` / `POST` | `/api/v1/tasks` | 登录 | 按组隔离筛选（支持 `mine`/`overdue`/`dueBefore`/`updatedAfter`、`NULLS LAST` 与 `meta.total`/`hasMore`）/ 新增任务 |
| `GET` | `/api/v1/tasks/[id]` | 登录 | 直接按 ID 查询可见任务及其 `updatedAt` |
| `PATCH` / `DELETE` | `/api/v1/tasks/[id]` | 授权成员 | 局部编辑与推进状态 / 仅创建者或管理员可删（返审计回执） |
| `GET` / `POST` | `/api/v1/docs` | 公开+隔离 / 登录 | 检索文档摘要（支持 `q`/`tag`/`updatedAfter` 与 `meta.total`/`hasMore`）/ 发布文档 |
| `GET` / `PATCH` / `DELETE` | `/api/v1/docs/[slug]` | 公开+隔离 / 作者或管理员 | 详情全文 / 更新（冻结 `slug` 不可变）/ 删除 |

列表成功响应包含 `data` 与 `meta.{total,limit,hasMore,nextCursor}`。查询下一页时保持同一筛选条件，将不透明的 `nextCursor` 传作 `cursor`，为空时结束。每页重新实施权限校验。任务和文档每次最多 100 条，成员和课题组最多 200 条。翻页期间数据变更时应重新拉取。

Agent 删除时发送 `X-Expected-Updated-At`，值为审批时详情的 `updatedAt` 原字符串。版本已变化时返回 409。未传该头的普通客户端仍受现有 RBAC 限制。`agent@shu.edu.cn` 是 AI-02 普通成员，仅可删除自己创建的任务。日期统一传 ISO 8601，Agent 将纯日期按北京时间 23:59 转换为时间点。

[REST Client 请求示例](docs/api.http) 包含邀请、分页、按 ID 读取和版本检查。在专用演示库中使用。

## 五、本地运行与验证

需要 Node.js 22.9 或更高版本与 npm。以下命令从仓库根目录执行。已有 `.env` 时跳过生成步骤，核对其指向的数据库后再迁移。

```powershell
npm ci
node -e "const f=require('node:fs'), c=require('node:crypto');f.writeFileSync('.env',f.readFileSync('.env.example','utf8').replace('replace-with-a-random-secret-key-at-least-32-chars-long',c.randomBytes(32).toString('hex')),{flag:'wx',mode:384})"
npm run db:migrate
npm run db:seed
npm run build
npm start
```

打开 [本机站点](http://127.0.0.1:3000)。开发调试可使用 `npm run dev`。生产启动默认仅监听本机，修改端口可用 `npm start -- -p 3100`，同步调整 `APP_ORIGIN`。部署到 HTTPS 时启用 Secure Cookie 并设置正确的独占来源。

| 身份 | 教学邮箱 | 仅限空库演示的口令 |
|---|---|---|
| 管理员 | admin@shu.edu.cn | `Admin123!` |
| COMM-01 成员 | student@shu.edu.cn | `Student123!` |
| AI-02 成员 | agent@shu.edu.cn | `Agent123!` |

- `db:migrate` 只在目标文件缺失时创建空文件，再运行 `prisma migrate deploy`。升级前备份已有库并停掉占用 SQLite 的服务。第三条迁移为旧版截断错误生成的双连字符 slug 创建唯一新标识，原链接仍可通过 `legacySlug` 访问。
- `db:seed` 只向空库写入样本。已有任一业务记录时跳过。公开演示口令不可用于真实部署，隐藏快捷登录按钮并不会改变口令。真实部署应关闭 `NEXT_PUBLIC_DEMO_MODE`，使用独立数据库并单独管理初始管理员。
- `npm run test:e2e` 和 `npm run test:browser` 创建临时库及随机端口的独立本机服务，退出后释放自己的临时目录。无需启动第二个终端，也不接受外部 E2E 服务地址。

```powershell
npm run typecheck
npm run lint
npm test
npm run build
npm run test:e2e
npx playwright install chromium
npm run test:browser
```

浏览器套件包含 HTTP 回归。Windows 已安装 Edge 时可在同一 PowerShell 设置 `$env:LABFLOW_BROWSER_CHANNEL="msedge"` 后直接执行最后一步。当前基线含 16 项单元测试、27 组 HTTP 回归和浏览器操作检查。CI 定义见 [双平台工作流](.github/workflows/ci.yml)。

## 六、跨作业验收

在 [LabFlow Agent Harness](https://github.com/saayaya/labflow-agent-harness) 新版本中设置 `LABFLOW_WEB_DIR` 为已完成 `npm ci` 和 `npm run build` 的本仓库绝对路径，执行 `uv run --frozen pytest tests/verify_pair.py -s`。脚本启动临时 Web 与 FastAPI 服务，检查实际登录、跨页任务、状态更新、撤权、审批删除及 SSE 续传。

[迭代记录](docs/ai-audit-log.md) · [AI 使用声明](AI_USAGE.md) · [MIT](LICENSE)
