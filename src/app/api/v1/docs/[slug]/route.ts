import { handleApiError, okResponse, parseJsonBody } from "@/lib/api-response";
import { getOptionalAuth, requireAuth } from "@/lib/auth";
import { docUpdateSchema, docLookupSchema } from "@/lib/validators";
import { deleteDoc, getDocBySlug, updateDoc } from "@/services/doc.service";

export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ slug: string }>;
}

export async function GET(req: Request, context: RouteContext) {
  try {
    // 公开文档详情允许过期 Cookie 降级为访客视角（私有文档仍由 doc.service 返回 401，Bearer 仍严格 401）
    const authCtx = await getOptionalAuth(req, {
      enforceCsrf: false,
      ignoreInvalidCookie: true,
    });
    const { slug: rawSlug } = await context.params;
    const slug = docLookupSchema.parse(rawSlug);
    const doc = await getDocBySlug(authCtx?.user ?? null, slug);
    return okResponse(doc);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: Request, context: RouteContext) {
  try {
    const { user } = await requireAuth(req);
    const { slug: rawSlug } = await context.params;
    const slug = docLookupSchema.parse(rawSlug);
    const raw = await parseJsonBody<unknown>(req);
    const input = docUpdateSchema.parse(raw);
    const updated = await updateDoc(user, slug, input);
    return okResponse(updated);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(req: Request, context: RouteContext) {
  try {
    const { user } = await requireAuth(req);
    const { slug: rawSlug } = await context.params;
    const slug = docLookupSchema.parse(rawSlug);
    const receipt = await deleteDoc(user, slug);
    return okResponse(receipt);
  } catch (err) {
    return handleApiError(err);
  }
}
