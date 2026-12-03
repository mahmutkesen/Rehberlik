"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { DatabaseState } from "@/types/domain";

interface AppDataContextValue {
  db: DatabaseState | null;
  loading: boolean;
  refresh: () => Promise<void>;
  setDb: React.Dispatch<React.SetStateAction<DatabaseState | null>>;
}

const AppDataContext = createContext<AppDataContextValue | undefined>(undefined);

export function AppDataProvider({ children }: { children: React.ReactNode }) {
  const [db, setDb] = useState<DatabaseState | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch("/api/state", { cache: "no-store" });
      if (res.ok) {
        const data = (await res.json()) as DatabaseState;
        setDb(data);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  return (
    <AppDataContext.Provider value={{ db, loading, refresh, setDb }}>
      {children}
    </AppDataContext.Provider>
  );
}

export function useAppData() {
  const ctx = useContext(AppDataContext);
  if (!ctx) {
    throw new Error("useAppData must be used inside AppDataProvider");
  }
  return ctx;
}
