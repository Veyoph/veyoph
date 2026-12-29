export type UiMode = "lite" | "pro";

export const DEFAULT_UI_MODE: UiMode = "pro";
export const UI_MODE_COOKIE = "veyoph_ui_mode";
export const UI_MODE_STORAGE_KEY = "veyoph_ui_mode";

export function parseUiMode(value: string | null | undefined): UiMode {
  if (value && value.trim().toLowerCase() === "lite") {
    return "lite";
  }
  return "pro";
}
