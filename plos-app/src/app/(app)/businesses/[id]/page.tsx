import { BusinessDetailPage } from "@/features/businesses/BusinessDetail";

export const metadata = { title: "Business · PLOS" };

export default async function Business({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <BusinessDetailPage id={id} />;
}
