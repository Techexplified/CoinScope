import { AppThemeProvider, useAppTheme } from "../lib/theme";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";

// Keep the native splash visible until app/splash.tsx has laid out.
// Never redirect to Splash after the Home route has already mounted.
SplashScreen.preventAutoHideAsync().catch(() => {});

// On a cold start, the custom splash is the first screen in the root stack.
export const unstable_settings = {
  initialRouteName: "splash",
};

function RootNavigator() {
  const { settings, ready } = useAppTheme();
  // Avoid running route transitions before saved accessibility settings load.
  const reduceMotion = !ready || settings.reduceMotion;

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        animation: reduceMotion ? "none" : "default",
      }}
    >
      <Stack.Screen
        name="splash"
        options={{ animation: "none", gestureEnabled: false }}
      />
      <Stack.Screen
        name="onboarding-scan"
        options={{
          animation: reduceMotion ? "none" : "fade",
          gestureEnabled: false,
        }}
      />
      <Stack.Screen
        name="onboarding-collection"
        options={{
          animation: reduceMotion ? "none" : "default",
          gestureEnabled: false,
        }}
      />
      <Stack.Screen
        name="onboarding-profile"
        options={{
          animation: reduceMotion ? "none" : "default",
          gestureEnabled: false,
        }}
      />
      <Stack.Screen name="export-import" options={{ gestureEnabled: true }} />
      <Stack.Screen
        name="export-import-complete"
        options={{ gestureEnabled: true }}
      />
      <Stack.Screen
        name="export-file-preview"
        options={{ gestureEnabled: true }}
      />
      <Stack.Screen
        name="scan"
        options={{
          animation: reduceMotion ? "none" : "slide_from_bottom",
          gestureEnabled: false,
        }}
      />
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <AppThemeProvider>
      <RootNavigator />
    </AppThemeProvider>
  );
}
