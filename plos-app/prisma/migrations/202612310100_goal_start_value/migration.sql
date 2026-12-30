-- FR-GOL-01 (ADL #67): where a manual goal's number began, so it can count down.
ALTER TABLE "goals" ADD COLUMN "start_value" DECIMAL(14,2);
ALTER TABLE "goals" ADD CONSTRAINT "goals_start_value_check" CHECK ("start_value" >= 0);
