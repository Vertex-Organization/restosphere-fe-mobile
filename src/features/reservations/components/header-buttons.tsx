import { router, useNavigation } from "expo-router";
import { useEffect, useState } from "react";
import { Platform, Pressable, useWindowDimensions } from "react-native";
import { Text } from "@/components/ui/text";
import { AppIcon, type IconName } from "@/components/ui";
import { colors, fonts, radius } from "@/theme";

type StackState = { routes: { key: string }[] } | undefined;

// Below this width a labelled pill on each side squeezes the centred title off-centre (and
// into the right pill), so both buttons shrink to round icons.
const LABEL_MIN_WIDTH = 480;

// White pill used for the reception header's back and home buttons.
export function HeaderPill({
  icon,
  label,
  accessibilityLabel,
  onPress,
}: {
  icon: IconName;
  label: string;
  accessibilityLabel: string;
  onPress(): void;
}) {
  const withLabel = useWindowDimensions().width >= LABEL_MIN_WIDTH;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      hitSlop={4}
      style={({ pressed }) => ({
        minHeight: 36,
        minWidth: 36,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: 4,
        paddingHorizontal: withLabel ? 10 : 0,
        borderRadius: radius.full,
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: pressed ? colors.surface : colors.white,
        // The native header already insets its buttons; the web one sits flush to the edge.
        marginHorizontal: Platform.OS === "web" ? 12 : 0,
      })}
    >
      <AppIcon name={icon} size={17} color={colors.ink} />
      {withLabel && (
        <Text style={{ fontSize: 13, lineHeight: 18, fontFamily: fonts.medium, color: colors.ink }}>
          {label}
        </Text>
      )}
    </Pressable>
  );
}

// "Quay lại": one screen back.
export function BackButton() {
  return (
    <HeaderPill
      icon="chevron-back"
      label="Quay lại"
      accessibilityLabel="Quay lại màn trước"
      onPress={() => router.back()}
    />
  );
}

// "Trang chủ": closes every reception screen at once. Shown only two or more levels
// above the tabs; one level deep, "Quay lại" already lands there.
export function HomeButton({ routeKey }: { routeKey: string }) {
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
    <HeaderPill
      icon="home-outline"
      label="Trang chủ"
      accessibilityLabel="Về trang chủ"
      onPress={() => router.dismissAll()}
    />
  );
}
