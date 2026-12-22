import { todayIst } from "@/lib/dates";
import { defineRoute } from "@/lib/http";
import { backupRecordedSchema } from "@/lib/validations/data";
import { completeBackupTasks } from "@/server/jobs/backup-task";
import { recordBackup } from "@/server/jobs/status";

/**
 * POST /api/cron/backup-recorded (API §9): called by the backup workflow
 * after an encrypted backup with `Authorization: Bearer <CRON_SECRET>`.
 */
export const POST = defineRoute({ auth: "cron", body: backupRecordedSchema }, async ({ body }) => {
  const now = new Date();
  const result = await recordBackup(todayIst(now), body.sizeBytes, now);
  await completeBackupTasks(now);
  return result;
});
