/**
 * LabFlow Web 自动化端到端安全与功能回归验证脚本（Node 22 原生 fetch，零额外依赖）
 * 使用方式：先启动服务（npm run dev 或 npm run start），再执行 npm run test:e2e
 * 可通过环境变量 E2E_BASE_URL 指定目标地址（默认 http://127.0.0.1:3000）
 */
import assert from "node:assert/strict";
import { PrismaClient } from "@prisma/client";

const BASE = (process.env.E2E_BASE_URL || "http://127.0.0.1:3000").replace(/\/$/, "");
const prisma = new PrismaClient();
const TEMP_EMAIL = "e2e-temp-user@shu.edu.cn";

async function api(method, path, { body, headers = {}, cookie } = {}) {
  const hdrs = { ...headers };
  let payload;
  if (body !== undefined) {
    payload = JSON.stringify(body);
    hdrs["Content-Type"] = "application/json";
  }
  if (cookie) {
    hdrs["Cookie"] = cookie;
  }
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: hdrs,
    body: payload,
    redirect: "manual",
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    // HTML or non-JSON response
  }
  return { status: res.status, headers: res.headers, text, json };
}

function extractLabflowCookie(headers) {
  const raw = headers.getSetCookie ? headers.getSetCookie() : [headers.get("set-cookie") || ""];
  for (const item of raw) {
    const m = /labflow_token=([^;]+)/.exec(item);
    if (m) return `labflow_token=${m[1]}`;
  }
  return null;
}

async function run() {
  console.log(`Running LabFlow Web E2E security & functional suite against ${BASE}...\n`);

  try {
    // 01. Health probe
    let r = await api("GET", "/api/v1/health");
    assert.equal(r.status, 200);
    assert.equal(r.json?.ok, true);
    assert.equal(r.json?.data?.db, "connected");
    console.log("[PASS 01] GET /api/v1/health connected:", r.json.data.counts);

    // 02. SSR /teams raw HTML contains seeded DB content
    r = await api("GET", "/teams");
    assert.equal(r.status, 200);
    assert.ok(r.text.includes("COMM-01") && r.text.includes("AI-02"));
    console.log("[PASS 02] SSR /teams raw HTML contains COMM-01 & AI-02");

    // 03. SSR /docs hides private doc from unauthenticated guests
    r = await api("GET", "/docs");
    assert.equal(r.status, 200);
    assert.ok(r.text.includes("Next.js 16") && !r.text.includes("组内私有"));
    console.log("[PASS 03] SSR /docs hides private docs from guests");

    // 04. Unauthenticated /api/v1/tasks -> 401
    r = await api("GET", "/api/v1/tasks");
    assert.equal(r.status, 401);
    assert.equal(r.json?.error?.code, "UNAUTHORIZED");
    console.log("[PASS 04] GET /api/v1/tasks unauthenticated blocked with 401");

    // 05. Unauthenticated private doc API -> 401
    r = await api("GET", "/api/v1/docs/comm-01-internal-meeting-memo");
    assert.equal(r.status, 401);
    console.log("[PASS 05] Private doc API blocked with 401 for guests");

    // 06. Browser login (case-insensitive email, default includeToken=false)
    r = await api("POST", "/api/v1/auth/login", {
      body: { email: "STUDENT@shu.edu.cn", password: "Student123!" },
    });
    assert.equal(r.status, 200);
    assert.equal("token" in r.json.data, false, "Browser login must not expose raw JWT");
    const studentCookie = extractLabflowCookie(r.headers);
    assert.ok(studentCookie, "Expected labflow_token HttpOnly cookie");
    r = await api("GET", "/api/v1/auth/me", { cookie: studentCookie });
    assert.equal(r.status, 200);
    assert.equal(r.json.data.email, "student@shu.edu.cn");
    console.log("[PASS 06] Browser login sets HttpOnly cookie, hides raw token & /auth/me succeeds");

    // 07. Invalid Bearer with valid Cookie -> MUST 401 (no silent fallback)
    r = await api("GET", "/api/v1/auth/me", {
      cookie: studentCookie,
      headers: { Authorization: "Bearer invalid.jwt.token" },
    });
    assert.equal(r.status, 401);
    console.log("[PASS 07] Invalid Bearer with valid Cookie returns 401 (zero silent fallback)");

    // 08. Hardened CSRF checks (missing Origin, evil prefix, X-Forwarded-Host spoof, logout fake Auth)
    r = await api("POST", "/api/v1/tasks", {
      body: { title: "CSRF missing origin" },
      cookie: studentCookie,
    });
    assert.equal(r.status, 403);
    r = await api("POST", "/api/v1/tasks", {
      body: { title: "CSRF prefix spoof" },
      cookie: studentCookie,
      headers: { Origin: `${BASE}.evil.com` },
    });
    assert.equal(r.status, 403);
    r = await api("POST", "/api/v1/tasks", {
      body: { title: "CSRF X-Forwarded-Host spoof" },
      cookie: studentCookie,
      headers: { "X-Forwarded-Host": "evil.com", Origin: "http://evil.com" },
    });
    assert.equal(r.status, 403, "X-Forwarded-Host spoof must be blocked in direct mode");
    r = await api("POST", "/api/v1/auth/logout", {
      cookie: studentCookie,
      headers: { Authorization: "x" },
    });
    assert.equal(r.status, 403, "Logout with fake Authorization and no Origin must be blocked");
    console.log("[PASS 08] Hardened CSRF blocks missing Origin, prefix spoof, X-Forwarded-Host spoof & logout bypass");

    // 09. Explicit includeToken=true Bearer logins (student, admin, agent)
    const loginToken = async (email, password) => {
      const res = await api("POST", "/api/v1/auth/login", {
        body: { email, password, includeToken: true },
      });
      assert.equal(res.status, 200);
      assert.ok(res.json.data.token);
      return res.json.data.token;
    };
    const studentToken = await loginToken("student@shu.edu.cn", "Student123!");
    const adminToken = await loginToken("admin@shu.edu.cn", "Admin123!");
    const agentToken = await loginToken("agent@shu.edu.cn", "Agent123!");
    console.log("[PASS 09] Explicit includeToken=true returns Bearer JWT for student, admin & agent");

    // 10. Register Mass Assignment defense (malicious role: ADMIN forced to MEMBER)
    await prisma.user.deleteMany({ where: { email: TEMP_EMAIL } });
    r = await api("POST", "/api/v1/auth/register", {
      body: {
        email: TEMP_EMAIL,
        name: "临时测试成员",
        password: "TempUser123!",
        teamId: 1,
        role: "ADMIN",
      },
    });
    assert.equal(r.status, 201);
    assert.equal(r.json.data.user.role, "MEMBER", "Register must force role=MEMBER");
    console.log("[PASS 10] POST /api/v1/auth/register blocks Mass Assignment (role forced to MEMBER)");

    // 11. Boolean coercion defense (assigneeId: true -> 400)
    r = await api("POST", "/api/v1/tasks", {
      body: { title: "布尔强转测试", assigneeId: true },
      headers: { Authorization: `Bearer ${studentToken}` },
    });
    assert.equal(r.status, 400);
    assert.equal(r.json?.error?.code, "VALIDATION_ERROR");
    console.log("[PASS 11] Boolean coercion on assigneeId=true blocked with 400 VALIDATION_ERROR");

    // 12. Cross-team IDOR defense (/tasks and /users consistent 403)
    r = await api("POST", "/api/v1/tasks", {
      body: { title: "IDOR 跨组写测试", teamId: 2 },
      headers: { Authorization: `Bearer ${studentToken}` },
    });
    assert.equal(r.status, 403);
    r = await api("GET", "/api/v1/users?teamId=2", {
      headers: { Authorization: `Bearer ${studentToken}` },
    });
    assert.equal(r.status, 403);
    console.log("[PASS 12] Cross-team POST /tasks and GET /users?teamId=2 consistently return 403");

    // 13. Non-numeric path ID -> 400 VALIDATION_ERROR (never 500)
    r = await api("DELETE", "/api/v1/tasks/abc", {
      headers: { Authorization: `Bearer ${studentToken}` },
    });
    assert.equal(r.status, 400);
    assert.equal(r.json?.error?.code, "VALIDATION_ERROR");
    console.log("[PASS 13] Non-numeric task ID returns 400 VALIDATION_ERROR");

    // 14. SQLite NULLS LAST ordering: dated tasks appear before undated tasks
    r = await api("GET", "/api/v1/tasks", {
      headers: { Authorization: `Bearer ${studentToken}` },
    });
    assert.equal(r.status, 200);
    const taskList = r.json.data;
    const firstNullIdx = taskList.findIndex((t) => t.dueDate === null);
    if (firstNullIdx !== -1) {
      assert.ok(
        taskList.slice(firstNullIdx).every((t) => t.dueDate === null),
        "Null dueDate tasks must appear after all dated tasks"
      );
    }
    console.log("[PASS 14] SQLite dueDate NULLS LAST ordering verified");

    // 15. Task Create -> Edit PATCH -> Non-creator Delete 403 -> Creator Delete audit receipt
    r = await api("POST", "/api/v1/tasks", {
      body: { title: "E2E 临时任务", priority: "LOW" },
      headers: { Authorization: `Bearer ${studentToken}` },
    });
    assert.equal(r.status, 201);
    const tempTaskId = r.json.data.id;
    r = await api("PATCH", `/api/v1/tasks/${tempTaskId}`, {
      body: { title: "E2E 已编辑任务", priority: "HIGH", status: "IN_PROGRESS" },
      headers: { Authorization: `Bearer ${studentToken}` },
    });
    assert.equal(r.status, 200);
    assert.equal(r.json.data.title, "E2E 已编辑任务");
    assert.equal(r.json.data.priority, "HIGH");
    // 找一条 admin 创建并指派给 student 的任务，验证被指派人无权删除
    const adminCreated = taskList.find((t) => t.creatorId === 1 && t.assigneeId === 2);
    if (adminCreated) {
      const delForbidden = await api("DELETE", `/api/v1/tasks/${adminCreated.id}`, {
        headers: { Authorization: `Bearer ${studentToken}` },
      });
      assert.equal(delForbidden.status, 403, "Assignee must not be allowed to delete creator's task");
    }
    r = await api("DELETE", `/api/v1/tasks/${tempTaskId}`, {
      headers: { Authorization: `Bearer ${studentToken}` },
    });
    assert.equal(r.status, 200);
    assert.equal(r.json.data.deleted, true);
    console.log("[PASS 15] Task full CRUD, assignee delete block (403) & DELETE receipt verified");

    // 16. Team Restrict 409 on non-empty + Empty Team POST -> PUT -> DELETE
    r = await api("DELETE", "/api/v1/teams/1", {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(r.status, 409);
    r = await api("POST", "/api/v1/teams", {
      body: { code: "E2E-99", name: "临时测试组", location: "线上", description: "测试" },
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(r.status, 201);
    const tempTeamId = r.json.data.id;
    r = await api("PUT", `/api/v1/teams/${tempTeamId}`, {
      body: { code: "E2E-99", name: "临时测试组（已更新）", location: "东区", description: "已更新" },
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(r.status, 200);
    assert.equal(r.json.data.name, "临时测试组（已更新）");
    r = await api("DELETE", `/api/v1/teams/${tempTeamId}`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(r.status, 200);
    assert.equal(r.json.data.deleted, true);
    console.log("[PASS 16] Team Restrict 409 & empty team POST->PUT->DELETE verified");

    // 17. Private doc isolation: COMM-01 student allowed (200), AI-02 agent forbidden (403)
    r = await api("GET", "/api/v1/docs/comm-01-internal-meeting-memo", {
      headers: { Authorization: `Bearer ${studentToken}` },
    });
    assert.equal(r.status, 200);
    r = await api("GET", "/api/v1/docs/comm-01-internal-meeting-memo", {
      headers: { Authorization: `Bearer ${agentToken}` },
    });
    assert.equal(r.status, 403);
    console.log("[PASS 17] Private doc accessible to same-team member (200) and blocked for other team (403)");

    // 18. Doc ASCII slug + immutable PATCH + XSS & //evil.com defense + single <h1> + DELETE receipt
    r = await api("POST", "/api/v1/docs", {
      body: {
        title: "中文安全测试笔记",
        tags: ["安全", "AI"],
        isPublic: true,
        contentMd:
          "# 文内一级标题\n\n<script>alert('xss')</script>\n\n[坏协议](javascript:alert(1))\n\n[协议相对外链](//evil.com/phish)\n\n[合法外链](https://nextjs.org)",
      },
      headers: { Authorization: `Bearer ${studentToken}` },
    });
    assert.equal(r.status, 201);
    const tempSlug = r.json.data.slug;
    assert.match(tempSlug, /^doc-[0-9a-f]{6}$/);

    r = await api("PATCH", `/api/v1/docs/${tempSlug}`, {
      body: { title: "中文安全测试笔记（已修订）" },
      headers: { Authorization: `Bearer ${studentToken}` },
    });
    assert.equal(r.status, 200);
    assert.equal(r.json.data.slug, tempSlug, "Slug must remain immutable on PATCH");

    r = await api("GET", `/docs/${tempSlug}`);
    assert.equal(r.status, 200);
    assert.ok(!r.text.includes("<script>alert('xss')</script>"), "Raw script must be escaped");
    assert.ok(!r.text.includes("javascript:alert"), "javascript: protocol must be stripped");
    assert.ok(!r.text.includes("//evil.com/phish"), "Protocol-relative //evil.com must be stripped");
    assert.ok(r.text.includes("https://nextjs.org"), "Valid https link must be preserved");
    const h1Matches = r.text.match(/<h1[\s>]/g) || [];
    assert.equal(h1Matches.length, 1, `Expected single <h1> on doc detail page, got ${h1Matches.length}`);

    r = await api("DELETE", `/api/v1/docs/${tempSlug}`, {
      headers: { Authorization: `Bearer ${studentToken}` },
    });
    assert.equal(r.status, 200);
    assert.equal(r.json.data.deleted, true);
    console.log(`[PASS 18] Doc ASCII slug (${tempSlug}), PATCH immutability, XSS/protocol-relative defense & single <h1> verified`);

    // 19. Same-origin Cookie CRUD + Logout session clear
    r = await api("POST", "/api/v1/tasks", {
      body: { title: "同源 Cookie 建任务" },
      cookie: studentCookie,
      headers: { Origin: BASE },
    });
    assert.equal(r.status, 201);
    const cookieTaskId = r.json.data.id;
    r = await api("DELETE", `/api/v1/tasks/${cookieTaskId}`, {
      cookie: studentCookie,
      headers: { Origin: BASE },
    });
    assert.equal(r.status, 200);
    r = await api("POST", "/api/v1/auth/logout", {
      cookie: studentCookie,
      headers: { Origin: BASE },
    });
    assert.equal(r.status, 200);
    console.log("[PASS 19] Same-origin Cookie CRUD & Logout verified");

    // 20. Custom Chinese 404 page
    r = await api("GET", "/docs/non-existent-doc-000000");
    assert.equal(r.status, 404);
    assert.ok(r.text.includes("未找到请求的页面或文档"));
    console.log("[PASS 20] Custom Chinese 404 page verified");

    console.log("\nALL 20 E2E SECURITY & FUNCTIONAL CHECKS PASSED!");
  } finally {
    await prisma.user.deleteMany({ where: { email: TEMP_EMAIL } }).catch(() => {});
    await prisma.$disconnect();
  }
}

run().catch((err) => {
  console.error("\nE2E FAILED:", err);
  process.exit(1);
});
