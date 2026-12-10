import { Suspense } from "react";
import { ChatPage } from "@/features/chat/ChatPage";

export const metadata = { title: "Chat · PLOS" };

export default function Page() {
  return (
    <Suspense>
      <ChatPage />
    </Suspense>
  );
}
