import { router, usePathname, type Href } from "expo-router";
import { useState } from "react";
import { Animated, Easing, Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BrandLogo } from "@/components/brand-logo";
import { AppIcon, type IconName } from "@/components/ui";
import { Text } from "@/components/ui/text";
import { useWideLayout } from "@/hooks/use-wide-layout";
import { colors, fonts, layout, typography } from "@/theme";

type NavItem = { href: Href; path: string; label: string; icon: IconName; activeIcon: IconName };

const ITEMS: NavItem[] = [
  {
    href: "/reception/overview",
    path: "/reception/overview",
    label: "Tổng quan",
    icon: "grid-outline",
    activeIcon: "grid",
  },
  {
    href: "/reception/bookings",
    path: "/reception/bookings",
    label: "Đặt bàn",
    icon: "calendar-outline",
    activeIcon: "calendar",
  },
  {
    href: "/reception/tables",
    path: "/reception/tables",
    label: "Bàn",
    icon: "restaurant-outline",
    activeIcon: "restaurant",
  },
  {
    href: "/reception/profile",
    path: "/reception/profile",
    label: "Cá nhân",
    icon: "person-outline",
    activeIcon: "person",
  },
];

const CHOICES: { href: Href; label: string; icon: IconName }[] = [
  { href: "/reception/check-in", label: "Đón khách", icon: "scan-outline" },
  { href: "/reception/reservations/form", label: "Tạo đặt bàn", icon: "calendar-outline" },
];

const FAB_SIZE = 60;
const DURATION = 160;

/** Which main page a path belongs to; detail pages keep the page they were opened from lit. */
function activePath(pathname: string) {
  if (pathname.startsWith("/reception/tables")) return "/reception/tables";
  if (pathname.startsWith("/reception/profile")) return "/reception/profile";
  if (pathname.startsWith("/reception/overview") || pathname === "/reception")
    return "/reception/overview";
  if (pathname.startsWith("/reception/notifications")) return "";
  return pathname.startsWith("/reception/bookings") ||
    pathname.startsWith("/reception/reservations")
    ? "/reception/bookings"
    : "";
}

function NavButton({ item, active, wide }: { item: NavItem; active: boolean; wide: boolean }) {
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityState={{ selected: active }}
      accessibilityLabel={item.label}
      onPress={() => router.navigate(item.href)}
      style={({ pressed }) => [
        wide ? styles.sideItem : styles.barItem,
        wide && active && styles.sideItemActive,
        { opacity: pressed ? 0.6 : 1 },
      ]}
    >
      <AppIcon
        name={active ? item.activeIcon : item.icon}
        size={wide ? 20 : 22}
        color={active ? colors.primary : colors.muted}
      />
      <Text style={[wide ? styles.sideLabel : styles.barLabel, active && styles.labelActive]}>
        {item.label}
      </Text>
    </Pressable>
  );
}

/**
 * Reception's own navigation, shown on every reception page (tabs and the pages opened from
 * them): a bottom bar on phones and portrait tablets, a left sidebar on wide screens. The round
 * button in the middle opens a choice between taking a booking and checking a guest in.
 */
export function ReceptionNav({ children }: { children: React.ReactNode }) {
  const wide = useWideLayout();
  const insets = useSafeAreaInsets();
  const pathname = usePathname();
  const current = activePath(pathname);
  const [open, setOpen] = useState(false);
  const [shown, setShown] = useState(false);
  const [progress] = useState(() => new Animated.Value(0));

  const toggle = (next: boolean) => {
    setOpen(next);
    if (next) setShown(true);
    Animated.timing(progress, {
      toValue: next ? 1 : 0,
      duration: DURATION,
      easing: next ? Easing.out(Easing.cubic) : Easing.in(Easing.cubic),
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (finished && !next) setShown(false);
    });
  };

  // Moving to another page closes the choice at once.
  const [seenPath, setSeenPath] = useState(pathname);
  if (pathname !== seenPath) {
    setSeenPath(pathname);
    setOpen(false);
    setShown(false);
  }

  const rotate = progress.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "45deg"] });
  const fab = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={open ? "Đóng lựa chọn" : "Tạo đặt bàn hoặc đón khách"}
      accessibilityState={{ expanded: open }}
      onPress={() => toggle(!open)}
      style={({ pressed }) => [styles.fab, wide && styles.fabWide, pressed && styles.fabPressed]}
    >
      <Animated.View style={{ transform: [{ rotate }] }}>
        <AppIcon name="add" size={32} color={colors.white} />
      </Animated.View>
    </Pressable>
  );

  const choices = shown && (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      <Animated.View
        style={[styles.backdrop, wide && { left: layout.sidebarWidth }, { opacity: progress }]}
      >
        <Pressable
          accessibilityLabel="Đóng lựa chọn"
          style={StyleSheet.absoluteFill}
          onPress={() => toggle(false)}
        />
      </Animated.View>
      <View
        pointerEvents="box-none"
        style={[
          styles.choices,
          wide
            ? { left: layout.sidebarWidth + 16, bottom: 24 + insets.bottom }
            : { bottom: 72 + insets.bottom + FAB_SIZE / 2 + 12 },
          wide ? null : styles.choicesCentered,
        ]}
      >
        {CHOICES.map((choice, index) => (
          <Animated.View
            key={choice.label}
            style={{
              opacity: progress,
              transform: [
                {
                  translateY: progress.interpolate({
                    inputRange: [0, 1],
                    outputRange: [12 + index * 6, 0],
                  }),
                },
                {
                  scale: progress.interpolate({ inputRange: [0, 1], outputRange: [0.94, 1] }),
                },
              ],
            }}
          >
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={choice.label}
              onPress={() => {
                toggle(false);
                router.navigate(choice.href);
              }}
              style={({ pressed }) => [
                styles.choice,
                pressed && { backgroundColor: colors.surface },
              ]}
            >
              <AppIcon name={choice.icon} size={20} color={colors.ink} />
              <Text style={styles.choiceText}>{choice.label}</Text>
            </Pressable>
          </Animated.View>
        ))}
      </View>
    </View>
  );

  if (wide)
    return (
      <View style={styles.wideRoot}>
        <View
          style={[
            styles.sidebar,
            { paddingTop: insets.top + 28, paddingBottom: insets.bottom + 20 },
          ]}
        >
          <View style={{ paddingHorizontal: 8 }}>
            <BrandLogo width={184} />
          </View>
          <View style={{ gap: 2 }}>
            {ITEMS.map((item) => (
              <NavButton key={item.path} item={item} active={current === item.path} wide />
            ))}
          </View>
          <View style={{ flex: 1 }} />
          <View style={styles.sideFab}>
            {fab}
            <Text style={styles.sideLabel}>Tạo mới</Text>
          </View>
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>{children}</View>
        {choices}
      </View>
    );

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <View style={{ flex: 1 }}>{children}</View>
      {choices}
      <View style={[styles.bar, { paddingBottom: 8 + insets.bottom }]}>
        {ITEMS.slice(0, 2).map((item) => (
          <NavButton key={item.path} item={item} active={current === item.path} wide={false} />
        ))}
        <View style={styles.fabSlot}>{fab}</View>
        {ITEMS.slice(2).map((item) => (
          <NavButton key={item.path} item={item} active={current === item.path} wide={false} />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: "row",
    alignItems: "flex-end",
    paddingTop: 8,
    backgroundColor: colors.white,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  barItem: { flex: 1, alignItems: "center", gap: 3, paddingVertical: 4, minHeight: 48 },
  barLabel: { fontSize: 12, lineHeight: 16, fontFamily: fonts.medium, color: colors.muted },
  labelActive: { color: colors.primary },
  fabSlot: { flex: 1, alignItems: "center" },
  fab: {
    width: FAB_SIZE,
    height: FAB_SIZE,
    borderRadius: FAB_SIZE / 2,
    marginTop: -FAB_SIZE / 2,
    marginBottom: 4,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.primary,
    borderWidth: 4,
    borderColor: colors.white,
  },
  fabWide: { marginTop: 0, marginBottom: 0, borderWidth: 0 },
  fabPressed: { backgroundColor: colors.primaryPressed, transform: [{ scale: 0.96 }] },
  backdrop: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: "rgba(22, 50, 59, 0.35)",
  },
  choices: { position: "absolute", gap: 8 },
  choicesCentered: { left: 0, right: 0, alignItems: "center" },
  choice: {
    minWidth: 200,
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 16,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.ink,
  },
  choiceText: { ...typography.label, color: colors.ink, fontFamily: fonts.bold },
  wideRoot: { flex: 1, flexDirection: "row", backgroundColor: colors.background },
  sidebar: {
    width: layout.sidebarWidth,
    paddingHorizontal: 16,
    gap: 28,
    backgroundColor: colors.white,
    borderRightWidth: 1,
    borderRightColor: colors.border,
  },
  sideItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 44,
    paddingHorizontal: 12,
  },
  sideItemActive: { backgroundColor: colors.primarySoft },
  sideLabel: { fontSize: 15, fontFamily: fonts.medium, color: colors.muted },
  sideFab: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 6 },
});
