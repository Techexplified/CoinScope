import { AppThemeProvider } from "../lib/theme";
import { Stack, useNavigationContainerRef, useRouter } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { useEffect, useRef } from "react";

// Keep the native splash visible until our own Splash screen is on screen,
// so the home screen never flashes before the splash / onboarding flow.
SplashScreen.preventAutoHideAsync().catch(() => {});

export default function RootLayout() {
  const router = useRouter();
  const navigationRef = useNavigationContainerRef();
  const hasBooted = useRef(false);

  // Every cold start begins at the Splash screen (splash -> onboarding -> home).
  // Navigation is only allowed once the navigator has mounted, so wait for the
  // container to report ready instead of navigating straight from the effect.
  useEffect(() => {
    if (hasBooted.current) return;

    let frame: number | undefined;

    const goToSplash = () => {
      if (navigationRef.isReady()) {
        hasBooted.current = true;
        router.replace("/splash");
      } else {
        frame = requestAnimationFrame(goToSplash);
      }
    };
    goToSplash();

    // Safety net: never leave the native splash up forever.
    const safetyTimer = setTimeout(() => {
      SplashScreen.hideAsync().catch(() => {});
    }, 4000);

    return () => {
      if (frame !== undefined) cancelAnimationFrame(frame);
      clearTimeout(safetyTimer);
    };
  }, [navigationRef, router]);

  return (
    <AppThemeProvider>
      <Stack
        screenOptions={{
          headerShown: false,
        }}
      >
        {/* No animation: a fade here would briefly reveal the home screen. */}
        <Stack.Screen
          name="splash"
          options={{ animation: "none", gestureEnabled: false }}
        />
        <Stack.Screen
          name="onboarding-scan"
          options={{ animation: "fade", gestureEnabled: false }}
        />
        <Stack.Screen name="onboarding-collection" />
        <Stack.Screen name="export-import" options={{ gestureEnabled: true }} />
        <Stack.Screen name="export-import-complete" options={{ gestureEnabled: true }} />
        <Stack.Screen name="export-file-preview" options={{ gestureEnabled: true }} />
        <Stack.Screen
          name="scan"
          options={{ animation: "slide_from_bottom", gestureEnabled: false }}
        />
      </Stack>
    </AppThemeProvider>
  );
}
