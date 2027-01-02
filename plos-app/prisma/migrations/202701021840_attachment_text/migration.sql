-- FR-ATT-05..07 (story B-04): the text inside a photo or PDF, so search can find it.
CREATE TYPE "TextStatus" AS ENUM ('NONE', 'DONE', 'FAILED');
CREATE TYPE "TextSource" AS ENUM ('PDF', 'AI');

-- `text_source` is NULL once the owner has corrected the text; `text_partial` says only the
-- first pages of a PDF were read; `text_tries` counts started reads, so a file that takes
-- the function down isn't tried for ever.
ALTER TABLE "attachments"
  ADD COLUMN "text" TEXT,
  ADD COLUMN "text_status" "TextStatus" NOT NULL DEFAULT 'NONE',
  ADD COLUMN "text_source" "TextSource",
  ADD COLUMN "text_partial" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "text_tries" SMALLINT NOT NULL DEFAULT 0;

-- CHECK Prisma can't express (DATABASE §11.2).
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_text_check"
  CHECK ("text" IS NULL OR ("text_status" = 'DONE' AND char_length("text") BETWEEN 1 AND 200000));
