import { router, usePathname, type Href } from "expo-router";
import { useEffect, useRef, useState } from "react";
import {
  Animated,
  Easing,
  type GestureResponderEvent,
  Pressable,
  StyleSheet,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BrandLogo } from "@/components/brand-logo";
import { AppIcon, type IconName } from "@/components/ui";
import { Text } from "@/components/ui/text";
import { useWideLayout } from "@/hooks/use-wide-layout";
import { colors, fonts, layout } from "@/theme";

type NavItem = { href: Href; path: string; label: string; icon: IconName; activeIcon: IconName };

const ITEMS: NavItem[] = [
  {
    href: "/reception/overview",
    path: "/reception/overview",
    label: "Trang chủ",
    icon: "home-outline",
    activeIcon: "home",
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

type Side = "left" | "right";

/** Left half takes a booking, right half checks a guest in. */
const CHOICES: Record<Side, { href: Href; label: string; icon: IconName }> = {
  left: { href: "/reception/reservations/form", label: "Tạo đặt bàn", icon: "calendar-outline" },
  right: { href: "/reception/check-in", label: "Đón khách", icon: "scan-outline" },
};

const FAB_SIZE = 60;
/** Half circle radius: larger on phones, sized to the sidebar on wide screens. */
const RADIUS = 150;
const WIDE_RADIUS = 124;
const HOLD_MS = 220;
const DRAG_START = 8;
/** How far past the edge of the half circle a drag still picks a half. */
const FAR_MARGIN = 110;

/** Which half a finger dragged from the button points at, if any. */
function pickSide(dx: number, dy: number, radius: number): Side | null {
  const distance = Math.hypot(dx, dy);
  // Too close to the button, below it, or dragged well past the half circle: nothing picked.
  if (distance < FAB_SIZE / 2 + 6 || dy > FAB_SIZE / 2 || distance > radius + FAR_MARGIN)
    return null;
  return dx < 0 ? "left" : "right";
}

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
 * button opens a half circle: left half takes a booking, right half checks a guest in. Holding the
 * button and dragging left or right picks a half in one move.
 */
export function ReceptionNav({ children }: { children: React.ReactNode }) {
  const wide = useWideLayout();
  const insets = useSafeAreaInsets();
  const pathname = usePathname();
  const current = activePath(pathname);
  const [open, setOpen] = useState(false);
  const [shown, setShown] = useState(false);
  const [hovered, setHovered] = useState<Side | null>(null);
  const [progress] = useState(() => new Animated.Value(0));
  // Where the dragged button sits relative to its resting place.
  const [drag] = useState(() => new Animated.ValueXY({ x: 0, y: 0 }));
  const radius = wide ? WIDE_RADIUS : RADIUS;
  const reach = radius - FAB_SIZE / 2 - 6;
  // The button shrinks while dragged so the half circle stays readable.
  const [shrink] = useState(() => new Animated.Value(1));
  const resize = (toValue: number) =>
    Animated.spring(shrink, {
      toValue,
      damping: 16,
      stiffness: 320,
      useNativeDriver: true,
    }).start();
  const settle = () => {
    resize(1);
    Animated.spring(drag, {
      toValue: { x: 0, y: 0 },
      damping: 16,
      stiffness: 280,
      useNativeDriver: true,
    }).start();
  };

  // How far each half has popped out towards the finger.
  const [popLeft] = useState(() => new Animated.Value(0));
  const [popRight] = useState(() => new Animated.Value(0));
  const toggle = (next: boolean) => {
    setOpen(next);
    if (next) {
      // A half can be left popped out when the page changed mid-animation (the native animation
      // stops with its view): every opening starts from two flat halves.
      for (const value of [popLeft, popRight]) {
        value.stopAnimation();
        value.setValue(0);
      }
      setShown(true);
    } else setHovered(null);
    progress.stopAnimation();
    (next
      ? Animated.spring(progress, {
          toValue: 1,
          damping: 18,
          stiffness: 260,
          mass: 0.8,
          useNativeDriver: true,
        })
      : Animated.timing(progress, {
          toValue: 0,
          duration: 140,
          easing: Easing.in(Easing.cubic),
          useNativeDriver: true,
        })
    ).start(({ finished }) => {
      if (finished && !next) setShown(false);
    });
  };

  const choose = (side: Side) => {
    toggle(false);
    router.navigate(CHOICES[side].href);
  };

  // One press on the round button: a quick tap toggles the half circle; holding opens it; dragging
  // towards a half picks it on release.
  const press = useRef({
    x: 0,
    y: 0,
    wasOpen: false,
    openedHere: false,
    dragged: false,
    timer: undefined as ReturnType<typeof setTimeout> | undefined,
  });
  const openFromPress = () => {
    if (press.current.wasOpen || press.current.openedHere) return;
    press.current.openedHere = true;
    toggle(true);
  };
  const responder = {
    onStartShouldSetResponder: () => true,
    onResponderTerminationRequest: () => false,
    onResponderGrant: (event: GestureResponderEvent) => {
      const { pageX, pageY } = event.nativeEvent;
      press.current = {
        x: pageX,
        y: pageY,
        wasOpen: open,
        openedHere: false,
        dragged: false,
        timer: undefined,
      };
      press.current.timer = setTimeout(openFromPress, HOLD_MS);
    },
    onResponderMove: (event: GestureResponderEvent) => {
      const dx = event.nativeEvent.pageX - press.current.x;
      const dy = event.nativeEvent.pageY - press.current.y;
      if (!press.current.dragged && Math.hypot(dx, dy) > DRAG_START) {
        press.current.dragged = true;
        openFromPress();
        resize(0);
      }
      if (!press.current.dragged) return;
      // The button follows the finger, held inside the half circle.
      const length = Math.hypot(dx, dy);
      const scale = length > reach ? reach / length : 1;
      drag.setValue({ x: dx * scale, y: Math.min(dy * scale, 12) });
      setHovered(pickSide(dx, dy, radius));
    },
    onResponderRelease: (event: GestureResponderEvent) => {
      clearTimeout(press.current.timer);
      const { dragged, openedHere, wasOpen } = press.current;
      const side = dragged
        ? pickSide(
            event.nativeEvent.pageX - press.current.x,
            event.nativeEvent.pageY - press.current.y,
            radius,
          )
        : null;
      settle();
      if (side) choose(side);
      else if (dragged) toggle(false);
      else if (!openedHere) toggle(!wasOpen);
      // Held still until it opened: it stays open so a half can be tapped.
    },
    onResponderTerminate: () => {
      clearTimeout(press.current.timer);
      setHovered(null);
      settle();
    },
  };

  // The half being pointed at grows and bounces out; the other settles back.
  useEffect(() => {
    for (const [side, value] of [
      ["left", popLeft],
      ["right", popRight],
    ] as const)
      Animated.spring(value, {
        toValue: hovered === side ? 1 : 0,
        damping: 8,
        stiffness: 320,
        mass: 0.7,
        useNativeDriver: true,
      }).start();
  }, [hovered, popLeft, popRight]);

  // Moving to another page closes the choice at once.
  const [seenPath, setSeenPath] = useState(pathname);
  if (pathname !== seenPath) {
    setSeenPath(pathname);
    setOpen(false);
    setShown(false);
    setHovered(null);
  }

  const rotate = progress.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "45deg"] });
  const fab = (
    <Animated.View
      accessible
      accessibilityRole="button"
      accessibilityLabel={open ? "Đóng lựa chọn" : "Tạo đặt bàn hoặc đón khách"}
      accessibilityHint="Giữ và kéo sang trái để tạo đặt bàn, sang phải để đón khách"
      accessibilityState={{ expanded: open }}
      {...responder}
      style={[
        styles.fab,
        wide && styles.fabWide,
        (open || hovered) && styles.fabOpen,
        {
          transform: [
            ...drag.getTranslateTransform(),
            { scale: shrink.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }) },
          ],
        },
      ]}
    >
      <Animated.View
        style={{
          transform: [
            { rotate },
            {
              rotate: shrink.interpolate({ inputRange: [0, 1], outputRange: ["-180deg", "0deg"] }),
            },
            { scale: shrink },
          ],
        }}
      >
        <AppIcon name="add" size={32} color={colors.white} />
      </Animated.View>
    </Animated.View>
  );

  // The half circle grows out of the button: a 2R square centred on the button, scaled about its
  // centre, with the choices in its top half.
  const center = wide
    ? { left: layout.sidebarWidth / 2 - radius, bottom: insets.bottom + 20 + FAB_SIZE / 2 - radius }
    : {
        left: "50%" as const,
        marginLeft: -radius,
        bottom: 12 + insets.bottom + FAB_SIZE / 2 - radius,
      };

  const half = (side: Side) => {
    const choice = CHOICES[side];
    const pop = side === "left" ? popLeft : popRight;
    const out = side === "left" ? -1 : 1;
    return (
      <Animated.View
        key={side}
        style={{
          flex: 1,
          zIndex: hovered === side ? 1 : 0,
          transform: [
            { translateX: pop.interpolate({ inputRange: [0, 1], outputRange: [0, out * 10] }) },
            { translateY: pop.interpolate({ inputRange: [0, 1], outputRange: [0, -14] }) },
            { scale: pop.interpolate({ inputRange: [0, 1], outputRange: [1, 1.08] }) },
          ],
        }}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={choice.label}
          onPress={() => choose(side)}
          onHoverIn={() => setHovered(side)}
          onHoverOut={() => setHovered(null)}
          style={[
            styles.half,
            side === "left" ? { borderTopLeftRadius: radius } : { borderTopRightRadius: radius },
          ]}
        >
          <View
            style={[
              styles.halfContent,
              { top: radius * 0.3 },
              side === "left" ? { right: radius * 0.18 } : { left: radius * 0.18 },
            ]}
          >
            <AppIcon name={choice.icon} size={wide ? 24 : 28} color={colors.white} />
            <Text style={styles.halfText}>{choice.label}</Text>
          </View>
        </Pressable>
      </Animated.View>
    );
  };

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
      <Animated.View
        pointerEvents={open ? "box-none" : "none"}
        style={[
          { position: "absolute", width: radius * 2, height: radius * 2 },
          center,
          {
            opacity: progress.interpolate({ inputRange: [0, 0.4, 1], outputRange: [0, 1, 1] }),
            transform: [
              { scale: progress.interpolate({ inputRange: [0, 1], outputRange: [0.2, 1] }) },
            ],
          },
        ]}
      >
        <View style={[styles.halves, { height: radius }]}>
          {half("left")}
          {half("right")}
        </View>
      </Animated.View>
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
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>{children}</View>
        {choices}
        <View
          pointerEvents="box-none"
          style={[
            styles.sideFab,
            { bottom: insets.bottom + 20, left: layout.sidebarWidth / 2 - FAB_SIZE / 2 },
          ]}
        >
          {fab}
        </View>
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
    cursor: "pointer",
    userSelect: "none",
  },
  fabWide: { marginTop: 0, marginBottom: 0 },
  fabOpen: { backgroundColor: colors.ink },
  backdrop: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: "rgba(22, 50, 59, 0.4)",
  },
  halves: { flexDirection: "row", gap: 4 },
  half: { flex: 1, backgroundColor: colors.primary, overflow: "hidden" },
  halfContent: { position: "absolute", width: 96, alignItems: "center", gap: 4 },
  halfText: {
    fontSize: 15,
    lineHeight: 20,
    fontFamily: fonts.bold,
    color: colors.white,
    textAlign: "center",
  },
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
  sideFab: { position: "absolute" },
});
