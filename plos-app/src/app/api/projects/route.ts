import { defineRoute, withMeta } from "@/lib/http";
import { projectCreateSchema, projectsQuerySchema } from "@/lib/validations/project";
import { createProject, listProjects } from "@/server/projects/service";

/** GET /api/projects — Focus now first, with `meta.focusCount` (API §7.6). */
export const GET = defineRoute(
  { auth: "session", query: projectsQuerySchema },
  async ({ userId, query }) => {
    const { items, focusCount } = await listProjects(userId!, query);
    return withMeta(items, { focusCount });
  },
);

/** POST /api/projects */
export const POST = defineRoute(
  { auth: "session", body: projectCreateSchema, status: 201, idempotent: true },
  async ({ userId, body }) => createProject(userId!, body),
);
