import "server-only";
import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { ZodError } from "zod";
import type { ApiErrorCode } from "@/types/api";

export class AppError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: ApiErrorCode,
    message: string,
    public readonly details?: unknown
  ) {
    super(message);
    this.name = "AppError";
  }
}

export function okResponse<T>(
  data: T,
  options?: { status?: number; meta?: { total?: number; limit?: number } }
) {
  return NextResponse.json(
    {
      ok: true as const,
      data,
      ...(options?.meta ? { meta: options.meta } : {}),
    },
    { status: options?.status ?? 200 }
  );
}

export function errorResponse(
  status: number,
  code: ApiErrorCode,
  message: string,
  details?: unknown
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
    { status }
  );
}

export function parsePositiveIntId(raw: string, fieldName = "id"): number {
  if (!/^\d+$/.test(raw)) {
    throw new AppError(400, "VALIDATION_ERROR", `无效的 ${fieldName} 参数，必须为正整数`);
  }
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new AppError(400, "VALIDATION_ERROR", `无效的 ${fieldName} 参数，超出安全整数范围`);
  }
  return value;
}

export async function parseJsonBody<T>(req: Request): Promise<T> {
  const contentType = req.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().startsWith("application/json")) {
    throw new AppError(400, "VALIDATION_ERROR", "请求头 Content-Type 必须为 application/json");
  }
  try {
    return (await req.json()) as T;
  } catch {
    throw new AppError(400, "VALIDATION_ERROR", "请求体不是合法的 JSON 格式");
  }
}

export function handleApiError(err: unknown) {
  if (err instanceof AppError) {
    return errorResponse(err.status, err.code, err.message, err.details);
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
  }

  console.error("[API_ERROR]", err);
  return errorResponse(500, "INTERNAL_ERROR", "服务器内部错误，请稍后重试");
}
