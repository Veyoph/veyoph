"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import {
  DEFAULT_UI_MODE,
  parseUiMode,
  UI_MODE_COOKIE,
  UI_MODE_STORAGE_KEY,
  type UiMode,
} from "@/lib/ui-mode";

export interface UiModeContextValue {
  uiMode: UiMode;
  isLite: boolean;
  isPro: boolean;
  setUiMode: (mode: UiMode) => void;
  toggleUiMode: () => void;
}

const UiModeContext = createContext<UiModeContextValue>({
  uiMode: DEFAULT_UI_MODE,
  isLite: false,
  isPro: true,
  setUiMode: () => undefined,
  toggleUiMode: () => undefined,
});

function readClientPersistedMode(): UiMode | null {
  if (typeof document !== "undefined") {
    const match = document.cookie.match(
      new RegExp(`(?:^|;\\s*)${UI_MODE_COOKIE}=([^;]+)`)
    );
    if (match?.[1]) {
      return parseUiMode(decodeURIComponent(match[1]));
    }
  }
  if (typeof window !== "undefined") {
    try {
      const saved = window.localStorage.getItem(UI_MODE_STORAGE_KEY);
      if (saved) {
        return parseUiMode(saved);
      }
    } catch {
      // Ignore storage access errors in restricted webviews
    }
  }
  return null;
}

function persistClientMode(mode: UiMode): void {
  if (typeof document !== "undefined") {
    document.cookie = `${UI_MODE_COOKIE}=${mode}; path=/; max-age=31536000; SameSite=Lax`;
    document.documentElement.dataset.uiMode = mode;
  }
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(UI_MODE_STORAGE_KEY, mode);
    } catch {
      // Ignore storage access errors
    }
  }
}

export function UiModeProvider({
  initialMode = DEFAULT_UI_MODE,
  children,
}: {
  initialMode?: UiMode;
  children: React.ReactNode;
}) {
  const [uiMode, setUiModeState] = useState<UiMode>(initialMode);

  useEffect(() => {
    const stored = readClientPersistedMode();
    const resolved = stored ?? initialMode;
    setUiModeState(resolved);
    if (typeof document !== "undefined") {
      document.documentElement.dataset.uiMode = resolved;
    }
  }, [initialMode]);

  const setUiMode = useCallback((next: UiMode) => {
    setUiModeState(next);
    persistClientMode(next);
  }, []);

  const toggleUiMode = useCallback(() => {
    setUiModeState((prev) => {
      const next: UiMode = prev === "lite" ? "pro" : "lite";
      persistClientMode(next);
      return next;
    });
  }, []);

  const value = useMemo<UiModeContextValue>(
    () => ({
      uiMode,
      isLite: uiMode === "lite",
      isPro: uiMode === "pro",
      setUiMode,
      toggleUiMode,
    }),
    [setUiMode, toggleUiMode, uiMode]
  );

  return (
    <UiModeContext.Provider value={value}>{children}</UiModeContext.Provider>
  );
}

export function useUiMode(): UiModeContextValue {
  return useContext(UiModeContext);
}
