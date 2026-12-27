import "server-only";
import { afterUpdate, pageMeta, readCursor } from "@/lib/pagination";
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
  cursor?: ReturnType<typeof readCursor>;
}

export async function listTasks(
  user: SafeUserDTO,
  filter: ListTasksFilter
) {
  await ensureSqlitePragmas();
  const limit = Math.min(Math.max(filter.limit ?? 50, 1), 100);
  const andConditions: Prisma.TaskWhereInput[] = [];

  if (user.role !== "ADMIN") {
    if (filter.teamId !== undefined && filter.teamId !== user.teamId) {
      throw new AppError(403, "FORBIDDEN", "普通成员无权查看其他课题组的任务");
    }
    if (filter.teamId !== undefined) {
      andConditions.push({ teamId: filter.teamId });
    } else {
      andConditions.push({
        OR: [{ teamId: user.teamId }, { creatorId: user.id }, { assigneeId: user.id }],
      });
    }
  } else if (filter.teamId !== undefined) {
    andConditions.push({ teamId: filter.teamId });
  }

  if (filter.status) andConditions.push({ status: filter.status });
  if (filter.priority) andConditions.push({ priority: filter.priority });
  if (filter.mine) {
    andConditions.push({ OR: [{ creatorId: user.id }, { assigneeId: user.id }] });
  }
  if (filter.assigneeId !== undefined) andConditions.push({ assigneeId: filter.assigneeId });
  if (filter.overdue) {
    andConditions.push({ status: { not: "DONE" }, dueDate: { lt: new Date() } });
  }
  if (filter.dueBefore) {
    andConditions.push({ status: { not: "DONE" }, dueDate: { lte: filter.dueBefore } });
  }
  if (filter.updatedAfter) {
    andConditions.push({ updatedAt: { gt: filter.updatedAfter } });
  }
  if (filter.q && filter.q.trim()) {
    const keyword = filter.q.trim();
    andConditions.push({
      OR: [{ title: { contains: keyword } }, { description: { contains: keyword } }],
    });
  }

  const baseWhere: Prisma.TaskWhereInput | undefined =
    andConditions.length > 0 ? { AND: andConditions } : undefined;

  const { cursor } = filter;
  let boundary: Prisma.TaskWhereInput | undefined;
  if (cursor) {
    boundary = cursor.dueDate
      ? { OR: [
          { dueDate: { gt: cursor.dueDate } },
          { dueDate: cursor.dueDate, ...afterUpdate(cursor) },
          { dueDate: null },
        ] }
      : { dueDate: null, ...afterUpdate(cursor) };
  }
  const [total, rows] = await prisma.$transaction([
    prisma.task.count({ where: baseWhere }),
    prisma.task.findMany({
      where: boundary ? { AND: [...andConditions, boundary] } : baseWhere,
      include: taskInclude,
      orderBy: [{ dueDate: { sort: "asc", nulls: "last" } }, { updatedAt: "desc" }, { id: "asc" }],
      take: limit + 1,
    }),
  ]);
  const last = rows[limit - 1];
  return {
    tasks: rows.slice(0, limit).map(serializeTask),
    ...pageMeta(total, limit, rows.length > limit
      ? { resource: "tasks", id: last.id, updatedAt: last.updatedAt, dueDate: last.dueDate }
      : null),
  };
}

export async function getTask(user: SafeUserDTO, id: number): Promise<TaskDTO> {
  await ensureSqlitePragmas();
  const task = await prisma.task.findUnique({ where: { id }, include: taskInclude });
  if (!task) throw new AppError(404, "NOT_FOUND", "任务不存在");
  if (
    user.role !== "ADMIN" && task.teamId !== user.teamId &&
    task.assigneeId !== user.id && task.creatorId !== user.id
  ) {
    throw new AppError(403, "FORBIDDEN", "无权读取此任务");
  }
  return serializeTask(task);
}

async function assertValidAssigneeInTeam(
  tx: Prisma.TransactionClient,
  assigneeId: number,
  teamId: number
): Promise<void> {
  const assignee = await tx.user.findUnique({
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

  return prisma.$transaction(async (tx) => {
    const teamExists = await tx.team.findUnique({
      where: { id: targetTeamId },
      select: { id: true },
    });
    if (!teamExists) {
      throw new AppError(400, "VALIDATION_ERROR", "目标课题组不存在");
    }

    if (input.assigneeId !== undefined && input.assigneeId !== null) {
      await assertValidAssigneeInTeam(tx, input.assigneeId, targetTeamId);
    }

    const created = await tx.task.create({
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
  });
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

  return prisma.$transaction(async (tx) => {
    const existing = await tx.task.findUnique({ where: { id: taskId } });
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
      await assertValidAssigneeInTeam(tx, input.assigneeId, existing.teamId);
    }

    const updated = await tx.task.update({
      where: { id: taskId },
      data: {
        // 即便两次更新落在同一毫秒，审批版本也必须向前推进。
        updatedAt: new Date(Math.max(Date.now(), existing.updatedAt.getTime() + 1)),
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
  });
}

/**
 * 事务原子化删除任务：仅任务创建者或 ADMIN 可删除，返回审计回执供作业 2 HITL 记录。
 */
export async function deleteTask(
  user: SafeUserDTO,
  taskId: number,
  expectedUpdatedAt?: Date
): Promise<{ deleted: true; id: number; title: string }> {
  await ensureSqlitePragmas();

  return prisma.$transaction(async (tx) => {
    const existing = await tx.task.findUnique({
      where: { id: taskId },
      select: { id: true, title: true, creatorId: true, updatedAt: true },
    });
    if (!existing) {
      throw new AppError(404, "NOT_FOUND", "任务不存在");
    }

    const canDelete = user.role === "ADMIN" || existing.creatorId === user.id;
    if (!canDelete) {
      throw new AppError(403, "FORBIDDEN", "仅任务创建者或管理员可删除任务");
    }

    if (expectedUpdatedAt && existing.updatedAt.getTime() !== expectedUpdatedAt.getTime()) {
      throw new AppError(409, "CONFLICT", "审批后任务已发生变化，请重新核对");
    }
    await tx.task.delete({ where: { id: taskId, updatedAt: expectedUpdatedAt } });
    return { deleted: true as const, id: existing.id, title: existing.title };
  });
}
