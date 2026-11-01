"use client";

import { createContext, useCallback, useContext, useState } from "react";
import { usePathname } from "next/navigation";
import { useIsMarketingHost } from "@/lib/useMarketingHost";
import FloatingRestTimer from "./FloatingRestTimer";

type RestTimerContextValue = {
  startRestTimer: (exercise?: string) => void;
};

const RestTimerContext = createContext<RestTimerContextValue | null>(null);

function shouldHideTimer(pathname: string): boolean {
  return pathname === "/login" ||
    pathname === "/forgot-password" ||
    pathname.startsWith("/auth/") ||
    pathname === "/~offline" ||
    pathname === "/terms" ||
    pathname === "/privacy" ||
    pathname === "/aplikasi-tracking-gym" ||
    pathname === "/blog" ||
    pathname.startsWith("/blog/");
}

export function RestTimerProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isMarketingHost = useIsMarketingHost();
  const [open, setOpen] = useState(false);
  const [exercise, setExercise] = useState<string>();
  const [restartKey, setRestartKey] = useState(0);

  const startRestTimer = useCallback((nextExercise?: string) => {
    setExercise(nextExercise);
    setRestartKey((current) => current + 1);
    setOpen(true);
  }, []);

  const timerIsHidden = isMarketingHost || shouldHideTimer(pathname);

  return (
    <RestTimerContext.Provider value={{ startRestTimer }}>
      {children}
      <div className={timerIsHidden ? "hidden" : undefined}>
        <FloatingRestTimer
          open={open}
          restartKey={restartKey}
          exercise={exercise}
          onClose={() => setOpen(false)}
        />
      </div>
    </RestTimerContext.Provider>
  );
}

export function useRestTimer(): RestTimerContextValue {
  const context = useContext(RestTimerContext);
  if (!context) throw new Error("useRestTimer must be used inside RestTimerProvider");
  return context;
}
