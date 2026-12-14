import { Linking, Pressable, StyleSheet, View } from "react-native";
import { Text } from "@/components/ui/text";
import { AppIcon, ui } from "@/components/ui";
import { colors, fonts, radius } from "@/theme";
import { dateLabel, dateTimeLabel, timeLabel } from "@/utils/dates";
import { summarizeGuestChanges, type ChangedValue } from "../rules";
import type { Reservation } from "../types";
import { StatusBadge } from "./status-badge";

/** One fact of the 2×2 grid; a value the guest changed shows the old one struck under it. */
function Fact({
  label,
  value,
  changed,
}: {
  label: string;
  value: string;
  changed?: ChangedValue | true;
}) {
  return (
    <View style={styles.fact}>
      <Text style={styles.factLabel}>{label}</Text>
      <View style={!!changed && styles.chip}>
        <Text style={styles.factValue}>{value}</Text>
      </View>
      {changed && changed !== true && (
        <Text style={ui.caption}>
          Trước: <Text style={styles.from}>{changed.from}</Text>
        </Text>
      )}
    </View>
  );
}

/**
 * The booking at a glance: guest, status and code, then date, time, party and table in a
 * 2×2 grid, then the phone with a call button. Fields the guest changed online are outlined.
 */
export function ReservationSummaryCard({
  reservation: r,
  tableLabel,
}: {
  reservation: Reservation;
  tableLabel: string;
}) {
  const changes = summarizeGuestChanges(r);
  // Changes that have no cell in the grid are listed under it.
  const extra = [
    changes?.area && `Khu vực (trước: ${changes.area.from})`,
    changes?.name && `Tên khách (trước: ${changes.name.from})`,
    changes?.note && "Ghi chú",
    changes?.email && "Email",
    changes?.dishes && "Món đặt trước",
    ...(changes?.other ?? []),
  ].filter(Boolean);
  return (
    <View style={[ui.panel, styles.card]}>
      <View style={styles.top}>
        <View style={styles.who}>
          <Text accessibilityRole="header" style={[ui.heading, changes?.name && styles.renamed]}>
            {r.customer.name}
          </Text>
          <Text style={styles.code}>{r.code}</Text>
        </View>
        <StatusBadge status={r.status} />
      </View>
      {changes && (
        <View
          accessibilityLabel={`Khách đã tự đổi thông tin ${changes.count} lần`}
          style={styles.notice}
        >
          <AppIcon name="create-outline" size={16} color={colors.primary} />
          <Text style={styles.noticeText}>
            Khách tự đổi{changes.count > 1 ? ` ${changes.count} lần` : ""} · gần nhất{" "}
            {dateTimeLabel(changes.lastAt)}
            {extra.length ? `\nĐã đổi: ${extra.join(", ")}` : ""}
          </Text>
        </View>
      )}
      <View style={styles.grid}>
        <Fact label="Ngày" value={dateLabel(r.startsAt)} changed={changes?.date} />
        <Fact label="Giờ" value={timeLabel(r.startsAt)} changed={changes?.time} />
        <Fact
          label="Số khách"
          value={`${r.guests} khách`}
          changed={changes?.guests && { from: `${changes.guests.from} khách` }}
        />
        <Fact label="Bàn" value={tableLabel || "Chưa gán"} />
      </View>
      {!!r.customer.phone && (
        <View style={styles.phoneRow}>
          <AppIcon name="call-outline" size={18} color={colors.muted} />
          <Text selectable style={styles.phone}>
            {r.customer.phone}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Gọi ${r.customer.phone}`}
            onPress={() => Linking.openURL(`tel:${r.customer.phone}`)}
            style={({ pressed }) => [styles.call, pressed && { opacity: 0.8 }]}
          >
            <AppIcon name="call" size={15} color={colors.white} />
            <Text style={styles.callText}>Gọi</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: 14 },
  top: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: 10 },
  who: { flex: 1, minWidth: 0, gap: 2 },
  renamed: { textDecorationLine: "underline", textDecorationColor: colors.primary },
  code: {
    fontSize: 13,
    lineHeight: 18,
    fontFamily: fonts.medium,
    color: colors.muted,
    fontVariant: ["tabular-nums"],
  },
  notice: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 6,
    paddingVertical: 2,
    paddingLeft: 10,
    borderLeftWidth: 3,
    borderLeftColor: colors.primary,
  },
  noticeText: { ...StyleSheet.flatten(ui.caption), color: colors.ink, flex: 1 },
  grid: { flexDirection: "row", flexWrap: "wrap", rowGap: 14 },
  fact: { width: "50%", gap: 3, paddingRight: 8, alignItems: "flex-start" },
  factLabel: { ...StyleSheet.flatten(ui.caption), color: colors.muted },
  factValue: {
    fontSize: 17,
    lineHeight: 23,
    fontFamily: fonts.bold,
    color: colors.ink,
    fontVariant: ["tabular-nums"],
  },
  chip: {
    paddingHorizontal: 7,
    borderWidth: 1.5,
    borderColor: colors.primary,
    borderRadius: radius.badge,
  },
  from: { textDecorationLine: "line-through" },
  phoneRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  phone: {
    flex: 1,
    fontSize: 16,
    lineHeight: 22,
    fontFamily: fonts.bold,
    color: colors.ink,
    fontVariant: ["tabular-nums"],
  },
  call: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 14,
    minHeight: 38,
    borderRadius: radius.control,
    backgroundColor: colors.primary,
  },
  callText: { fontSize: 14, lineHeight: 18, fontFamily: fonts.bold, color: colors.white },
});
