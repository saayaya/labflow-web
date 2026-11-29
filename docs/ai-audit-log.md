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
