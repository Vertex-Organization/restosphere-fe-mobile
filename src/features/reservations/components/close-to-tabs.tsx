import { router, useNavigation } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable } from "react-native";
import { AppIcon } from "@/components/ui";
import { colors } from "@/theme";

type StackState = { routes: { key: string }[] } | undefined;

// Header button that closes every reception screen at once. It shows only when the
// screen sits two or more levels above the tabs; one level deep, back already does it.
export function CloseToTabs({ routeKey }: { routeKey: string }) {
  const navigation = useNavigation();
  const depthOf = (state: StackState) => state?.routes.findIndex((r) => r.key === routeKey) ?? -1;
  const [depth, setDepth] = useState(() => depthOf(navigation.getState() as StackState));
  useEffect(
    () =>
      navigation.addListener("state", (e) =>
        setDepth(depthOf((e.data as { state?: StackState }).state)),
      ),
    // depthOf only reads routeKey.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [navigation, routeKey],
  );
  if (depth < 2) return null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Đóng, về màn hình chính"
      onPress={() => router.dismissAll()}
      style={({ pressed }) => ({
        width: 44,
        height: 44,
        alignItems: "center",
        justifyContent: "center",
        opacity: pressed ? 0.6 : 1,
      })}
    >
      <AppIcon name="close" size={24} color={colors.ink} />
    </Pressable>
  );
}
