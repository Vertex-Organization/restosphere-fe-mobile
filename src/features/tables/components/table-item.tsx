import { Pressable, View } from "react-native";
import { Text } from "@/components/ui/text";
import { AppIcon, ui, type IconName } from "@/components/ui";
import { statusTone } from "@/features/reservations/components/status-badge";
import { useOpenInStack } from "@/features/reservations/hooks/use-open-in-stack";
import { endsAt, heldRange, holdsTable, reservationTableIds } from "@/features/reservations/rules";
import { useApp } from "@/store/app-store";
import { colors, fonts } from "@/theme";
import { timeLabel } from "@/utils/dates";
import { TABLE_LABELS } from "../labels";
import type { RestaurantTable } from "../types";

export function TableItem({
  table: t,
  onPress,
  reason,
  selected,
}: {
  table: RestaurantTable;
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
    AVAILABLE: "checkmark-circle-outline",
    OCCUPIED: "people-outline",
    CLEANING: "brush-outline",
    OUT_OF_SERVICE: "remove-circle-outline",
  };
  const held = next && next.status !== "SEATED";
  const current = next?.status === "SEATED" ? next : undefined;
  const disabled = !!reason && !selected;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Bàn ${t.code}, ${t.capacity} chỗ, ${TABLE_LABELS[t.status]}${held ? `, giữ lúc ${timeLabel(heldRange(next).startsAt)}` : ""}${reason ? `, ${reason}` : ""}`}
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={onPress ?? (() => openInStack("tables/[id]", t.id))}
      style={({ pressed }) => [
        ui.panel,
        {
          padding: 10,
          flex: 1,
          minHeight: 100,
          gap: 4,
          borderColor: selected ? colors.primary : colors.border,
          borderWidth: 1,
          borderLeftWidth: 4,
          borderLeftColor: selected ? colors.primary : tone.ink,
          backgroundColor: selected ? colors.primarySoft : pressed ? colors.surface : colors.white,
          opacity: reason ? 0.6 : 1,
        },
      ]}
    >
      <Text style={[ui.heading, { fontVariant: ["tabular-nums"] }]}>{t.code}</Text>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
        <AppIcon
          name={selected ? "checkmark-circle" : icons[t.status]}
          size={16}
          color={tone.ink}
        />
        <Text style={[ui.label, { color: tone.ink, flexShrink: 1, fontFamily: fonts.medium }]}>
          {TABLE_LABELS[t.status]}
        </Text>
      </View>
      <Text style={ui.caption}>
        {[state.areas.find((a) => a.id === t.areaId)?.name, t.capacity + " chỗ"]
          .filter(Boolean)
          .join(" · ")}
      </Text>
      {held && (
        <Text style={[ui.caption, { color: colors.info }]}>
          Giữ lúc {timeLabel(heldRange(next).startsAt)}
        </Text>
      )}
      {current && (
        <Text style={ui.caption} numberOfLines={1}>
          {current.customer.name}
        </Text>
      )}
      {reason && <Text style={[ui.caption, { color: colors.danger }]}>{reason}</Text>}
    </Pressable>
  );
}
