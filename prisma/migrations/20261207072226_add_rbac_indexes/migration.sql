-- CreateIndex
CREATE INDEX "KnowledgeDoc_authorId_idx" ON "KnowledgeDoc"("authorId");

-- CreateIndex
CREATE INDEX "KnowledgeDoc_isPublic_updatedAt_idx" ON "KnowledgeDoc"("isPublic", "updatedAt");

-- CreateIndex
CREATE INDEX "Task_creatorId_idx" ON "Task"("creatorId");

-- CreateIndex
CREATE INDEX "Task_assigneeId_idx" ON "Task"("assigneeId");
