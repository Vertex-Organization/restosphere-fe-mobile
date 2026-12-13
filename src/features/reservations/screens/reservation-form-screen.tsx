import { router, Stack, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Text } from "@/components/ui/text";
import { Screen } from "@/components/layout/screen";
import {
  Button,
  ConfirmDialog,
  DateField,
  EmptyState,
  Field,
  Message,
  Section,
  Select,
  ui,
} from "@/components/ui";
import { errorField } from "@/features/auth/api";
import { TableGrid } from "@/features/tables/components/table-grid";
import { TableItem } from "@/features/tables/components/table-item";
import { useApp } from "@/store/app-store";
import { addMinutes, dayKey } from "@/utils/dates";
import {
  bookingDay,
  closedDayMessage,
  closedDayOn,
  dayMonthYear,
  lastBookableDay,
  getReservationActions,
  isTableAvailableForTimeRange,
  isValidPhone,
  reservationTableIds,
  samePhoneOverlaps,
} from "../rules";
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
function ReservationForm({
  reservation: r,
  bookingDate,
}: {
  reservation?: Reservation;
  bookingDate?: string;
}) {
  const { state, now, run } = useApp();
  const [counter, setCounter] = useState(false);
  const [name, setName] = useState(r?.customer.name ?? "");
  const [phone, setPhone] = useState(r?.customer.phone ?? "");
  const [date, setDate] = useState(() => {
    if (r) return new Date(r.startsAt);
    const fallback = addMinutes(now, 60);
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
  const [guests, setGuests] = useState(String(r?.guests ?? 2));
  const [duration, setDuration] = useState(String(r?.duration ?? 90));
  const [areaId, setArea] = useState(r?.areaId ?? "");
  const [tableIds, setTables] = useState<string[]>(r ? reservationTableIds(r) : []);
  const [showUnavailable, setShowUnavailable] = useState(false);
  const [notes, setNotes] = useState(r?.notes ?? "");
  const [specialRequests, setSpecial] = useState(r?.specialRequests ?? "");
  const [error, setError] = useState("");
  const [field, setField] = useState("");
  const fieldError = (...keys: string[]) => (keys.includes(field) ? error : undefined);
  const [discard, setDiscard] = useState(false);
  const input: ReservationInput = {
    customer: { name, phone },
    counter,
    startsAt: date.toISOString(),
    guests: Number(guests),
    duration: Number(duration),
    areaId: areaId || undefined,
    tableIds,
    notes,
    specialRequests,
    email: r?.email,
    occasion: r?.occasion,
    preorder: r?.preorder,
  };
  const tableOptions = state.tables
    .filter((table) => !areaId || table.areaId === areaId)
    .map((table) => {
      const check = isTableAvailableForTimeRange(state, table, { ...input, guests: 1 }, r?.id, now);
      return {
        table,
        selected: tableIds.includes(table.id),
        reason: check.ok ? undefined : check.reason,
      };
    });
  const unavailableCount = tableOptions.filter(({ reason }) => !!reason).length;
  const selectedCapacity = state.tables.reduce(
    (total, table) => total + (tableIds.includes(table.id) ? table.capacity : 0),
    0,
  );
  const duplicates = isValidPhone(phone) ? samePhoneOverlaps(state, input, r?.id) : [];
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
  // A server date error describes the old date; drop it once staff pick another one.
  function changeDate(next: Date) {
    setDate(next);
    if (field === "startsAt") {
      setError("");
      setField("");
    }
  }
  return (
    <Screen>
      <Stack.Screen
        options={{
          title: r ? `Sửa ${r.code}` : "Tạo đặt bàn",
        }}
      />
      {!r && (
        <Select
          label="Nguồn đặt bàn"
          value={counter ? "counter" : "phone"}
          onChange={(value) => setCounter(value === "counter")}
          options={[
            { value: "phone", label: "Qua điện thoại" },
            { value: "counter", label: "Tại quầy · đặt cho lần đến sau" },
          ]}
        />
      )}
      {!!generalError && <Message>{generalError}</Message>}
      <Section title="Thông tin khách">
        <Field
          label="Tên khách *"
          value={name}
          onChangeText={setName}
          error={fieldError("name")}
          autoCapitalize="words"
        />
        <Field
          label="Số điện thoại *"
          value={phone}
          onChangeText={setPhone}
          keyboardType="phone-pad"
          error={fieldError("phone")}
        />
        {duplicates.length > 0 && (
          <Message kind="info">
            Số này đã có lịch trùng giờ: {duplicates.map((d) => d.code).join(", ")}. Vẫn lưu được
            nếu là nhóm khác; nếu khách đặt nhầm, hãy sửa lịch cũ thay vì tạo mới.
          </Message>
        )}
        <Field
          label="Số khách *"
          value={guests}
          onChangeText={setGuests}
          keyboardType="number-pad"
          error={fieldError("guests")}
        />
      </Section>
      <Section title="Thời gian">
        <DateField
          label="Ngày đặt *"
          value={date}
          onChange={changeDate}
          minimumDate={now}
          maximumDate={lastBookableDay(state.settings)}
          hint={
            state.settings.lastBookableDate
              ? `Nhận đặt bàn đến hết ngày ${dayMonthYear(state.settings.lastBookableDate)}.`
              : undefined
          }
        />
        <DateField label="Giờ đến *" mode="time" value={date} onChange={changeDate} />
      </Section>
      {closedDayOn(bookingDay(date, state.settings), state.settings) && !fieldError("startsAt") && (
        <Message kind="info">
          {closedDayMessage(
            bookingDay(date, state.settings),
            closedDayOn(bookingDay(date, state.settings), state.settings)!.reason,
          )}
        </Message>
      )}
      {!!fieldError("startsAt") && <Message>{fieldError("startsAt")}</Message>}
      <Field
        label="Thời lượng dự kiến (phút) *"
        value={duration}
        onChangeText={setDuration}
        keyboardType="number-pad"
        error={fieldError("duration")}
      />
      <Select
        label="Khu vực mong muốn"
        value={areaId}
        onChange={(value) => {
          setArea(value);
          setTables([]);
        }}
        options={[
          { value: "", label: "Không yêu cầu khu" },
          ...state.areas
            .filter((a) => a.active !== false)
            .map((a) => ({ value: a.id, label: a.name })),
        ]}
      />
      {!!fieldError("areaId") && <Message>{fieldError("areaId")}</Message>}
      <Section
        title="Ghi chú và yêu cầu đặc biệt"
        collapsible={!fieldError("notes", "specialRequests")}
      >
        <Field
          label="Ghi chú"
          value={notes}
          onChangeText={setNotes}
          multiline
          error={fieldError("notes")}
        />
        <Field
          label="Yêu cầu đặc biệt"
          value={specialRequests}
          onChangeText={setSpecial}
          multiline
          error={fieldError("specialRequests")}
        />
      </Section>
      <Section
        title={
          tableIds.length ? `Đã chọn ${tableIds.length} bàn · ${selectedCapacity} chỗ` : "Chọn bàn"
        }
      >
        <Text style={ui.caption}>Có thể chọn bàn ngay hoặc xếp bàn sau khi xác nhận lịch.</Text>
        {tableOptions.length === unavailableCount && (
          <Message kind="info">Không có bàn phù hợp với khu vực và khung giờ đã chọn.</Message>
        )}
        <TableGrid
          data={
            showUnavailable
              ? tableOptions
              : tableOptions.filter(({ reason, selected }) => !reason || selected)
          }
          keyExtractor={({ table }) => table.id}
          renderCard={({ table, selected, reason }) => (
            <TableItem
              table={table}
              selected={selected}
              reason={reason}
              onPress={() =>
                setTables((ids) =>
                  selected ? ids.filter((id) => id !== table.id) : [...ids, table.id],
                )
              }
            />
          )}
        />
        {!!unavailableCount && (
          <Button
            title={
              showUnavailable ? "Ẩn bàn không phù hợp" : `Xem ${unavailableCount} bàn không phù hợp`
            }
            variant="secondary"
            size="sm"
            onPress={() => setShowUnavailable((visible) => !visible)}
          />
        )}
      </Section>
      {!!fieldError("tableId") && <Message>{fieldError("tableId")}</Message>}
      <Button title={r ? "Lưu thay đổi" : "Lưu đặt bàn"} onPress={save} />
      <Button title="Hủy thao tác" variant="secondary" onPress={() => setDiscard(true)} />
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
