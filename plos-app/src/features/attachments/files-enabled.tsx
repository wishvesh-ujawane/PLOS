"use client";

import * as React from "react";

const FilesEnabled = React.createContext(false);

/**
 * Whether this server can keep files (B-02): it has Storage settings. The app's layout
 * knows, so nothing is fetched and no button flashes up where it can't work.
 */
export function FilesProvider({
  enabled,
  children,
}: {
  enabled: boolean;
  children: React.ReactNode;
}) {
  return <FilesEnabled.Provider value={enabled}>{children}</FilesEnabled.Provider>;
}

export const useFilesEnabled = () => React.useContext(FilesEnabled);
