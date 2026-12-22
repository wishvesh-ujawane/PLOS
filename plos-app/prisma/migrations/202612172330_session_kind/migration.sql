-- Android app sessions (PRD §7.22, ARCHITECTURE §7.1a, DATABASE §5.2). Additive:
-- existing rows are web cookie sessions.
CREATE TYPE "SessionKind" AS ENUM ('WEB', 'MOBILE');

ALTER TABLE "sessions" ADD COLUMN     "kind" "SessionKind" NOT NULL DEFAULT 'WEB';
