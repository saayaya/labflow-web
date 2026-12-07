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
const TEMP_TEAM_CODE = "E2E-99";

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

  const createdTaskIds = [];
  const createdDocSlugs = [];
  const createdTeamIds = [];

  try {
    // 01. Health probe & HTTP security headers
    let r = await api("GET", "/api/v1/health");
    assert.equal(r.status, 200);
    assert.equal(r.json?.ok, true);
    assert.equal(r.json?.data?.db, "connected");
    assert.equal(r.headers.get("x-frame-options"), "DENY");
    assert.equal(r.headers.get("x-content-type-options"), "nosniff");
    assert.ok((r.headers.get("cache-control") || "").includes("no-store"));
    assert.equal(r.headers.get("x-powered-by"), null, "X-Powered-By header must be disabled");
    console.log("[PASS 01] GET /api/v1/health connected & security headers verified:", r.json.data.counts);

    // 02. SSR /teams raw HTML contains seeded DB content
    r = await api("GET", "/teams");
    assert.equal(r.status, 200);
    assert.ok(r.text.includes("COMM-01") && r.text.includes("AI-02"));
    console.log("[PASS 02] SSR /teams raw HTML contains COMM-01 & AI-02");

    // 03. SSR /docs hides private doc from guests & resists Int32 overflow / zero query params
    r = await api("GET", "/docs");
    assert.equal(r.status, 200);
    assert.ok(r.text.includes("Next.js 16") && !r.text.includes("组内私有"));
    const overflowSsr = await api("GET", "/docs?teamId=999999999999999999999");
    assert.equal(overflowSsr.status, 200, "Overflow teamId on SSR /docs must not crash with 500");
    const zeroSsr = await api("GET", "/docs?teamId=0");
    assert.equal(zeroSsr.status, 200, "teamId=0 on SSR /docs must gracefully fallback");
    console.log("[PASS 03] SSR /docs hides private docs & handles overflow/zero query params safely");

    // 04. Unauthenticated /api/v1/tasks -> 401
    r = await api("GET", "/api/v1/tasks");
    assert.equal(r.status, 401);
    assert.equal(r.json?.error?.code, "UNAUTHORIZED");
    console.log("[PASS 04] GET /api/v1/tasks unauthenticated blocked with 401");

    // 05. Unauthenticated private doc API -> 401
    r = await api("GET", "/api/v1/docs/comm-01-internal-meeting-memo");
    assert.equal(r.status, 401);
    console.log("[PASS 05] Private doc API blocked with 401 for guests");

    // 06. Wrong password -> 401, valid Browser login sets HttpOnly cookie & hides raw JWT
    r = await api("POST", "/api/v1/auth/login", {
      body: { email: "student@shu.edu.cn", password: "WrongPassword!" },
    });
    assert.equal(r.status, 401);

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
    console.log("[PASS 06] Wrong password 401, Browser login HttpOnly cookie & /auth/me verified");

    // 07. Invalid Bearer strict 401 + expired/corrupted Cookie degrades cleanly on public docs
    r = await api("GET", "/api/v1/auth/me", {
      cookie: studentCookie,
      headers: { Authorization: "Bearer invalid.jwt.token" },
    });
    assert.equal(r.status, 401);

    const staleCookie = "labflow_token=expired.or.corrupted.jwt";
    r = await api("GET", "/api/v1/docs", { cookie: staleCookie });
    assert.equal(r.status, 200, "Corrupted cookie must degrade to guest on public /api/v1/docs");
    assert.ok(
      r.json.data.every((d) => d.isPublic === true),
      "Degraded guest view must never expose private docs"
    );
    r = await api("GET", "/api/v1/docs/nextjs-rendering-strategies", { cookie: staleCookie });
    assert.equal(r.status, 200, "Public doc detail must still work with expired cookie");
    r = await api("GET", "/api/v1/docs/comm-01-internal-meeting-memo", { cookie: staleCookie });
    assert.equal(r.status, 401, "Private doc detail with expired cookie must return 401");
    r = await api("GET", "/api/v1/docs", {
      headers: { Authorization: "Bearer invalid.jwt.token" },
    });
    assert.equal(r.status, 401, "Explicit invalid Authorization Bearer must still fail with 401");
    console.log("[PASS 07] Dual-channel auth: invalid Bearer 401, stale Cookie degrades safely on public docs");

    // 08. Hardened CSRF checks (missing Origin, prefix spoof, null origin, X-Forwarded-Host spoof, logout fake Auth)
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
      body: { title: "CSRF null origin" },
      cookie: studentCookie,
      headers: { Origin: "null" },
    });
    assert.equal(r.status, 403);
    r = await api("POST", "/api/v1/tasks", {
      body: { title: "CSRF X-Forwarded-Host spoof" },
      cookie: studentCookie,
      headers: { "X-Forwarded-Host": "evil.com", Origin: "http://evil.com" },
    });
    assert.equal(r.status, 403, "X-Forwarded-Host spoof must be blocked in direct mode");
    r = await api("POST", "/api/v1/tasks", {
      body: { title: "CSRF X-Forwarded-Proto spoof" },
      cookie: studentCookie,
      headers: { "X-Forwarded-Proto": "https", Origin: "https://127.0.0.1:3000" },
    });
    assert.equal(r.status, 403, "X-Forwarded-Proto spoof must not widen CSRF origins when TRUST_PROXY=false");
    r = await api("POST", "/api/v1/auth/logout", {
      cookie: studentCookie,
      headers: { Authorization: "x" },
    });
    assert.equal(r.status, 403, "Logout with fake Authorization and no Origin must be blocked");
    console.log("[PASS 08] Hardened CSRF blocks missing/null/prefix Origin, X-Forwarded-Host/Proto spoof & logout bypass");

    // 09. Explicit includeToken=true Bearer logins (dynamically extract IDs & teamIds)
    const loginSession = async (email, password) => {
      const res = await api("POST", "/api/v1/auth/login", {
        body: { email, password, includeToken: true },
      });
      assert.equal(res.status, 200);
      assert.ok(res.json.data.token);
      return { token: res.json.data.token, user: res.json.data.user };
    };
    const student = await loginSession("student@shu.edu.cn", "Student123!");
    const admin = await loginSession("admin@shu.edu.cn", "Admin123!");
    const agent = await loginSession("agent@shu.edu.cn", "Agent123!");
    assert.notEqual(student.user.teamId, agent.user.teamId, "Seeded student & agent must be in different teams");
    console.log("[PASS 09] Explicit includeToken=true returns Bearer JWT & user profiles for student, admin & agent");

    // 10. Register Mass Assignment defense + duplicate email 409 CONFLICT
    await prisma.user.deleteMany({ where: { email: TEMP_EMAIL } });
    r = await api("POST", "/api/v1/auth/register", {
      body: {
        email: TEMP_EMAIL,
        name: "临时测试成员",
        password: "TempUser123!",
        teamId: student.user.teamId,
        role: "ADMIN",
      },
    });
    assert.equal(r.status, 201);
    assert.equal(r.json.data.user.role, "MEMBER", "Register must force role=MEMBER");

    r = await api("POST", "/api/v1/auth/register", {
      body: {
        email: TEMP_EMAIL,
        name: "重复邮箱用户",
        password: "TempUser123!",
        teamId: student.user.teamId,
      },
    });
    assert.equal(r.status, 409);
    assert.equal(r.json?.error?.code, "CONFLICT");
    console.log("[PASS 10] POST /api/v1/auth/register blocks Mass Assignment & rejects duplicate email (409)");

    // 11. Strict validation: boolean coercion, Int32 overflow, invalid ISO date & invalid bool query
    r = await api("POST", "/api/v1/tasks", {
      body: { title: "布尔强转测试", assigneeId: true },
      headers: { Authorization: `Bearer ${student.token}` },
    });
    assert.equal(r.status, 400);
    assert.equal(r.json?.error?.code, "VALIDATION_ERROR");

    r = await api("DELETE", "/api/v1/tasks/3000000000", {
      headers: { Authorization: `Bearer ${student.token}` },
    });
    assert.equal(r.status, 400, "Int32 overflow ID must return 400, never 500");

    r = await api("GET", "/api/v1/tasks?dueBefore=not-a-date", {
      headers: { Authorization: `Bearer ${student.token}` },
    });
    assert.equal(r.status, 400);

    r = await api("GET", "/api/v1/tasks?mine=yes", {
      headers: { Authorization: `Bearer ${student.token}` },
    });
    assert.equal(r.status, 400);
    console.log("[PASS 11] Strict validation blocks boolean coercion, Int32 overflow, bad ISO dates & bool params");

    // 12. Cross-team IDOR defense (/tasks GET/POST, cross-team assigneeId & /users consistent 403)
    r = await api("POST", "/api/v1/tasks", {
      body: { title: "IDOR 跨组写测试", teamId: agent.user.teamId },
      headers: { Authorization: `Bearer ${student.token}` },
    });
    assert.equal(r.status, 403);

    r = await api("POST", "/api/v1/tasks", {
      body: { title: "IDOR 跨组指派测试", assigneeId: agent.user.id },
      headers: { Authorization: `Bearer ${student.token}` },
    });
    assert.equal(r.status, 403, "Assigning a member from another team must be blocked with 403");

    r = await api("GET", `/api/v1/tasks?teamId=${agent.user.teamId}`, {
      headers: { Authorization: `Bearer ${student.token}` },
    });
    assert.equal(r.status, 403);

    r = await api("GET", `/api/v1/users?teamId=${agent.user.teamId}`, {
      headers: { Authorization: `Bearer ${student.token}` },
    });
    assert.equal(r.status, 403);
    console.log("[PASS 12] Cross-team IDOR on POST/GET /tasks, cross-team assignee & GET /users consistently return 403");

    // 13. Non-numeric path ID -> 400 VALIDATION_ERROR
    r = await api("DELETE", "/api/v1/tasks/abc", {
      headers: { Authorization: `Bearer ${student.token}` },
    });
    assert.equal(r.status, 400);
    assert.equal(r.json?.error?.code, "VALIDATION_ERROR");
    console.log("[PASS 13] Non-numeric task ID returns 400 VALIDATION_ERROR");

    // 14. SQLite NULLS LAST ordering & accurate pagination metadata (total / hasMore)
    r = await api("GET", "/api/v1/tasks", {
      headers: { Authorization: `Bearer ${student.token}` },
    });
    assert.equal(r.status, 200);
    assert.equal(typeof r.json.meta?.total, "number");
    assert.equal(typeof r.json.meta?.hasMore, "boolean");
    const taskList = r.json.data;
    const firstNullIdx = taskList.findIndex((t) => t.dueDate === null);
    if (firstNullIdx !== -1) {
      assert.ok(
        taskList.slice(firstNullIdx).every((t) => t.dueDate === null),
        "Null dueDate tasks must appear after all dated tasks"
      );
    }
    console.log("[PASS 14] SQLite dueDate NULLS LAST ordering & meta.total/hasMore verified");

    // 15. Task Create -> Edit PATCH -> Non-creator Delete 403 -> Creator Delete audit receipt
    r = await api("POST", "/api/v1/tasks", {
      body: { title: "E2E 临时任务", priority: "LOW" },
      headers: { Authorization: `Bearer ${student.token}` },
    });
    assert.equal(r.status, 201);
    const tempTaskId = r.json.data.id;
    createdTaskIds.push(tempTaskId);

    r = await api("PATCH", `/api/v1/tasks/${tempTaskId}`, {
      body: { title: "E2E 已编辑任务", priority: "HIGH", status: "IN_PROGRESS" },
      headers: { Authorization: `Bearer ${student.token}` },
    });
    assert.equal(r.status, 200);
    assert.equal(r.json.data.title, "E2E 已编辑任务");
    assert.equal(r.json.data.priority, "HIGH");

    // 动态查找 admin 创建并指派给 student 的任务，验证被指派人无权删除
    const adminCreated = taskList.find(
      (t) => t.creatorId === admin.user.id && t.assigneeId === student.user.id
    );
    assert.ok(adminCreated, "Expected seeded admin-created task assigned to student");
    const delForbidden = await api("DELETE", `/api/v1/tasks/${adminCreated.id}`, {
      headers: { Authorization: `Bearer ${student.token}` },
    });
    assert.equal(delForbidden.status, 403, "Assignee must not be allowed to delete creator's task");

    r = await api("DELETE", `/api/v1/tasks/${tempTaskId}`, {
      headers: { Authorization: `Bearer ${student.token}` },
    });
    assert.equal(r.status, 200);
    assert.equal(r.json.data.deleted, true);
    console.log("[PASS 15] Task full CRUD, assignee delete block (403) & DELETE receipt verified");

    // 16. MEMBER blocked on /teams write (403) + Admin Restrict 409 + Empty Team POST -> PUT -> DELETE
    r = await api("POST", "/api/v1/teams", {
      body: { code: "NOPE-01", name: "越权组" },
      headers: { Authorization: `Bearer ${student.token}` },
    });
    assert.equal(r.status, 403);
    r = await api("PUT", `/api/v1/teams/${student.user.teamId}`, {
      body: { code: "COMM-01", name: "越权修改" },
      headers: { Authorization: `Bearer ${student.token}` },
    });
    assert.equal(r.status, 403);
    r = await api("DELETE", `/api/v1/teams/${student.user.teamId}`, {
      headers: { Authorization: `Bearer ${student.token}` },
    });
    assert.equal(r.status, 403);

    r = await api("DELETE", `/api/v1/teams/${student.user.teamId}`, {
      headers: { Authorization: `Bearer ${admin.token}` },
    });
    assert.equal(r.status, 409);

    r = await api("POST", "/api/v1/teams", {
      body: { code: TEMP_TEAM_CODE, name: "临时测试组", location: "线上", description: "测试" },
      headers: { Authorization: `Bearer ${admin.token}` },
    });
    assert.equal(r.status, 201);
    const tempTeamId = r.json.data.id;
    createdTeamIds.push(tempTeamId);

    r = await api("PUT", `/api/v1/teams/${tempTeamId}`, {
      body: { code: TEMP_TEAM_CODE, name: "临时测试组（已更新）", location: "东区", description: "已更新" },
      headers: { Authorization: `Bearer ${admin.token}` },
    });
    assert.equal(r.status, 200);
    assert.equal(r.json.data.name, "临时测试组（已更新）");
    r = await api("DELETE", `/api/v1/teams/${tempTeamId}`, {
      headers: { Authorization: `Bearer ${admin.token}` },
    });
    assert.equal(r.status, 200);
    assert.equal(r.json.data.deleted, true);
    console.log("[PASS 16] Team RBAC (MEMBER 403), Restrict 409 & empty team POST->PUT->DELETE verified");

    // 17. Private doc isolation: COMM-01 student allowed (200), AI-02 agent forbidden (403)
    r = await api("GET", "/api/v1/docs/comm-01-internal-meeting-memo", {
      headers: { Authorization: `Bearer ${student.token}` },
    });
    assert.equal(r.status, 200);
    r = await api("GET", "/api/v1/docs/comm-01-internal-meeting-memo", {
      headers: { Authorization: `Bearer ${agent.token}` },
    });
    assert.equal(r.status, 403);
    console.log("[PASS 17] Private doc accessible to same-team member (200) and blocked for other team (403)");

    // 18. Doc ASCII slug + reserved/cross-team block + non-author 403 + XSS/backslash/dot-segment defense + WCAG heading order
    r = await api("POST", "/api/v1/docs", {
      body: { title: "保留词测试", slug: "new", contentMd: "内容" },
      headers: { Authorization: `Bearer ${student.token}` },
    });
    assert.equal(r.status, 400, "Reserved slug 'new' must be rejected with 400");

    r = await api("POST", "/api/v1/docs", {
      body: { title: "跨组发文档测试", teamId: agent.user.teamId, contentMd: "内容" },
      headers: { Authorization: `Bearer ${student.token}` },
    });
    assert.equal(r.status, 403, "MEMBER posting doc to another team must be blocked with 403");

    r = await api("POST", "/api/v1/docs", {
      body: {
        title: "中文安全测试笔记",
        tags: ["安全", "AI"],
        isPublic: true,
        contentMd:
          "# 文内一级标题\n\n<script>alert('xss')</script>\n\n[坏协议](javascript:alert(1))\n\n[协议相对外链](//evil.com/phish)\n\n[反斜杠绕过](/\\evil.com/backslash)\n\n[点段归一化绕过](/.//evil.com/dotseg)\n\n[合法外链](https://nextjs.org)",
      },
      headers: { Authorization: `Bearer ${student.token}` },
    });
    assert.equal(r.status, 201);
    const tempSlug = r.json.data.slug;
    createdDocSlugs.push(tempSlug);
    assert.match(tempSlug, /^doc-[0-9a-f]{6}$/);

    // 非作者 MEMBER 无权编辑或删除他人文档
    r = await api("PATCH", `/api/v1/docs/${tempSlug}`, {
      body: { title: "非作者尝试篡改" },
      headers: { Authorization: `Bearer ${agent.token}` },
    });
    assert.equal(r.status, 403, "Non-author member must be blocked from editing doc");
    r = await api("DELETE", `/api/v1/docs/${tempSlug}`, {
      headers: { Authorization: `Bearer ${agent.token}` },
    });
    assert.equal(r.status, 403, "Non-author member must be blocked from deleting doc");

    r = await api("PATCH", `/api/v1/docs/${tempSlug}`, {
      body: { title: "中文安全测试笔记（已修订）" },
      headers: { Authorization: `Bearer ${student.token}` },
    });
    assert.equal(r.status, 200);
    assert.equal(r.json.data.slug, tempSlug, "Slug must remain immutable on PATCH");

    r = await api("GET", `/docs/${tempSlug}`);
    assert.equal(r.status, 200);
    assert.ok(!r.text.includes("<script>alert('xss')</script>"), "Raw script must be escaped");
    assert.ok(!r.text.includes("javascript:alert"), "javascript: protocol must be stripped");
    assert.ok(!r.text.includes("//evil.com/phish"), "Protocol-relative //evil.com must be stripped");
    assert.ok(!r.text.includes("evil.com/backslash"), "Backslash open-redirect /\\evil.com must be stripped");
    assert.ok(!r.text.includes("evil.com/dotseg"), "Dot-segment open-redirect /.//evil.com must be stripped");
    assert.ok(!r.text.includes('node="[object Object]"'), "HAST node prop must not leak into DOM");
    assert.ok(r.text.includes("https://nextjs.org"), "Valid https link must be preserved");
    const h1Matches = r.text.match(/<h1[\s>]/g) || [];
    assert.equal(h1Matches.length, 1, `Expected single <h1> on doc detail page, got ${h1Matches.length}`);

    // 验证以 ## 起步的种子文档不会跳级到 h3（必须包含 h2 且单页唯一 h1）
    const seededDocPage = await api("GET", "/docs/nextjs-rendering-strategies");
    assert.equal(seededDocPage.status, 200);
    assert.ok(/<h2[\s>]/.test(seededDocPage.text), "Seeded ## doc must render <h2> with zero h1->h3 jump");

    r = await api("DELETE", `/api/v1/docs/${tempSlug}`, {
      headers: { Authorization: `Bearer ${student.token}` },
    });
    assert.equal(r.status, 200);
    assert.equal(r.json.data.deleted, true);
    console.log(
      `[PASS 18] Doc ASCII slug (${tempSlug}), reserved/cross-team/non-author blocks, XSS/dot-seg defense & WCAG heading order verified`
    );

    // 19. Same-origin Cookie CRUD + Logout session clear
    r = await api("POST", "/api/v1/tasks", {
      body: { title: "同源 Cookie 建任务" },
      cookie: studentCookie,
      headers: { Origin: BASE },
    });
    assert.equal(r.status, 201);
    const cookieTaskId = r.json.data.id;
    createdTaskIds.push(cookieTaskId);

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

    // 20. True HTTP 307 redirect on unauthenticated /workspace & HTTP 404 on missing doc
    r = await api("GET", "/workspace");
    assert.equal(r.status, 307, "Unauthenticated /workspace must return true HTTP 307 redirect");
    assert.ok((r.headers.get("location") || "").includes("/login?next=/workspace"));

    r = await api("GET", "/docs/non-existent-doc-000000");
    assert.equal(r.status, 404);
    assert.ok(r.text.includes("未找到请求的页面或文档"));
    console.log("[PASS 20] True HTTP 307 on /workspace guest redirect & HTTP 404 Chinese page verified");

    // 21. 256KB payload cap (413) & strict Content-Type enforcement (400)
    const oversizedRes = await fetch(`${BASE}/api/v1/tasks`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${student.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ title: "大载荷测试", description: "x".repeat(270 * 1024) }),
    });
    assert.equal(oversizedRes.status, 413, "Payloads > 256KB must be rejected with 413");

    const plainRes = await fetch(`${BASE}/api/v1/tasks`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${student.token}`,
        "Content-Type": "text/plain",
      },
      body: '{"title":"wrong media type"}',
    });
    assert.equal(plainRes.status, 400, "Non-JSON Content-Type must be rejected with 400");
    console.log("[PASS 21] 256KB payload cap (413) & strict application/json Content-Type (400) verified");

    // 22. Unauthorized PATCH /tasks/:id (403) & cross-team assignee PATCH (403)
    r = await api("PATCH", `/api/v1/tasks/${adminCreated.id}`, {
      body: { title: "跨组越权编辑" },
      headers: { Authorization: `Bearer ${agent.token}` },
    });
    assert.equal(r.status, 403, "Other-team user must be blocked from patching task");

    r = await api("PATCH", `/api/v1/tasks/${adminCreated.id}`, {
      body: { assigneeId: agent.user.id },
      headers: { Authorization: `Bearer ${student.token}` },
    });
    assert.equal(r.status, 403, "Reassigning task to another team member must be blocked with 403");
    console.log("[PASS 22] Cross-team PATCH /tasks/:id & cross-team assignee update blocked with 403");

    console.log("\nALL 22 E2E SECURITY & FUNCTIONAL CHECKS PASSED!");
  } finally {
    if (createdDocSlugs.length > 0) {
      await prisma.knowledgeDoc.deleteMany({ where: { slug: { in: createdDocSlugs } } }).catch(() => {});
    }
    if (createdTaskIds.length > 0) {
      await prisma.task.deleteMany({ where: { id: { in: createdTaskIds } } }).catch(() => {});
    }
    await prisma.user.deleteMany({ where: { email: TEMP_EMAIL } }).catch(() => {});
    if (createdTeamIds.length > 0) {
      await prisma.team.deleteMany({ where: { id: { in: createdTeamIds } } }).catch(() => {});
    }
    await prisma.team.deleteMany({ where: { code: TEMP_TEAM_CODE } }).catch(() => {});
    await prisma.$disconnect();
  }
}

run().catch((err) => {
  console.error("\nE2E FAILED:", err);
  process.exit(1);
});
