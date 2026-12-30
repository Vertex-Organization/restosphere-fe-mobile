import { useEffect, useState } from "react";
import { AccessibilityInfo, Animated, Easing, Platform, Pressable, View } from "react-native";
import { Text } from "@/components/ui/text";
import { AppIcon, FilterChip, type IconName, ui } from "@/components/ui";
import { colors, fonts, radius, spacing } from "@/theme";
import { dateTimeLabel } from "@/utils/dates";

export function NotificationListHeader({
  unread,
  total,
  onlyUnread,
  onFilter,
  onReadAll,
  readAllLabel,
  framed = false,
}: {
  unread: number;
  total: number;
  onlyUnread: boolean;
  onFilter(value: boolean): void;
  onReadAll(): void;
  readAllLabel: string;
  /** Summary in a card with a bordered "read all" button. */
  framed?: boolean;
}) {
  if (framed)
    return (
      <View style={{ gap: 12, paddingBottom: 16 }}>
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: spacing.compact,
            padding: spacing.compact,
            backgroundColor: colors.white,
            borderRadius: radius.panel,
            borderCurve: "continuous",
            borderWidth: 1,
            borderColor: colors.border,
          }}
        >
          <View
            style={{
              width: 40,
              height: 40,
              borderRadius: radius.control,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: unread ? colors.dangerSoft : colors.surface,
            }}
          >
            <AppIcon
              name="notifications-outline"
              size={20}
              color={unread ? colors.danger : colors.muted}
            />
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={[ui.label, { fontFamily: fonts.bold, color: colors.ink }]}>
              {unread ? `${unread} chưa đọc` : "Đã đọc hết"}
            </Text>
            <Text style={ui.caption}>Tổng {total} thông báo</Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={readAllLabel}
            accessibilityState={{ disabled: !unread }}
            disabled={!unread}
            onPress={onReadAll}
            style={({ pressed }) => ({
              minHeight: 40,
              flexDirection: "row",
              alignItems: "center",
              gap: 6,
              paddingHorizontal: 12,
              borderRadius: radius.control,
              borderWidth: 1,
              borderColor: colors.primaryBorder,
              backgroundColor: pressed ? colors.surface : colors.primarySoft,
              opacity: !unread ? 0.45 : 1,
            })}
          >
            <AppIcon name="checkmark-done-outline" size={18} color={colors.primary} />
            <Text style={[ui.label, { color: colors.primary }]}>Đọc tất cả</Text>
          </Pressable>
        </View>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          <FilterChip title="Tất cả" selected={!onlyUnread} onPress={() => onFilter(false)} />
          <FilterChip
            title={`Chưa đọc (${unread})`}
            selected={onlyUnread}
            onPress={() => onFilter(true)}
          />
        </View>
      </View>
    );
  return (
    <View style={{ gap: 12, paddingBottom: 16 }}>
      <View
        style={{
          flexDirection: "row",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 8,
          flexWrap: "wrap",
        }}
      >
        <Text style={ui.muted}>
          <Text
            style={[
              ui.label,
              { color: unread ? colors.primary : colors.ink, fontFamily: fonts.bold },
            ]}
          >
            {unread} chưa đọc
          </Text>{" "}
          · {total} thông báo
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={readAllLabel}
          accessibilityState={{ disabled: !unread }}
          disabled={!unread}
          onPress={onReadAll}
          style={({ pressed }) => ({
            minHeight: 44,
            flexDirection: "row",
            alignItems: "center",
            gap: 6,
            paddingHorizontal: 8,
            opacity: !unread ? 0.45 : pressed ? 0.6 : 1,
          })}
        >
          <AppIcon name="checkmark-done-outline" size={19} />
          <Text style={[ui.label, { color: colors.primary }]}>Đọc tất cả</Text>
        </Pressable>
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        <FilterChip title="Tất cả" selected={!onlyUnread} onPress={() => onFilter(false)} />
        <FilterChip
          title={`Chưa đọc (${unread})`}
          selected={onlyUnread}
          onPress={() => onFilter(true)}
        />
      </View>
    </View>
  );
}

export function NotificationRow({
  title,
  body,
  at,
  unread,
  category,
  icon,
  tone = "primary",
  alertDot = false,
  onPress,
}: {
  title: string;
  body: string;
  at: string;
  unread: boolean;
  category: string;
  icon: IconName;
  tone?: "primary" | "success" | "danger" | "warning";
  /** Larger red unread dot with a soft pulse. */
  alertDot?: boolean;
  onPress(): void;
}) {
  const ink = colors[tone];
  const tint =
    tone === "primary"
      ? colors.primarySoft
      : tone === "success"
        ? colors.successSoft
        : tone === "danger"
          ? colors.dangerSoft
          : colors.warningSoft;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title}, ${unread ? "chưa đọc" : "đã đọc"}`}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: "row",
        gap: spacing.compact,
        paddingHorizontal: 14,
        paddingVertical: spacing.sm,
        borderLeftWidth: 3,
        borderLeftColor: unread ? ink : colors.white,
        borderBottomWidth: 1,
        borderBottomColor: colors.border,
        backgroundColor: pressed ? colors.surface : unread ? colors.primarySoft : colors.white,
      })}
    >
      <View
        style={{
          width: 30,
          height: 30,
          borderRadius: radius.control,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: tint,
        }}
      >
        <AppIcon name={icon} color={ink} size={17} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Text style={[ui.caption, { color: ink, fontFamily: fonts.medium, flex: 1 }]}>
            {category}
          </Text>
          {unread &&
            (alertDot ? (
              <PulseDot />
            ) : (
              <View
                style={{ width: 7, height: 7, borderRadius: radius.full, backgroundColor: ink }}
              />
            ))}
        </View>
        <Text style={[ui.text, { fontFamily: unread ? fonts.bold : fonts.medium }]}>{title}</Text>
        <Text style={ui.muted}>{body}</Text>
        <View
          style={{
            flexDirection: "row",
            flexWrap: "wrap",
            justifyContent: "space-between",
            gap: 4,
          }}
        >
          <Text style={ui.caption}>{dateTimeLabel(at)}</Text>
          {/* The red dot already marks unread rows, so the text label is dropped there. */}
          {!alertDot && (
            <Text
              style={[
                ui.caption,
                {
                  color: unread ? colors.primary : colors.muted,
                  fontFamily: unread ? fonts.medium : fonts.regular,
                },
              ]}
            >
              {unread ? "Chưa đọc" : "Đã đọc"}
            </Text>
          )}
        </View>
      </View>
    </Pressable>
  );
}

// Red unread marker; a halo grows and fades every 1.6s unless the user asked for reduced motion.
function PulseDot() {
  const [pulse] = useState(() => new Animated.Value(0));
  useEffect(() => {
    let loop: Animated.CompositeAnimation | undefined;
    let cancelled = false;
    void AccessibilityInfo.isReduceMotionEnabled().then((reduced) => {
      if (reduced || cancelled) return;
      loop = Animated.loop(
        Animated.timing(pulse, {
          toValue: 1,
          duration: 1600,
          easing: Easing.out(Easing.ease),
          // The web driver stops after one pass when the native driver is requested.
          useNativeDriver: Platform.OS !== "web",
        }),
      );
      loop.start();
    });
    return () => {
      cancelled = true;
      loop?.stop();
    };
  }, [pulse]);
  return (
    <View style={{ width: 20, height: 20, alignItems: "center", justifyContent: "center" }}>
      <Animated.View
        style={{
          position: "absolute",
          width: 10,
          height: 10,
          borderRadius: radius.full,
          backgroundColor: colors.danger,
          opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.6, 0] }),
          transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 2.2] }) }],
        }}
      />
      <View
        style={{ width: 10, height: 10, borderRadius: radius.full, backgroundColor: colors.danger }}
      />
    </View>
  );
}
