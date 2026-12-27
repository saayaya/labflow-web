import { closeSync, mkdirSync, openSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const url = process.env.DATABASE_URL;
if (!url?.startsWith("file:") || !url.slice(5).split("?")[0]) {
  throw new Error("Expected DATABASE_URL=file:./dev.db or an absolute SQLite file URL");
}
// Prisma resolves relative SQLite URLs against the schema, not the shell cwd.
const path = url.startsWith("file://")
  ? fileURLToPath(url)
  : resolve(import.meta.dirname, "../prisma", url.slice(5).split("?")[0]);
mkdirSync(dirname(path), { recursive: true });
try {
  closeSync(openSync(path, "wx", 0o600));
} catch (error) {
  if (error.code !== "EEXIST") throw error;
}
execFileSync(process.execPath, [require.resolve("prisma/build/index.js"), "migrate", "deploy"], {
  cwd: resolve(import.meta.dirname, ".."),
  stdio: "inherit",
});
