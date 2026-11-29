import { handleApiError, okResponse } from "@/lib/api-response";
import { assertSameOriginForCookieMutation, clearAuthCookie } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    // 即使登出接口也强制同源 Origin 校验，防御 Logout CSRF
    if (!req.headers.get("authorization")) {
      assertSameOriginForCookieMutation(req);
    }
    const res = okResponse({ loggedOut: true });
    clearAuthCookie(res, req);
    return res;
  } catch (err) {
    return handleApiError(err);
  }
}
