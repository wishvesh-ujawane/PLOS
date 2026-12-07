"use client";

import { QueryClientProvider } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { BannerProvider, useBanners } from "@/components/layout/banners";
import { Toaster } from "@/components/ui/toast";
import { TooltipProvider } from "@/components/ui/tooltip";
import { createQueryClient } from "@/lib/query";

function QueryProvider({ children }: { children: ReactNode }) {
  const { show } = useBanners();
  // An ended session shows the Session banner; unsaved input stays on screen (API §13.3).
  const [client] = useState(() => createQueryClient(() => show("session")));
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

export function Providers({ children }: { children: ReactNode }) {
  return (
    <BannerProvider>
      <QueryProvider>
        <TooltipProvider>
          {children}
          <Toaster />
        </TooltipProvider>
      </QueryProvider>
    </BannerProvider>
  );
}
