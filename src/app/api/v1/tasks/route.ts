import { parseListLimit, readCursor } from "@/lib/pagination";
import {
  handleApiError,
  okResponse,
  parseBoundedTextParam,
  parseJsonBody,
  parsePositiveIntId,
  parseStrictBoolParam,
  parseStrictIsoDateParam,
} from "@/lib/api-response";
import { requireAuth } from "@/lib/auth";
import { taskCreateSchema, taskPriorityEnum, taskStatusEnum } from "@/lib/validators";
import { createTask, listTasks } from "@/services/task.service";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const { user } = await requireAuth(req);
    const sp = new URL(req.url).searchParams;

    const rawTeamId = sp.get("teamId");
    const rawAssigneeId = sp.get("assigneeId");
    const rawStatus = sp.get("status");
    const rawPriority = sp.get("priority");

    const { tasks, ...meta } = await listTasks(user, {
      teamId: rawTeamId ? parsePositiveIntId(rawTeamId, "teamId") : undefined,
      assigneeId: rawAssigneeId ? parsePositiveIntId(rawAssigneeId, "assigneeId") : undefined,
      status: rawStatus ? taskStatusEnum.parse(rawStatus) : undefined,
      priority: rawPriority ? taskPriorityEnum.parse(rawPriority) : undefined,
      mine: parseStrictBoolParam(sp.get("mine"), "mine"),
      overdue: parseStrictBoolParam(sp.get("overdue"), "overdue"),
      dueBefore: parseStrictIsoDateParam(sp.get("dueBefore"), "dueBefore"),
      updatedAfter: parseStrictIsoDateParam(sp.get("updatedAfter"), "updatedAfter"),
      q: parseBoundedTextParam(sp.get("q"), "q"),
      cursor: readCursor("tasks", sp.get("cursor")),
      limit: parseListLimit(sp, 50, 100),
    });

    return okResponse(tasks, { meta });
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
