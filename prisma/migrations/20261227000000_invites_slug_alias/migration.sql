-- Repair only identifiers exhibiting the old 48-character truncation defect.
ALTER TABLE "Team" ADD COLUMN "invitationHash" TEXT;
ALTER TABLE "Team" ADD COLUMN "invitationExpiresAt" DATETIME;
ALTER TABLE "KnowledgeDoc" ADD COLUMN "legacySlug" TEXT;
CREATE UNIQUE INDEX "KnowledgeDoc_legacySlug_key" ON "KnowledgeDoc"("legacySlug");
UPDATE "KnowledgeDoc"
SET "legacySlug" = "slug",
    "slug" = 'doc-' || "id" || '-' || lower(hex(randomblob(12)))
WHERE length("slug") = 55 AND substr("slug", 48, 2) = '--'
 AND substr("slug", 1, 47) NOT GLOB '*[^a-z0-9-]*'
 AND substr("slug", 50) NOT GLOB '*[^a-f0-9]*';
