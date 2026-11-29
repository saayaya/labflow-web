import "server-only";
import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
  sqlitePragmasReady?: boolean;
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
 * 启用 SQLite WAL 日志与忙等待超时，缓解本地网页与作业 2 MCP 服务并发读写时的 SQLITE_BUSY 锁冲突。
 */
export async function ensureSqlitePragmas(): Promise<void> {
  if (globalForPrisma.sqlitePragmasReady) return;
  try {
    await prisma.$queryRawUnsafe("PRAGMA journal_mode = WAL;");
    await prisma.$queryRawUnsafe("PRAGMA busy_timeout = 5000;");
    globalForPrisma.sqlitePragmasReady = true;
  } catch (err) {
    console.warn("[prisma] SQLite pragma initialization skipped:", err);
  }
}
