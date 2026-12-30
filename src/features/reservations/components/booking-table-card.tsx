import { Pressable, StyleSheet, View } from "react-native";
import { Text } from "@/components/ui/text";
import { AppIcon, ui } from "@/components/ui";
import type { RestaurantTable } from "@/features/tables/types";
import { colors, fonts, radius } from "@/theme";

/**
 * A table as it stands at the time being booked, not as it is right now: a table with
 * guests now can still be free tomorrow. A clash shows as a short tag and is explained
 * when staff tap the card, instead of the card being greyed out.
 */
export function BookingTableCard({
  table: t,
  time,
  clash,
  selected,
  onPress,
}: {
  table: RestaurantTable;
  /** hh:mm being booked, shown on a free table. */
  time: string;
  /** Short reason the table cannot take this booking, e.g. "Có lịch 19:00". */
  clash?: string;
  selected: boolean;
  onPress(): void;
}) {
  const tone = selected ? colors.primary : clash ? colors.warning : colors.success;
  const label = selected ? "Đã chọn" : clash ? clash : `Trống lúc ${time}`;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Bàn ${t.code}, ${t.capacity} chỗ, ${label}`}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => [
        ui.panel,
        styles.card,
        !clash && styles.free,
        selected && styles.selected,
        pressed && styles.pressed,
      ]}
    >
      <View style={styles.top}>
        <Text style={[ui.heading, styles.code]}>{t.code}</Text>
        <View style={styles.seats}>
          <AppIcon name="people-outline" size={14} color={colors.muted} />
          <Text style={styles.seatsText}>{t.capacity}</Text>
        </View>
      </View>
      {clash && !selected ? (
        <View style={styles.tag}>
          <AppIcon name="time-outline" size={13} color={colors.warning} />
          <Text style={styles.tagText}>{clash}</Text>
        </View>
      ) : (
        <View style={styles.status}>
          <AppIcon
            name={selected ? "checkmark-circle" : "checkmark-circle-outline"}
            size={15}
            color={tone}
          />
          <Text style={[styles.statusText, { color: tone }]}>{label}</Text>
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    padding: 10,
    flex: 1,
    minHeight: 76,
    gap: 6,
    borderWidth: 1,
    borderColor: colors.border,
  },
  free: { borderWidth: 1.5, borderColor: colors.success },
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
    backgroundColor: colors.warningSoft,
  },
  tagText: { fontSize: 12, lineHeight: 16, fontFamily: fonts.bold, color: colors.warning },
});
