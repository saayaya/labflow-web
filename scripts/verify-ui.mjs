import assert from "node:assert/strict";
import { chromium } from "playwright";

// Real hydration, focus, request ordering and server writes, using only the isolated E2E DB.
export async function verifyUI(base, prisma, student) {
  const browser = await chromium.launch({
    channel: process.env.LABFLOW_BROWSER_CHANNEL || undefined,
    headless: true,
  });
  const page = await browser.newPage({ viewport: { width: 1152, height: 760 } });
  page.setDefaultTimeout(10000);
  const failures = [];
  page.on("pageerror", e => failures.push(e.message));
  page.on("console", e => {
    if (/Content Security Policy|Content-Security-Policy/i.test(e.text())) failures.push(e.text());
  });
  async function openWorkspace() {
    await page.goto(`${base}/login`);
    await page.getByRole("tab", { name: "账号登录" }).press("End");
    await page.getByLabel("一次性邀请码").waitFor();
    await page.getByRole("tab", { name: "新成员注册" }).press("Home");
    await page.locator("#email").fill("student@shu.edu.cn");
    await page.locator("#password").fill("Student123!");
    await page.getByRole("button", { name: "立即登录" }).click();
    await page.waitForURL(`${base}/workspace`);
  }
  const task = await prisma.task.create({
    data: {
      title: "浏览器保留任务时间精度", teamId: student.teamId, creatorId: student.id,
      dueDate: new Date("2026-12-31T15:59:56.789Z"),
    },
  });
  const doc = (slug, title, isPublic) => prisma.knowledgeDoc.create({
    data: {
      slug, title, isPublic, teamId: student.teamId, authorId: student.id,
      contentMd: isPublic ? "公开正文 A" : "私有正文 B",
    },
  });
  const a = await doc("browser-public", "浏览器公开文档", true);
  const b = await doc("browser-private", "浏览器私有文档", false);
  try {
    await page.goto(base);
    await page.getByRole("link", { name: "登录 / 注册" }).first().waitFor();
    await openWorkspace();
    await page.getByRole("button", { name: `编辑任务：${task.title}` }).click();
    await page.locator("#edit-task-title").fill("仅修改标题");
    const saved = page.waitForRequest(req => req.method() === "PATCH" && req.url().endsWith(`/tasks/${task.id}`));
    await page.getByRole("dialog").getByRole("button", { name: "保存修改" }).click();
    assert.deepEqual((await saved).postDataJSON(), { title: "仅修改标题" });
    await page.getByRole("dialog").waitFor({ state: "hidden" });
    assert.deepEqual((await prisma.task.findUnique({ where: { id: task.id } })).dueDate, task.dueDate);

    await page.locator("#ws-tab-tasks").press("End");
    await page.locator('#ws-tab-docs[aria-selected="true"]').waitFor();
    const choose = title => page.locator("aside button").filter({ hasText: title });
    await choose(a.title).click();
    const editor = page.locator("#doc-content");
    await page.locator('#doc-slug[value="browser-public"]').waitFor();
    await editor.fill("修改后的公开正文");
    const hold = Promise.withResolvers();
    const received = Promise.withResolvers();
    await page.route("**/api/v1/docs/browser-public", async route => {
      if (route.request().method() === "PATCH") {
        received.resolve();
        await hold.promise;
      }
      await route.continue();
    });
    await page.getByRole("button", { name: "保存修改" }).click();
    await Promise.race([
      received.promise,
      new Promise((_, reject) => setTimeout(() => reject(new Error("Missing PATCH")), 6000).unref()),
    ]);
    try {
      for (const control of [
        choose(b.title), editor, page.locator("#doc-title"),
        page.locator("#ws-tab-tasks"), page.locator("#ws-tab-teams"),
        page.getByRole("button", { name: "撰写新文档" }),
        page.getByRole("button", { name: `删除文档：${b.title}` }),
      ]) assert.ok(await control.isDisabled(), "Doc controls must stay locked until save completes");
    } finally {
      hold.resolve();
    }
    await page.getByText("文档已保存更新").waitFor();
    assert.ok(await page.locator("#ws-tab-tasks").isEnabled());
    assert.ok(await page.locator("#ws-tab-teams").isEnabled());
    await choose(b.title).click();
    await page.locator('#doc-slug[value="browser-private"]').waitFor();
    assert.equal(await editor.inputValue(), b.contentMd);
    assert.equal(await page.getByRole("checkbox", { name: /公开展示/ }).isChecked(), false);
    assert.equal((await prisma.knowledgeDoc.findUnique({ where: { id: a.id } })).contentMd, "修改后的公开正文");
    await page.locator("#doc-edit-tab").press("ArrowRight");
    await page.locator('#doc-preview-tab[aria-selected="true"]').waitFor();
    await page.locator("#doc-preview-tab").press("ArrowLeft");
    await editor.waitFor();
    await page.setViewportSize({ width: 390, height: 844 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    assert.deepEqual(failures, []);
    console.log("[PASS UI] CSP hydration, keyboard tabs, timestamp precision, delayed save interlock, phone viewport");
  } finally {
    if (failures.length) console.warn(failures.slice(0, 3));
    await browser.close();
  }
}
