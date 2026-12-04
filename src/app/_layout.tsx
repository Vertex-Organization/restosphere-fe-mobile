import "@/features/auth/dev-api-url";
import { useFonts } from "expo-font";
import { Stack } from "expo-router";
import { DefaultTheme, ThemeProvider } from "expo-router/react-navigation";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { Loading } from "@/components/ui";
import { isReceptionist, isWaiter } from "@/features/auth/roles";
import { AppProvider, useApp } from "@/store/app-store";
import { colors, fonts } from "@/theme";

export { ErrorBoundary } from "expo-router";

void SplashScreen.preventAutoHideAsync();

const appFonts = {
  [fonts.regular]: require("../../assets/fonts/BeVietnamPro-Regular.ttf"),
  [fonts.medium]: require("../../assets/fonts/BeVietnamPro-Medium.ttf"),
  [fonts.bold]: require("../../assets/fonts/BeVietnamPro-Bold.ttf"),
};

const navigationTheme = {
  ...DefaultTheme,
  fonts: {
    regular: { fontFamily: fonts.regular, fontWeight: "normal" },
    medium: { fontFamily: fonts.medium, fontWeight: "normal" },
    bold: { fontFamily: fonts.bold, fontWeight: "normal" },
    heavy: { fontFamily: fonts.bold, fontWeight: "normal" },
  },
} satisfies typeof DefaultTheme;

function Navigation() {
  const { state, ready } = useApp();
  if (!ready) return <Loading />;
  const receptionist = isReceptionist(state.session?.role);
  const waiter = isWaiter(state.session?.role);
  return (
    <ThemeProvider value={navigationTheme}>
      <StatusBar style="dark" />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.background },
        }}
      >
        <Stack.Screen name="index" />
        <Stack.Protected guard={!receptionist && !waiter}>
          <Stack.Screen name="login" />
        </Stack.Protected>
        <Stack.Protected guard={receptionist}>
          <Stack.Screen name="reception" />
        </Stack.Protected>
        <Stack.Protected guard={waiter}>
          <Stack.Screen name="waiter" />
        </Stack.Protected>
      </Stack>
    </ThemeProvider>
  );
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts(appFonts);

  useEffect(() => {
    if (fontsLoaded || fontError) SplashScreen.hide();
  }, [fontsLoaded, fontError]);

  if (!fontsLoaded && !fontError) return null;

  return (
    <AppProvider>
      <Navigation />
    </AppProvider>
  );
}
