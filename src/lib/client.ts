import { KimaiClient } from "./kimai";
import type { Settings } from "./types";

export function kimaiFromSettings(settings: Settings): KimaiClient | null {
  if (!settings.kimaiUrl || !settings.kimaiToken) return null;
  return new KimaiClient(settings.kimaiUrl, settings.kimaiToken);
}
