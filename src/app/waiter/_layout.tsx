import { router, Stack } from "expo-router";
import { Pressable } from "react-native";
import { AppIcon } from "@/components/ui";
import { colors, fonts } from "@/theme";

export default function WaiterLayout() {
  return (
    <Stack
      screenOptions={{
        headerTintColor: colors.ink,
        headerStyle: { backgroundColor: colors.background },
        headerShadowVisible: false,
        headerBackVisible: false,
        // The native back arrow is smaller than a comfortable touch target.
        headerLeft: ({ canGoBack }) =>
          canGoBack ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Quay lại"
              onPress={() => router.back()}
              style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}
            >
              <AppIcon name="chevron-back" size={24} color={colors.ink} />
            </Pressable>
          ) : null,
        headerTitleStyle: { color: colors.ink, fontSize: 18, fontFamily: fonts.bold },
        contentStyle: { backgroundColor: colors.background },
      }}
    >
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="tables/[id]" options={{ title: "Chi tiết bàn" }} />
      <Stack.Screen name="open-table" options={{ title: "Mở bàn" }} />
      <Stack.Screen name="menu" options={{ title: "Thực đơn / gọi món" }} />
      <Stack.Screen name="catalog" options={{ title: "Tra cứu thực đơn" }} />
      <Stack.Screen name="cart" options={{ title: "Giỏ món chưa gửi" }} />
      <Stack.Screen name="payment" options={{ title: "Chi tiết bàn" }} />
      <Stack.Screen name="finish" options={{ title: "Kết thúc / dọn bàn" }} />
      <Stack.Screen name="notifications" options={{ title: "Thông báo" }} />
      <Stack.Screen name="history" options={{ title: "Lịch sử phục vụ" }} />
    </Stack>
  );
}
