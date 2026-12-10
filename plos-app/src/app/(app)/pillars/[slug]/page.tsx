import { notFound } from "next/navigation";
import { PillarPage } from "@/features/pillars/PillarPage";
import { PILLARS, PILLAR_KEYS } from "@/lib/pillars";

export const metadata = { title: "Pillar · PLOS" };

export default async function Pillar({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const key = PILLAR_KEYS.find((k) => PILLARS[k].slug === slug);
  if (!key) notFound();
  return <PillarPage pillarKey={key} />;
}
