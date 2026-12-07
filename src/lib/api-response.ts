import "server-only";
import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { ZodError } from "zod";
import {
  InvalidUtf8BodyError,
  PayloadTooLargeError,
  readBoundedUtf8Body,
} from "@/lib/security-core";
import {
  isoDatetimeSchema,
  MAX_PRISMA_INT32,
  MAX_SEARCH_QUERY_LENGTH,
  MAX_TAG_LENGTH,
} from "@/lib/validators";
import type { ApiErrorCode } from "@/types/api";

const MAX_JSON_BODY_BYTES = 256 * 1024; // 256KB 流式字节上限，防御 chunked 大载荷 OOM

export class AppError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: ApiErrorCode,
    message: string,
    public readonly details?: unknown,
    public readonly extraHeaders?: Record<string, string>
  ) {
    super(message);
    this.name = "AppError";
  }
}

export function okResponse<T>(
  data: T,
  options?: { status?: number; meta?: { total?: number; limit?: number; hasMore?: boolean } }
) {
  return NextResponse.json(
    {
      ok: true as const,
      data,
      ...(options?.meta ? { meta: options.meta } : {}),
    },
    {
      status: options?.status ?? 200,
      headers: {
        "Cache-Control": "no-store, max-age=0",
        Vary: "Cookie, Authorization",
      },
    }
  );
}

export function errorResponse(
  status: number,
  code: ApiErrorCode,
  message: string,
  details?: unknown,
  extraHeaders?: Record<string, string>
) {
  return NextResponse.json(
    {
      ok: false as const,
      error: {
        code,
        message,
        ...(details !== undefined ? { details } : {}),
      },
    },
    {
      status,
      headers: {
        "Cache-Control": "no-store, max-age=0",
        ...extraHeaders,
      },
    }
  );
}

export function parsePositiveIntId(raw: string, fieldName = "id"): number {
  if (!/^\d+$/.test(raw)) {
    throw new AppError(400, "VALIDATION_ERROR", `无效的 ${fieldName} 参数，必须为正整数`);
  }
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < 1 || value > MAX_PRISMA_INT32) {
    throw new AppError(400, "VALIDATION_ERROR", `无效的 ${fieldName} 参数，超出 32 位正整数范围`);
  }
  return value;
}

export function parseStrictIsoDateParam(raw: string | null, name: string): Date | undefined {
  if (raw === null || raw === "") return undefined;
  const parsed = isoDatetimeSchema.safeParse(raw);
  if (!parsed.success) {
    throw new AppError(
      400,
      "VALIDATION_ERROR",
      `查询参数 ${name} 必须为合法的 ISO-8601 时间（含时区，如 2026-12-01T00:00:00Z）`
    );
  }
  return new Date(parsed.data);
}

export function parseStrictBoolParam(raw: string | null, name: string): boolean {
  if (raw === null || raw === "") return false;
  if (raw === "true") return true;
  if (raw === "false") return false;
  throw new AppError(400, "VALIDATION_ERROR", `查询参数 ${name} 仅允许 true 或 false`);
}

export function parseBoundedTextParam(
  raw: string | null,
  name: string,
  maxLen = MAX_SEARCH_QUERY_LENGTH
): string | undefined {
  if (raw === null) return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (trimmed.length > maxLen) {
    throw new AppError(400, "VALIDATION_ERROR", `查询参数 ${name} 长度不能超过 ${maxLen} 个字符`);
  }
  return trimmed;
}

export function parseTagParam(raw: string | null): string | undefined {
  return parseBoundedTextParam(raw, "tag", MAX_TAG_LENGTH);
}

export async function parseJsonBody<T>(req: Request): Promise<T> {
  const rawContentType = req.headers.get("content-type") ?? "";
  const mediaType = rawContentType.split(";")[0]?.trim().toLowerCase() ?? "";
  if (mediaType !== "application/json") {
    throw new AppError(400, "VALIDATION_ERROR", "请求头 Content-Type 必须为 application/json");
  }

  let text: string;
  try {
    text = await readBoundedUtf8Body(req, MAX_JSON_BODY_BYTES);
  } catch (err) {
    if (err instanceof PayloadTooLargeError) {
      throw new AppError(413, "PAYLOAD_TOO_LARGE", err.message);
    }
    if (err instanceof InvalidUtf8BodyError) {
      throw new AppError(400, "VALIDATION_ERROR", err.message);
    }
    throw err;
  }

  try {
    return JSON.parse(text) as T;
  } catch {
    throw new AppError(400, "VALIDATION_ERROR", "请求体不是合法的 JSON 格式");
  }
}

export function handleApiError(err: unknown) {
  if (err instanceof AppError) {
    return errorResponse(err.status, err.code, err.message, err.details, err.extraHeaders);
  }

  if (err instanceof ZodError) {
    const firstIssue = err.issues[0];
    return errorResponse(
      400,
      "VALIDATION_ERROR",
      firstIssue?.message ?? "请求参数校验失败",
      err.issues.map((i) => ({ path: i.path.join("."), message: i.message }))
    );
  }

  if (err instanceof Prisma.PrismaClientValidationError) {
    console.warn("[PRISMA_VALIDATION_ERROR]", err.message);
    return errorResponse(400, "VALIDATION_ERROR", "请求数据格式不合法，已拒绝写入");
  }

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === "P2002") {
      return errorResponse(409, "CONFLICT", "存在唯一性冲突（例如编号、邮箱或文档标识已被占用）");
    }
    if (err.code === "P2025") {
      return errorResponse(404, "NOT_FOUND", "请求的资源不存在");
    }
    if (err.code === "P2003") {
      return errorResponse(
        409,
        "CONFLICT",
        "存在关联数据约束（外键指向的资源不存在，或该资源下仍有关联任务/文档/成员不可直接删除）"
      );
    }
    if (err.code === "P1008" || err.code === "P2028" || err.code === "P2034") {
      return errorResponse(503, "SERVICE_UNAVAILABLE", "数据库繁忙，请稍后重试");
    }
  }

  if (
    err instanceof Prisma.PrismaClientUnknownRequestError &&
    /database is locked|SQLITE_BUSY/i.test(err.message)
  ) {
    return errorResponse(503, "SERVICE_UNAVAILABLE", "数据库正忙，请稍后重试");
  }

  console.error("[API_ERROR]", err);
  return errorResponse(500, "INTERNAL_ERROR", "服务器内部错误，请稍后重试");
}
