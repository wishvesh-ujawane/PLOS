import { ProjectDetail } from "@/features/projects/ProjectDetail";

export const metadata = { title: "Project · PLOS" };

export default async function ProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ProjectDetail id={id} />;
}
