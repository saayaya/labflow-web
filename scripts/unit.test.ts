import test from "node:test";
import assert from "node:assert/strict";
import {
  docCreateSchema,
  isoDatetimeSchema,
  generateSafeAsciiSlug,
  loginSchema,
  makeExcerpt,
  MAX_PRISMA_INT32,
  normalizeWrapTags,
  parseOptionalSafeInt32,
  registerSchema,
  slugSchema,
  strictPositiveIntSchema,
  taskCreateSchema,
  unwrapTags,
} from "../src/lib/validators";
import { safeUrlTransform, sanitizeNextPath } from "../src/lib/markdown-url";
import { MemoryRateLimiter, parsePositiveIntEnv } from "../src/lib/rate-limit";
import {
  computeShouldUseSecureCookie,
  PayloadTooLargeError,
  readBoundedUtf8Body,
  resolveAllowedCsrfOrigins,
  resolveRequestProtocol,
  validateJwtSecretStrength,
} from "../src/lib/security-core";

test("strictPositiveIntSchema rejects booleans, empty strings, floats, negatives, and Int32 overflow", () => {
  const schema = strictPositiveIntSchema();
  assert.equal(schema.safeParse(1).success, true);
  assert.equal(schema.safeParse("42").success, true);
  assert.equal(schema.safeParse(MAX_PRISMA_INT32).success, true);
  assert.equal(schema.safeParse(MAX_PRISMA_INT32 + 1).success, false);
  assert.equal(schema.safeParse("99999999999999999999").success, false);
  assert.equal(schema.safeParse(true).success, false);
  assert.equal(schema.safeParse(false).success, false);
  assert.equal(schema.safeParse("").success, false);
  assert.equal(schema.safeParse("abc").success, false);
  assert.equal(schema.safeParse(0).success, false);
  assert.equal(schema.safeParse(-3).success, false);
  assert.equal(schema.safeParse(1.5).success, false);
});

test("parseOptionalSafeInt32 safely ignores zero, negatives, non-digits, and Int32 overflow", () => {
  assert.equal(parseOptionalSafeInt32("1"), 1);
  assert.equal(parseOptionalSafeInt32(String(MAX_PRISMA_INT32)), MAX_PRISMA_INT32);
  assert.equal(parseOptionalSafeInt32("0"), undefined);
  assert.equal(parseOptionalSafeInt32("-1"), undefined);
  assert.equal(parseOptionalSafeInt32(String(MAX_PRISMA_INT32 + 1)), undefined);
  assert.equal(parseOptionalSafeInt32("999999999999999999999"), undefined);
  assert.equal(parseOptionalSafeInt32("abc"), undefined);
  assert.equal(parseOptionalSafeInt32(undefined), undefined);
});

test("taskCreateSchema rejects boolean assigneeId coercion and timezone-less dueDate", () => {
  assert.equal(
    taskCreateSchema.safeParse({ title: "测试任务", assigneeId: true }).success,
    false
  );
  for (const offset of ["+99:00", "+08:90", "-24:00"]) {
    assert.equal(isoDatetimeSchema.safeParse("2026-12-07T10:00:00" + offset).success, false);
  }
  assert.equal(
    taskCreateSchema.safeParse({ title: "测试任务", dueDate: "2026-12-07T10:00:00" }).success,
    false
  );
  assert.equal(
    taskCreateSchema.safeParse({ title: "测试任务", dueDate: "2026-12-07T10:00:00Z" }).success,
    true
  );
  assert.equal(
    taskCreateSchema.safeParse({ title: "测试任务", dueDate: "2026-12-07T18:00:00+08:00" }).success,
    true
  );
});

test("registerSchema & loginSchema enforce UTF-8 72-byte bcrypt limit", () => {
  const okUtf8 = "密".repeat(24);
  const tooLongUtf8 = "密".repeat(25);
  assert.equal(
    registerSchema.safeParse({
      invitationCode: "a".repeat(48),
      email: "u@shu.edu.cn",
      name: "测试员",
      password: okUtf8,
      teamId: 1,
    }).success,
    true
  );
  assert.equal(
    registerSchema.safeParse({
      invitationCode: "a".repeat(48),
      email: "u@shu.edu.cn",
      name: "测试员",
      password: tooLongUtf8,
      teamId: 1,
    }).success,
    false
  );
  assert.equal(
    loginSchema.safeParse({ email: "u@shu.edu.cn", password: tooLongUtf8 }).success,
    false
  );
});

test("docCreateSchema rejects whitespace-only contentMd and oversized tags", () => {
  assert.equal(
    docCreateSchema.safeParse({ title: "有效标题", contentMd: "   \n\t  " }).success,
    false
  );
  assert.equal(
    docCreateSchema.safeParse({
      title: "有效标题",
      contentMd: "正常正文",
      tags: "a".repeat(301),
    }).success,
    false
  );
  assert.equal(
    docCreateSchema.safeParse({
      title: "有效标题",
      contentMd: "正常正文",
      tags: Array.from({ length: 11 }, (_, i) => `t${i}`),
    }).success,
    false
  );
});

test("generateSafeAsciiSlug always yields valid slugSchema values for pure Chinese, reserved, and mixed titles", () => {
  for (let i = 0; i < 50; i++) {
    const pureChinese = generateSafeAsciiSlug("中文实验报告：无任何英文字符！！！");
    assert.equal(slugSchema.safeParse(pureChinese).success, true, `Invalid slug: ${pureChinese}`);
    assert.match(pureChinese, /^doc-[0-9a-f]{6}$/);
  }
  const reserved = generateSafeAsciiSlug("new");
  assert.equal(slugSchema.safeParse(reserved).success, true);
  assert.match(reserved, /^doc-[0-9a-f]{6}$/);

  const mixed = generateSafeAsciiSlug("Next.js 16 实战笔记");
  assert.equal(slugSchema.safeParse(mixed).success, true);
  assert.match(mixed, /^next-js-16-[0-9a-f]{6}$/);
});

test("normalizeWrapTags & unwrapTags prevent partial substring collisions and drop oversized tags", () => {
  const wrapped = normalizeWrapTags(["AI", "Next.js", "AI", "  Prisma  ", "", "x".repeat(30)]);
  assert.equal(wrapped, ",AI,Next.js,Prisma,");
  assert.deepEqual(unwrapTags(wrapped), ["AI", "Next.js", "Prisma"]);
  assert.equal(wrapped.includes(",AI,"), true);
  assert.equal(wrapped.includes(",EMAIL,"), false);
});

test("makeExcerpt strips Markdown syntax cleanly and resists ReDoS on pathological input", () => {
  const sample = "# 标题\n\n查看 [Next.js 文档](https://nextjs.org) 与 `npm test`。\n```ts\nconst x = 1;\n```";
  const excerpt = makeExcerpt(sample, 100);
  assert.ok(excerpt.includes("标题"));
  assert.ok(excerpt.includes("Next.js 文档"));
  assert.ok(excerpt.includes("[代码块]"));

  const evil = `${"[".repeat(50_000)}(https://example.com`;
  const started = performance.now();
  const out = makeExcerpt(evil, 200);
  const elapsedMs = performance.now() - started;
  assert.ok(out.length <= 201);
  assert.ok(elapsedMs < 100, `Expected linear-time makeExcerpt (<100ms), got ${elapsedMs}ms`);
});

test("safeUrlTransform blocks dangerous schemes, backslashes, dot-segment // collapse, and normalizes uppercase schemes", () => {
  assert.equal(safeUrlTransform("https://nextjs.org/docs"), "https://nextjs.org/docs");
  assert.equal(safeUrlTransform("HTTPS://NEXTJS.ORG/docs"), "https://nextjs.org/docs");
  assert.equal(safeUrlTransform("http://localhost:3000/teams"), "http://localhost:3000/teams");
  assert.equal(safeUrlTransform("mailto:test@shu.edu.cn"), "mailto:test@shu.edu.cn");
  assert.equal(
    safeUrlTransform("/docs/nextjs-rendering-strategies"),
    "/docs/nextjs-rendering-strategies"
  );
  assert.equal(safeUrlTransform("#section-1"), "#section-1");

  assert.equal(safeUrlTransform("javascript:alert(1)"), "");
  assert.equal(safeUrlTransform("JAVASCRIPT:alert(1)"), "");
  assert.equal(safeUrlTransform("data:text/html,<script>alert(1)</script>"), "");
  assert.equal(safeUrlTransform("vbscript:msgbox(1)"), "");
  assert.equal(safeUrlTransform("//evil.com/phish"), "");
  assert.equal(safeUrlTransform("/\\evil.com/phish"), "");
  assert.equal(safeUrlTransform("/%5Cevil.com/phish"), "");
  assert.equal(safeUrlTransform("/%2Fevil.com/phish"), "");
  assert.equal(safeUrlTransform("/.//evil.com/phish"), "");
  assert.equal(safeUrlTransform("/..//evil.com/phish"), "");
  assert.equal(safeUrlTransform("/a/..//evil.com/phish"), "");
  assert.equal(safeUrlTransform("/\t/evil.com/phish"), "");
  assert.equal(safeUrlTransform("https://example.com/\nfoo"), "");
});

test("sanitizeNextPath blocks open redirect tricks including dot-segment // collapse and backslashes", () => {
  assert.equal(sanitizeNextPath(null), "/workspace");
  assert.equal(sanitizeNextPath("/docs/nextjs-guide?tab=1#top"), "/docs/nextjs-guide?tab=1#top");
  assert.equal(sanitizeNextPath("//evil.com"), "/workspace");
  assert.equal(sanitizeNextPath("/\\evil.com"), "/workspace");
  assert.equal(sanitizeNextPath("/%5Cevil.com"), "/workspace");
  assert.equal(sanitizeNextPath("/.//evil.com"), "/workspace");
  assert.equal(sanitizeNextPath("/..//evil.com"), "/workspace");
  assert.equal(sanitizeNextPath("/a/..//evil.com"), "/workspace");
  assert.equal(sanitizeNextPath("/\r\n//evil.com"), "/workspace");
  assert.equal(sanitizeNextPath("https://evil.com/phish"), "/workspace");
});

test("MemoryRateLimiter enforces cap, window expiry, NaN fallback, and protects blocked buckets from noise eviction", () => {
  assert.equal(parsePositiveIntEnv("abc", 20), 20);
  assert.equal(parsePositiveIntEnv("0", 20), 20);
  assert.equal(parsePositiveIntEnv("-5", 20), 20);
  assert.equal(parsePositiveIntEnv("35", 20), 35);

  const limiter = new MemoryRateLimiter(2, 1000, 3);
  assert.equal(limiter.check("victim-ip", 100).allowed, true);
  assert.equal(limiter.check("victim-ip", 200).allowed, true);
  const blocked = limiter.check("victim-ip", 300);
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterSeconds >= 1);

  // 噪声键灌入超过 maxBuckets 时，绝不能把活跃封禁中的 victim-ip 桶挤出
  for (let i = 0; i < 10; i++) {
    limiter.check(`noise-${i}`, 350 + i);
  }
  assert.ok(limiter.size <= 3, `Expected bounded bucket map <= 3, got ${limiter.size}`);
  assert.equal(
    limiter.check("victim-ip", 400).allowed,
    false,
    "Blocked bucket must survive random-key noise flood"
  );

  // 窗口过期后恢复放行
  assert.equal(limiter.check("victim-ip", 1300).allowed, true);
});

test("readBoundedUtf8Body aborts chunked streams exceeding maxBytes without buffering whole payload", async () => {
  let chunksPulled = 0;
  const stream = new ReadableStream<Uint8Array>({
    pull(controller) {
      chunksPulled += 1;
      if (chunksPulled > 20) {
        controller.close();
        return;
      }
      controller.enqueue(new Uint8Array(64).fill(97)); // 64 bytes per chunk
    },
  });

  // 无 Content-Length 的流式请求，上限 128 字节：第 3 块（192B）即应中止
  const req = new Request("http://127.0.0.1:3000/api/v1/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: stream,
    // @ts-expect-error Node 22 Undici duplex option for streaming body
    duplex: "half",
  });

  await assert.rejects(() => readBoundedUtf8Body(req, 128), PayloadTooLargeError);
  assert.ok(chunksPulled <= 4, `Expected early stream cancellation, pulled ${chunksPulled} chunks`);

  const smallReq = new Request("http://127.0.0.1:3000/api/v1/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ hello: "world" }),
  });
  const text = await readBoundedUtf8Body(smallReq, 128);
  assert.equal(text, '{"hello":"world"}');
});

test("validateJwtSecretStrength rejects low-entropy, weak-word, and CI secrets in non-CI production", () => {
  const prodEnv = { NODE_ENV: "production", CI: "false" };
  assert.throws(() => validateJwtSecretStrength("short", prodEnv));
  assert.throws(() => validateJwtSecretStrength("a".repeat(48), prodEnv));
  assert.throws(() => validateJwtSecretStrength("my-replace-with-1234567890abcdef", prodEnv));
  assert.throws(() =>
    validateJwtSecretStrength("ci-ephemeral-secret-32-chars-minimum-9f8e7d6c5b4a3210", prodEnv)
  );
  // CI 环境下允许 CI 专用密钥，非 CI 生产环境要求真随机高熵密钥
  assert.equal(
    validateJwtSecretStrength("ci-ephemeral-secret-32-chars-minimum-9f8e7d6c5b4a3210", {
      NODE_ENV: "production",
      CI: "true",
    }).ok,
    true
  );
  assert.equal(
    validateJwtSecretStrength("9f3a8c7e2b1d4065f0c9e8d7a6b543219f3a8c7e2b1d4065", prodEnv).ok,
    true
  );
});

test("resolveRequestProtocol & resolveAllowedCsrfOrigins resist Next.js X-Forwarded-Proto injection and lock non-local APP_ORIGIN", () => {
  // 模拟 Next.js 16 在 TRUST_PROXY=false 下受 X-Forwarded-Proto 影响把 req.url 写成 https://localhost:3000
  const spoofedReq = new Request("https://localhost:3000/api/v1/tasks", {
    method: "POST",
    headers: {
      Host: "localhost:3000",
      "X-Forwarded-Proto": "https",
    },
  });

  const localEnv = { TRUST_PROXY: "false", APP_ORIGIN: "http://localhost:3000" };
  assert.equal(resolveRequestProtocol(spoofedReq, localEnv), "http");
  assert.equal(computeShouldUseSecureCookie(spoofedReq, localEnv), false);
  const localOrigins = resolveAllowedCsrfOrigins(spoofedReq, localEnv);
  assert.equal(localOrigins.has("http://localhost:3000"), true);
  assert.equal(localOrigins.has("https://localhost:3000"), false);

  // 非本机 APP_ORIGIN 独占白名单，绝不混入 localhost 或伪造 Host
  const prodReq = new Request("http://localhost:3000/api/v1/tasks", {
    method: "POST",
    headers: { Host: "evil.com" },
  });
  const prodOrigins = resolveAllowedCsrfOrigins(prodReq, {
    TRUST_PROXY: "false",
    APP_ORIGIN: "https://labflow.shu.edu.cn",
  });
  assert.deepEqual(Array.from(prodOrigins), ["https://labflow.shu.edu.cn"]);
});

test("Generated slugs stay valid on either side of the 48 character boundary", () => {
  for (const length of [46, 47, 48, 49]) {
    const slug = generateSafeAsciiSlug("a".repeat(length) + " 中🚀文 B");
    assert.equal(slug.includes("--"), false);
    assert.equal(slugSchema.parse(slug), slug);
  }
});

test("Registration requires a well-formed invitation", () => {
  const base = { email: "test@example.org", name: "测试", password: "Strong123", teamId: 1 };
  assert.equal(registerSchema.safeParse(base).success, false);
  for (const invitationCode of [null, true, "", "g".repeat(48), "a".repeat(47), "a".repeat(49)]) {
    assert.equal(registerSchema.safeParse({ ...base, invitationCode }).success, false);
  }
});
