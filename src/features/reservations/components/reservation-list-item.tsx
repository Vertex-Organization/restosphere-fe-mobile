import { Pressable, View } from "react-native";
import { Text } from "@/components/ui/text";
import { AppIcon, ui } from "@/components/ui";
import { useApp } from "@/store/app-store";
import { colors, fonts, radius, typography } from "@/theme";
import {
  addMinutes,
  dateLabel,
  dateTimeLabel,
  dayKey,
  lateMinutes,
  timeLabel,
} from "@/utils/dates";
import { useOpenInStack } from "../hooks/use-open-in-stack";
import {
  awaitingDepositPayment,
  depositReceived,
  depositShortfall,
  closedEvent,
  guestChanges,
  reservationTableIds,
  samePhoneOverlaps,
  statusLabelOf,
  tableCodes,
} from "../rules";
import type { Reservation } from "../types";
import { SourceTag, StatusBadge, statusTone } from "./status-badge";

const TIME_WIDTH = 60;

const CLOSED_VERB: Partial<Record<string, string>> = {
  CANCELLED: "Hủy",
  REJECTED: "Từ chối",
  NO_SHOW: "Ghi nhận không đến",
};

export function ReservationListItem({
  reservation: r,
  onPress,
  trailing,
  compact = false,
  justCreated = false,
  showDate = false,
}: {
  reservation: Reservation;
  /** The booking reception just made; marked so it stands out in the day's list. */
  justCreated?: boolean;
  onPress?(): void;
  trailing?: React.ReactNode;
  compact?: boolean;
  /** Compact cards from several days: tag the day, light red when it has already passed. */
  showDate?: boolean;
}) {
  const { now, state } = useApp();
  const openInStack = useOpenInStack();
  const late = r.status === "CONFIRMED" ? lateMinutes(r, now) : 0;
  // Waiting for a requested deposit reads in the info blue, apart from bookings still to approve.
  const waitingDeposit = awaitingDepositPayment(r);
  const tone = waitingDeposit
    ? { ink: colors.info, background: colors.infoSoft }
    : statusTone(r.status);
  const tableIds = reservationTableIds(r);
  const closed = closedEvent(r);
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
        accessibilityLabel={`${r.code}, ${r.customer.name}, ${statusLabelOf(r)}`}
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
            <Text style={[ui.label, { fontFamily: fonts.bold }]} numberOfLines={2}>
              {r.customer.name}
            </Text>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
              {showDate && <DayTag startsAt={r.startsAt} now={now} />}
              <Text style={ui.caption}>
                {timeLabel(r.startsAt)} · {r.actualGuests ?? r.guests} khách
                {tableIds.length ? ` · Bàn ${tableCodes(state.tables, tableIds)}` : ""}
              </Text>
            </View>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
              <Text style={[ui.caption, { color: tone.ink }]}>{statusLabelOf(r)}</Text>
              <SourceTag source={r.source} small />
            </View>
          </>
        ) : (
          <View style={{ flexDirection: "row", gap: 12, alignItems: "flex-start" }}>
            {/* Fixed width: the font's digits differ in width, so "11:00" and "14:00" would
                otherwise push the divider and the guest name to different places. The time is
                centred in it, across and against the name and guest lines. */}
            <View
              style={{
                width: TIME_WIDTH,
                alignSelf: "stretch",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Text
                style={{
                  ...typography.heading,
                  color: late > 0 ? colors.warning : colors.ink,
                  fontVariant: ["tabular-nums"],
                }}
              >
                {timeLabel(r.startsAt)}
              </Text>
            </View>
            <View style={{ width: 1, alignSelf: "stretch", backgroundColor: colors.border }} />
            <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
              <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
                <Text style={[ui.text, { fontFamily: fonts.bold, flex: 1 }]}>
                  {r.customer.name}
                </Text>
                <AppIcon name="chevron-forward" size={16} color={colors.subtle} />
              </View>
              <View
                style={{ flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" }}
              >
                <AppIcon name="people-outline" size={14} color={colors.muted} />
                <Text style={ui.caption}>{r.actualGuests ?? r.guests} khách</Text>
                {/* The dot travels with the table so a narrow card never ends a line on "·". */}
                <Text style={ui.caption}>
                  · {tableIds.length ? `Bàn ${tableCodes(state.tables, tableIds)}` : "Chưa gán bàn"}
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
              <StatusBadge status={r.status} label={statusLabelOf(r)} />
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
        {/* Under the badges like the other notes, so the time column above only spans the
            name and guest lines and leaves no blank block under the time. */}
        {!compact && !!closed && (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
            <AppIcon name="time-outline" size={14} color={colors.muted} />
            <Text style={[ui.caption, { fontVariant: ["tabular-nums"] }]}>
              {CLOSED_VERB[r.status]} lúc {timeLabel(closed.at)} ·{" "}
              {dateLabel(closed.at).slice(0, -5)}
            </Text>
          </View>
        )}
        {r.status === "PENDING" && r.deposit && !r.deposit.paidAt && (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
            <AppIcon
              name="cash-outline"
              size={14}
              color={waitingDeposit ? colors.info : colors.warning}
            />
            <Text
              style={[
                ui.caption,
                { color: waitingDeposit ? colors.info : colors.warning, flexShrink: 1 },
              ]}
            >
              {r.deposit.dueAt ? "Chờ cọc" : "Cọc khi duyệt"}{" "}
              {r.deposit.amount.toLocaleString("vi-VN")}đ
            </Text>
          </View>
        )}
        {r.deposit?.paidAt && ["PENDING", "CONFIRMED", "ARRIVED"].includes(r.status) && (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
            <AppIcon name="checkmark-circle-outline" size={14} color={colors.success} />
            <Text style={[ui.caption, { color: colors.success, flexShrink: 1 }]}>
              Đã cọc {depositReceived(r).toLocaleString("vi-VN")}đ
            </Text>
          </View>
        )}
        {r.status === "CONFIRMED" && r.deposit && depositShortfall(r) > 0 && (
          // Dishes added after confirming owe a top-up; the booking stays confirmed.
          <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
            <AppIcon name="cash-outline" size={14} color={colors.warning} />
            <Text style={[ui.caption, { color: colors.warning, flexShrink: 1 }]}>
              Thiếu cọc {depositShortfall(r).toLocaleString("vi-VN")}đ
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

/** "Hôm nay", "Ngày mai" or dd/mm; a day already gone is light red. */
function DayTag({ startsAt, now }: { startsAt: string; now: Date }) {
  const day = dayKey(startsAt);
  const today = dayKey(now);
  const past = day < today;
  const label =
    day === today
      ? "Hôm nay"
      : day === dayKey(addMinutes(now, 24 * 60))
        ? "Ngày mai"
        : day.split("-").slice(1).reverse().join("/");
  return (
    <View
      style={{
        paddingHorizontal: 6,
        paddingVertical: 1,
        borderWidth: 1,
        borderRadius: radius.badge,
        borderColor: past ? colors.dangerSoft : colors.border,
        backgroundColor: past ? colors.dangerSoft : colors.white,
      }}
    >
      <Text
        style={{
          fontSize: 12,
          lineHeight: 17,
          fontFamily: fonts.bold,
          color: past ? colors.danger : colors.ink,
        }}
      >
        {label}
      </Text>
    </View>
  );
}
