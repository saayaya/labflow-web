import "server-only";
import type { Prisma } from "@prisma/client";
import { ensureSqlitePragmas, prisma } from "@/lib/prisma";
import { AppError } from "@/lib/api-response";
import type { SafeUserDTO, TaskDTO, TaskPriority, TaskStatus } from "@/types/api";

const taskInclude = {
  team: { select: { id: true, code: true, name: true } },
  creator: { select: { id: true, name: true } },
  assignee: { select: { id: true, name: true } },
} satisfies Prisma.TaskInclude;

type TaskWithRelations = Prisma.TaskGetPayload<{ include: typeof taskInclude }>;

function serializeTask(t: TaskWithRelations): TaskDTO {
  return {
    id: t.id,
    title: t.title,
    description: t.description,
    status: t.status as TaskStatus,
    priority: t.priority as TaskPriority,
    dueDate: t.dueDate ? t.dueDate.toISOString() : null,
    teamId: t.teamId,
    creatorId: t.creatorId,
    assigneeId: t.assigneeId,
    createdAt: t.createdAt.toISOString(),
    updatedAt: t.updatedAt.toISOString(),
    team: t.team,
    creator: t.creator,
    assignee: t.assignee,
  };
}

export interface ListTasksFilter {
  teamId?: number;
  status?: TaskStatus;
  priority?: TaskPriority;
  mine?: boolean;
  assigneeId?: number;
  overdue?: boolean;
  dueBefore?: Date;
  updatedAfter?: Date;
  q?: string;
  limit?: number;
}

export async function listTasks(
  user: SafeUserDTO,
  filter: ListTasksFilter
): Promise<{ tasks: TaskDTO[]; limit: number }> {
  await ensureSqlitePragmas();
  const limit = Math.min(Math.max(filter.limit ?? 50, 1), 100);
  const andConditions: Prisma.TaskWhereInput[] = [];

  // 严格 RBAC 作用域隔离：MEMBER 仅能看本组或本人创建/被指派的任务
  if (user.role !== "ADMIN") {
    if (filter.teamId !== undefined && filter.teamId !== user.teamId) {
      throw new AppError(403, "FORBIDDEN", "普通成员无权查看其他课题组的任务");
    }
    andConditions.push({
      OR: [{ teamId: user.teamId }, { creatorId: user.id }, { assigneeId: user.id }],
    });
  } else if (filter.teamId !== undefined) {
    andConditions.push({ teamId: filter.teamId });
  }

  if (filter.status) {
    andConditions.push({ status: filter.status });
  }
  if (filter.priority) {
    andConditions.push({ priority: filter.priority });
  }
  if (filter.mine) {
    andConditions.push({
      OR: [{ creatorId: user.id }, { assigneeId: user.id }],
    });
  }
  if (filter.assigneeId !== undefined) {
    andConditions.push({ assigneeId: filter.assigneeId });
  }
  if (filter.overdue) {
    andConditions.push({
      status: { not: "DONE" },
      dueDate: { lt: new Date() },
    });
  }
  if (filter.dueBefore) {
    andConditions.push({
      status: { not: "DONE" },
      dueDate: { lte: filter.dueBefore },
    });
  }
  if (filter.updatedAfter) {
    andConditions.push({
      updatedAt: { gt: filter.updatedAfter },
    });
  }
  if (filter.q && filter.q.trim()) {
    const keyword = filter.q.trim();
    andConditions.push({
      OR: [{ title: { contains: keyword } }, { description: { contains: keyword } }],
    });
  }

  // 修复 SQLite ORDER BY dueDate ASC 默认 NULLS FIRST 缺陷：
  // 先查有截止时间的任务（按到期升序优先展示逾期与临期任务），若数量不足 limit 再补齐无截止时间任务（按更新时间倒序）。
  const baseWhere: Prisma.TaskWhereInput | undefined =
    andConditions.length > 0 ? { AND: andConditions } : undefined;

  const datedRows = await prisma.task.findMany({
    where: baseWhere ? { AND: [baseWhere, { dueDate: { not: null } }] } : { dueDate: { not: null } },
    include: taskInclude,
    orderBy: [{ dueDate: "asc" }, { updatedAt: "desc" }],
    take: limit,
  });

  const remaining = limit - datedRows.length;
  const undatedRows =
    remaining > 0 && !filter.overdue && !filter.dueBefore
      ? await prisma.task.findMany({
          where: baseWhere ? { AND: [baseWhere, { dueDate: null }] } : { dueDate: null },
          include: taskInclude,
          orderBy: { updatedAt: "desc" },
          take: remaining,
        })
      : [];

  return { tasks: [...datedRows, ...undatedRows].map(serializeTask), limit };
}

async function assertValidAssigneeInTeam(assigneeId: number, teamId: number): Promise<void> {
  const assignee = await prisma.user.findUnique({
    where: { id: assigneeId },
    select: { id: true, teamId: true },
  });
  if (!assignee) {
    throw new AppError(400, "VALIDATION_ERROR", "指定的负责人不存在");
  }
  if (assignee.teamId !== teamId) {
    throw new AppError(403, "FORBIDDEN", "任务只能指派给目标课题组的同组成员");
  }
}

export async function createTask(
  user: SafeUserDTO,
  input: {
    title: string;
    description: string;
    status: TaskStatus;
    priority: TaskPriority;
    dueDate?: string | null;
    teamId?: number;
    assigneeId?: number | null;
  }
): Promise<TaskDTO> {
  await ensureSqlitePragmas();

  let targetTeamId: number;
  if (user.role === "ADMIN") {
    targetTeamId = input.teamId ?? user.teamId;
  } else {
    if (input.teamId !== undefined && input.teamId !== user.teamId) {
      throw new AppError(403, "FORBIDDEN", "普通成员不可跨课题组创建任务");
    }
    targetTeamId = user.teamId;
  }

  const teamExists = await prisma.team.findUnique({
    where: { id: targetTeamId },
    select: { id: true },
  });
  if (!teamExists) {
    throw new AppError(400, "VALIDATION_ERROR", "目标课题组不存在");
  }

  if (input.assigneeId !== undefined && input.assigneeId !== null) {
    await assertValidAssigneeInTeam(input.assigneeId, targetTeamId);
  }

  const created = await prisma.task.create({
    data: {
      title: input.title,
      description: input.description,
      status: input.status,
      priority: input.priority,
      dueDate: input.dueDate ? new Date(input.dueDate) : null,
      teamId: targetTeamId,
      creatorId: user.id,
      assigneeId: input.assigneeId ?? null,
    },
    include: taskInclude,
  });

  return serializeTask(created);
}

export async function updateTask(
  user: SafeUserDTO,
  taskId: number,
  input: {
    title?: string;
    description?: string;
    status?: TaskStatus;
    priority?: TaskPriority;
    dueDate?: string | null;
    assigneeId?: number | null;
  }
): Promise<TaskDTO> {
  await ensureSqlitePragmas();

  const existing = await prisma.task.findUnique({
    where: { id: taskId },
  });
  if (!existing) {
    throw new AppError(404, "NOT_FOUND", "任务不存在");
  }

  const canEdit =
    user.role === "ADMIN" ||
    existing.creatorId === user.id ||
    existing.assigneeId === user.id;
  if (!canEdit) {
    throw new AppError(403, "FORBIDDEN", "仅任务创建者、被指派人或管理员可更新此任务");
  }

  if (input.assigneeId !== undefined && input.assigneeId !== null) {
    await assertValidAssigneeInTeam(input.assigneeId, existing.teamId);
  }

  const updated = await prisma.task.update({
    where: { id: taskId },
    data: {
      ...(input.title !== undefined ? { title: input.title } : {}),
      ...(input.description !== undefined ? { description: input.description } : {}),
      ...(input.status !== undefined ? { status: input.status } : {}),
      ...(input.priority !== undefined ? { priority: input.priority } : {}),
      ...(input.dueDate !== undefined
        ? { dueDate: input.dueDate ? new Date(input.dueDate) : null }
        : {}),
      ...(input.assigneeId !== undefined ? { assigneeId: input.assigneeId } : {}),
    },
    include: taskInclude,
  });

  return serializeTask(updated);
}

/**
 * 严格权限：仅任务创建者或 ADMIN 可删除（被指派人无权擅自删除任务）；返回审计回执供作业 2 HITL 记录。
 */
export async function deleteTask(
  user: SafeUserDTO,
  taskId: number
): Promise<{ deleted: true; id: number; title: string }> {
  await ensureSqlitePragmas();

  const existing = await prisma.task.findUnique({
    where: { id: taskId },
    select: { id: true, title: true, creatorId: true },
  });
  if (!existing) {
    throw new AppError(404, "NOT_FOUND", "任务不存在");
  }

  const canDelete = user.role === "ADMIN" || existing.creatorId === user.id;
  if (!canDelete) {
    throw new AppError(403, "FORBIDDEN", "仅任务创建者或管理员可删除任务");
  }

  await prisma.task.delete({ where: { id: taskId } });
  return { deleted: true, id: existing.id, title: existing.title };
}
