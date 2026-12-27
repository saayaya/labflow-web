import {
  handleApiError,
  okResponse,
  parseJsonBody,
  parsePositiveIntId,
} from "@/lib/api-response";
import { requireAuth } from "@/lib/auth";
import { isoDatetimeSchema, taskUpdateSchema } from "@/lib/validators";
import { deleteTask, getTask, updateTask } from "@/services/task.service";

export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(req: Request, context: RouteContext) {
  try {
    const { user } = await requireAuth(req);
    return okResponse(await getTask(user, parsePositiveIntId((await context.params).id, "taskId")));
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: Request, context: RouteContext) {
  try {
    const { user } = await requireAuth(req);
    const { id: rawId } = await context.params;
    const taskId = parsePositiveIntId(rawId, "taskId");
    const raw = await parseJsonBody<unknown>(req);
    const input = taskUpdateSchema.parse(raw);
    const updated = await updateTask(user, taskId, input);
    return okResponse(updated);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(req: Request, context: RouteContext) {
  try {
    const { user } = await requireAuth(req);
    const { id: rawId } = await context.params;
    const taskId = parsePositiveIntId(rawId, "taskId");
    const rawVersion = req.headers.get("X-Expected-Updated-At");
    const version = rawVersion === null ? undefined : new Date(isoDatetimeSchema.parse(rawVersion));
    const receipt = await deleteTask(user, taskId, version);
    return okResponse(receipt);
  } catch (err) {
    return handleApiError(err);
  }
}
