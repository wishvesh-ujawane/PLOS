import { PersonDetail } from "@/features/relations/PersonDetail";

export const metadata = { title: "Person · PLOS" };

export default async function PersonPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <PersonDetail id={id} />;
}
