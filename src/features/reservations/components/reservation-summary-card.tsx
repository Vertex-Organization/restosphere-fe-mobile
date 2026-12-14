import type { ReactNode } from "react";
import { Linking, StyleSheet, View } from "react-native";
import { Text } from "@/components/ui/text";
import { AppIcon, ui } from "@/components/ui";
import { colors, fonts } from "@/theme";
import { dateLabel, dateTimeLabel, timeLabel } from "@/utils/dates";
import { summarizeGuestChanges, type ChangedValue } from "../rules";
import type { Reservation } from "../types";
import { StatusBadge } from "./status-badge";

const LABEL_WIDTH = 92;

/** New value outlined like a chip; the old one sits under it, small and struck through. */
function Changed({ from, to }: { from?: string; to: string }) {
  return (
    <View style={styles.changed}>
      <View style={styles.chip}>
        <Text style={styles.chipText}>{to}</Text>
      </View>
      {from ? (
        <Text style={ui.caption}>
          Trước: <Text style={styles.from}>{from}</Text>
        </Text>
      ) : null}
    </View>
  );
}

function Row({
  label,
  value,
  changed,
  first = false,
}: {
  label: string;
  value: ReactNode;
  /** Set when the guest changed this field; `from` is left out when the old value is unknown. */
  changed?: ChangedValue | true;
  first?: boolean;
}) {
  return (
    <View style={[styles.row, !first && styles.rowLine, !!changed && styles.rowChanged]}>
      <Text style={[styles.label, !!changed && styles.labelChanged]}>{label}</Text>
      <View style={styles.value}>
        {changed && typeof value === "string" ? (
          <Changed from={changed === true ? undefined : changed.from} to={value} />
        ) : typeof value === "string" ? (
          <Text style={styles.plain}>{value}</Text>
        ) : (
          value
        )}
      </View>
    </View>
  );
}

/**
 * One block for the booking's key facts. Fields the guest changed on the website show the old
 * value, an arrow and the new value outlined, in the same rows as everything else.
 */
export function ReservationSummaryCard({
  reservation: r,
  tableLabel,
  areaName,
}: {
  reservation: Reservation;
  tableLabel: string;
  areaName?: string;
}) {
  const changes = summarizeGuestChanges(r);
  const rows: { key: string; label: string; value: ReactNode; changed?: ChangedValue | true }[] = [
    { key: "code", label: "Mã lịch", value: r.code },
    { key: "time", label: "Giờ đến", value: timeLabel(r.startsAt), changed: changes?.time },
    { key: "date", label: "Ngày", value: dateLabel(r.startsAt), changed: changes?.date },
    {
      key: "guests",
      label: "Số khách",
      value: `${r.actualGuests ?? r.guests} khách`,
      changed: changes?.guests && { from: `${changes.guests.from} khách` },
    },
    { key: "table", label: "Bàn", value: tableLabel ? `Bàn ${tableLabel}` : "Chưa gán bàn" },
  ];
  if (areaName || changes?.area)
    rows.push({
      key: "area",
      label: "Khu vực",
      value: areaName ?? "Không yêu cầu khu",
      changed: changes?.area,
    });
  if (changes?.name)
    rows.push({ key: "name", label: "Tên khách", value: r.customer.name, changed: changes.name });
  if (changes?.note) rows.push({ key: "note", label: "Ghi chú", value: "Đã đổi", changed: true });
  if (changes?.email)
    rows.push({ key: "email", label: "Email", value: r.email || "Đã đổi", changed: true });
  if (changes?.dishes)
    rows.push({ key: "dishes", label: "Món đặt trước", value: "Đã đổi", changed: true });
  for (const [index, line] of (changes?.other ?? []).entries())
    rows.push({ key: `other-${index}`, label: "Khác", value: line, changed: true });
  if (r.customer.phone)
    rows.push({
      key: "phone",
      label: "Điện thoại",
      value: (
        <Text
          accessibilityRole="link"
          accessibilityLabel={`Gọi ${r.customer.phone}`}
          onPress={() => Linking.openURL(`tel:${r.customer.phone}`)}
          style={styles.plain}
        >
          <AppIcon name="call-outline" size={15} color={colors.primary} /> {r.customer.phone}
        </Text>
      ),
    });

  return (
    <View style={[ui.panel, { gap: 12 }]}>
      <View style={ui.row}>
        <Text accessibilityRole="header" style={[ui.heading, { flexShrink: 1 }]}>
          {r.customer.name}
        </Text>
        <StatusBadge status={r.status} />
      </View>
      {changes && (
        <View
          accessibilityLabel={`Khách đã tự đổi thông tin ${changes.count} lần`}
          style={styles.notice}
        >
          <AppIcon name="create-outline" size={16} color={colors.primary} />
          <Text style={[ui.caption, { color: colors.ink, fontFamily: fonts.medium, flex: 1 }]}>
            Khách tự đổi{changes.count > 1 ? ` ${changes.count} lần` : ""} · gần nhất{" "}
            {dateTimeLabel(changes.lastAt)}
          </Text>
        </View>
      )}
      <View>
        {rows.map(({ key, ...row }, index) => (
          <Row key={key} first={index === 0} {...row} />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  notice: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 2,
    paddingLeft: 10,
    borderLeftWidth: 3,
    borderLeftColor: colors.primary,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 40,
    paddingVertical: 6,
    gap: 8,
  },
  // A changed value is two lines; its label lines up with the new value, not between the two.
  rowChanged: { alignItems: "flex-start", paddingVertical: 8 },
  labelChanged: { paddingTop: 3, color: colors.primary, fontFamily: fonts.medium },
  rowLine: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  label: { ...StyleSheet.flatten(ui.caption), width: LABEL_WIDTH },
  value: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 6,
  },
  // Unchanged values: plain ink, bold, so they read as firmly as the changed ones.
  plain: { ...StyleSheet.flatten(ui.label), color: colors.ink, fontFamily: fonts.bold },
  changed: { flexShrink: 1, alignItems: "flex-start", gap: 3 },
  from: { textDecorationLine: "line-through" },
  chip: {
    maxWidth: "100%",
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderWidth: 1.5,
    borderColor: colors.primary,
  },
  chipText: { ...StyleSheet.flatten(ui.label), color: colors.primary, fontFamily: fonts.bold },
});
