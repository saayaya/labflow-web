import "server-only";
import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
  sqlitePragmasPromise?: Promise<void>;
};

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
  });

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}

/**
 * 使用单飞 Promise 锁初始化 SQLite WAL 日志与忙等待超时，
 * 防止冷启动并发请求重复下发 PRAGMA，并缓解本地与作业 2 MCP 并发访问锁冲突。
 */
export function ensureSqlitePragmas(): Promise<void> {
  if (!globalForPrisma.sqlitePragmasPromise) {
    globalForPrisma.sqlitePragmasPromise = (async () => {
      try {
        await prisma.$queryRawUnsafe("PRAGMA journal_mode = WAL;");
        await prisma.$queryRawUnsafe("PRAGMA busy_timeout = 5000;");
      } catch (err) {
        globalForPrisma.sqlitePragmasPromise = undefined;
        console.warn("[prisma] SQLite pragma initialization skipped:", err);
      }
    })();
  }
  return globalForPrisma.sqlitePragmasPromise;
}
