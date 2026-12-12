import { Stack } from "expo-router";
import { CloseToTabs } from "@/features/reservations/components/close-to-tabs";
import { colors, fonts } from "@/theme";

// Reception (lễ tân) workspace: tabs plus the detail screens pushed on top.
export default function ReceptionLayout() {
  return (
    <Stack
      screenOptions={({ route }) => ({
        headerTintColor: colors.ink,
        headerStyle: { backgroundColor: colors.background },
        headerShadowVisible: false,
        headerBackButtonDisplayMode: "minimal",
        headerTitleStyle: { color: colors.ink, fontSize: 18, fontFamily: fonts.bold },
        contentStyle: { backgroundColor: colors.background },
        headerRight: () => <CloseToTabs routeKey={route.key ?? ""} />,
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
  );
}
