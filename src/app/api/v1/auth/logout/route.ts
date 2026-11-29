import { handleApiError, okResponse } from "@/lib/api-response";
import { assertSameOriginForCookieMutation, clearAuthCookie } from "@/lib/auth";

export const dynamic = "force-dynamic";

/**
 * 登出接口专门操作浏览器 Cookie，无条件执行封闭式同源 CSRF 校验，
 * 不允许凭任意未验签 Authorization 头跳过同源检查。
 */
export async function POST(req: Request) {
  try {
    assertSameOriginForCookieMutation(req);
    const res = okResponse({ loggedOut: true });
    clearAuthCookie(res, req);
    return res;
  } catch (err) {
    return handleApiError(err);
  }
}
