import { router, Stack, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Platform, Pressable, StyleSheet, View, useWindowDimensions } from "react-native";
import { Text } from "@/components/ui/text";
import { Screen } from "@/components/layout/screen";
import {
  AppIcon,
  Button,
  ConfirmDialog,
  DateField,
  EmptyState,
  Field,
  Message,
  ui,
} from "@/components/ui";
import { errorField } from "@/features/auth/api";
import { tableRows, useTableColumns } from "@/features/tables/components/table-grid";
import { useApp } from "@/store/app-store";
import { money } from "@/features/waiter/selectors";
import { colors, fonts, radius } from "@/theme";
import { dayKey, shiftDay, timeLabel } from "@/utils/dates";
import { BookingTableCard } from "../components/booking-table-card";
import { PreorderSheet } from "../components/preorder-sheet";
import { SourceTag } from "../components/status-badge";
import { SOURCE_ORIGINS } from "../labels";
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
  needsDepositApproval,
  reservationTableIds,
  samePhoneOverlaps,
} from "../rules";
import type { IconName } from "@/components/ui/app-icon";
import type { PreorderItem, Reservation, ReservationInput } from "../types";

// Server field names shown beside their own input instead of the top banner.
/** A confirmed booking may add preorder dishes until this long before arrival (server rule). */
const ADD_CUTOFF_MINUTES = 120;

function sumPreorder(lines: PreorderItem[]): PreorderItem[] {
  const sums = new Map<string, PreorderItem>();
  for (const { menuItemId, quantity, note } of lines) {
    const seen = sums.get(menuItemId);
    sums.set(menuItemId, {
      menuItemId,
      quantity: (seen?.quantity ?? 0) + quantity,
      note: seen?.note || note,
    });
  }
  return [...sums.values()];
}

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
  // The iPhone wheel picker opens inside its field and needs the full width (in a half
  // column it was cut off and the date wrapped), so iOS always stacks date over time.
  const stackWhen = narrow || Platform.OS === "ios";
  const [initial] = useState(() => {
    if (r) return new Date(r.startsAt);
    // Untouched, the fields read the next quarter hour from now (17:20 -> 17:30), so a new
    // booking never starts in the past (or on the day picked on the list).
    const current = new Date(now);
    current.setSeconds(0, 0);
    current.setMinutes(Math.ceil((current.getMinutes() + 1) / 15) * 15);
    if (!bookingDate || !/^\d{4}-\d{2}-\d{2}$/.test(bookingDate)) return current;
    const picked = new Date(`${bookingDate}T12:00:00`);
    picked.setHours(current.getHours(), current.getMinutes());
    return Number.isFinite(picked.getTime()) && dayKey(picked) === bookingDate ? picked : current;
  });
  const startOfToday = new Date(`${dayKey(now)}T00:00:00`);
  const [name, setName] = useState(r?.customer.name ?? "");
  const [phone, setPhone] = useState(r?.customer.phone ?? "");
  const [date, setDate] = useState(initial);
  // Date and time are checked as soon as staff pick one, and all of them again on save.
  const [touched, setTouched] = useState(false);
  const [guests, setGuests] = useState(String(r?.guests ?? 2));
  const [areaId, setArea] = useState(r?.areaId ?? "");
  const [tableIds, setTables] = useState<string[]>(r ? reservationTableIds(r) : []);
  // One note for everything the guest asked; an older booking's two fields read as one.
  const [notes, setNotes] = useState(
    [r?.notes, r?.specialRequests].filter((text) => !!text?.trim()).join("\n"),
  );
  // Dishes and email from the preorder sheet. A new or still pending booking may change its
  // dishes (the deposit follows them). Once confirmed the kitchen plans around the list: dishes
  // may only be added, until ADD_CUTOFF_MINUTES before arrival, and the deposit stays as is.
  // A dish added later is a second line on the server, so lines are summed per dish here.
  const [bookedDishes] = useState(() => sumPreorder(r?.preorder ?? []));
  const [preorder, setPreorder] = useState(bookedDishes);
  const [email, setEmail] = useState(r?.email ?? "");
  const [menuOpen, setMenuOpen] = useState(false);
  const [sendMail, setSendMail] = useState(false);
  const confirmed = r?.status === "CONFIRMED";
  const addCutoff = r ? new Date(new Date(r.startsAt).getTime() - ADD_CUTOFF_MINUTES * 60000) : now;
  const dishesLocked = !!r && r.status !== "PENDING" && !(confirmed && now < addCutoff);
  // A web booking not approved yet gets its deposit link when reception approves it.
  const mailOnSave =
    sendMail && preorder.length > 0 && !confirmed && !(r && needsDepositApproval(r));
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
  const pad = (n: number) => String(n).padStart(2, "0");
  const lastDay = lastBookableDay(state.settings);
  const dateProblem =
    dayKey(date) < dayKey(now)
      ? "Ngày này đã qua, chọn từ hôm nay trở đi."
      : lastDay && dayKey(date) > dayKey(lastDay)
        ? `Chỉ nhận đặt bàn đến hết ngày ${dayMonthYear(dayKey(lastDay))}.`
        : closed
          ? closedDayMessage(day, closed.reason)
          : "";
  const timeProblem = dateProblem
    ? ""
    : date < now
      ? "Giờ này đã qua, chọn giờ muộn hơn."
      : (openingHoursError(date.toISOString(), input.duration, state.settings) ?? "");
  function pickDate(next: Date) {
    setDate(next);
    setTouched(true);
    clearDateError();
  }
  const preferredArea = areas.find((a) => a.id === areaId);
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
    setTouched(true);
    if (dateProblem || timeProblem) return;
    try {
      if (r) {
        await run({ type: "edit", id: r.id, input });
        // "Gửi mail" in the dish sheet: the guest gets the (new) deposit link right away.
        if (mailOnSave)
          await run({ type: "deposit-link", id: r.id, mail: true }).catch(() => undefined);
        router.replace(`/reception/reservations/${r.id}`);
        return;
      }
      const id = await run({ type: "create", input });
      if (!id) return;
      // Reception took this booking itself, so it needs no second approval: confirm it at once.
      // A deposit still owed or no free table keeps it pending, as on the detail screen.
      await run({ type: "confirm", id }).catch(() => undefined);
      if (mailOnSave) await run({ type: "deposit-link", id, mail: true }).catch(() => undefined);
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
      {/* The page already opens with its own big title, so the bar keeps only its buttons. */}
      <Stack.Screen
        options={{ title: r ? `Sửa ${r.code}` : "Tạo đặt bàn", headerTitle: () => null }}
      />
      <View style={styles.intro}>
        <Text accessibilityRole="header" style={ui.title}>
          {r ? "Sửa đặt bàn" : "Đặt bàn mới"}
        </Text>
        <Text style={ui.caption}>
          {r
            ? `${r.code} · ${r.customer.name}`
            : "Khách gọi điện hoặc đặt tại quầy · lịch được xác nhận ngay khi lưu."}
        </Text>
        {!!r && <SourceTag source={r.source} label={SOURCE_ORIGINS[r.source]} />}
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
        <Field
          label="Email khách"
          value={email}
          onChangeText={setEmail}
          placeholder="ten@email.com"
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
          error={fieldError("email")}
        />
        {duplicates.length > 0 && (
          <Message kind="info">
            Số này đã có lịch trùng giờ: {duplicates.map((d) => d.code).join(", ")}. Vẫn lưu được
            nếu là nhóm khác; nếu khách đặt nhầm, hãy sửa lịch cũ thay vì tạo mới.
          </Message>
        )}
      </View>

      <View style={[ui.panel, styles.block]}>
        <BlockTitle icon="calendar-outline" title="Thời gian đến" />
        {/* Small phones (and iOS, see stackWhen) stack the two so neither is ever cut. */}
        <View style={[styles.pair, stackWhen && styles.stack]}>
          <View style={stackWhen ? undefined : { flex: 1, minWidth: 0 }}>
            <DateField
              label="Ngày *"
              value={date}
              onChange={pickDate}
              minimumDate={r ? undefined : startOfToday}
            />
          </View>
          <View style={stackWhen ? undefined : styles.time}>
            {/* Today's times already past are greyed out in the wheel. */}
            <DateField
              label="Giờ *"
              mode="time"
              value={date}
              onChange={pickDate}
              minimumDate={dayKey(date) === dayKey(now) ? new Date(now) : undefined}
            />
          </View>
        </View>
        <Text style={[ui.caption, { color: colors.primary, fontFamily: fonts.medium }]}>
          {dayHint(date, dayKey(now))} · {pad(date.getHours())}:{pad(date.getMinutes())}
        </Text>
        {touched && !!(dateProblem || timeProblem) && (
          <Message>{dateProblem || timeProblem}</Message>
        )}
        {!!state.settings.lastBookableDate && (
          <Text style={ui.caption}>
            Nhận đặt bàn đến hết ngày {dayMonthYear(state.settings.lastBookableDate)}.
          </Text>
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
            {mailOnSave && <Text style={ui.caption}>Lưu xong gửi link cọc qua email {email}</Text>}
          </View>
        )}
        {dishesLocked ? (
          <Text style={ui.caption}>
            {confirmed
              ? `Đã quá giờ thêm món đặt trước (${timeLabel(addCutoff)}). Khách muốn gọi thêm thì gọi tại bàn.`
              : preorder.length
                ? "Lịch này không đổi món đặt trước được nữa."
                : "Lịch này không đặt món trước."}
          </Text>
        ) : (
          <>
            <Button
              title={preorder.length ? "Sửa món đặt trước" : "Thêm món đặt trước"}
              variant="secondary"
              onPress={() => setMenuOpen(true)}
            />
            {preorder.length > 0 && !r && (
              <Text style={ui.caption}>
                Lịch có món cần cọc. Lưu xong sẽ mở trang thu cọc: khách quét mã payOS, hoặc chuyển
                thu ngân nếu khách trả tiền mặt.
              </Text>
            )}
            {confirmed && (
              <Text style={ui.caption}>
                Lịch đã xác nhận chỉ thêm được món, không bớt món đã đặt. Thêm được đến{" "}
                {timeLabel(addCutoff)}; món thêm tính vào bill, tiền cọc giữ nguyên.
              </Text>
            )}
            {!!r && !confirmed && (
              <Text style={ui.caption}>
                Đổi món thì tiền cọc được tính lại và link cọc cũ bị hủy. Bấm “Gửi mail” trong danh
                sách món để gửi link mới cho khách khi lưu.
              </Text>
            )}
          </>
        )}
        {!!fieldError("preorder") && <Message>{fieldError("preorder")}</Message>}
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
        {/* The area switch is the guest's preferred area, saved with the booking. */}
        {!!preferredArea && (
          <Text style={[ui.caption, { marginTop: -4 }]}>
            Khu mong muốn: <Text style={styles.picked}>{preferredArea.name}</Text>
          </Text>
        )}
        <Text style={[ui.caption, tableIds.length > 0 && styles.picked, { marginTop: -4 }]}>
          {tableIds.length
            ? `Đã chọn ${tableIds.length} bàn · ${selectedCapacity} chỗ`
            : preferredArea
              ? "Không chọn bàn thì tự xếp bàn trong khu này."
              : "Chọn ngay hoặc để trống, hệ thống tự xếp bàn."}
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
      {menuOpen && (
        <PreorderSheet
          initialItems={preorder}
          initialEmail={email}
          floor={
            confirmed ? Object.fromEntries(bookedDishes.map((p) => [p.menuItemId, p.quantity])) : {}
          }
          canMail={!confirmed}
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
  time: { width: 150 },
  stack: { flexDirection: "column", alignItems: "stretch" },
  dishRow: { flexDirection: "row", justifyContent: "space-between", gap: 10 },
  dishName: { flex: 1, fontSize: 15, lineHeight: 21, fontFamily: fonts.medium, color: colors.ink },
  dishPrice: { fontSize: 14, lineHeight: 21, fontFamily: fonts.medium, color: colors.muted },
  dishTotal: { paddingTop: 8, borderTopWidth: 1, borderTopColor: colors.border },
  dishSum: { fontSize: 16, lineHeight: 22, fontFamily: fonts.bold, color: colors.primary },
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
