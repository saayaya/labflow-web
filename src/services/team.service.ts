import "server-only";
import { pageMeta } from "@/lib/pagination";
import { ensureSqlitePragmas, prisma } from "@/lib/prisma";
import { AppError } from "@/lib/api-response";
import type { TeamDTO } from "@/types/api";

export async function listTeams(q?: string, cursorId?: number, limit = 200) {
  await ensureSqlitePragmas();
  const keyword = q?.trim();
  const where = keyword
    ? { OR: [
        { code: { contains: keyword } },
        { name: { contains: keyword } },
        { location: { contains: keyword } },
      ] }
    : {};
  const [total, rows] = await prisma.$transaction([
    prisma.team.count({ where }),
    prisma.team.findMany({
      where: { ...where, id: cursorId ? { gt: cursorId } : undefined },
      orderBy: { id: "asc" },
      take: limit + 1,
      include: {
        _count: {
          select: { members: true, tasks: true, docs: { where: { isPublic: true } } },
        },
      },
    }),
  ]);

  const teams: TeamDTO[] = rows.slice(0, limit).map((t) => ({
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
  return { teams, ...pageMeta(total, limit, rows.length > limit
    ? { resource: "teams", id: rows[limit - 1].id }
    : null) };
}

export async function createTeam(input: {
  code: string;
  name: string;
  location: string;
  description: string;
}): Promise<TeamDTO> {
  await ensureSqlitePragmas();
  const created = await prisma.team.create({
    data: {
      code: input.code,
      name: input.name,
      location: input.location,
      description: input.description,
    },
  });
  return {
    id: created.id,
    code: created.code,
    name: created.name,
    location: created.location,
    description: created.description,
    createdAt: created.createdAt.toISOString(),
    updatedAt: created.updatedAt.toISOString(),
    counts: { members: 0, tasks: 0, publicDocs: 0 },
  };
}

export async function updateTeam(
  id: number,
  input: {
    code: string;
    name: string;
    location: string;
    description: string;
  }
): Promise<TeamDTO> {
  await ensureSqlitePragmas();
  const updated = await prisma.team.update({
    where: { id },
    data: {
      code: input.code,
      name: input.name,
      location: input.location,
      description: input.description,
    },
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
  return {
    id: updated.id,
    code: updated.code,
    name: updated.name,
    location: updated.location,
    description: updated.description,
    createdAt: updated.createdAt.toISOString(),
    updatedAt: updated.updatedAt.toISOString(),
    counts: {
      members: updated._count.members,
      tasks: updated._count.tasks,
      publicDocs: updated._count.docs,
    },
  };
}

/**
 * 事务原子化删除空课题组：单事务内完成存在性与关联统计检查并执行删除，消除 TOCTOU 竞态，
 * 同时底层由 onDelete: Restrict 外键约束双重兜底。
 */
export async function deleteTeam(id: number): Promise<{
  deleted: true;
  id: number;
  code: string;
  name: string;
}> {
  await ensureSqlitePragmas();
  return prisma.$transaction(async (tx) => {
    const existing = await tx.team.findUnique({
      where: { id },
      include: {
        _count: {
          select: { members: true, tasks: true, docs: true },
        },
      },
    });
    if (!existing) {
      throw new AppError(404, "NOT_FOUND", "课题组不存在");
    }

    const { members, tasks, docs } = existing._count;
    if (members > 0 || tasks > 0 || docs > 0) {
      throw new AppError(
        409,
        "CONFLICT",
        `该课题组下仍有 ${members} 名成员、${tasks} 条任务、${docs} 篇文档，请先清理或迁移后再删除`
      );
    }

    await tx.team.delete({ where: { id } });
    return {
      deleted: true as const,
      id: existing.id,
      code: existing.code,
      name: existing.name,
    };
  });
}
