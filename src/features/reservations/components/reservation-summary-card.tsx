import { useState } from "react";
import { Animated, Easing, Linking, Pressable, StyleSheet, View } from "react-native";
import { Text } from "@/components/ui/text";
import { AppIcon, ui } from "@/components/ui";
import { colors, fonts, radius } from "@/theme";
import { dateLabel, dateTimeLabel, timeLabel } from "@/utils/dates";
import { closedEvent, statusLabelOf, summarizeGuestChanges, type ChangedValue } from "../rules";
import { SOURCE_ORIGINS } from "../labels";
import type { Reservation } from "../types";
import { SourceTag, StatusBadge } from "./status-badge";

const CLOSED_VERB: Partial<Record<Reservation["status"], string>> = {
  CANCELLED: "Đã hủy",
  REJECTED: "Đã từ chối",
  NO_SHOW: "Ghi nhận không đến",
};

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
 * "Gọi": the handset rings for a moment and a ring pulses out, then the phone's dialer opens
 * with the number already typed in. Devices that cannot call get a short note instead.
 */
function CallButton({ phone, onNote }: { phone: string; onNote(text: string): void }) {
  const [ring] = useState(() => new Animated.Value(0));
  const [pulse] = useState(() => new Animated.Value(0));
  const call = () => {
    onNote("");
    ring.setValue(0);
    pulse.setValue(0);
    Animated.parallel([
      Animated.timing(ring, {
        toValue: 1,
        duration: 420,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
      Animated.timing(pulse, {
        toValue: 1,
        duration: 520,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
    ]).start(async () => {
      const url = `tel:${phone.replace(/[^\d+]/g, "")}`;
      try {
        if (await Linking.canOpenURL(url)) await Linking.openURL(url);
        else onNote(`Thiết bị này không gọi được. Hãy bấm số ${phone} trên điện thoại.`);
      } catch {
        onNote(`Thiết bị này không gọi được. Hãy bấm số ${phone} trên điện thoại.`);
      }
    });
  };
  return (
    <View>
      <Animated.View
        pointerEvents="none"
        style={[
          styles.halo,
          {
            opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.35, 0] }),
            transform: [
              { scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.5] }) },
            ],
          },
        ]}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Gọi ${phone}`}
        onPress={call}
        style={({ pressed }) => [styles.call, pressed && { transform: [{ scale: 0.96 }] }]}
      >
        <Animated.View
          style={{
            transform: [
              {
                rotate: ring.interpolate({
                  inputRange: [0, 0.2, 0.4, 0.6, 0.8, 1],
                  outputRange: ["0deg", "-18deg", "16deg", "-12deg", "8deg", "0deg"],
                }),
              },
            ],
          }}
        >
          <AppIcon name="call" size={15} color={colors.white} />
        </Animated.View>
        <Text style={styles.callText}>Gọi</Text>
      </Pressable>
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
  const [callNote, setCallNote] = useState("");
  // Changes that have no cell in the grid are listed under it.
  const extra = [
    changes?.area && `Khu vực (trước: ${changes.area.from})`,
    changes?.name && `Tên khách (trước: ${changes.name.from})`,
    changes?.note && "Ghi chú",
    changes?.email && "Email",
    changes?.dishes && "Món đặt trước",
    ...(changes?.other ?? []),
  ].filter(Boolean);
  const closed = closedEvent(r);
  return (
    <View style={[ui.panel, styles.card]}>
      <View style={styles.top}>
        <View style={styles.who}>
          <Text accessibilityRole="header" style={[ui.heading, changes?.name && styles.renamed]}>
            {r.customer.name}
          </Text>
          <Text style={styles.code}>{r.code}</Text>
          <View style={{ marginTop: 4 }}>
            <SourceTag source={r.source} label={SOURCE_ORIGINS[r.source]} />
          </View>
        </View>
        <StatusBadge status={r.status} label={statusLabelOf(r)} />
      </View>
      {!!closed && (
        <View style={[styles.notice, styles.closed]}>
          <AppIcon name="time-outline" size={16} color={colors.danger} />
          <Text style={[styles.noticeText, { color: colors.ink }]}>
            {CLOSED_VERB[r.status]} lúc {dateTimeLabel(closed.at)}
            {closed.reason ? `\nLý do: ${closed.reason}` : ""}
          </Text>
        </View>
      )}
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
          <CallButton phone={r.customer.phone} onNote={setCallNote} />
        </View>
      )}
      {!!callNote && <Text style={styles.callNote}>{callNote}</Text>}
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
  closed: { borderLeftColor: colors.danger },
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
  halo: {
    position: "absolute",
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    borderRadius: radius.control,
    backgroundColor: colors.primary,
  },
  callNote: { ...StyleSheet.flatten(ui.caption), color: colors.warning, marginTop: -6 },
  callText: { fontSize: 14, lineHeight: 18, fontFamily: fonts.bold, color: colors.white },
});
