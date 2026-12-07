import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

function wrapTags(rawTags: string[]): string {
  const cleaned = Array.from(
    new Set(
      rawTags
        .map((t) => t.trim())
        .filter((t) => t.length > 0)
    )
  );
  return cleaned.length > 0 ? `,${cleaned.join(",")},` : "";
}

async function upsertTaskByTitleAndTeam(input: {
  title: string;
  description: string;
  status: "TODO" | "IN_PROGRESS" | "DONE";
  priority: "LOW" | "MEDIUM" | "HIGH";
  dueDate: Date | null;
  teamId: number;
  creatorId: number;
  assigneeId: number | null;
}) {
  const existing = await prisma.task.findFirst({
    where: { title: input.title, teamId: input.teamId },
  });
  if (existing) {
    return prisma.task.update({
      where: { id: existing.id },
      data: {
        description: input.description,
        status: input.status,
        priority: input.priority,
        dueDate: input.dueDate,
        assigneeId: input.assigneeId,
      },
    });
  }
  return prisma.task.create({ data: input });
}

async function main() {
  if (process.env.NODE_ENV === "production" && process.env.ALLOW_PROD_SEED !== "true") {
    throw new Error(
      "Refusing to seed demo credentials in production. Set ALLOW_PROD_SEED=true only if intentional."
    );
  }
  console.log("Seeding LabFlow database (idempotent)...");

  // 1. 课题组（承接讲义 3.7 dept 业务骨架）
  const commTeam = await prisma.team.upsert({
    where: { code: "COMM-01" },
    update: {
      name: "无线通信与智能网络组",
      location: "东区翔英楼 207",
      description: "聚焦现代通信协议、Web 全栈系统工程与网络应用开发课程实践。",
    },
    create: {
      code: "COMM-01",
      name: "无线通信与智能网络组",
      location: "东区翔英楼 207",
      description: "聚焦现代通信协议、Web 全栈系统工程与网络应用开发课程实践。",
    },
  });

  const aiTeam = await prisma.team.upsert({
    where: { code: "AI-02" },
    update: {
      name: "AI Agent 与全栈实验组",
      location: "东区实验楼 304",
      description: "研究 MCP 工具协议、Skills 渐进式披露、上下文工程与 Harness 安全护栏。",
    },
    create: {
      code: "AI-02",
      name: "AI Agent 与全栈实验组",
      location: "东区实验楼 304",
      description: "研究 MCP 工具协议、Skills 渐进式披露、上下文工程与 Harness 安全护栏。",
    },
  });

  // 2. 演示账号（全部加盐 bcrypt 哈希，邮箱强制小写；名称简洁不与 Role 徽标重复）
  const adminHash = await bcrypt.hash("Admin123!", 10);
  const studentHash = await bcrypt.hash("Student123!", 10);
  const agentHash = await bcrypt.hash("Agent123!", 10);

  const adminUser = await prisma.user.upsert({
    where: { email: "admin@shu.edu.cn" },
    update: { name: "林导师", role: "ADMIN", teamId: commTeam.id },
    create: {
      email: "admin@shu.edu.cn",
      name: "林导师",
      passwordHash: adminHash,
      role: "ADMIN",
      teamId: commTeam.id,
    },
  });

  const studentUser = await prisma.user.upsert({
    where: { email: "student@shu.edu.cn" },
    update: { name: "张同学", role: "MEMBER", teamId: commTeam.id },
    create: {
      email: "student@shu.edu.cn",
      name: "张同学",
      passwordHash: studentHash,
      role: "MEMBER",
      teamId: commTeam.id,
    },
  });

  const agentUser = await prisma.user.upsert({
    where: { email: "agent@shu.edu.cn" },
    update: { name: "LabFlow Agent", role: "MEMBER", teamId: aiTeam.id },
    create: {
      email: "agent@shu.edu.cn",
      name: "LabFlow Agent",
      passwordHash: agentHash,
      role: "MEMBER",
      teamId: aiTeam.id,
    },
  });

  // 3. 样例任务（覆盖 TODO / IN_PROGRESS / DONE + 已逾期 + 48 小时内到期 + 无截止期）
  const now = Date.now();
  const dayMs = 24 * 60 * 60 * 1000;

  // 清理旧版样例标题（如存在），保证重跑 seed 数据整洁
  await prisma.task.deleteMany({
    where: { title: "整理 Prisma Restrict 防误删与 JWT 实时回表答辩要点" },
  });

  await upsertTaskByTitleAndTeam({
    title: "完成 Next.js 16 渲染策略对比实验",
    description: "验证首页 SSG、/teams 实时 SSR 与 /workspace CSR 交互岛的源码及构建路由表差异。",
    status: "DONE",
    priority: "HIGH",
    dueDate: new Date(now - 3 * dayMs),
    teamId: commTeam.id,
    creatorId: adminUser.id,
    assigneeId: studentUser.id,
  });

  await upsertTaskByTitleAndTeam({
    title: "提交实验三 HTTP 抓包与 RESTful 契约报告",
    description: "用浏览器 Network 面板与 docs/api.http 验证登录 401/403 与 RESTful 状态码。",
    status: "IN_PROGRESS",
    priority: "HIGH",
    dueDate: new Date(now - 1 * dayMs), // 已逾期
    teamId: commTeam.id,
    creatorId: adminUser.id,
    assigneeId: studentUser.id,
  });

  await upsertTaskByTitleAndTeam({
    title: "整理 Prisma Restrict 与双通道 JWT 安全设计笔记",
    description: "梳理外键防误删策略、瘦身 JWT 实时回表机制及封闭式 Origin CSRF 防线。",
    status: "TODO",
    priority: "HIGH",
    dueDate: new Date(now + 1 * dayMs), // 24h 内到期（落在 48h 窗口）
    teamId: commTeam.id,
    creatorId: studentUser.id,
    assigneeId: studentUser.id,
  });

  await upsertTaskByTitleAndTeam({
    title: "完善移动端响应式导航与空状态文案",
    description: "检查窄屏下导航栏折叠效果、横向滚动表格及任务看板空列提示。",
    status: "TODO",
    priority: "LOW",
    dueDate: null, // 验证 SQLite NULLS LAST 排序（应排在有截止期任务之后）
    teamId: commTeam.id,
    creatorId: studentUser.id,
    assigneeId: null,
  });

  await upsertTaskByTitleAndTeam({
    title: "设计作业 2 MCPServer (mcp==2.3.0) 工具列表",
    description: "对接 LabFlow Web 的 /api/v1/tasks 与 /api/v1/docs，实现读写分级与删除人工确认。",
    status: "IN_PROGRESS",
    priority: "HIGH",
    dueDate: new Date(now + 36 * 60 * 60 * 1000), // 36h 内到期
    teamId: aiTeam.id,
    creatorId: agentUser.id,
    assigneeId: agentUser.id,
  });

  await upsertTaskByTitleAndTeam({
    title: "编写 LLM Wiki 知识编译技能 (SKILL.md)",
    description: "将零散 Markdown 实验笔记编译为互链维基页面并标注引用来源 ID。",
    status: "TODO",
    priority: "MEDIUM",
    dueDate: new Date(now + 7 * dayMs),
    teamId: aiTeam.id,
    creatorId: agentUser.id,
    assigneeId: agentUser.id,
  });

  // 4. 样例 Markdown 知识文档（3 篇公开 + 1 篇组内私有）
  const docs = [
    {
      slug: "nextjs-rendering-strategies",
      title: "Next.js 16 四种渲染策略与水合（Hydration）实战笔记",
      tags: wrapTags(["Next.js", "SSR", "课程笔记"]),
      isPublic: true,
      teamId: commTeam.id,
      authorId: adminUser.id,
      contentMd: `在《Internet应用开发》第三章中，我们围绕 **新鲜度、速度、成本** 三角权衡对比了四种渲染策略：

| 页面 | 策略 | 构建标记 | 适用原因 |
| --- | --- | --- | --- |
| \`/\` | **SSG** | \`○ (Static)\` | 平台介绍低频变化，构建期一次生成 HTML |
| \`/teams\` | **SSR** | \`ƒ (Dynamic)\` | 实时直查 Prisma，右键查看源代码即见完整 HTML |
| \`/workspace\` | **CSR** | 客户端水合岛 | 高频看板交互，无需搜索引擎抓取 |

## 避坑提醒

1. 动态 SSR 页面必须显式声明 \`export const dynamic = "force-dynamic"\`，否则 \`next build\` 会在构建阶段把列表冻结为静态快照。
2. 根布局 \`layout.tsx\` 不应直接调用 \`cookies()\`，否则会连带把首页 \`/\` 降级为动态 SSR。`,
    },
    {
      slug: "prisma-sqlite-windows-pitfalls",
      title: "Prisma 6 + SQLite 在 Windows 环境下的避坑清单",
      tags: wrapTags(["Prisma", "SQLite", "踩坑记录"]),
      isPublic: true,
      teamId: commTeam.id,
      authorId: studentUser.id,
      contentMd: `开发 LabFlow Web 时，通过交叉审阅提前规避了以下典型坑点：

- **版本锁定**：锁定 \`prisma@6.19.3\`，避免预览版破坏性变更与 Windows 本地 C++ 驱动编译报错。
- **不支持 \`mode: "insensitive"\`**：SQLite 底层不支持 Prisma 的不区分大小写修饰符，因此用户邮箱入库与登录查询前统一 \`.trim().toLowerCase()\`。
- **外键保护**：使用 \`onDelete: Restrict\` 替代 \`Cascade\`，防止误删课题组导致全组知识文档与任务雪崩。
- **排序与并发**：使用 \`PRAGMA journal_mode = WAL\` 与单飞初始化锁缓解并发争用，并在查询层显式处理 \`dueDate = NULL\` 后置排序。`,
    },
    {
      slug: "jwt-csrf-security-design",
      title: "双通道 JWT 认证与封闭式 CSRF 防护设计",
      tags: wrapTags(["安全", "JWT", "HTTP"]),
      isPublic: true,
      teamId: aiTeam.id,
      authorId: agentUser.id,
      contentMd: `为了同时服务 **浏览器用户** 与后续作业 2 的 **Python MCP Agent**，后端实现了两套互不干扰的凭据通道：

1. **浏览器通道（默认）**：登录下发 \`HttpOnly; SameSite=Lax\` Cookie，前端 JS 无法读取，防 XSS 窃取；所有写操作强制校验精确同源 \`Origin/Referer\` 与 \`application/json\`，且默认不盲信客户端伪造的 \`X-Forwarded-Host\`。
2. **API / Agent 通道**：登录时显式传 \`includeToken: true\` 获取 JWT，请求头携带 \`Authorization: Bearer <token>\`。

> **关键安全原则**：只要请求带了 \`Authorization\` 头，即便校验失败也直接返回 \`401\`，**绝不静默回退读取 Cookie**；JWT Payload 只放 \`sub\`，每次请求回表查实时角色与组归属，消灭 24 小时脏权限窗口。`,
    },
    {
      slug: "comm-01-internal-meeting-memo",
      title: "【组内私有】COMM-01 第 5 周例会纪要与模块分工",
      tags: wrapTags(["组内备忘", "例会"]),
      isPublic: false,
      teamId: commTeam.id,
      authorId: studentUser.id,
      contentMd: `> 本文档 \`isPublic = false\`，仅 \`COMM-01\` 登录成员与全局管理员可见；未登录访客及其他课题组成员调用 \`GET /api/v1/docs\` 或直接访问本 URL 均应被隔离拦截。

## 本周推进事项

- 核验跨组写任务 \`403 FORBIDDEN\` 与非空课题组删除 \`409 CONFLICT\` 拦截逻辑；
- 整理 \`docs/api.http\` 契约用例并运行 \`npm run test:e2e\` 完成全链路回归。`,
    },
  ];

  for (const d of docs) {
    await prisma.knowledgeDoc.upsert({
      where: { slug: d.slug },
      update: {
        title: d.title,
        tags: d.tags,
        isPublic: d.isPublic,
        contentMd: d.contentMd,
      },
      create: d,
    });
  }

  console.log("Seed completed successfully.");
}

main()
  .catch((err) => {
    console.error("Seed failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
