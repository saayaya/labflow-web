export type UserRole = "MEMBER" | "ADMIN";
export type TaskStatus = "TODO" | "IN_PROGRESS" | "DONE";
export type TaskPriority = "LOW" | "MEDIUM" | "HIGH";

export type ApiErrorCode =
  | "VALIDATION_ERROR"
  | "UNAUTHORIZED"
  | "TOKEN_EXPIRED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "CONFLICT"
  | "PAYLOAD_TOO_LARGE"
  | "TOO_MANY_REQUESTS"
  | "SERVICE_UNAVAILABLE"
  | "INTERNAL_ERROR";

export interface ApiSuccess<T> {
  ok: true;
  data: T;
  meta?: {
    total?: number;
    limit?: number;
    hasMore?: boolean;
    nextCursor?: string | null;
  };
}

export interface ApiFailure {
  ok: false;
  error: {
    code: ApiErrorCode;
    message: string;
    details?: unknown;
  };
}

export type ApiResponse<T> = ApiSuccess<T> | ApiFailure;

export interface SafeUserDTO {
  id: number;
  email?: string;
  name: string;
  role: UserRole;
  teamId: number;
  team?: {
    id: number;
    code: string;
    name: string;
  };
}

export interface TeamDTO {
  id: number;
  code: string;
  name: string;
  location: string;
  description: string;
  createdAt: string;
  updatedAt: string;
  counts?: {
    members: number;
    tasks: number;
    publicDocs: number;
  };
}

export interface TaskDTO {
  id: number;
  title: string;
  description: string;
  status: TaskStatus;
  priority: TaskPriority;
  dueDate: string | null;
  teamId: number;
  creatorId: number;
  assigneeId: number | null;
  createdAt: string;
  updatedAt: string;
  team?: { id: number; code: string; name: string };
  creator?: { id: number; name: string };
  assignee?: { id: number; name: string } | null;
}

export interface DocSummaryDTO {
  id: number;
  slug: string;
  title: string;
  excerpt: string;
  tags: string[];
  isPublic: boolean;
  teamId: number;
  authorId: number;
  createdAt: string;
  updatedAt: string;
  team?: { id: number; code: string; name: string };
  author?: { id: number; name: string };
}

export interface DocDetailDTO extends Omit<DocSummaryDTO, "excerpt"> {
  contentMd: string;
}
