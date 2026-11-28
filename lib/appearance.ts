import AsyncStorage from "@react-native-async-storage/async-storage";

const APPEARANCE_KEY = "coinscope:appearance_settings";

export type AppearanceTheme = "light" | "dark" | "system";

export interface AppearanceSettings {
  theme: AppearanceTheme;
  autoDarkAtNight: boolean;
  reduceMotion: boolean;
}

export const DEFAULT_APPEARANCE_SETTINGS: AppearanceSettings = {
  theme: "light",
  autoDarkAtNight: false,
  reduceMotion: false,
};

function isAppearanceTheme(value: unknown): value is AppearanceTheme {
  return value === "light" || value === "dark" || value === "system";
}

export async function getAppearanceSettings(): Promise<AppearanceSettings> {
  try {
    const raw = await AsyncStorage.getItem(APPEARANCE_KEY);
    if (!raw) return DEFAULT_APPEARANCE_SETTINGS;

    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") {
      return DEFAULT_APPEARANCE_SETTINGS;
    }

    const value = parsed as Partial<AppearanceSettings>;
    return {
      theme: isAppearanceTheme(value.theme) ? value.theme : "light",
      autoDarkAtNight: value.autoDarkAtNight === true,
      reduceMotion: value.reduceMotion === true,
    };
  } catch {
    return DEFAULT_APPEARANCE_SETTINGS;
  }
}

export async function saveAppearanceSettings(
  settings: AppearanceSettings,
): Promise<void> {
  await AsyncStorage.setItem(APPEARANCE_KEY, JSON.stringify(settings));
}

export function getEffectiveAppearanceTheme(
  settings: AppearanceSettings,
  systemScheme: "light" | "dark" | null,
  hour = new Date().getHours(),
): "light" | "dark" {
  if (settings.theme === "dark") return "dark";

  const isNight = hour >= 20 || hour < 6;
  if (settings.autoDarkAtNight && isNight) return "dark";

  if (settings.theme === "system" && systemScheme === "dark") return "dark";
  return "light";
}
