# 多轮交叉审阅与实机改错留痕（AI Audit Log）

> 对应《Internet应用开发》讲义 1.5.4 节要求：对 AI 辅助产出实行多轮独立交叉审核并保留真实排障留痕，配合根目录 `AI_USAGE.md` 如实声明。

---

## 审查记录 #1：编码前架构、安全与落地红队评审（2026-11-29）

- **评审方式**：在写入业务代码前，开启独立只读审查会话对照课程原始规范审查架构设计初稿。
- **核心拦截与落地修正**：

| 级别 | 发现的问题 | 修复决策（落入 v2.0 架构） |
| :--- | :--- | :--- |
| 高危 | RBAC 越权与逻辑矛盾：`GET /api/v1/tasks` 公开/登录混用；`POST` 未校验跨组 `teamId`；`GET /api/v1/docs` 漏掉跨组私有文档过滤 | `Task` 强制登录；`MEMBER` 写操作后端强制绑定本组 `teamId`；`DELETE /tasks/[id]` 仅限创建者或 `ADMIN`；`GET /docs` 严格按角色与 `isPublic` 过滤且仅返 200 字 `excerpt` |
| 高危 | `onDelete: Cascade` 与删除课题组 `409` 防误删自相矛盾；`ADMIN` 角色语义模糊 | 核心资产外键全改为 `onDelete: Restrict`；明确 `ADMIN` 为全局系统管理员 |
| 高危 | 双通道 JWT 隐患：24h 脏权限、Bearer 失败静默回退 Cookie、CSRF 可被无 Referer 绕过、默认明文返 `token` 削弱 `HttpOnly` | JWT 瘦身仅存 `sub` 并实时回表 SQLite；遇 `Authorization` 头绝不回退 Cookie；Cookie 写操作强制 `Origin`/`Referer` 精确等值校验；显式 `includeToken: true` 才返明文 `token` |
| 高危 | Next.js 16 假 SSR 与 SSG 毒化：不写 `force-dynamic` 会在 `next build` 冻结 `/teams`；根 `layout.tsx` 调 `cookies()` 会摧毁首页 `/` 的 SSG | `/teams`、`/docs`、`/docs/[slug]`、`/workspace` 显式导出 `dynamic = "force-dynamic"`；根 `layout.tsx` 纯静态，登录态隔离在 `AuthNavStatus.tsx` 客户端岛 |
| 高危 | Next.js 16 + Prisma 6 + SQLite 落地坑：同步 `params` 报错、纯中文 `slug` 变空串、SQLite 不支持 `mode: "insensitive"` | 全异步 `await params/searchParams/cookies()`；纯 ASCII 不可变 `slug`；邮箱统一 `.trim().toLowerCase()`；标签包裹 `,tag,` 精确检索；`tsx` 跑幂等 `upsert` Seed |
| 中危 | Windows `output: "standalone"` 易爆 `EPERM symlink`；Markdown 缺协议白名单与长度上限；缺 `P2003` 与 `NaN` ID 校验；缺 `server-only` 与 SQLite WAL | 移除 `standalone`；`MarkdownView` 加 `urlTransform` 白名单并限 50k 字；补全 `parsePositiveIntId` 与 `P2003` 映射；服务端模块加 `server-only` 与 SQLite WAL；演示提示受 `NEXT_PUBLIC_DEMO_MODE` 隔离 |

---

## 审查记录 #2：生产构建实机 E2E 回归排障（2026-11-29）

- **缺陷 A（Cookie `Secure` 标志误杀本地 `next start`）**：`next start` 运行时 `NODE_ENV === "production"`，原代码写死 `secure: NODE_ENV === "production"`，导致本地非 HTTPS 的 `http://localhost:3000` 验收环境下客户端拒发 Cookie。
  - **修复**：改为 `shouldUseSecureCookie(req)`，依据实际 HTTPS 协议与 `COOKIE_SECURE` 显式开关动态启用 `Secure`。
- **缺陷 B（CSRF 校验漏掉监听 `Host` 导致 `127.0.0.1` 同源误拦）**：Next.js 生产模式内部 `req.url` 与本地监听主机名存在差异，导致同源 Cookie 写操作被误判 403。
  - **修复**：建立严格的允许源集合，既兼容本地同端口 `localhost`/`127.0.0.1` 验收，又保持对缺失 `Origin` 与伪造前缀域名的 `403` 拦截。

---

## 审查记录 #3：首轮全库只读对抗代码审计与加固（2026-11-29）

- **评审方式**：编码完成后开启独立只读审查会话，逐文件核查全库代码、页面截图、文档与 Git 历史。
- **落地修正摘要**：
  1. **CSRF 与反代头边界加固**：`src/lib/auth.ts` 默认直连模式禁止信任客户端伪造的 `X-Forwarded-Host`/`X-Forwarded-Proto`（仅 `TRUST_PROXY=true` 时启用）；`/api/v1/auth/logout` 改为无条件执行同源 CSRF 校验，堵死伪造 `Authorization` 绕过口。
  2. **工作台交互闭环与健壮性**：`TaskBoard` 补齐任务编辑弹窗、管理员分组/优先级筛选、300ms 防抖搜索 + `AbortController`、单卡防连点锁与 `try/catch`；`DocEditor` 补齐非作者只读模式与竞态保护；`AuthNavStatus` 修复登出失败假清态。
  3. **Markdown 安全与单页 `<h1>` 语义**：抽出 `src/lib/markdown-url.ts` 拦截 `//evil.com` 协议相对外链；`MarkdownView` 标题降级保障详情页全页唯一 `<h1>`。
  4. **后端边界修复**：`validators.ts` 改用 `strictPositiveIntSchema` 拒绝布尔强转、`crypto.randomBytes` 生成安全随机 6 位 slug；`task.service.ts` 修复 SQLite `dueDate NULLS LAST` 排序；`users/route.ts` 统一跨组 `403`；`prisma.ts` 加单飞 WAL 锁。
  5. **自动化验证入仓与文档对齐**：新增 `scripts/unit.test.ts` 与 `scripts/verify-e2e.mjs`；修正 README 虚标“拖拽”描述并补全 `docs/api.http` 缺失用例。

---

## 审查记录 #4：多维度深度安全、前端无障碍与 CI 最终加固（2026-12-07）

- **评审方式**：开启多组全新独立只读会话，分别从 **后端安全与数据库事务**、**前端架构/无障碍/响应式** 与 **全项目综合验收** 三个维度并行深度审计，并结合本地实机回归捕获隐蔽运行期边界问题。
- **落地修正摘要**：
  1. **后端纵深安全与数据库事务**：
     - 登录增加 cost-10 `DUMMY_PASSWORD_HASH` 恒定时间校验防邮箱枚举，新增有界容量 `MemoryRateLimiter`（`429` + `Retry-After`）保护登录/注册；注册先检组存在性与重复邮箱再执行 `bcrypt.hash` 防 CPU DoS；生产模式严格拒绝占位符 `JWT_SECRET`，并将密钥配置异常移出 `try` 块避免静默降级为 `401`。
     - `api-response.ts` 增加 `256KB` JSON 限体（`413`）、严格媒体类型校验、Int32 边界防 Prisma 500、严格 ISO-8601/布尔查询参数校验与 `Cache-Control: no-store`；`next.config.ts` 注入全局 HTTP 安全头并关闭 `X-Powered-By`；`health` 探针数据库异常返 `503`；公开文档接口对过期/损坏 Cookie 安全降级为访客视图而不影响显式 Bearer `401`。
     - `team`/`task`/`doc` 核心写操作与分页统计全面纳入 `prisma.$transaction`，返回真实 `meta.total` 与 `meta.hasMore`；新增 Prisma 迁移 `add_rbac_indexes` 补齐 `Task(creatorId, assigneeId)` 与 `KnowledgeDoc(authorId, [isPublic, updatedAt])` 索引；`seed.ts` 增加生产环境防误播保护；`makeExcerpt` 重写为前置截断线性时间算法根除 ReDoS。
  2. **前端模块化、无障碍与实机边界缺陷修复**：
     - 将 803 行 `TaskBoard.tsx` 拆分为 `src/components/tasks/` 下的 `TaskStatsBar`、`TaskFilterBar`、`TaskCreateForm`、`TaskCard`、`TaskEditModal`、`task-utils`，新增通用无障碍 `ConfirmDialog`（替换全站全部 `window.confirm`）与 `ToastBanner`。
     - 修复 `TaskEditModal` 错误提示被遮罩遮挡问题（内联弹窗错误条 + `Escape`/遮罩关闭 + 焦点捕获）；修复 `DocEditor` 切换竞态锁死与未保存草稿丢失风险；修复 `WorkspaceClient` Tab 状态与 URL `?tab=` 同步及 SSR 表单软导航重置；补齐全局 `:focus-visible`、Skip Link、动态 `generateMetadata` 与 `src/app/error.tsx`。
  3. **实机回归与 ESLint 9 新捕获的三处隐蔽缺陷**：
     - **缺陷 C（`%5C` 反斜杠编码绕过与 HAST `node` 属性泄露）**：端到端测试发现 `react-markdown` 在调用 `urlTransform` 前已将 `/\evil.com` 编码为 `/%5Cevil.com`，且 `...props` 透传导致 DOM 渲染出 `node="[object Object]"`。修复：`sanitizeRelativePath` 先解码校验 `//` 与控制字符/反斜杠，`MarkdownView` 显式剥离 `node`。
     - **缺陷 D（Next.js 16 路由级 `loading.tsx` 流式渲染吞掉 `404` / `307` 状态码）**：实机 E2E 发现 `/docs/loading.tsx` 与 `/workspace/loading.tsx` 会提前流式输出 HTTP `200`，导致缺失文档不再返回 `404`、未登录访问 `/workspace` 不再返回 `307`。修复：仅保留 `/teams/loading.tsx`，工作台骨架屏改由组件内部 `<Suspense>` 承载，并将真实 HTTP `307`/`404` 校验写入 E2E 套件。
     - **缺陷 E（React 19 严格 Hooks 规范）**：接入 `eslint` + `eslint-config-next` 后发现 `try/catch` 内构造 JSX、Effect 内同步 `setState` 及渲染期调用 `Date.now()` 等 25 项静态问题，已逐条按 React 19 最佳实践彻底重构至 `eslint .` 0 错 0 警。
  4. **CI 与测试体系升级**：新增 `.github/workflows/ci.yml`；单元测试扩充至 11 项（覆盖 Int32 溢出、UTF-8 72 字节限制、ReDoS、`/%5C` 拦截与限流器）；E2E 回归升级为 20 组动态 ID 自清理套件；重采 4 张统一 `1440×900` 无焦点框实机截图。

---

## 审查记录 #5：二次独立对抗盲审（后端纵深安全 + 前端无障碍 + 总评）精准闭环（2026-12-07）

- **评审方式**：合并上述加固并推送 GitHub（且首次 GitHub Actions CI 绿灯通过）后，再次开启三组全新独立只读会话开展第 2 轮严苛盲审，深挖出若干极隐蔽的协议层与状态机细节并逐条闭环：
  1. **双层独立抗驱逐限流（`src/lib/rate-limit.ts`、`login/route.ts`、`register/route.ts`）**：修复原单实例 `(ip, email)` 限流可被换邮箱绕过及垃圾请求 FIFO 驱逐封禁桶的缺陷；改为登录/注册各自独立实例，先在解析请求体前执行纯 IP 限流、再校验账号级限流，淘汰时先清过期桶再仅淘汰未封禁桶，并对环境变量非法值（`NaN`）强制安全回退。
  2. **点段归一化开放重定向与协议规范化（`src/lib/markdown-url.ts`）**：修复 `/.//evil.com`、`/..//evil.com` 经 WHATWG `new URL()` 折叠出 `//evil.com` 的绕过，增加归一化后置 `//` 校验与二次解析断言，且 `safeUrlTransform` 返回小写协议 `parsed.href`。
  3. **流式 256KB 限体与 `TRUST_PROXY=false` 深度隔离（`src/lib/security-core.ts`、`api-response.ts`、`auth.ts`）**：将无 `Content-Length` 的分块请求由 `req.text()` 升级为 `ReadableStream` 逐块计字节超限即 `cancel()` 返 `413`；排查 Next.js 16 源码确认 `req.url` 会无条件受 `X-Forwarded-Proto` 影响，改为直连模式不信 `req.url.protocol` 且非本机 `APP_ORIGIN` 独占 CSRF 白名单；强化生产 `JWT_SECRET` 字符熵与弱词检测；抽离无 `server-only` 依赖的 `security-core.ts` 纳入单元测试。
  4. **模态框焦点稳定、删除内联报错与 WCAG 2.1 AA 合规（`useModalDialog.ts`、`ConfirmDialog.tsx`、`ToastBanner.tsx`、`TaskBoard.tsx`、`MarkdownView.tsx`）**：抽离共享 `useModalDialog` Hook 通过 ref 解耦回调与加载态，彻底消除 `ToastBanner` 消失或提交时弹窗焦点回跳及加载期焦点逃逸；为 `ConfirmDialog` 增加内联 `role="alert"` 错误展示（解决删除报错被遮罩遮挡）并将警告按钮调深至 `bg-amber-700`（对比度 `5.02:1` 达 AA 标准）；`TaskBoard` 改用派生同步状态根除 300ms 防抖内点重置导致“同步中”永久卡死，并透传 `nowMs` 消除 `TaskCard` 渲染期 `Date.now()`；`MarkdownView` 改为自适应标题降级（`shiftHeadings="auto"`），消除正文从 `##` 起步时详情页 `h1 -> h3` 跳级。
  5. **性能、移动体验与 CI 健壮性**：`/docs/[slug]` 引入 `React.cache()` 消除 `generateMetadata` 与页面主体双重查库；`prisma.ts` 生产模式强制全局单例与 `WeakMap` 绑定 `busy_timeout`；`/docs` 与 `/teams` SSR 对 `q`/`tag` 长度对齐 API 上限；`WorkspaceClient` 增加跨 Tab 离开未保存文档提示与窄屏防折行优化；`package.json` 对齐 `Node >= 22.9.0`，`ci.yml` 补齐最小 `permissions`、隔离 `ALLOW_PROD_SEED` 及启动超时日志输出；自动化测试扩充至 14 项单元测试与 22 组实机 E2E 回归。

## 2026-12-27 · 生产构建与跨仓库复验

本轮用 Codex 辅助重现保存回包顺序、自动标识边界、组准入、空库启动及测试清理问题。邀请绑定组和邮箱，每组仅一份，补发即替换。旧链接由第三条迁移兼容。列表使用带唯一主键的排序键游标，任务支持按 ID 查询和按版本删除。

本机 Windows 与 GitHub Actions 双平台（`ubuntu-latest` + `windows-latest`）CI 均已复核干净安装、生产构建、16 项单测、27 组 HTTP 检查和浏览器回归。另用 Chromium 在 6 个页面状态运行 axe WCAG 2.1 A/AA 规则集并采集截图（自动化扫描覆盖主要交互状态，不替代人工完整无障碍认证）。此前条目保留当时的设计与验证口径。
