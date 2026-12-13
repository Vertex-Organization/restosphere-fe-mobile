import { Pressable, View } from "react-native";
import { Text } from "@/components/ui/text";
import { AppIcon, ui } from "@/components/ui";
import { useApp } from "@/store/app-store";
import { colors, fonts, radius, typography } from "@/theme";
import { dateTimeLabel, lateMinutes, timeLabel } from "@/utils/dates";
import { useOpenInStack } from "../hooks/use-open-in-stack";
import { STATUS_LABELS } from "../labels";
import { guestChanges, reservationTableIds, samePhoneOverlaps, tableCodes } from "../rules";
import type { Reservation } from "../types";
import { SourceTag, StatusBadge, statusTone } from "./status-badge";

export function ReservationListItem({
  reservation: r,
  onPress,
  trailing,
  compact = false,
  justCreated = false,
}: {
  reservation: Reservation;
  /** The booking reception just made; marked so it stands out in the day's list. */
  justCreated?: boolean;
  onPress?(): void;
  trailing?: React.ReactNode;
  compact?: boolean;
}) {
  const { now, state } = useApp();
  const openInStack = useOpenInStack();
  const late = r.status === "CONFIRMED" ? lateMinutes(r, now) : 0;
  const tone = statusTone(r.status);
  const tableIds = reservationTableIds(r);
  // Only worth flagging while the booking is still ahead of reception.
  const lastChange = ["PENDING", "CONFIRMED"].includes(r.status) ? guestChanges(r)[0] : undefined;
  const duplicates = ["PENDING", "CONFIRMED", "ARRIVED"].includes(r.status)
    ? samePhoneOverlaps(state, r, r.id)
    : [];
  return (
    <View
      style={{
        flexDirection: compact ? "row" : "column",
        alignItems: compact ? "center" : "stretch",
        gap: compact ? 8 : 0,
        paddingRight: compact ? 8 : 0,
        backgroundColor: colors.white,
        borderRadius: radius.control,
        borderCurve: "continuous",
        overflow: "hidden",
        borderWidth: justCreated ? 2 : 1,
        borderColor: justCreated ? colors.primary : colors.border,
        borderLeftWidth: 3,
        borderLeftColor: late > 0 ? colors.warning : tone.ink,
      }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${r.code}, ${r.customer.name}, ${STATUS_LABELS[r.status]}`}
        onPress={onPress ?? (() => openInStack("reservations/[id]", r.id))}
        style={({ pressed }) => ({
          flex: compact ? 1 : undefined,
          minWidth: 0,
          minHeight: compact ? 44 : undefined,
          padding: compact ? 8 : 12,
          paddingRight: compact ? 0 : 12,
          gap: compact ? 3 : 10,
          backgroundColor: pressed ? colors.surface : colors.white,
        })}
      >
        {compact ? (
          <>
            <Text style={[ui.label, { fontFamily: fonts.medium }]} numberOfLines={2}>
              {r.customer.name}
            </Text>
            <Text style={ui.caption}>
              {timeLabel(r.startsAt)} · {r.actualGuests ?? r.guests} khách
              {tableIds.length ? ` · Bàn ${tableCodes(state.tables, tableIds)}` : ""}
            </Text>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
              <Text style={[ui.caption, { color: tone.ink }]}>{STATUS_LABELS[r.status]}</Text>
              <SourceTag source={r.source} small />
            </View>
          </>
        ) : (
          <View style={{ flexDirection: "row", gap: 12, alignItems: "flex-start" }}>
            <View style={{ minWidth: 50, paddingVertical: 2, gap: 2 }}>
              <Text
                style={{
                  ...typography.heading,
                  color: late > 0 ? colors.warning : colors.ink,
                  fontVariant: ["tabular-nums"],
                }}
              >
                {timeLabel(r.startsAt)}
              </Text>
              <Text style={ui.caption}>{r.duration} phút</Text>
            </View>
            <View style={{ width: 1, alignSelf: "stretch", backgroundColor: colors.border }} />
            <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
              <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
                <Text style={[ui.text, { fontFamily: fonts.medium, flex: 1 }]}>
                  {r.customer.name}
                </Text>
                <AppIcon name="chevron-forward" size={16} color={colors.subtle} />
              </View>
              <View
                style={{ flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" }}
              >
                <AppIcon name="people-outline" size={14} color={colors.muted} />
                <Text style={ui.caption}>{r.actualGuests ?? r.guests} khách</Text>
                <Text style={ui.caption}>·</Text>
                <Text style={ui.caption}>
                  {tableIds.length ? `Bàn ${tableCodes(state.tables, tableIds)}` : "Chưa gán bàn"}
                </Text>
              </View>
            </View>
          </View>
        )}
        {!compact && (
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              flexWrap: "wrap",
              gap: 8,
            }}
          >
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
              <StatusBadge status={r.status} />
              <SourceTag source={r.source} />
              {justCreated && (
                <Text style={[ui.caption, { color: colors.primary, fontFamily: fonts.medium }]}>
                  Vừa tạo
                </Text>
              )}
            </View>
            <Text style={[ui.caption, { fontVariant: ["tabular-nums"] }]}>{r.code}</Text>
          </View>
        )}
        {r.status === "PENDING" && r.deposit && !r.deposit.paidAt && (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
            <AppIcon name="cash-outline" size={14} color={colors.warning} />
            <Text style={[ui.caption, { color: colors.warning, flexShrink: 1 }]}>
              Chờ cọc {r.deposit.amount.toLocaleString("vi-VN")}đ
            </Text>
          </View>
        )}
        {r.deposit?.paidAt && ["PENDING", "CONFIRMED", "ARRIVED"].includes(r.status) && (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
            <AppIcon name="checkmark-circle-outline" size={14} color={colors.success} />
            <Text style={[ui.caption, { color: colors.success, flexShrink: 1 }]}>
              Đã cọc {r.deposit.amount.toLocaleString("vi-VN")}đ
            </Text>
          </View>
        )}
        {lastChange && (
          <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 5 }}>
            <AppIcon name="create-outline" size={14} color={colors.info} />
            <Text style={[ui.caption, { color: colors.info, flexShrink: 1 }]}>
              Khách đổi lúc {dateTimeLabel(lastChange.at)}: {lastChange.changes.join(", ")}
            </Text>
          </View>
        )}
        {duplicates.length > 0 && (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
            <AppIcon name="warning-outline" size={14} color={colors.warning} />
            <Text style={[ui.caption, { color: colors.warning }]}>
              Trùng SĐT, trùng giờ với {duplicates.map((d) => d.code).join(", ")}
            </Text>
          </View>
        )}
        {late > 0 && (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
            <AppIcon name="alert-circle-outline" size={14} color={colors.warning} />
            <Text style={[ui.caption, { color: colors.warning }]}>
              Trễ {late} phút · Khách chưa đến
            </Text>
          </View>
        )}
      </Pressable>
      {trailing && (
        <View style={compact ? { maxWidth: "42%" } : { paddingHorizontal: 12, paddingBottom: 12 }}>
          {trailing}
        </View>
      )}
    </View>
  );
}
