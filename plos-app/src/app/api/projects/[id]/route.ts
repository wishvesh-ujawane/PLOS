import { defineRoute } from "@/lib/http";
import { projectParamsSchema, projectUpdateSchema } from "@/lib/validations/project";
import { deleteProject, getProject, updateProject } from "@/server/projects/service";

/** GET /api/projects/:id — with its open tasks (≤50) (API §7.6). */
export const GET = defineRoute(
  { auth: "session", params: projectParamsSchema },
  async ({ userId, params }) => getProject(userId!, params.id),
);

/** PATCH /api/projects/:id */
export const PATCH = defineRoute(
  { auth: "session", params: projectParamsSchema, body: projectUpdateSchema },
  async ({ userId, params, body }) => updateProject(userId!, params.id, body),
);

/** DELETE /api/projects/:id — its tasks stay, without a project. */
export const DELETE = defineRoute(
  { auth: "session", params: projectParamsSchema },
  async ({ userId, params }) => deleteProject(userId!, params.id),
);
