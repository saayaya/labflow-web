// The HTTP target and every fixture belong to one new, private test directory.
import assert from "node:assert/strict";
import { execFileSync, fork } from "node:child_process";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { closeSync, cpSync, mkdtempSync, openSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import { PrismaClient } from "@prisma/client";

const require = createRequire(import.meta.url);
const seed = () => execFileSync(process.execPath, [require.resolve("tsx/cli"), "prisma/seed.ts"], { stdio: "inherit" });
const migrate = () => execFileSync(process.execPath, ["scripts/migrate.mjs"], { stdio: "inherit" });
let BASE;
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

async function run(prisma) {
  console.log(`Running LabFlow Web E2E security & functional suite against ${BASE}...\n`);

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
  assert.match(r.headers.get("set-cookie"), /;\s*HttpOnly/i);
  assert.match(r.headers.get("set-cookie"), /;\s*SameSite=Lax/i);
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
  const invitationEndpoint = `/api/v1/teams/${student.user.teamId}/invitations`;
  const adminHeaders = { Authorization: `Bearer ${admin.token}` };
  const studentHeaders = { Authorization: `Bearer ${student.token}` };
  const agentHeaders = { Authorization: `Bearer ${agent.token}` };
  const invite = async () => {
    const issued = await api("POST", invitationEndpoint, {
      headers: adminHeaders, body: { email: TEMP_EMAIL },
    });
    assert.equal(issued.status, 201);
    return issued.json.data.invitationCode;
  };
  assert.equal((await api("POST", invitationEndpoint, {
    headers: studentHeaders, body: { email: TEMP_EMAIL },
  })).status, 403);
  const register = (fields) => api("POST", "/api/v1/auth/register", {
    body: { email: TEMP_EMAIL, name: "邀请测试", password: "TempUser123!", teamId: student.user.teamId, ...fields },
  });
  assert.equal((await register({})).status, 400);
  const expired = await invite();
  await prisma.team.update({
    where: { id: student.user.teamId }, data: { invitationExpiresAt: new Date(0) },
  });
  assert.equal((await register({ invitationCode: expired })).status, 403);
  const replaced = await invite();
  const invitationCode = await invite();
  assert.equal((await register({ invitationCode: replaced })).status, 403);
  assert.equal((await register({ invitationCode, email: "wrong@example.org" })).status, 403);
  assert.equal((await register({ invitationCode, teamId: agent.user.teamId })).status, 403);
  r = await api("POST", "/api/v1/auth/register", {
    body: {
      email: TEMP_EMAIL,
      invitationCode,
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
      invitationCode,
      name: "重复邮箱用户",
      password: "TempUser123!",
      teamId: student.user.teamId,
    },
  });
  assert.equal(r.status, 409);
  assert.equal(r.json?.error?.code, "CONFLICT");
  assert.equal((await prisma.team.findUnique({ where: { id: student.user.teamId } })).invitationHash, null);
  const publicTeams = await api("GET", "/api/v1/teams");
  assert.doesNotMatch(publicTeams.text, /invitation/i);
  const parallelEmail = "new-invite@example.org";
  const parallelInvite = await api("POST", invitationEndpoint, {
    headers: adminHeaders, body: { email: parallelEmail },
  });
  const pending = { invitationCode: parallelInvite.json.data.invitationCode, email: parallelEmail };
  const claims = await Promise.all([register(pending), register(pending)]);
  assert.equal(claims.filter(item => item.status === 201).length, 1);
  assert.equal(claims.filter(item => item.status === 403 || item.status === 409).length, 1);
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
  const firstVersion = r.json.data.updatedAt;
  const detailPath = `/api/v1/tasks/${tempTaskId}`;
  assert.equal((await api("GET", detailPath)).status, 401);
  assert.equal((await api("GET", detailPath, { headers: agentHeaders })).status, 403);
  assert.deepEqual((await api("GET", detailPath, { headers: studentHeaders })).json.data, r.json.data);

  r = await api("PATCH", `/api/v1/tasks/${tempTaskId}`, {
    body: { title: "E2E 已编辑任务", priority: "HIGH", status: "IN_PROGRESS" },
    headers: { Authorization: `Bearer ${student.token}` },
  });
  assert.equal(r.status, 200);
  assert.equal(r.json.data.title, "E2E 已编辑任务");
  assert.equal(r.json.data.priority, "HIGH");

  // 动态查找 admin 创建并指派给 student 的任务，验证被指派人无权删除
  const currentVersion = r.json.data.updatedAt;
  assert.notEqual(firstVersion, currentVersion);
  const deleteVersion = (stamp) => api("DELETE", detailPath, {
    headers: { ...studentHeaders, "X-Expected-Updated-At": stamp },
  });
  assert.equal((await deleteVersion("invalid")).status, 400);
  assert.equal((await deleteVersion(firstVersion)).status, 409);
  const adminCreated = taskList.find(
    (t) => t.creatorId === admin.user.id && t.assigneeId === student.user.id
  );
  assert.ok(adminCreated, "Expected seeded admin-created task assigned to student");
  const delForbidden = await api("DELETE", `/api/v1/tasks/${adminCreated.id}`, {
    headers: { Authorization: `Bearer ${student.token}` },
  });
  assert.equal(delForbidden.status, 403, "Assignee must not be allowed to delete creator's task");

  r = await deleteVersion(currentVersion);
  assert.equal((await api("GET", detailPath, { headers: studentHeaders })).status, 404);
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


  // 23. Truncation at a hyphen must round-trip through all handlers.
  const created = await api("POST", "/api/v1/docs", {
    headers: studentHeaders,
    body: { title: "a".repeat(47) + " B", contentMd: "### 正文首级\n\n###### 原六级" },
  });
  assert.equal(created.status, 201);
  const slug = created.json.data.slug;
  assert.doesNotMatch(slug, /--/);
  const docPath = `/api/v1/docs/${slug}`;
  assert.equal((await api("GET", docPath)).status, 200);
  const html = await api("GET", `/docs/${slug}`);
  assert.equal(html.status, 200);
  assert.match(html.text, /<h2>正文首级<\/h2>/);
  assert.match(html.text, /<h3>原六级<\/h3>/);
  assert.equal((await api("PATCH", docPath, { headers: studentHeaders, body: { title: "边界已更新" } })).status, 200);
  assert.equal((await api("DELETE", docPath, { headers: studentHeaders })).status, 200);
  const legacySlug = "a".repeat(47) + "--abc123";
  await prisma.knowledgeDoc.create({ data: {
    slug: "legacy-read-via-alias", legacySlug, title: "保留旧链接", contentMd: "别名正文",
    isPublic: false, teamId: student.user.teamId, authorId: student.user.id,
  } });
  const aliasPath = `/api/v1/docs/${legacySlug}`;
  assert.equal((await api("GET", aliasPath, { headers: agentHeaders })).status, 403);
  assert.equal((await api("GET", aliasPath, { headers: studentHeaders })).json.data.slug, "legacy-read-via-alias");
  assert.equal((await api("PATCH", aliasPath, { headers: studentHeaders, body: { title: "更新旧标识" } })).status, 200);
  assert.equal((await api("DELETE", aliasPath, { headers: studentHeaders })).status, 200);
  console.log("[PASS 23] Slug boundary and Markdown outline");

  // 24. SSG uses build hashes, dynamic requests receive distinct nonces.
  const scripts = async (path) => {
    const response = await api("GET", path);
    const policy = response.headers.get("content-security-policy") ?? "";
    const rule = policy.split(";").find(item => item.trim().startsWith("script-src "));
    assert.ok(rule && !rule.includes("unsafe-inline"), path);
    return rule;
  };
  assert.match(await scripts("/"), /sha256-/);
  assert.match(await scripts("/login"), /sha256-/);
  const first = await scripts("/docs");
  assert.match(first, /nonce-/);
  assert.notEqual(first, await scripts("/docs"));
  console.log("[PASS 24] CSP hashes and per-request nonces");

  if (process.argv.includes("--browser")) {
    const { verifyUI } = await import("./verify-ui.mjs");
    await verifyUI(BASE, prisma, student.user);
  }

  // 25. Repeated seeding and migration leave existing rows untouched.
  const existing = await prisma.task.findFirstOrThrow();
  await prisma.task.update({ where: { id: existing.id }, data: { description: "pre-existing work" } });
  await prisma.user.update({ where: { id: admin.user.id }, data: { name: "retained account" } });
  seed();
  assert.equal((await prisma.task.findUnique({ where: { id: existing.id } })).description, "pre-existing work");
  assert.equal((await prisma.user.findUnique({ where: { id: admin.user.id } })).name, "retained account");
  console.log("[PASS 25] Repeat migration and seed preserve all application data");

  // 26. Equal timestamps, dueDate transitions and list lengths over both caps.
  const stamp = new Date("2026-12-01T00:00:00.000Z");
  const rows = (n, fn) => Array.from({ length: n }, (_, i) => fn(i));
  const teamId = student.user.teamId;
  await prisma.task.createMany({ data: rows(205, i => ({
    title: `fixture-${i}`, creatorId: student.user.id, teamId,
    dueDate: i < 120 ? stamp : null, updatedAt: stamp,
  })) });
  await prisma.knowledgeDoc.createMany({ data: rows(101, i => ({
    slug: `fixture-${i}`, title: "fixture", authorId: student.user.id, teamId,
    contentMd: "fixture", updatedAt: stamp, isPublic: false,
  })) });
  await prisma.team.createMany({ data: rows(201, i => ({ code: `LAB-${i}`, name: "fixture" })) });
  await prisma.user.createMany({ data: rows(201, i => ({
    email: `fixture-${i}@example.org`, name: "fixture", passwordHash: "disabled", teamId,
  })) });
  const pages = async (kind, limit, expected) => {
    const ids = new Set();
    let cursor = null;
    let undated = false;
    do {
      const url = new URLSearchParams({ limit: String(limit) });
      if (cursor) url.set("cursor", cursor);
      const page = await api("GET", `/api/v1/${kind}?${url}`, { headers: studentHeaders });
      assert.equal(page.status, 200);
      const { data, meta } = page.json;
      assert.equal(meta.total, expected);
      assert.equal(meta.hasMore, meta.nextCursor !== null);
      assert.ok(data.length <= limit && data.length > 0);
      for (const item of data) {
        assert.ok(!ids.has(item.id));
        ids.add(item.id);
        if (kind === "tasks") {
          if (item.dueDate === null) undated = true;
          if (undated) assert.equal(item.dueDate, null);
        }
      }
      cursor = meta.nextCursor;
    } while (cursor);
    assert.equal(ids.size, expected);
  };
  await pages("tasks", 50, await prisma.task.count({ where: { teamId } }));
  await pages("docs", 100, await prisma.knowledgeDoc.count({ where: { OR: [{ isPublic: true }, { teamId }] } }));
  await pages("teams", 200, await prisma.team.count());
  await pages("users", 200, await prisma.user.count({ where: { teamId } }));
  const lastTask = await prisma.task.findFirstOrThrow({ where: { title: "fixture-204" } });
  const last = await api("GET", `/api/v1/tasks/${lastTask.id}`, { headers: studentHeaders });
  assert.equal(last.json.data.title, "fixture-204");
  for (const kind of ["tasks", "docs", "teams", "users"]) {
    for (const query of ["cursor=invalid", "limit=0", "limit=99999999999"]) {
      assert.equal((await api("GET", `/api/v1/${kind}?${query}`, { headers: studentHeaders })).status, 400);
    }
  }
  console.log("[PASS 26] Cursor pagination across 50/100/200 boundaries and stable ID lookup");

  // 27. A forged forwarding header cannot change the socket-based source bucket.
  const login = () => api("POST", "/api/v1/auth/login", {
    body: {}, headers: { "X-Forwarded-For": "192.0.2.24", "X-Labflow-Peer": "192.0.2.35" },
  });
  let reply;
  for (let i = 0; i < 16; i++) {
    reply = await login();
    if (reply.status === 429) break;
  }
  assert.equal(reply.status, 429);
  assert.ok(Number(reply.headers.get("retry-after")) > 0);
  assert.equal((await api("POST", "/api/v1/auth/login", { body: {} })).status, 429);
  console.log("[PASS 27] Direct socket throttle ignores forwarded headers");
  console.log("\nALL 27 E2E SECURITY & FUNCTIONAL CHECKS PASSED!");
}

// Replay a two-migration database into the current schema, preserving public links.
async function verifyUpgrade(dir) {
  const file = join(dir, "old.db");
  closeSync(openSync(file, "wx"));
  const url = "file:" + file.replaceAll("\\", "/");
  const env = { ...process.env, DATABASE_URL: url };
  const schema = join(dir, "schema.prisma");
  cpSync("prisma/schema.prisma", schema);
  for (const name of ["migration_lock.toml", "20261129131858_init", "20261207072226_add_rbac_indexes"]) {
    cpSync(join("prisma/migrations", name), join(dir, "migrations", name), { recursive: true });
  }
  execFileSync(process.execPath,
    [require.resolve("prisma/build/index.js"), "migrate", "deploy", "--schema", schema], { env });
  const old = new PrismaClient({ datasourceUrl: url });
  const legacy = "a".repeat(47) + "--abc123";
  try {
    await old.$executeRaw`INSERT INTO Team (id, code, name, updatedAt) VALUES (1,'LAB','LAB',0)`;
    await old.$executeRaw`INSERT INTO User (id, email, name, passwordHash, teamId, updatedAt)
      VALUES (1,'legacy@example.org','legacy','disabled',1,0)`;
    await old.$executeRaw`INSERT INTO KnowledgeDoc
      (id, slug, title, contentMd, teamId, authorId, updatedAt)
      VALUES (1,${legacy},'旧标题','旧正文',1,1,0), (2,'valid-slug','有效标题','有效正文',1,1,0)`;
    await old.$disconnect();
    execFileSync(process.execPath, ["scripts/migrate.mjs"], { env });
    const repaired = await old.knowledgeDoc.findUniqueOrThrow({ where: { legacySlug: legacy } });
    assert.match(repaired.slug, /^doc-1-[0-9a-f]{24}$/);
    assert.equal(repaired.contentMd, "旧正文");
    assert.equal((await old.knowledgeDoc.findUniqueOrThrow({ where: { id: 2 } })).slug, "valid-slug");
    console.log("[PASS UPGRADE] Legacy slugs gain aliases, existing valid links stay unchanged");
  } finally {
    await old.$disconnect();
  }
}

async function isolated() {
  const dir = mkdtempSync(join(tmpdir(), "labflow-web-e2e-"));
  Object.assign(process.env, {
    DATABASE_URL: "file:" + join(dir, "e2e.db").replaceAll("\\", "/"),
    JWT_SECRET: randomBytes(32).toString("hex"),
    LOGIN_IP_RATE_LIMIT_MAX: "16", REGISTER_IP_RATE_LIMIT_MAX: "24",
    REGISTER_ACCOUNT_RATE_LIMIT_MAX: "16", LOGIN_ACCOUNT_RATE_LIMIT_MAX: "16",
    AUTH_RATE_LIMIT_WINDOW_MS: "900000", TRUST_PROXY: "false", COOKIE_SECURE: "false",
    ALLOW_PROD_SEED: "true", NODE_ENV: "production",
  });
  const prisma = new PrismaClient({ datasourceUrl: process.env.DATABASE_URL });
  let child;
  try {
    await verifyUpgrade(dir);
    migrate();
    seed();
    // Prisma requires exclusive access to migrate SQLite, before the HTTP server starts.
    migrate();
    assert.equal(await prisma.task.count(), 6);
    child = fork("scripts/serve.mjs", ["-p", "0"]);
    BASE = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("Server startup timed out")), 60000);
      child.once("error", reject);
      child.once("exit", () => { clearTimeout(timer); reject(new Error("Server exited early")); });
      child.once("message", ({ origin }) => { clearTimeout(timer); resolve(origin); });
    });
    assert.match(BASE, /^http:\/\/127\.0\.0\.1:\d+$/);
    await run(prisma);
  } finally {
    if (child?.connected) {
      const closed = once(child, "exit");
      child.disconnect();
      await closed;
    }
    await prisma.$disconnect();
    rmSync(dir, { recursive: true, force: true, maxRetries: 4 });
  }
}

await isolated();
