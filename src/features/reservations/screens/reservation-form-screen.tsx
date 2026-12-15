import { router, Stack, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, View, useWindowDimensions } from "react-native";
import { Text } from "@/components/ui/text";
import { Screen } from "@/components/layout/screen";
import { AppIcon, Button, ConfirmDialog, EmptyState, Field, Message, ui } from "@/components/ui";
import { errorField } from "@/features/auth/api";
import { tableRows, useTableColumns } from "@/features/tables/components/table-grid";
import { useApp } from "@/store/app-store";
import { money } from "@/features/waiter/selectors";
import { colors, fonts, radius } from "@/theme";
import { addMinutes, dayKey, shiftDay, timeLabel } from "@/utils/dates";
import { BookingTableCard } from "../components/booking-table-card";
import { PreorderSheet } from "../components/preorder-sheet";
import { Stepper, WheelSheet, type WheelColumn } from "../components/wheel-picker";
import {
  bookingDay,
  closedDayMessage,
  closedDayOn,
  dayMonthYear,
  lastBookableDay,
  getReservationActions,
  openingHoursError,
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
  "preorder",
  "email",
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

/** "Thứ ba · hôm nay" under the chosen date, so staff can read it back to the guest. */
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
  const [date, setDate] = useState(initial);
  // The sheet being shown and the value scrolled to in it, kept until "Xong".
  const [sheet, setSheet] = useState<"" | "date" | "time">("");
  const [draft, setDraft] = useState(initial);
  const [guests, setGuests] = useState(String(r?.guests ?? 2));
  const [areaId, setArea] = useState(r?.areaId ?? "");
  const [tableIds, setTables] = useState<string[]>(r ? reservationTableIds(r) : []);
  // One note for everything the guest asked; an older booking's two fields read as one.
  const [notes, setNotes] = useState(
    [r?.notes, r?.specialRequests].filter((text) => !!text?.trim()).join("\n"),
  );
  // Dishes and email from the preorder sheet. Only a new booking picks dishes here: once
  // confirmed the kitchen plans around them, so an edit keeps the list it has.
  const [preorder, setPreorder] = useState(r?.preorder ?? []);
  const [email, setEmail] = useState(r?.email ?? "");
  const [menuOpen, setMenuOpen] = useState(false);
  const [sendMail, setSendMail] = useState(false);
  const preorderTotal = preorder.reduce(
    (n, p) => n + p.quantity * (state.menuItems.find((m) => m.id === p.menuItemId)?.price ?? 0),
    0,
  );
  const [error, setError] = useState("");
  const [field, setField] = useState("");
  const fieldError = (...keys: string[]) => (keys.includes(field) ? error : undefined);
  const [discard, setDiscard] = useState(false);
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
    email: email || undefined,
    occasion: r?.occasion,
    preorder: preorder.length ? preorder : undefined,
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
  function openSheet(kind: "date" | "time") {
    setDraft(date);
    setSheet(kind);
  }
  const lastDay = lastBookableDay(state.settings);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  function turn(key: string, value: number) {
    setDraft((current) => {
      const next = new Date(current);
      if (key === "hour") next.setHours(value);
      else if (key === "minute") next.setMinutes(value);
      else {
        const parts = { day: next.getDate(), month: next.getMonth(), year: next.getFullYear() };
        parts[key as keyof typeof parts] = value;
        // 31/01 turned to February lands on its last day instead of rolling into March.
        const last = new Date(parts.year, parts.month + 1, 0).getDate();
        next.setFullYear(parts.year, parts.month, Math.min(parts.day, last));
        // A new month or year may fall outside the bookable days: keep the nearest one.
        const time = [next.getHours(), next.getMinutes()] as const;
        if (next < today) next.setFullYear(today.getFullYear(), today.getMonth(), today.getDate());
        if (lastDay && dayKey(next) > dayKey(lastDay))
          next.setFullYear(lastDay.getFullYear(), lastDay.getMonth(), lastDay.getDate());
        next.setHours(...time);
      }
      return next;
    });
  }
  function closeSheet() {
    setDate(draft);
    setSheet("");
    clearDateError();
  }
  const draftLate = !!lastDay && dayKey(draft) > dayKey(lastDay);
  const draftPast = sheet === "date" ? dayKey(draft) < dayKey(now) : draft < now;
  const sheetNote = draftPast
    ? sheet === "date"
      ? "Ngày này đã qua."
      : "Giờ này đã qua."
    : draftLate
      ? `Chỉ nhận đặt bàn đến hết ngày ${dayMonthYear(dayKey(lastDay))}.`
      : "";
  const range = (from: number, to: number, label: (n: number) => string, step = 1) =>
    Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, i) => {
      const value = from + i * step;
      return { value, label: label(value) };
    });
  const pad = (n: number) => String(n).padStart(2, "0");
  // Only bookable days are offered: from today to the last day the restaurant takes bookings.
  const year = draft.getFullYear();
  const month = draft.getMonth();
  const inRange = (from: Date, to: Date) => to >= today && (!lastDay || from <= lastDay);
  const months = range(0, 11, (m) => `Tháng ${m + 1}`).filter(({ value }) =>
    inRange(new Date(year, value, 1), new Date(year, value + 1, 0)),
  );
  const firstDay = year === today.getFullYear() && month === today.getMonth() ? today.getDate() : 1;
  const endDay =
    lastDay && year === lastDay.getFullYear() && month === lastDay.getMonth()
      ? lastDay.getDate()
      : new Date(year, month + 1, 0).getDate();
  const sheetColumns: WheelColumn[] =
    sheet === "time"
      ? [
          { key: "hour", label: "Giờ", items: range(0, 23, pad), value: draft.getHours() },
          {
            key: "minute",
            label: "Phút",
            items: range(0, 55, pad, 5),
            value: draft.getMinutes() - (draft.getMinutes() % 5),
          },
        ]
      : [
          {
            key: "day",
            label: "Ngày",
            items: range(firstDay, endDay, pad),
            value: draft.getDate(),
          },
          { key: "month", label: "Tháng", items: months, value: month, flex: 1.6 },
        ];
  const yearStepper = sheet === "date" && (
    <Stepper
      label="Năm"
      value={year}
      canBack={year > today.getFullYear()}
      canForward={!lastDay || year < lastDay.getFullYear()}
      onChange={(value) => turn("year", value)}
    />
  );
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
      // A preorder owes a deposit: open the booking so the guest can scan the payOS code
      // there, or reception can send it to the cashier as cash.
      if (preorder.length) {
        router.replace(`/reception/reservations/${id}`);
        return;
      }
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
            <PickerBox
              label="Ngày *"
              icon="calendar-outline"
              value={`${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()}`}
              onPress={() => openSheet("date")}
            />
          </View>
          <View style={styles.time}>
            <PickerBox
              label="Giờ *"
              icon="time-outline"
              value={`${pad(date.getHours())}:${pad(date.getMinutes())}`}
              onPress={() => openSheet("time")}
            />
          </View>
        </View>
        <Text style={[ui.caption, { color: colors.primary, fontFamily: fonts.medium }]}>
          {dayHint(date, dayKey(now))}
        </Text>
        {!!openingHoursError(date.toISOString(), input.duration, state.settings) && (
          <Message kind="info">
            {openingHoursError(date.toISOString(), input.duration, state.settings)}
          </Message>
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
        <BlockTitle icon="restaurant-outline" title="Món đặt trước" />
        {preorder.length > 0 && (
          <View style={{ gap: 6 }}>
            {preorder.map((p) => {
              const item = state.menuItems.find((m) => m.id === p.menuItemId);
              return (
                <View key={p.menuItemId} style={styles.dishRow}>
                  <Text style={styles.dishName}>
                    {item?.name ?? "Món không còn bán"} × {p.quantity}
                  </Text>
                  <Text style={styles.dishPrice}>{money((item?.price ?? 0) * p.quantity)}</Text>
                </View>
              );
            })}
            <View style={[styles.dishRow, styles.dishTotal]}>
              <Text style={ui.label}>Tổng món</Text>
              <Text style={styles.dishSum}>{money(preorderTotal)}</Text>
            </View>
            {!!email && (
              <Text style={ui.caption}>
                {sendMail ? `Gửi link cọc qua email ${email}` : `Email khách: ${email}`}
              </Text>
            )}
          </View>
        )}
        {r ? (
          !preorder.length && <Text style={ui.caption}>Lịch này không đặt món trước.</Text>
        ) : (
          <>
            <Button
              title={preorder.length ? "Sửa món đặt trước" : "Thêm món đặt trước"}
              variant="secondary"
              onPress={() => setMenuOpen(true)}
            />
            {preorder.length > 0 && (
              <Text style={ui.caption}>
                Lịch có món cần cọc. Lưu xong sẽ mở trang thu cọc: khách quét mã payOS, hoặc chuyển
                thu ngân nếu khách trả tiền mặt.
              </Text>
            )}
          </>
        )}
        {!!fieldError("preorder", "email") && <Message>{fieldError("preorder", "email")}</Message>}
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
      <WheelSheet
        visible={!!sheet}
        title={sheet === "time" ? "Chọn giờ đến" : "Chọn ngày đến"}
        preview={
          sheet === "time"
            ? `${pad(draft.getHours())}:${pad(draft.getMinutes())}`
            : `${WEEKDAYS[draft.getDay()]}, ${pad(draft.getDate())}/${pad(draft.getMonth() + 1)}/${draft.getFullYear()}`
        }
        note={sheetNote}
        header={yearStepper || undefined}
        columns={sheetColumns}
        onChange={turn}
        onCancel={() => setSheet("")}
        onDone={closeSheet}
        doneDisabled={!!sheetNote}
      />
      {menuOpen && (
        <PreorderSheet
          initialItems={preorder}
          initialEmail={email}
          onCancel={() => setMenuOpen(false)}
          onDone={(items, mail, send) => {
            setPreorder(items);
            setEmail(mail);
            setSendMail(send);
            setMenuOpen(false);
          }}
        />
      )}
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

/** A field-looking box that opens the wheel sheet instead of a keyboard. */
function PickerBox({
  label,
  icon,
  value,
  onPress,
}: {
  label: string;
  icon: IconName;
  value: string;
  onPress(): void;
}) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={ui.label}>{label}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label.replace(" *", "")}: ${value}. Chạm để đổi`}
        onPress={onPress}
        style={({ pressed }) => [styles.pickerBox, pressed && { borderColor: colors.primary }]}
      >
        <Text style={styles.pickerText}>{value}</Text>
        <AppIcon name={icon} size={18} color={colors.primary} />
      </Pressable>
    </View>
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
  dishRow: { flexDirection: "row", justifyContent: "space-between", gap: 10 },
  dishName: { flex: 1, fontSize: 15, lineHeight: 21, fontFamily: fonts.medium, color: colors.ink },
  dishPrice: { fontSize: 14, lineHeight: 21, fontFamily: fonts.medium, color: colors.muted },
  dishTotal: { paddingTop: 8, borderTopWidth: 1, borderTopColor: colors.border },
  dishSum: { fontSize: 16, lineHeight: 22, fontFamily: fonts.bold, color: colors.primary },
  pickerBox: {
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.control,
    backgroundColor: colors.white,
  },
  pickerText: {
    fontSize: 16,
    lineHeight: 22,
    fontFamily: fonts.medium,
    color: colors.ink,
    fontVariant: ["tabular-nums"],
  },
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
