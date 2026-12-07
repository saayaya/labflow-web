import test from "node:test";
import assert from "node:assert/strict";
import {
  docCreateSchema,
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
import { MemoryRateLimiter } from "../src/lib/rate-limit";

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
  // 24 Chinese chars = 72 UTF-8 bytes (allowed); 25 Chinese chars = 75 bytes (rejected)
  const okUtf8 = "密".repeat(24);
  const tooLongUtf8 = "密".repeat(25);
  assert.equal(
    registerSchema.safeParse({
      email: "u@shu.edu.cn",
      name: "测试员",
      password: okUtf8,
      teamId: 1,
    }).success,
    true
  );
  assert.equal(
    registerSchema.safeParse({
      email: "u@shu.edu.cn",
      name: "测试员",
      password: tooLongUtf8,
      teamId: 1,
    }).success,
    false
  );
  assert.equal(loginSchema.safeParse({ email: "u@shu.edu.cn", password: tooLongUtf8 }).success, false);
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

test("safeUrlTransform blocks javascript:, data:, vbscript:, //evil.com, /\\evil.com, and control chars", () => {
  assert.equal(safeUrlTransform("https://nextjs.org/docs"), "https://nextjs.org/docs");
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
  assert.equal(safeUrlTransform("/\t/evil.com/phish"), "");
  assert.equal(safeUrlTransform("https://example.com/\nfoo"), "");
});

test("sanitizeNextPath blocks open redirect tricks including backslash and control characters", () => {
  assert.equal(sanitizeNextPath(null), "/workspace");
  assert.equal(sanitizeNextPath("/docs/nextjs-guide?tab=1#top"), "/docs/nextjs-guide?tab=1#top");
  assert.equal(sanitizeNextPath("//evil.com"), "/workspace");
  assert.equal(sanitizeNextPath("/\\evil.com"), "/workspace");
  assert.equal(sanitizeNextPath("/%5Cevil.com"), "/workspace");
  assert.equal(sanitizeNextPath("/\r\n//evil.com"), "/workspace");
  assert.equal(sanitizeNextPath("https://evil.com/phish"), "/workspace");
});

test("MemoryRateLimiter enforces request cap, retryAfterSeconds, window expiry, and bounded bucket size", () => {
  const limiter = new MemoryRateLimiter(2, 1000, 3);
  assert.equal(limiter.check("ip-a", 100).allowed, true);
  assert.equal(limiter.check("ip-a", 200).allowed, true);
  const blocked = limiter.check("ip-a", 300);
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterSeconds >= 1);

  // 窗口过期后恢复放行
  assert.equal(limiter.check("ip-a", 1200).allowed, true);

  // 超过 maxBuckets 时触发有界淘汰，不无限增长内存
  limiter.check("ip-b", 1200);
  limiter.check("ip-c", 1200);
  limiter.check("ip-d", 1200);
  limiter.check("ip-e", 1200);
  assert.ok(limiter.size <= 3, `Expected bounded bucket map <= 3, got ${limiter.size}`);
});
