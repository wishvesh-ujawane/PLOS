import { z } from "zod";

/**
 * The `updatedAt` an edit started from (API §3.5). When it's sent and the row has
 * changed since, the save is refused with `409 CONFLICT`. Left out, the last save wins.
 */
export const expectedUpdatedAt = z.string().datetime().optional();
