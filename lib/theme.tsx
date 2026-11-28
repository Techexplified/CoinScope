import React, {
  createContext,
  PropsWithChildren,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { AppState, useColorScheme } from "react-native";
import * as SystemUI from "expo-system-ui";

import {
  DEFAULT_APPEARANCE_SETTINGS,
  getAppearanceSettings,
  getEffectiveAppearanceTheme,
  saveAppearanceSettings,
} from "./appearance";
import type { AppearanceSettings } from "./appearance";

export type AppThemeMode = "light" | "dark";

export type AppPalette = {
  mode: AppThemeMode;
  background: string;
  surface: string;
  surfaceRaised: string;
  tile: string;
  text: string;
  muted: string;
  accent: string;
  accentStrong: string;
  border: string;
  divider: string;
  danger: string;
  dangerSurface: string;
  success: string;
  successSurface: string;
  warning: string;
  warningSurface: string;
  white: string;
  black: string;
  // Compatibility aliases used by the Appearance and onboarding screens.
  bg: string;
  ink: string;
  card: string;
  cardBorder: string;
  brown: string;
  brownButton: string;
  note: string;
  offTrack: string;
};

const LIGHT_PALETTE: AppPalette = {
  mode: "light",
  background: "#F1ECE4",
  surface: "#FBF9F5",
  surfaceRaised: "#FFFFFF",
  tile: "#EAE3D9",
  text: "#25211D",
  muted: "#756D63",
  accent: "#936039",
  accentStrong: "#91603A",
  border: "#DDD4C8",
  divider: "#DED5CA",
  danger: "#C84E3E",
  dangerSurface: "#FBE4DF",
  success: "#2E8957",
  successSurface: "#DCF3E4",
  warning: "#B8860B",
  warningSurface: "#FBF0D2",
  white: "#FFFFFF",
  black: "#25211D",
  bg: "#F1ECE4",
  ink: "#25211D",
  card: "#FBF9F5",
  cardBorder: "#DDD4C8",
  brown: "#936039",
  brownButton: "#91603A",
  note: "#EAE2D6",
  offTrack: "#DCD5CA",
};

const DARK_PALETTE: AppPalette = {
  mode: "dark",
  background: "#101512",
  surface: "#1A211E",
  surfaceRaised: "#202824",
  tile: "#252E29",
  text: "#EEE9E0",
  muted: "#A4AAA4",
  accent: "#CD925B",
  accentStrong: "#D0915D",
  border: "#34413A",
  divider: "#303B35",
  danger: "#E6816E",
  dangerSurface: "#392521",
  success: "#8DBB9A",
  successSurface: "#20342B",
  warning: "#D8B66B",
  warningSurface: "#382F20",
  white: "#F7F3EC",
  black: "#101512",
  bg: "#101512",
  ink: "#EEE9E0",
  card: "#1A211E",
  cardBorder: "#34413A",
  brown: "#CD925B",
  brownButton: "#CD925B",
  note: "#202923",
  offTrack: "#3B463F",
};

let activeMode: AppThemeMode = "light";

export function setActiveThemeMode(mode: AppThemeMode): void {
  activeMode = mode;
}

export function getActiveThemeMode(): AppThemeMode {
  return activeMode;
}

export function getAppPalette(mode: AppThemeMode = activeMode): AppPalette {
  return mode === "dark" ? DARK_PALETTE : LIGHT_PALETTE;
}

type ColorProperty =
  | "color"
  | "backgroundColor"
  | "borderColor"
  | "tintColor"
  | "shadowColor"
  | "placeholderTextColor"
  | "selectionColor";

function parseColor(input: string): { r: number; g: number; b: number } | null {
  const value = input.trim();
  const short = /^#([0-9a-f]{3})$/i.exec(value);
  const full = /^#([0-9a-f]{6})$/i.exec(value);
  const hex = full?.[1] ?? (short ? short[1].split("").map((c) => c + c).join("") : null);
  if (!hex) return null;
  return {
    r: parseInt(hex.slice(0, 2), 16),
    g: parseInt(hex.slice(2, 4), 16),
    b: parseInt(hex.slice(4, 6), 16),
  };
}

function colorMetrics(input: string) {
  const rgb = parseColor(input);
  if (!rgb) return null;
  const { r, g, b } = rgb;
  const max = Math.max(r, g, b) / 255;
  const min = Math.min(r, g, b) / 255;
  const delta = max - min;
  let hue = 0;
  if (delta !== 0) {
    if (max === r / 255) hue = 60 * (((g - b) / 255 / delta) % 6);
    else if (max === g / 255) hue = 60 * ((b - r) / 255 / delta + 2);
    else hue = 60 * ((r - g) / 255 / delta + 4);
  }
  if (hue < 0) hue += 360;
  const saturation = max === 0 ? 0 : delta / max;
  const luminance = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  return { hue, saturation, luminance };
}

function isRootStyle(styleName = ""): boolean {
  // Generic `container` is intentionally not a root: modal sheets and cards
  // often use that name and should become a raised surface in dark mode.
  return /(safearea|safe|screen|root|page|main|scrollcontent|listcontent|body)$/i.test(
    styleName,
  );
}

function isAccentStyle(styleName = ""): boolean {
  return /(primary|cta|button|active|selected|accent|brown|shutter|fab|centerbutton)/i.test(
    styleName,
  );
}

export function resolveThemeColor(
  value: string,
  property: ColorProperty = "color",
  styleName = "",
): string {
  if (activeMode === "light" || !value || value.startsWith("hsla")) {
    return value;
  }

  const palette = DARK_PALETTE;
  const rgba = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([\d.]+))?\s*\)$/i.exec(value);
  if (rgba) {
    const r = Number(rgba[1]);
    const g = Number(rgba[2]);
    const b = Number(rgba[3]);
    const alpha = rgba[4] === undefined ? "1" : String(Number(rgba[4]));
    const max = Math.max(r, g, b) / 255;
    const min = Math.min(r, g, b) / 255;
    const delta = max - min;
    const luminance = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
    if (luminance > 0.9) {
      const rgb = property === "borderColor" ? [52, 65, 58] : [16, 21, 18];
      return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${alpha})`;
    }
    if (luminance < 0.15) return value;
    if (delta / Math.max(1, Math.max(r, g, b)) > 0.2) {
      return `rgba(205, 146, 91, ${alpha})`;
    }
    return `rgba(52, 65, 58, ${alpha})`;
  }

  const metrics = colorMetrics(value);
  if (!metrics) return value;
  const { hue, saturation, luminance } = metrics;

  if (property === "shadowColor") return "#000000";

  if (property === "borderColor") {
    if (saturation > 0.3 && hue >= 12 && hue <= 48) return palette.accent;
    if (saturation > 0.3 && (hue <= 12 || hue >= 345)) return palette.danger;
    return palette.border;
  }

  if (property === "backgroundColor") {
    if (isRootStyle(styleName) && luminance > 0.4) return palette.background;
    // Preserve the deliberately dark camera surfaces and other already-dark UI.
    if (luminance < 0.12 && !isAccentStyle(styleName)) {
      return isRootStyle(styleName) ? palette.background : palette.surface;
    }

    // Convert pastel semantic badges into restrained dark-tinted surfaces.
    if (saturation > 0.16 && luminance > 0.42 && luminance < 0.97) {
      if (hue >= 85 && hue <= 165) return palette.successSurface;
      if (hue <= 14 || hue >= 346) return palette.dangerSurface;
      if (hue >= 38 && hue < 75) return palette.warningSurface;
      if (hue >= 185 && hue < 325) return palette.tile;
    }

    if (isAccentStyle(styleName) && luminance < 0.42 && saturation > 0.18 && ((hue >= 12 && hue <= 75) || (hue >= 185 && hue < 325))) return palette.accent;
    if (luminance > 0.93) return isRootStyle(styleName) ? palette.background : palette.surface;
    if (luminance > 0.67) return palette.tile;
    if (luminance > 0.38) return palette.surfaceRaised;
    return isRootStyle(styleName) ? palette.background : palette.surface;
  }

  if (property === "color" || property === "tintColor" || property === "placeholderTextColor" || property === "selectionColor") {
    if (luminance > 0.93) return value; // white labels on filled controls
    if (saturation > 0.28) {
      if (hue >= 85 && hue <= 165) return palette.success;
      if (hue <= 14 || hue >= 346) return palette.danger;
      if ((hue >= 12 && hue < 75) || (hue >= 185 && hue < 325)) return palette.accent;
    }
    if (luminance < 0.25) return palette.text;
    return palette.muted;
  }

  return value;
}

function adaptStyle(
  style: unknown,
  styleName: string,
  preserveColorsFor: ReadonlySet<string>,
): unknown {
  if (!style || typeof style !== "object") return style;
  if (Array.isArray(style)) return style.map((item) => adaptStyle(item, styleName, preserveColorsFor));

  const source = style as Record<string, unknown>;
  const adapted: Record<string, unknown> = { ...source };
  const preserveDocumentColors = preserveColorsFor.has(styleName);
  for (const [key, value] of Object.entries(source)) {
    if (typeof value !== "string") continue;
    if (preserveDocumentColors && (key === "backgroundColor" || key === "borderColor" || key === "color")) {
      adapted[key] = value;
    } else if (key === "backgroundColor" || key === "borderColor" || key === "color" || key === "tintColor" || key === "shadowColor") {
      adapted[key] = resolveThemeColor(value, key, styleName);
    } else if (key === "borderTopColor" || key === "borderBottomColor" || key === "borderLeftColor" || key === "borderRightColor") {
      adapted[key] = preserveDocumentColors ? value : resolveThemeColor(value, "borderColor", styleName);
    }
  }
  return adapted;
}

const styleCache = new WeakMap<object, Map<string, { mode: AppThemeMode; style: unknown }>>();

/** Wrap StyleSheet.create output so existing style declarations adapt without changing layouts. */
export function createAdaptiveStyles<T extends object>(
  styles: T,
  options: { preserveColorsFor?: readonly string[] } = {},
): T {
  const preserveColorsFor = new Set(options.preserveColorsFor ?? []);
  return new Proxy(styles, {
    get(target, property, receiver) {
      const key = Reflect.get(target, property, receiver);
      if (typeof property !== "string" || !key || typeof key !== "object") return key;

      let byName = styleCache.get(target);
      if (!byName) {
        byName = new Map();
        styleCache.set(target, byName);
      }
      const cached = byName.get(property);
      if (cached?.mode === activeMode) return cached.style;

      const style = adaptStyle(key, property, preserveColorsFor);
      byName.set(property, { mode: activeMode, style });
      return style;
    },
  });
}

export interface AppThemeContextValue {
  settings: AppearanceSettings;
  mode: AppThemeMode;
  isDark: boolean;
  palette: AppPalette;
  ready: boolean;
  updateSettings: (next: AppearanceSettings) => Promise<void>;
}

const AppThemeContext = createContext<AppThemeContextValue | null>(null);

export function AppThemeProvider({ children }: PropsWithChildren) {
  const systemScheme = useColorScheme();
  const [settings, setSettings] = useState<AppearanceSettings>(DEFAULT_APPEARANCE_SETTINGS);
  const [ready, setReady] = useState(false);
  const [, setClockTick] = useState(0);

  useEffect(() => {
    let active = true;
    getAppearanceSettings().then((saved) => {
      if (!active) return;
      setSettings(saved);
      setReady(true);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!settings.autoDarkAtNight) return;
    const tick = () => setClockTick((value) => value + 1);
    const interval = setInterval(tick, 60_000);
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") tick();
    });
    return () => {
      clearInterval(interval);
      subscription.remove();
    };
  }, [settings.autoDarkAtNight]);

  const mode = getEffectiveAppearanceTheme(settings, systemScheme ?? null);
  const palette = getAppPalette(mode);
  setActiveThemeMode(mode);

  useEffect(() => {
    SystemUI.setBackgroundColorAsync(palette.background).catch(() => {});
  }, [palette.background]);

  const updateSettings = useCallback(async (next: AppearanceSettings) => {
    setSettings(next);
    try {
      await saveAppearanceSettings(next);
    } catch (error) {
      console.warn("Could not save CoinScope appearance settings:", error);
    }
  }, []);

  const value = useMemo<AppThemeContextValue>(
    () => ({
      settings,
      mode,
      isDark: mode === "dark",
      palette,
      ready,
      updateSettings,
    }),
    [settings, mode, palette, ready, updateSettings],
  );

  return <AppThemeContext.Provider value={value}>{children}</AppThemeContext.Provider>;
}

export function useAppTheme(): AppThemeContextValue {
  const context = useContext(AppThemeContext);
  if (!context) throw new Error("useAppTheme must be used inside AppThemeProvider");
  return context;
}
