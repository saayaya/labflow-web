import "server-only";
import { ensureSqlitePragmas, prisma } from "@/lib/prisma";
import type { TeamDTO } from "@/types/api";

export async function listTeams(q?: string): Promise<TeamDTO[]> {
  await ensureSqlitePragmas();
  const keyword = q?.trim();
  const rows = await prisma.team.findMany({
    where: keyword
      ? {
          OR: [
            { code: { contains: keyword } },
            { name: { contains: keyword } },
            { location: { contains: keyword } },
          ],
        }
      : undefined,
    orderBy: { id: "asc" },
    include: {
      _count: {
        select: {
          members: true,
          tasks: true,
          docs: { where: { isPublic: true } },
        },
      },
    },
  });

  return rows.map((t) => ({
    id: t.id,
    code: t.code,
    name: t.name,
    location: t.location,
    description: t.description,
    createdAt: t.createdAt.toISOString(),
    updatedAt: t.updatedAt.toISOString(),
    counts: {
      members: t._count.members,
      tasks: t._count.tasks,
      publicDocs: t._count.docs,
    },
  }));
}
