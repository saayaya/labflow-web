import {
  AppError,
  handleApiError,
  okResponse,
  parseJsonBody,
  parsePositiveIntId,
} from "@/lib/api-response";
import { requireAuth } from "@/lib/auth";
import { taskCreateSchema, taskPriorityEnum, taskStatusEnum } from "@/lib/validators";
import { createTask, listTasks } from "@/services/task.service";

export const dynamic = "force-dynamic";

function parseIsoDateParam(raw: string | null, name: string): Date | undefined {
  if (!raw) return undefined;
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) {
    throw new AppError(400, "VALIDATION_ERROR", `查询参数 ${name} 不是合法的 ISO-8601 时间`);
  }
  return d;
}

export async function GET(req: Request) {
  try {
    const { user } = await requireAuth(req);
    const sp = new URL(req.url).searchParams;

    const rawTeamId = sp.get("teamId");
    const rawAssigneeId = sp.get("assigneeId");
    const rawStatus = sp.get("status");
    const rawPriority = sp.get("priority");
    const rawLimit = sp.get("limit");

    const { tasks, limit } = await listTasks(user, {
      teamId: rawTeamId ? parsePositiveIntId(rawTeamId, "teamId") : undefined,
      assigneeId: rawAssigneeId ? parsePositiveIntId(rawAssigneeId, "assigneeId") : undefined,
      status: rawStatus ? taskStatusEnum.parse(rawStatus) : undefined,
      priority: rawPriority ? taskPriorityEnum.parse(rawPriority) : undefined,
      mine: sp.get("mine") === "true",
      overdue: sp.get("overdue") === "true",
      dueBefore: parseIsoDateParam(sp.get("dueBefore"), "dueBefore"),
      updatedAfter: parseIsoDateParam(sp.get("updatedAfter"), "updatedAfter"),
      q: sp.get("q") ?? undefined,
      limit: rawLimit ? parsePositiveIntId(rawLimit, "limit") : undefined,
    });

    return okResponse(tasks, { meta: { total: tasks.length, limit } });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: Request) {
  try {
    const { user } = await requireAuth(req);
    const raw = await parseJsonBody<unknown>(req);
    const input = taskCreateSchema.parse(raw);
    const created = await createTask(user, input);
    return okResponse(created, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
