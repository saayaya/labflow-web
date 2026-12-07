import "server-only";
import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
  sqlitePragmaMap?: WeakMap<PrismaClient, Promise<void>>;
};

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
  });

// 无论开发还是生产模式均复用单进程内全局唯一 PrismaClient，确保连接级 PRAGMA busy_timeout 不会漏配
globalForPrisma.prisma = prisma;

const pragmaMap = globalForPrisma.sqlitePragmaMap ?? new WeakMap<PrismaClient, Promise<void>>();
globalForPrisma.sqlitePragmaMap = pragmaMap;

/**
 * 按客户端实例绑定的单飞 Promise 锁初始化 SQLite WAL 日志与忙等待超时，
 * 防止冷启动并发请求重复下发 PRAGMA，并缓解本地与作业 2 MCP 并发访问锁冲突。
 */
export function ensureSqlitePragmas(): Promise<void> {
  let pending = pragmaMap.get(prisma);
  if (!pending) {
    pending = (async () => {
      try {
        await prisma.$queryRawUnsafe("PRAGMA journal_mode = WAL;");
        await prisma.$queryRawUnsafe("PRAGMA busy_timeout = 5000;");
      } catch (err) {
        pragmaMap.delete(prisma);
        console.warn("[prisma] SQLite pragma initialization skipped:", err);
      }
    })();
    pragmaMap.set(prisma, pending);
  }
  return pending;
}
