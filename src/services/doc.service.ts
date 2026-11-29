import "server-only";
import { Prisma } from "@prisma/client";
import { ensureSqlitePragmas, prisma } from "@/lib/prisma";
import { AppError } from "@/lib/api-response";
import { generateSafeAsciiSlug, normalizeWrapTags, unwrapTags } from "@/lib/validators";
import type { DocDetailDTO, DocSummaryDTO, SafeUserDTO } from "@/types/api";

const docInclude = {
  team: { select: { id: true, code: true, name: true } },
  author: { select: { id: true, name: true } },
} satisfies Prisma.KnowledgeDocInclude;

type DocWithRelations = Prisma.KnowledgeDocGetPayload<{ include: typeof docInclude }>;

function makeExcerpt(md: string, maxLen = 200): string {
  const plain = md
    .replace(/```[\s\S]*?```/g, "[代码块]")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/[>*_~|]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return plain.length > maxLen ? `${plain.slice(0, maxLen)}…` : plain;
}

function serializeSummary(d: DocWithRelations): DocSummaryDTO {
  return {
    id: d.id,
    slug: d.slug,
    title: d.title,
    excerpt: makeExcerpt(d.contentMd),
    tags: unwrapTags(d.tags),
    isPublic: d.isPublic,
    teamId: d.teamId,
    authorId: d.authorId,
    createdAt: d.createdAt.toISOString(),
    updatedAt: d.updatedAt.toISOString(),
    team: d.team,
    author: d.author,
  };
}

function serializeDetail(d: DocWithRelations): DocDetailDTO {
  return {
    id: d.id,
    slug: d.slug,
    title: d.title,
    contentMd: d.contentMd,
    tags: unwrapTags(d.tags),
    isPublic: d.isPublic,
    teamId: d.teamId,
    authorId: d.authorId,
    createdAt: d.createdAt.toISOString(),
    updatedAt: d.updatedAt.toISOString(),
    team: d.team,
    author: d.author,
  };
}

function buildVisibilityWhere(user: SafeUserDTO | null): Prisma.KnowledgeDocWhereInput | undefined {
  if (!user) return { isPublic: true };
  if (user.role === "ADMIN") return undefined;
  return {
    OR: [{ isPublic: true }, { authorId: user.id }, { teamId: user.teamId }],
  };
}

export interface ListDocsFilter {
  q?: string;
  tag?: string;
  teamId?: number;
  updatedAfter?: Date;
  limit?: number;
}

/**
 * 提取当前用户可见文档池的全部标签（供 /docs 页保持稳定标签栏，选中单标签后不丢失其他标签）。
 */
export async function listVisibleTags(user: SafeUserDTO | null): Promise<string[]> {
  await ensureSqlitePragmas();
  const rows = await prisma.knowledgeDoc.findMany({
    where: buildVisibilityWhere(user),
    select: { tags: true },
    orderBy: { updatedAt: "desc" },
    take: 200,
  });
  return Array.from(new Set(rows.flatMap((r) => unwrapTags(r.tags)))).slice(0, 20);
}

export async function listDocs(
  user: SafeUserDTO | null,
  filter: ListDocsFilter
): Promise<{ docs: DocSummaryDTO[]; limit: number }> {
  await ensureSqlitePragmas();
  const limit = Math.min(Math.max(filter.limit ?? 20, 1), 100);
  const andConditions: Prisma.KnowledgeDocWhereInput[] = [];

  const visibility = buildVisibilityWhere(user);
  if (visibility) andConditions.push(visibility);

  if (filter.teamId !== undefined) {
    andConditions.push({ teamId: filter.teamId });
  }

  if (filter.tag && filter.tag.trim()) {
    const cleanTag = filter.tag.trim().replace(/[,，]/g, "");
    if (cleanTag) {
      andConditions.push({ tags: { contains: `,${cleanTag},` } });
    }
  }

  if (filter.q && filter.q.trim()) {
    const kw = filter.q.trim();
    andConditions.push({
      OR: [
        { title: { contains: kw } },
        { contentMd: { contains: kw } },
        { tags: { contains: kw } },
      ],
    });
  }

  if (filter.updatedAfter) {
    andConditions.push({ updatedAt: { gt: filter.updatedAfter } });
  }

  const rows = await prisma.knowledgeDoc.findMany({
    where: andConditions.length > 0 ? { AND: andConditions } : undefined,
    include: docInclude,
    orderBy: { updatedAt: "desc" },
    take: limit,
  });

  return { docs: rows.map(serializeSummary), limit };
}

export async function getDocBySlug(
  user: SafeUserDTO | null,
  slug: string
): Promise<DocDetailDTO> {
  await ensureSqlitePragmas();
  const doc = await prisma.knowledgeDoc.findUnique({
    where: { slug },
    include: docInclude,
  });

  if (!doc) {
    throw new AppError(404, "NOT_FOUND", "请求的知识文档不存在");
  }

  if (!doc.isPublic) {
    if (!user) {
      throw new AppError(401, "UNAUTHORIZED", "该文档为课题组私有文档，请登录后查看");
    }
    const allowed =
      user.role === "ADMIN" || doc.authorId === user.id || doc.teamId === user.teamId;
    if (!allowed) {
      throw new AppError(403, "FORBIDDEN", "您无权访问其他课题组的私有文档");
    }
  }

  return serializeDetail(doc);
}

export async function createDoc(
  user: SafeUserDTO,
  input: {
    title: string;
    slug?: string;
    contentMd: string;
    tags: string[] | string;
    isPublic: boolean;
    teamId?: number;
  }
): Promise<DocDetailDTO> {
  await ensureSqlitePragmas();

  let targetTeamId: number;
  if (user.role === "ADMIN") {
    targetTeamId = input.teamId ?? user.teamId;
  } else {
    if (input.teamId !== undefined && input.teamId !== user.teamId) {
      throw new AppError(403, "FORBIDDEN", "普通成员不可跨课题组创建文档");
    }
    targetTeamId = user.teamId;
  }

  const teamExists = await prisma.team.findUnique({
    where: { id: targetTeamId },
    select: { id: true },
  });
  if (!teamExists) {
    throw new AppError(400, "VALIDATION_ERROR", "目标课题组不存在");
  }

  const wrappedTags = normalizeWrapTags(input.tags);
  const maxAttempts = input.slug ? 1 : 3;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const finalSlug = input.slug ?? generateSafeAsciiSlug(input.title);
    try {
      const created = await prisma.knowledgeDoc.create({
        data: {
          slug: finalSlug,
          title: input.title,
          contentMd: input.contentMd,
          tags: wrappedTags,
          isPublic: input.isPublic,
          teamId: targetTeamId,
          authorId: user.id,
        },
        include: docInclude,
      });
      return serializeDetail(created);
    } catch (err) {
      const isSlugCollision =
        err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002";
      if (!input.slug && isSlugCollision && attempt < maxAttempts) {
        continue;
      }
      throw err;
    }
  }

  throw new AppError(500, "INTERNAL_ERROR", "文档标识生成失败，请稍后重试");
}

/**
 * 冻结 slug 不可变性（保证作业 2 LLM Wiki 引用链接永不 404），仅作者或 ADMIN 可更新。
 */
export async function updateDoc(
  user: SafeUserDTO,
  slug: string,
  input: {
    title?: string;
    contentMd?: string;
    tags?: string[] | string;
    isPublic?: boolean;
  }
): Promise<DocDetailDTO> {
  await ensureSqlitePragmas();
  const existing = await prisma.knowledgeDoc.findUnique({ where: { slug } });
  if (!existing) {
    throw new AppError(404, "NOT_FOUND", "文档不存在");
  }

  const canEdit = user.role === "ADMIN" || existing.authorId === user.id;
  if (!canEdit) {
    throw new AppError(403, "FORBIDDEN", "仅文档作者或管理员可编辑此文档");
  }

  const updated = await prisma.knowledgeDoc.update({
    where: { id: existing.id },
    data: {
      ...(input.title !== undefined ? { title: input.title } : {}),
      ...(input.contentMd !== undefined ? { contentMd: input.contentMd } : {}),
      ...(input.tags !== undefined ? { tags: normalizeWrapTags(input.tags) } : {}),
      ...(input.isPublic !== undefined ? { isPublic: input.isPublic } : {}),
    },
    include: docInclude,
  });

  return serializeDetail(updated);
}

export async function deleteDoc(
  user: SafeUserDTO,
  slug: string
): Promise<{ deleted: true; id: number; slug: string; title: string }> {
  await ensureSqlitePragmas();
  const existing = await prisma.knowledgeDoc.findUnique({
    where: { slug },
    select: { id: true, slug: true, title: true, authorId: true },
  });
  if (!existing) {
    throw new AppError(404, "NOT_FOUND", "文档不存在");
  }

  const canDelete = user.role === "ADMIN" || existing.authorId === user.id;
  if (!canDelete) {
    throw new AppError(403, "FORBIDDEN", "仅文档作者或管理员可删除此文档");
  }

  await prisma.knowledgeDoc.delete({ where: { id: existing.id } });
  return {
    deleted: true,
    id: existing.id,
    slug: existing.slug,
    title: existing.title,
  };
}
