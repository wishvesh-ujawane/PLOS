import { useLocalSearchParams } from "expo-router";
import { EmptyState } from "~/components/ui/EmptyState";
import { pillarForSlug, PillarScreen } from "~/features/pillars/PillarScreen";
import { AppScreen } from "~/features/shell/AppScreen";

/** A pillar (`/pillars/[slug]`, the web's path), opened from the Board. */
export default function Pillar() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const key = pillarForSlug(slug);
  return (
    <AppScreen title="Pillar" detail>
      {key ? <PillarScreen pillarKey={key} /> : <EmptyState title="This pillar doesn't exist." />}
    </AppScreen>
  );
}
