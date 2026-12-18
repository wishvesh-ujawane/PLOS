import { useLocalSearchParams } from "expo-router";
import { PersonScreen } from "~/features/relations/PersonScreen";
import { AppScreen } from "~/features/shell/AppScreen";

/** A person (`/relations/[id]`). */
export default function Person() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <AppScreen title="Person" detail>
      <PersonScreen id={id} />
    </AppScreen>
  );
}
