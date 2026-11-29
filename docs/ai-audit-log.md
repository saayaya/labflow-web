# 多 Agent 交叉审阅与人工改错留痕（AI Audit Log）

> 对应《Internet应用开发》讲义 1.5.4 节要求：对大规模 AI 辅助产出实行多 Agent 交叉审核并保留审核过程记录，配合根目录 `AI_USAGE.md` 如实声明。

---

## 审查记录 #1：编码前架构、安全与落地对抗评审（2026-11-29）

- **主设计者**：主 Agent（基于课程讲义 1.4/1.5/2.2/3.5~3.7 拟定 v1.0 详细设计初稿）
- **交叉评审者**：独立对抗式红队子代理 `adversarial_design_reviewer`（禁用写工具，只读审查设计初稿与课程原始规范）
- **核心发现与落地修正（全部在写代码前闭环）**：

| 级别 | 发现的问题 | 修复决策（落入 v2.0 架构） |
| :--- | :--- | :--- |
| P0 | RBAC 越权与逻辑矛盾：`GET /api/v1/tasks` 公开/登录混用且无“公开小组”字段；`POST` 未校验跨组 `teamId`；`GET /api/v1/docs` 漏掉跨组私有文档过滤 | `Task` 严格强制登录；`MEMBER` 写操作后端强制绑定本组 `teamId`；`DELETE /tasks/[id]` 仅限创建者或 `ADMIN`；`GET /docs` 严格按角色与 `isPublic` 过滤且仅返 200 字 `excerpt` |
| P0 | `onDelete: Cascade` 与删除课题组 `409` 防误删自相矛盾；`ADMIN`“管理员/组长”语义模糊 | 核心资产外键全改为 `onDelete: Restrict`；移除 `?force=true`；`ADMIN` 明确定义为全局系统管理员 |
| P0 | 双通道 JWT 漏洞：24h 脏权限、Bearer 失败静默回退 Cookie、CSRF 校验可被无 Referer 绕过、明文返 `token` 削弱 `HttpOnly` | JWT 瘦身仅存 `sub` 并实时回表 SQLite；遇 `Authorization` 头绝不回退 Cookie；Cookie 通道写操作强制 `Origin`/`Referer` 精确等值校验；默认仅种 `HttpOnly` Cookie，显式 `includeToken: true` 才返明文 `token` |
| P0 | Next.js 16 假 SSR 与 SSG 毒化：不写 `force-dynamic` 会在 `next build` 冻结 `/teams`；根 `layout.tsx` 调 `cookies()` 会摧毁首页 `/` 的 SSG | `/teams`、`/docs`、`/docs/[slug]`、`/workspace` 显式导出 `dynamic = "force-dynamic"`；根 `layout.tsx` 纯静态，登录态隔离在 `AuthNavStatus.tsx` 微型客户端岛 |
| P0 | Next.js 16 + Prisma 6 + SQLite Windows 落地坑：同步 `params` 报错、纯中文 `slug` 变空串、SQLite 不支持 `mode: "insensitive"`、`seed` 运行器冲突 | 强制全异步 `await params/searchParams/cookies()`；纯 ASCII 不可变 `slug`；邮箱统一 `.trim().toLowerCase()`；标签包裹 `,tag,` 精确检索；使用 `tsx` 跑幂等 `upsert` Seed |
| P0 | 缺 `GET /api/v1/users` 导致前端与作业 2 无法获取组员指派任务；缺 `dueBefore`/`updatedAfter` 参数 | 补齐脱敏 `GET /api/v1/users`；冻结文档 `slug` 不可变并补齐增量/截止期查询参数 |
| P1 | Windows `output: "standalone"` 易爆 `EPERM symlink`；Markdown 缺协议白名单与长度上限；缺 `P2003` 与 `NaN` ID 校验；缺少 `server-only` 与 SQLite WAL；演示账号密码硬编码暴露 | 移除 `standalone`；`MarkdownView` 加 `urlTransform` 白名单并限 50k 字；补全 `parsePositiveIntId` 与 `P2003` 映射；服务端模块加 `server-only` 与 SQLite WAL；演示提示受 `NEXT_PUBLIC_DEMO_MODE` 隔离 |
| P2 | 过度设计：分栏滚动同步编辑器、过重 Service 样板、7 个碎片分支 | 简化为编辑/预览双 Tab、极薄函数式 `services/`、收束为 5 个高内聚开发阶段 |

---

## 审查记录 #2：生产构建实机 E2E 回归抓出的 2 处真实鉴权边界缺陷修复（2026-11-29）

- **缺陷 A（Cookie `Secure` 标志误杀本地 `next start`）**：`next start` 运行时 `NODE_ENV === "production"`，原代码写死 `secure: NODE_ENV === "production"`，导致本地非 HTTPS 的 `http://localhost:3000` / `127.0.0.1` 验收环境下客户端拒发 Cookie。
  - **修复**：改为 `shouldUseSecureCookie(req)`，依据实际 HTTPS 协议（`APP_ORIGIN` / `x-forwarded-proto` / `req.url`）动态启用 `Secure`。
- **缺陷 B（CSRF 校验漏掉真实 `Host` 头导致 `127.0.0.1` 同源误拦）**：Next.js 生产模式内部 `req.url` 与实际监听地址 `127.0.0.1` 存在主机名差异，导致同源 Cookie 写操作被误判 403。
  - **修复**：按 OWASP 标准将 `${proto}://${x-forwarded-host || host}` 精确 Origin 纳入白名单，保留对缺失 `Origin` 与伪造前缀域名的严格 `403` 拦截，15 项实机回归测试全绿通过。

---

## 审查记录 #3：Round 1 全库严苛对抗代码审计与加固闭环（2026-11-29）

- **审查者**：独立只读评分评审子代理 `adversarial_course_grader`（按课程百分制严格盲审全库代码、实机截图、文档与 Git 历史）
- **Round 1 得分**：**83 / 100（未达 ≥ 90 且 0 P0 过关线）**，共检出 **1 项 P0 + 7 项 P1 + 3 组 P2**。
- **逐条修复落地**：
  1. **[P0-1 安全加固]** `src/lib/auth.ts` 与 `src/app/api/v1/auth/logout/route.ts`：默认直连模式禁止信任客户端伪造的 `X-Forwarded-Host`/`X-Forwarded-Proto`（仅 `TRUST_PROXY=true` 时启用）；请求协议与 `APP_ORIGIN` 解耦；`/api/v1/auth/logout` 改为无条件执行同源 CSRF 校验，堵死伪造 `Authorization` 绕过口。
  2. **[P1-1~3 交互闭环与健壮性]** `TaskBoard.tsx` 补齐任务编辑弹窗、管理员分组/优先级筛选、300ms 防抖搜索 + `AbortController`、单卡防连点锁与 `try/catch`；`DocEditor.tsx` 补齐非作者只读模式与竞态保护；`AuthNavStatus.tsx` 修复失败假登出；`TeamManager.tsx` / `WorkspaceClient.tsx` 补齐 `try/catch` 与横向滚动包装。
  3. **[P1-4 安全与语义]** 抽出 `src/lib/markdown-url.ts` 拦截 `//evil.com` 协议相对外链；`MarkdownView.tsx` 将文内标题降一级，保障详情页全页唯一 `<h1>`。
  4. **[P1-5 后端边界 Bug]** `validators.ts` 改用 `strictPositiveIntSchema` 拒绝布尔强转、`crypto.randomBytes` 生成恒定 6 位安全 slug；`doc.service.ts` 补齐 `P2002` 重试；`task.service.ts` 修复 SQLite `dueDate NULLS LAST` 排序；`users/route.ts` 统一跨组 `403`；`prisma.ts` 加单飞 WAL 锁。
  5. **[P1-6~7 测试入仓与文档诚实度]** 新增 `scripts/unit.test.ts`（`npm test`）与 `scripts/verify-e2e.mjs`（20 项实机回归 `npm run test:e2e`）；补齐 `docs/api.http` 缺失用例；修正 `README.md` 虚标“拖拽”并补充目录树与 Windows 复现指引；在 `AI_USAGE.md` 如实注明 AI 生成初稿与多轮审计细节。
  6. **[P2 体验打磨]** 新增 `NavLinks.tsx` 导航激活态（保卫 `/` 纯 SSG）、中文 `not-found.tsx`、`/docs` 组合筛选与全量标签栏、简化演示用户名与中文看板流转按钮。
