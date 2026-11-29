import test from "node:test";
import assert from "node:assert/strict";
import {
  generateSafeAsciiSlug,
  normalizeWrapTags,
  slugSchema,
  strictPositiveIntSchema,
  taskCreateSchema,
  unwrapTags,
} from "../src/lib/validators";
import { safeUrlTransform } from "../src/lib/markdown-url";

test("strictPositiveIntSchema rejects booleans, empty strings, floats, and negatives", () => {
  const schema = strictPositiveIntSchema();
  assert.equal(schema.safeParse(1).success, true);
  assert.equal(schema.safeParse("42").success, true);
  assert.equal(schema.safeParse(true).success, false);
  assert.equal(schema.safeParse(false).success, false);
  assert.equal(schema.safeParse("").success, false);
  assert.equal(schema.safeParse("abc").success, false);
  assert.equal(schema.safeParse(0).success, false);
  assert.equal(schema.safeParse(-3).success, false);
  assert.equal(schema.safeParse(1.5).success, false);
});

test("taskCreateSchema rejects boolean assigneeId coercion", () => {
  const res = taskCreateSchema.safeParse({
    title: "测试任务",
    assigneeId: true,
  });
  assert.equal(res.success, false);
});

test("generateSafeAsciiSlug always yields valid slugSchema values for pure Chinese and mixed titles", () => {
  for (let i = 0; i < 50; i++) {
    const pureChinese = generateSafeAsciiSlug("中文实验报告：无任何英文字符！！！");
    assert.equal(slugSchema.safeParse(pureChinese).success, true, `Invalid slug: ${pureChinese}`);
    assert.match(pureChinese, /^doc-[0-9a-f]{6}$/);
  }
  const mixed = generateSafeAsciiSlug("Next.js 16 实战笔记");
  assert.equal(slugSchema.safeParse(mixed).success, true);
  assert.match(mixed, /^next-js-16-[0-9a-f]{6}$/);
});

test("normalizeWrapTags & unwrapTags prevent partial substring tag collisions", () => {
  const wrapped = normalizeWrapTags(["AI", "Next.js", "AI", "  Prisma  ", ""]);
  assert.equal(wrapped, ",AI,Next.js,Prisma,");
  assert.deepEqual(unwrapTags(wrapped), ["AI", "Next.js", "Prisma"]);
  assert.equal(wrapped.includes(",AI,"), true);
  assert.equal(wrapped.includes(",EMAIL,"), false);
});

test("safeUrlTransform blocks javascript:, data:, vbscript:, and protocol-relative //evil.com", () => {
  assert.equal(safeUrlTransform("https://nextjs.org/docs"), "https://nextjs.org/docs");
  assert.equal(safeUrlTransform("http://localhost:3000/teams"), "http://localhost:3000/teams");
  assert.equal(safeUrlTransform("mailto:test@shu.edu.cn"), "mailto:test@shu.edu.cn");
  assert.equal(safeUrlTransform("/docs/nextjs-rendering-strategies"), "/docs/nextjs-rendering-strategies");
  assert.equal(safeUrlTransform("#section-1"), "#section-1");

  assert.equal(safeUrlTransform("javascript:alert(1)"), "");
  assert.equal(safeUrlTransform("JAVASCRIPT:alert(1)"), "");
  assert.equal(safeUrlTransform("data:text/html,<script>alert(1)</script>"), "");
  assert.equal(safeUrlTransform("vbscript:msgbox(1)"), "");
  assert.equal(safeUrlTransform("//evil.com/phish"), "");
});
