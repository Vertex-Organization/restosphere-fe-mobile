import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { FlatList, View } from "react-native";
import { Text } from "@/components/ui/text";
import { Screen } from "@/components/layout/screen";
import { Button, EmptyState, Field, Message, SearchInput, ui } from "@/components/ui";
import { useApp } from "@/store/app-store";
import { dateTimeLabel } from "@/utils/dates";
import { ReservationListItem } from "../components/reservation-list-item";
import { errorField } from "@/features/auth/api";
import { canCheckIn, matchesReservation, reservationTableIds } from "../rules";
import type { Reservation } from "../types";
export default function CheckInScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { state } = useApp();
  const [query, setQuery] = useState("");
  const r = state.reservations.find((item) => item.id === id);
  if (id)
    return r ? (
      <CheckInForm key={r.id} reservation={r} />
    ) : (
      <Screen>
        <EmptyState title="Không tìm thấy lịch đặt" />
      </Screen>
    );
  const results = state.reservations
    .filter((r) => r.status === "CONFIRMED" && matchesReservation(r, query))
    .sort((a, b) => new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime());
  return (
    <Screen scroll={false}>
      <FlatList
        data={results}
        keyExtractor={(item) => item.id}
        contentContainerStyle={[ui.content, { gap: 8, paddingTop: 10 }]}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={
          <SearchInput
            compact
            value={query}
            onChangeText={setQuery}
            placeholder="Tên, số điện thoại, mã lịch…"
          />
        }
        renderItem={({ item }) => (
          <View style={{ gap: 4 }}>
            <Text style={ui.caption}>{dateTimeLabel(item.startsAt)}</Text>
            <ReservationListItem
              reservation={item}
              onPress={() => router.push(`/reception/check-in?id=${item.id}`)}
            />
          </View>
        )}
        ListEmptyComponent={
          <EmptyState
            title="Không có lịch đã xác nhận phù hợp"
            description="Kiểm tra lại từ khóa tìm kiếm, hoặc xác nhận lịch trước khi nhận khách."
          />
        }
      />
    </Screen>
  );
}
function CheckInForm({ reservation: r }: { reservation: Reservation }) {
  const { state, now, run, busy } = useApp();
  const [actual, setActual] = useState(String(r.actualGuests ?? r.guests));
  const [error, setError] = useState("");
  const [field, setField] = useState("");
  const tables = state.tables.filter((t) => reservationTableIds(r).includes(t.id));
  const actualCount = actual.trim() ? Number(actual) : r.guests;
  const badCount = !Number.isInteger(actualCount) || actualCount < 1 || actualCount > 200;
  const eligibility = canCheckIn(r, now, state.settings.earlyCheckInMinutes);
  return (
    <Screen contentContainerStyle={{ gap: 10, paddingTop: 10 }}>
      <View style={[ui.panel, { gap: 5 }]}>
        <Text style={ui.heading}>{r.customer.name}</Text>
        <Text style={ui.caption}>
          {r.code} · Hẹn {dateTimeLabel(r.startsAt)} · {r.guests} khách dự kiến
        </Text>
        {!tables.length && <Text style={ui.label}>Chưa có bàn được gán</Text>}
        {tables.map((table) => {
          const area = state.areas.find((a) => a.id === table.areaId);
          return (
            <Text key={table.id} style={ui.label}>
              {[`Bàn ${table.code}`, area?.name].filter(Boolean).join(" · ")}
            </Text>
          );
        })}
      </View>
      <Field
        label="Số khách thực tế"
        placeholder="Số khách đã đặt"
        accessibilityHint="Để trống để dùng số khách đã đặt."
        keyboardType="number-pad"
        value={actual}
        onChangeText={setActual}
        error={
          badCount
            ? "Nhập số khách từ 1 đến 200."
            : field === "actualGuests"
              ? error
              : undefined
        }
      />
      {!eligibility.ok && <Message kind="info">{eligibility.reason}</Message>}
      {!!error && field !== "actualGuests" && <Message>{error}</Message>}
      <Button
        title="Khách đã đến"
        disabled={busy || badCount || !eligibility.ok}
        onPress={async () => {
          setError("");
          setField("");
          try {
            await run({ type: "check-in", id: r.id, actualGuests: actualCount });
            router.replace(`/reception/reservations/${r.id}`);
          } catch (e) {
            setError((e as Error).message);
            setField(errorField(e) ?? "");
          }
        }}
      />
      <Button
        title="Xem chi tiết đặt bàn"
        variant="secondary"
        onPress={() => router.replace(`/reception/reservations/${r.id}`)}
      />
    </Screen>
  );
}
