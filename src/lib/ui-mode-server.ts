import { cookies } from "next/headers";
import {
  DEFAULT_UI_MODE,
  parseUiMode,
  UI_MODE_COOKIE,
  type UiMode,
} from "@/lib/ui-mode";

export async function getServerUiMode(): Promise<UiMode> {
  try {
    const store = await cookies();
    const raw = store.get(UI_MODE_COOKIE)?.value;
    return parseUiMode(raw);
  } catch {
    return DEFAULT_UI_MODE;
  }
}
