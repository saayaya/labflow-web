import { ensureSqlitePragmas, prisma } from "@/lib/prisma";
import { handleApiError, okResponse } from "@/lib/api-response";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await ensureSqlitePragmas();
    await prisma.$queryRaw`SELECT 1`;
    const [teamCount, taskCount, publicDocCount] = await Promise.all([
      prisma.team.count(),
      prisma.task.count(),
      prisma.knowledgeDoc.count({ where: { isPublic: true } }),
    ]);

    return okResponse({
      status: "ok",
      db: "connected",
      counts: {
        teams: teamCount,
        tasks: taskCount,
        publicDocs: publicDocCount,
      },
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    return handleApiError(err);
  }
}
