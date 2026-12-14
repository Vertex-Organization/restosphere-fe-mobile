import { router, Stack, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, View, useWindowDimensions } from "react-native";
import { Text } from "@/components/ui/text";
import { Screen } from "@/components/layout/screen";
import { AppIcon, Button, ConfirmDialog, EmptyState, Field, Message, ui } from "@/components/ui";
import { errorField } from "@/features/auth/api";
import { tableRows, useTableColumns } from "@/features/tables/components/table-grid";
import { useApp } from "@/store/app-store";
import { colors, fonts, radius } from "@/theme";
import { addMinutes, dayKey, shiftDay, timeLabel } from "@/utils/dates";
import { BookingTableCard } from "../components/booking-table-card";
import { MaskedField } from "../components/masked-field";
import {
  DATE_MASK,
  dateDigits,
  dateInputError,
  parseDateTime,
  TIME_MASK,
  timeDigits,
  timeInputError,
} from "../date-input";
import {
  bookingDay,
  closedDayMessage,
  closedDayOn,
  dayMonthYear,
  lastBookableDay,
  getReservationActions,
  hasTimeConflict,
  heldRange,
  holdsTable,
  isTableAvailableForTimeRange,
  isValidPhone,
  reservationTableIds,
  samePhoneOverlaps,
} from "../rules";
import type { IconName } from "@/components/ui/app-icon";
import type { Reservation, ReservationInput } from "../types";

// Server field names shown beside their own input instead of the top banner.
const FIELDS = [
  "name",
  "phone",
  "guests",
  "startsAt",
  "duration",
  "areaId",
  "notes",
  "specialRequests",
  "tableId",
];

export default function ReservationFormScreen() {
  const { id, day } = useLocalSearchParams<{ id?: string; day?: string }>();
  const { state, now } = useApp();
  const r = state.reservations.find((item) => item.id === id);
  if (
    id &&
    (!r ||
      !getReservationActions(r, now, state.session!.role, state.settings.noShowMinutes).includes(
        "edit",
      ))
  )
    return (
      <Screen>
        <EmptyState
          title="Không thể chỉnh sửa lịch này"
          description="Chỉ sửa lịch đang chờ hoặc đã xác nhận, trước khi khách đến."
        />
      </Screen>
    );
  return <ReservationForm key={id ?? day ?? "new"} reservation={r} bookingDate={day} />;
}
const WEEKDAYS = ["Chủ nhật", "Thứ hai", "Thứ ba", "Thứ tư", "Thứ năm", "Thứ sáu", "Thứ bảy"];

/** "Khu A · Sảnh chính" reads A in the area switch. */
function areaShort(name: string) {
  return name
    .split("·")[0]
    .replace(/^Khu\s+/i, "")
    .trim();
}

/** "Thứ ba · hôm nay" under the typed date, so staff can read back what they keyed in. */
function dayHint(value: Date, today: string) {
  const key = dayKey(value);
  const near = key === today ? "hôm nay" : key === shiftDay(today, 1) ? "ngày mai" : "";
  return [WEEKDAYS[value.getDay()], near].filter(Boolean).join(" · ");
}

function ReservationForm({
  reservation: r,
  bookingDate,
}: {
  reservation?: Reservation;
  bookingDate?: string;
}) {
  const { state, now, run } = useApp();
  const columns = useTableColumns();
  // Small phones drop the icon beside "Chọn bàn" so the area switch fits on the same row.
  const narrow = useWindowDimensions().width < 360;
  const [initial] = useState(() => {
    if (r) return new Date(r.startsAt);
    // An hour from now, rounded up to the next quarter so the typed time starts tidy.
    const fallback = addMinutes(now, 60);
    fallback.setMinutes(Math.ceil(fallback.getMinutes() / 15) * 15, 0, 0);
    if (!bookingDate || !/^\d{4}-\d{2}-\d{2}$/.test(bookingDate)) return fallback;
    const picked = new Date(`${bookingDate}T12:00:00`);
    picked.setHours(fallback.getHours(), fallback.getMinutes());
    const last = lastBookableDay(state.settings);
    return Number.isFinite(picked.getTime()) &&
      dayKey(picked) === bookingDate &&
      picked >= now &&
      (!last || bookingDate <= dayKey(last))
      ? picked
      : fallback;
  });
  const [name, setName] = useState(r?.customer.name ?? "");
  const [phone, setPhone] = useState(r?.customer.phone ?? "");
  const [dateValue, setDateValue] = useState(() => dateDigits(initial));
  const [timeValue, setTimeValue] = useState(() => timeDigits(initial));
  const [guests, setGuests] = useState(String(r?.guests ?? 2));
  const [areaId, setArea] = useState(r?.areaId ?? "");
  const [tableIds, setTables] = useState<string[]>(r ? reservationTableIds(r) : []);
  // One note for everything the guest asked; an older booking's two fields read as one.
  const [notes, setNotes] = useState(
    [r?.notes, r?.specialRequests].filter((text) => !!text?.trim()).join("\n"),
  );
  const [error, setError] = useState("");
  const [field, setField] = useState("");
  const [checked, setChecked] = useState(false);
  const fieldError = (...keys: string[]) => (keys.includes(field) ? error : undefined);
  const [discard, setDiscard] = useState(false);
  const typed = parseDateTime(dateValue, timeValue);
  // Until both parts are complete the tables are checked against the last full time typed.
  const [lastGood, setLastGood] = useState(initial);
  const date = typed ?? lastGood;
  const dateError = checked || dateValue.length >= 8 ? dateInputError(dateValue) : "";
  const timeError = checked || timeValue.length >= 4 ? timeInputError(timeValue) : "";
  const input: ReservationInput = {
    customer: { name, phone },
    counter: false,
    startsAt: date.toISOString(),
    guests: Number(guests),
    duration: r?.duration ?? 90,
    areaId: areaId || undefined,
    tableIds,
    notes: notes.trim(),
    specialRequests: "",
    email: r?.email,
    occasion: r?.occasion,
    preorder: r?.preorder,
  };
  const areas = [...state.areas]
    .filter((a) => a.active !== false)
    .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
  // Every working table is shown as it stands at the booked time. One that cannot take the
  // booking keeps a short tag; tapping it explains why instead of selecting it.
  const clashOf = (table: (typeof state.tables)[number]) => {
    const check = isTableAvailableForTimeRange(state, table, { ...input, guests: 1 }, r?.id, now);
    if (check.ok) return undefined;
    const booked = state.reservations.find(
      (other) =>
        other.id !== r?.id &&
        reservationTableIds(other).includes(table.id) &&
        holdsTable(other) &&
        hasTimeConflict(heldRange(other), input, state.settings.bufferMinutes),
    );
    const short = booked
      ? booked.status === "SEATED"
        ? "Đang có khách"
        : `Có lịch ${timeLabel(heldRange(booked).startsAt)}`
      : table.status === "CLEANING"
        ? "Đang dọn"
        : table.status === "OCCUPIED"
          ? "Đang có khách"
          : "Không nhận được";
    return { short, reason: check.reason };
  };
  const groups = areas
    .filter((a) => !areaId || a.id === areaId)
    .map((area) => {
      const tables = state.tables
        .filter((t) => t.areaId === area.id && t.status !== "OUT_OF_SERVICE")
        .sort((a, b) => a.code.localeCompare(b.code, "vi", { numeric: true }))
        .map((table) => ({ table, selected: tableIds.includes(table.id), clash: clashOf(table) }));
      return { area, tables, free: tables.filter(({ clash }) => !clash).length };
    });
  // Why the last tapped table could not be picked, shown under that table's row.
  const [tableNotice, setTableNotice] = useState({ id: "", reason: "" });
  const clearNotice = () => setTableNotice({ id: "", reason: "" });
  function toggleTable(id: string, selected: boolean, clash?: { reason: string }) {
    if (selected) {
      setTables((ids) => ids.filter((x) => x !== id));
      clearNotice();
      return;
    }
    if (clash) {
      setTableNotice({ id, reason: clash.reason });
      return;
    }
    setTables((ids) => [...ids, id]);
    clearNotice();
  }
  const selectedCapacity = state.tables.reduce(
    (total, table) => total + (tableIds.includes(table.id) ? table.capacity : 0),
    0,
  );
  const duplicates = isValidPhone(phone) ? samePhoneOverlaps(state, input, r?.id) : [];
  const day = bookingDay(date, state.settings);
  const closed = closedDayOn(day, state.settings);
  function clearDateError() {
    if (field === "startsAt") {
      setError("");
      setField("");
    }
  }
  function changeDate(next: string) {
    setDateValue(next);
    const at = parseDateTime(next, timeValue);
    if (at) setLastGood(at);
    clearDateError();
  }
  function changeTime(next: string) {
    setTimeValue(next);
    const at = parseDateTime(dateValue, next);
    if (at) setLastGood(at);
    clearDateError();
  }
  function pickArea(id: string) {
    setArea(id);
    clearNotice();
    // A booking held for one area cannot keep tables from another.
    if (id)
      setTables((ids) => ids.filter((t) => state.tables.find((x) => x.id === t)?.areaId === id));
  }
  async function save() {
    setError("");
    setField("");
    setChecked(true);
    if (!typed) return;
    try {
      if (r) {
        await run({ type: "edit", id: r.id, input });
        router.replace(`/reception/reservations/${r.id}`);
        return;
      }
      const id = await run({ type: "create", input });
      if (!id) return;
      // Reception took this booking itself, so it needs no second approval: confirm it at once.
      // A deposit still owed or no free table keeps it pending, as on the detail screen.
      await run({ type: "confirm", id }).catch(() => undefined);
      router.replace({
        pathname: "/reception/bookings",
        params: { day: dayKey(date), created: id },
      });
    } catch (e) {
      setError((e as Error).message);
      setField(errorField(e) ?? "");
    }
  }
  const generalError = error && !FIELDS.includes(field) ? error : "";
  const footer = (
    <View style={{ gap: 8 }}>
      {!!generalError && <Message>{generalError}</Message>}
      <View style={styles.pair}>
        <View style={{ flex: 1 }}>
          <Button title="Hủy" variant="secondary" onPress={() => setDiscard(true)} />
        </View>
        <View style={{ flex: 2 }}>
          <Button title={r ? "Lưu thay đổi" : "Lưu đặt bàn"} onPress={save} />
        </View>
      </View>
    </View>
  );
  return (
    <Screen contentContainerStyle={{ gap: 12, paddingTop: 6 }} footer={footer}>
      <Stack.Screen options={{ title: r ? `Sửa ${r.code}` : "Tạo đặt bàn" }} />
      <View style={styles.intro}>
        <Text accessibilityRole="header" style={ui.title}>
          {r ? "Sửa đặt bàn" : "Đặt bàn mới"}
        </Text>
        <Text style={ui.caption}>
          {r
            ? `${r.code} · ${r.customer.name}`
            : "Khách gọi điện hoặc đặt tại quầy · lịch được xác nhận ngay khi lưu."}
        </Text>
      </View>

      <View style={[ui.panel, styles.block]}>
        <BlockTitle icon="person-outline" title="Khách" />
        <Field
          label="Tên khách *"
          value={name}
          onChangeText={setName}
          error={fieldError("name")}
          autoCapitalize="words"
        />
        <View style={styles.pair}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Field
              label="Số điện thoại *"
              value={phone}
              onChangeText={setPhone}
              keyboardType="phone-pad"
              error={fieldError("phone")}
            />
          </View>
          <View style={styles.small}>
            <Field
              label="Số khách *"
              value={guests}
              onChangeText={(text) => setGuests(text.replace(/\D/g, "").slice(0, 3))}
              keyboardType="number-pad"
              error={fieldError("guests")}
            />
          </View>
        </View>
        {duplicates.length > 0 && (
          <Message kind="info">
            Số này đã có lịch trùng giờ: {duplicates.map((d) => d.code).join(", ")}. Vẫn lưu được
            nếu là nhóm khác; nếu khách đặt nhầm, hãy sửa lịch cũ thay vì tạo mới.
          </Message>
        )}
      </View>

      <View style={[ui.panel, styles.block]}>
        <BlockTitle icon="calendar-outline" title="Thời gian đến" />
        <View style={styles.pair}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <MaskedField
              label="Ngày *"
              mask={DATE_MASK}
              value={dateValue}
              onChange={changeDate}
              error={dateError || undefined}
            />
          </View>
          <View style={styles.time}>
            <MaskedField
              label="Giờ *"
              mask={TIME_MASK}
              value={timeValue}
              onChange={changeTime}
              error={timeError || undefined}
            />
          </View>
        </View>
        {typed && (
          <Text style={[ui.caption, { color: colors.primary, fontFamily: fonts.medium }]}>
            {dayHint(typed, dayKey(now))}
          </Text>
        )}
        {!!state.settings.lastBookableDate && (
          <Text style={ui.caption}>
            Nhận đặt bàn đến hết ngày {dayMonthYear(state.settings.lastBookableDate)}.
          </Text>
        )}
        {closed && !fieldError("startsAt") && (
          <Message kind="info">{closedDayMessage(day, closed.reason)}</Message>
        )}
        {!!fieldError("startsAt", "duration") && (
          <Message>{fieldError("startsAt", "duration")}</Message>
        )}
      </View>

      <View style={[ui.panel, styles.block]}>
        <BlockTitle icon="document-text-outline" title="Ghi chú" />
        <Field
          label="Ghi chú"
          hideLabel
          value={notes}
          onChangeText={setNotes}
          placeholder="Dịp đặc biệt, ghế em bé, dị ứng món…"
          multiline
          style={{ minHeight: 84 }}
          error={fieldError("notes", "specialRequests")}
        />
      </View>

      <View style={[ui.panel, styles.block]}>
        <View style={styles.tablesHead}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <BlockTitle icon={narrow ? undefined : "grid-outline"} title="Chọn bàn" />
          </View>
          <View style={styles.areas} accessibilityRole="tablist">
            {[{ id: "", name: "Tất cả" }, ...areas].map((a, index) => {
              const on = a.id === areaId;
              return (
                <Pressable
                  key={a.id || "all"}
                  accessibilityRole="tab"
                  accessibilityLabel={a.id ? a.name : "Tất cả khu"}
                  accessibilityState={{ selected: on }}
                  onPress={() => pickArea(a.id)}
                  style={({ pressed }) => [
                    styles.areaItem,
                    !a.id && styles.areaAll,
                    index > 0 && styles.areaDivider,
                    on && styles.areaOn,
                    pressed && !on && { backgroundColor: colors.surface },
                  ]}
                >
                  <Text style={[styles.areaText, on && { color: colors.white }]}>
                    {a.id ? areaShort(a.name) : "Tất cả"}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
        <Text style={[ui.caption, tableIds.length > 0 && styles.picked, { marginTop: -4 }]}>
          {tableIds.length
            ? `Đã chọn ${tableIds.length} bàn · ${selectedCapacity} chỗ`
            : "Chọn ngay hoặc xếp bàn sau khi lưu."}
        </Text>
        {!!fieldError("areaId") && <Message>{fieldError("areaId")}</Message>}
        {groups.map(({ area, tables, free }) => (
          <View key={area.id} style={{ gap: 10 }}>
            <View style={styles.groupHead}>
              <Text style={styles.groupTitle}>{area.name}</Text>
              <Text style={styles.groupMeta}>
                {free}/{tables.length} bàn trống
              </Text>
            </View>
            {tableRows(tables, columns).map((row) => [
              <View key={row[0].table.id} style={styles.row}>
                {row.map(({ table, selected, clash }) => (
                  <View key={table.id} style={styles.cell}>
                    <BookingTableCard
                      table={table}
                      time={timeLabel(date)}
                      clash={clash?.short}
                      selected={selected}
                      onPress={() => toggleTable(table.id, selected, clash)}
                    />
                  </View>
                ))}
                {Array.from({ length: columns - row.length }, (_, i) => (
                  <View key={i} style={styles.cell} />
                ))}
              </View>,
              row.some(({ table }) => table.id === tableNotice.id) && (
                <Message key="notice">{tableNotice.reason}</Message>
              ),
            ])}
          </View>
        ))}
        {!!fieldError("tableId") && <Message>{fieldError("tableId")}</Message>}
      </View>
      {discard && (
        <ConfirmDialog
          title="Hủy thao tác"
          message="Bỏ nội dung chưa lưu và quay lại?"
          onCancel={() => setDiscard(false)}
          onConfirm={() =>
            router.canGoBack() ? router.back() : router.replace("/reception/bookings")
          }
        />
      )}
    </Screen>
  );
}

function BlockTitle({ icon, title }: { icon?: IconName; title: string }) {
  return (
    <View style={styles.blockTitleRow}>
      {icon && <AppIcon name={icon} size={18} color={colors.primary} />}
      <Text accessibilityRole="header" style={styles.blockTitle}>
        {title}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  intro: { gap: 4, paddingBottom: 2 },
  block: { gap: 12 },
  blockTitleRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  blockTitle: { fontSize: 16, lineHeight: 22, fontFamily: fonts.bold, color: colors.ink },
  pair: { flexDirection: "row", gap: 10, alignItems: "flex-start" },
  small: { width: 96 },
  time: { width: 112 },
  tablesHead: { flexDirection: "row", alignItems: "center", gap: 8 },
  picked: { color: colors.primary, fontFamily: fonts.medium },
  areas: {
    flexDirection: "row",
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.control,
    overflow: "hidden",
    backgroundColor: colors.white,
  },
  areaItem: { minWidth: 32, height: 36, alignItems: "center", justifyContent: "center" },
  areaAll: { paddingHorizontal: 8 },
  areaDivider: { borderLeftWidth: 1, borderLeftColor: colors.border },
  areaOn: { backgroundColor: colors.primary },
  areaText: { fontSize: 14, lineHeight: 20, fontFamily: fonts.bold, color: colors.ink },
  groupHead: {
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "space-between",
    gap: 8,
    paddingTop: 4,
    paddingBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  groupTitle: { fontSize: 15, lineHeight: 21, fontFamily: fonts.bold, color: colors.ink },
  groupMeta: { fontSize: 13, lineHeight: 18, fontFamily: fonts.medium, color: colors.success },
  row: { flexDirection: "row", gap: 10 },
  cell: { flex: 1, minWidth: 0 },
});
