-- Android app push devices (PRD FR-MOB-08, DATABASE §10.2). Additive: existing
-- rows are Web Push subscriptions and keep their keys.
CREATE TYPE "PushKind" AS ENUM ('WEB_PUSH', 'FCM');

ALTER TABLE "push_subscriptions" ADD COLUMN     "kind" "PushKind" NOT NULL DEFAULT 'WEB_PUSH',
ALTER COLUMN "p256dh" DROP NOT NULL,
ALTER COLUMN "auth" DROP NOT NULL;

-- CHECK Prisma can't express (DATABASE §11.2): Web Push has both keys, FCM has none.
ALTER TABLE "push_subscriptions" ADD CONSTRAINT "push_subscriptions_keys_check"
  CHECK (
    ("kind" = 'WEB_PUSH' AND "p256dh" IS NOT NULL AND "auth" IS NOT NULL)
    OR ("kind" = 'FCM' AND "p256dh" IS NULL AND "auth" IS NULL)
  );
