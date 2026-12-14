import { router, type Href } from "expo-router";
import type { ReactNode } from "react";
import { Pressable, StyleSheet, View, useWindowDimensions } from "react-native";
import { Text } from "@/components/ui/text";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BrandLogo } from "@/components/brand-logo";
import { AppIcon } from "@/components/ui";
import { ROLE_LABELS } from "@/features/auth/roles";
import { useWideLayout } from "@/hooks/use-wide-layout";
import { useApp } from "@/store/app-store";
import { colors, fonts, layout, radius, typography } from "@/theme";
import { visibleNotifications } from "@/features/waiter/selectors";

export function WorkspaceHeader({
  title,
  notificationsHref,
  profileHref,
  compact = false,
  separated = false,
  accessory,
}: {
  title: string;
  notificationsHref: Href;
  profileHref: Href;
  compact?: boolean;
  /** Brand and actions on a white strip of their own; the page title sits below on the page. */
  separated?: boolean;
  /** Optional control shown at the end of the page-title row (separated header only). */
  accessory?: ReactNode;
}) {
  const { state } = useApp();
  const insets = useSafeAreaInsets();
  const wide = useWideLayout();
  const { width } = useWindowDimensions();
  const unread =
    state.session?.role === "WAITER"
      ? visibleNotifications(state).filter((n) => !n.readBy.includes(state.session!.id)).length
      : state.notifications.filter((n) => !n.read).length;
  const initials = state.session?.name
    .split(" ")
    .slice(-2)
    .map((part) => part[0])
    .join("");
  const actions = (
    <View style={styles.actions}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Thông báo, ${unread} chưa đọc`}
        onPress={() => router.push(notificationsHref)}
        style={({ pressed }) => [
          styles.iconButton,
          { backgroundColor: pressed ? colors.surface : "transparent" },
        ]}
      >
        <AppIcon name="notifications-outline" size={22} color={colors.ink} />
        {unread > 0 && (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>{unread > 9 ? "9+" : unread}</Text>
          </View>
        )}
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Mở thông tin cá nhân"
        onPress={() => router.navigate(profileHref)}
        style={({ pressed }) => [
          styles.avatar,
          separated && styles.avatarSolid,
          { opacity: pressed ? 0.65 : 1 },
        ]}
      >
        <Text style={[styles.initials, separated && { color: colors.white }]}>{initials}</Text>
      </Pressable>
    </View>
  );
  const role = state.session && (
    <View style={styles.role}>
      <View style={styles.dot} />
      <Text style={styles.roleText}>{ROLE_LABELS[state.session.role]}</Text>
    </View>
  );
  if (separated)
    return (
      <View>
        <View style={[styles.bar, { paddingTop: insets.top + 6 }]}>
          <View style={[styles.inner, styles.topRow]}>
            {wide ? (
              role
            ) : (
              <View style={styles.brand}>
                <BrandLogo width={132} />
              </View>
            )}
            {/* Very small phones keep the logo and drop the role label rather than overlap. */}
            {!wide && width >= 360 && role}
            {actions}
          </View>
        </View>
        <View style={styles.pageTitle}>
          <View style={[styles.inner, styles.bottomRow]}>
            <Text accessibilityRole="header" style={[styles.title, compact && typography.heading]}>
              {title}
            </Text>
            {accessory}
          </View>
        </View>
      </View>
    );
  // On wide screens the sidebar already carries the brand and the role.
  if (wide)
    return (
      <View style={[styles.header, { paddingTop: insets.top + 28 }]}>
        <View style={[styles.inner, styles.wideRow]}>
          <Text accessibilityRole="header" style={styles.title}>
            {title}
          </Text>
          {actions}
        </View>
      </View>
    );
  return (
    <View style={[styles.header, { paddingTop: insets.top + (compact ? 4 : 8) }]}>
      <View style={[styles.inner, compact && { gap: 2 }]}>
        <View style={styles.topRow}>
          <View style={styles.brand}>
            <BrandLogo width={148} />
          </View>
          {actions}
        </View>
        <View style={styles.bottomRow}>
          <Text accessibilityRole="header" style={[styles.title, compact && typography.heading]}>
            {title}
          </Text>
          {role}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    backgroundColor: colors.background,
    paddingHorizontal: layout.pagePadding,
    paddingBottom: 4,
  },
  inner: {
    width: "100%",
    maxWidth: layout.maxWidth - layout.pagePadding * 2,
    alignSelf: "center",
    gap: 6,
  },
  wideRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  topRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  brand: { flexDirection: "row", alignItems: "center", gap: 9, flex: 1 },
  actions: { flexDirection: "row", alignItems: "center", gap: 8 },
  iconButton: {
    width: 44,
    height: 44,
    borderRadius: radius.full,
    alignItems: "center",
    justifyContent: "center",
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: radius.full,
    backgroundColor: colors.primarySoft,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: colors.primaryBorder,
  },
  avatarSolid: { backgroundColor: colors.primary, borderColor: colors.primary },
  bar: {
    backgroundColor: colors.white,
    paddingHorizontal: layout.pagePadding,
    paddingBottom: 6,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  pageTitle: {
    backgroundColor: colors.background,
    paddingHorizontal: layout.pagePadding,
    paddingTop: 14,
    paddingBottom: 2,
  },
  initials: { color: colors.primary, fontSize: 14, fontFamily: fonts.bold },
  bottomRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  title: { ...typography.title, color: colors.ink, flex: 1 },
  role: { flexDirection: "row", alignItems: "center", gap: 6 },
  roleText: { ...typography.caption, color: colors.muted },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.success },
  badge: {
    position: "absolute",
    top: 0,
    right: 0,
    minWidth: 17,
    height: 17,
    paddingHorizontal: 3,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: colors.white,
    backgroundColor: colors.danger,
    alignItems: "center",
    justifyContent: "center",
  },
  badgeText: { color: colors.white, fontSize: 10, fontFamily: fonts.bold },
});
