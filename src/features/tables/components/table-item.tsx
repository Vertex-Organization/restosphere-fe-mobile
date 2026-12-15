import { Pressable, StyleSheet, View } from "react-native";
import { Text } from "@/components/ui/text";
import { AppIcon, ui, type IconName } from "@/components/ui";
import { statusTone } from "@/features/reservations/components/status-badge";
import { useOpenInStack } from "@/features/reservations/hooks/use-open-in-stack";
import { endsAt, heldRange, holdsTable, reservationTableIds } from "@/features/reservations/rules";
import { useApp } from "@/store/app-store";
import { colors, fonts, radius } from "@/theme";
import { timeLabel } from "@/utils/dates";
import { TABLE_LABELS } from "../labels";
import type { RestaurantTable } from "../types";

export function TableItem({
  table: t,
  onPress,
  reason,
  selected,
  hideArea,
}: {
  table: RestaurantTable;
  /** Leave the area out when the list is already grouped by area. */
  hideArea?: boolean;
  onPress?(): void;
  reason?: string;
  selected?: boolean;
}) {
  const { state, now } = useApp();
  const openInStack = useOpenInStack();
  const next = state.reservations
    .filter(
      (r) =>
        reservationTableIds(r).includes(t.id) &&
        holdsTable(r) &&
        (r.status === "SEATED" || endsAt(heldRange(r)) > now),
    )
    .sort(
      (a, b) =>
        Number(b.status === "SEATED") - Number(a.status === "SEATED") ||
        new Date(heldRange(a).startsAt).getTime() - new Date(heldRange(b).startsAt).getTime(),
    )[0];
  const tone = statusTone(t.status);
  const icons: Record<RestaurantTable["status"], IconName> = {
    AVAILABLE: "checkmark-circle",
    OCCUPIED: "people-outline",
    CLEANING: "brush-outline",
    OUT_OF_SERVICE: "remove-circle-outline",
  };
  const held = next && next.status !== "SEATED";
  const current = next?.status === "SEATED" ? next : undefined;
  const disabled = !!reason && !selected;
  const free = t.status === "AVAILABLE";
  // Busy tables step back so the free ones are what the eye finds first.
  const busy = t.status === "OCCUPIED" || t.status === "OUT_OF_SERVICE";
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Bàn ${t.code}, ${t.capacity} chỗ, ${TABLE_LABELS[t.status]}${held ? `, giữ lúc ${timeLabel(heldRange(next).startsAt)}` : ""}${reason ? `, ${reason}` : ""}`}
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={onPress ?? (() => openInStack("tables/[id]", t.id))}
      style={({ pressed }) => [
        ui.panel,
        styles.card,
        free && styles.free,
        busy && styles.busy,
        selected && styles.selected,
        reason ? { opacity: 0.55 } : null,
        pressed && styles.pressed,
      ]}
    >
      <View style={styles.top}>
        <Text style={[ui.heading, styles.code, busy && { color: colors.muted }]}>{t.code}</Text>
        <View style={styles.seats}>
          <AppIcon name="people-outline" size={14} color={colors.muted} />
          <Text style={styles.seatsText}>{t.capacity}</Text>
        </View>
      </View>
      <View style={styles.status}>
        <AppIcon
          name={selected ? "checkmark-circle" : icons[t.status]}
          size={15}
          color={selected ? colors.primary : busy ? colors.muted : tone.ink}
        />
        <Text
          style={[
            styles.statusText,
            { color: selected ? colors.primary : busy ? colors.muted : tone.ink },
          ]}
        >
          {TABLE_LABELS[t.status]}
        </Text>
      </View>
      {!hideArea && (
        <Text style={ui.caption} numberOfLines={1}>
          {state.areas.find((a) => a.id === t.areaId)?.name}
        </Text>
      )}
      {current && (
        <Text style={ui.caption} numberOfLines={1}>
          {current.customer.name}
        </Text>
      )}
      {held && (
        <View style={styles.tag}>
          <AppIcon name="time-outline" size={13} color={colors.info} />
          <Text style={styles.tagText}>Giữ lúc {timeLabel(heldRange(next).startsAt)}</Text>
        </View>
      )}
      {reason && <Text style={[ui.caption, { color: colors.danger }]}>{reason}</Text>}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    padding: 10,
    flex: 1,
    minHeight: 92,
    gap: 6,
    borderWidth: 1,
    borderColor: colors.border,
  },
  free: { borderWidth: 1.5, borderColor: colors.success },
  busy: { backgroundColor: colors.surface, opacity: 0.6, boxShadow: "none" },
  selected: { borderWidth: 1.5, borderColor: colors.primary, backgroundColor: colors.primarySoft },
  pressed: { transform: [{ scale: 0.97 }] },
  top: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6 },
  code: { fontVariant: ["tabular-nums"] },
  seats: { flexDirection: "row", alignItems: "center", gap: 3 },
  seatsText: { fontSize: 13, lineHeight: 18, fontFamily: fonts.medium, color: colors.muted },
  status: { flexDirection: "row", alignItems: "center", gap: 4 },
  statusText: { fontSize: 13, lineHeight: 18, fontFamily: fonts.bold, flexShrink: 1 },
  tag: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: radius.badge,
    backgroundColor: colors.infoSoft,
  },
  tagText: { fontSize: 12, lineHeight: 16, fontFamily: fonts.bold, color: colors.info },
});
