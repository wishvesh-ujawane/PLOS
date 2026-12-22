import { ChatScreen } from "~/features/chat/ChatScreen";
import { AppScreen } from "~/features/shell/AppScreen";

/** Chat (`/chat`, DESIGN §8.21): the Chat tab. */
export default function Chat() {
  return (
    <AppScreen title="Chat" scroll={false}>
      <ChatScreen />
    </AppScreen>
  );
}
