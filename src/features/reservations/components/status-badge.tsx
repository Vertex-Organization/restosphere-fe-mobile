import { View } from "react-native";
import { Text } from "@/components/ui/text";
import { AppIcon, ui, type IconName } from "@/components/ui";
import { TABLE_LABELS } from "@/features/tables/labels";
import type { TableStatus } from "@/features/tables/types";
import { colors, fonts, radius } from "@/theme";
import { SOURCE_TAGS, STATUS_LABELS } from "../labels";
import type { Reservation, ReservationStatus } from "../types";

type ReservationSource = Reservation["source"];
export const DEPOSIT_WAITING_LABEL = "Chờ cọc";

export function statusTone(status: ReservationStatus | TableStatus) {
  if (["REJECTED", "CANCELLED"].includes(status))
    return { ink: colors.danger, background: colors.dangerSoft };
  if (["PENDING", "CLEANING", "NO_SHOW"].includes(status))
    return { ink: colors.warning, background: colors.warningSoft };
  if (["AVAILABLE", "COMPLETED", "ARRIVED"].includes(status))
    return { ink: colors.success, background: colors.successSoft };
  if (["CONFIRMED", "SEATED", "OCCUPIED"].includes(status))
    return { ink: colors.info, background: colors.infoSoft };
  return { ink: colors.muted, background: colors.background };
}
export function StatusBadge({
  status,
  label: override,
}: {
  status: ReservationStatus | TableStatus;
  /** Replaces the status name, e.g. "Chờ cọc" for a PENDING booking waiting for its deposit. */
  label?: string;
}) {
  // "Chờ cọc" (an approved booking waiting for money) reads in the info blue, not PENDING amber.
  const tone =
    override === DEPOSIT_WAITING_LABEL
      ? { ink: colors.info, background: colors.infoSoft }
      : statusTone(status);
  const label =
    override ??
    (status in STATUS_LABELS
      ? STATUS_LABELS[status as ReservationStatus]
      : TABLE_LABELS[status as TableStatus]);
  const icon: IconName = ["AVAILABLE", "COMPLETED"].includes(status)
    ? "checkmark-circle-outline"
    : ["ARRIVED", "SEATED", "OCCUPIED"].includes(status)
      ? "people-outline"
      : status === "CONFIRMED"
        ? "calendar-outline"
        : status === "CLEANING"
          ? "brush-outline"
          : ["PENDING", "NO_SHOW"].includes(status)
            ? "time-outline"
            : "remove-circle-outline";
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 5,
        paddingHorizontal: 8,
        paddingVertical: 5,
        borderRadius: radius.badge,
        alignSelf: "flex-start",
        backgroundColor: tone.background,
      }}
    >
      <AppIcon name={icon} size={14} color={tone.ink} />
      <Text style={[ui.caption, { fontFamily: fonts.medium, color: tone.ink, flexShrink: 1 }]}>
        {label}
      </Text>
    </View>
  );
}

const SOURCE_ICONS: Record<ReservationSource, IconName> = {
  WEB: "globe-outline",
  PHONE: "person-outline",
  WALK_IN: "person-outline",
};
// Outlined so it never reads as a status.
export function SourceTag({
  source,
  small = false,
  label,
}: {
  source: ReservationSource;
  small?: boolean;
  /** A longer wording ("Khách tự đặt") where there is room; the list keeps the short tag. */
  label?: string;
}) {
  return (
    <View
      accessibilityLabel={`Nguồn: ${label ?? SOURCE_TAGS[source]}`}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 4,
        paddingHorizontal: small ? 6 : 8,
        paddingVertical: small ? 2 : 4,
        borderRadius: radius.badge,
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: colors.white,
        alignSelf: "flex-start",
      }}
    >
      <AppIcon name={SOURCE_ICONS[source]} size={small ? 12 : 13} color={colors.muted} />
      <Text style={[ui.caption, { fontFamily: fonts.medium, color: colors.muted }]}>
        {label ?? SOURCE_TAGS[source]}
      </Text>
    </View>
  );
}
