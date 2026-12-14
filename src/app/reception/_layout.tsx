import { Stack } from "expo-router";
import { BackButton, HomeButton } from "@/features/reservations/components/header-buttons";
import { ReceptionNav } from "@/features/reservations/components/reception-nav";
import { colors, fonts } from "@/theme";

// Reception (lễ tân) workspace: tabs plus the detail screens pushed on top, all inside the
// reception navigation so it stays on screen everywhere.
export default function ReceptionLayout() {
  return (
    <ReceptionNav>
      <Stack
        screenOptions={({ route }) => ({
          headerTintColor: colors.ink,
          headerStyle: { backgroundColor: colors.background },
          headerShadowVisible: false,
          headerBackVisible: false,
          headerTitleAlign: "center",
          headerLeft: ({ canGoBack }) => (canGoBack ? <BackButton /> : null),
          headerTitleStyle: { color: colors.ink, fontSize: 18, fontFamily: fonts.bold },
          contentStyle: { backgroundColor: colors.background },
          headerRight: () => <HomeButton routeKey={route.key ?? ""} />,
        })}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="reservations/[id]" options={{ title: "Chi tiết đặt bàn" }} />
        <Stack.Screen name="reservations/form" options={{ title: "Thông tin đặt bàn" }} />
        <Stack.Screen name="reservations/assign" options={{ title: "Gán / đổi bàn" }} />
        <Stack.Screen name="check-in" options={{ title: "Đón khách" }} />
        <Stack.Screen name="tables/[id]" options={{ title: "Chi tiết bàn" }} />
        <Stack.Screen name="notifications" options={{ title: "Thông báo" }} />
      </Stack>
    </ReceptionNav>
  );
}
