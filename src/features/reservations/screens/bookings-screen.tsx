import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { FlatList, View } from "react-native";
import { Screen } from "@/components/layout/screen";
import {
  DateField,
  EmptyState,
  IconButton,
  SearchInput,
  Select,
  SectionHeader,
  ui,
} from "@/components/ui";
import { useApp } from "@/store/app-store";
import { dayKey, shiftDay } from "@/utils/dates";
import { ReservationListItem } from "../components/reservation-list-item";
import { STATUS_LABELS } from "../labels";
import { selectReservations } from "../rules";

export default function BookingsScreen() {
  const { state, now } = useApp();
  // A booking just made on the form opens its day here, marked so reception can spot it.
  const { day: createdDay, created } = useLocalSearchParams<{ day?: string; created?: string }>();
  const [day, setDay] = useState(createdDay ?? dayKey(now));
  const [shownCreated, setShownCreated] = useState(created);
  if (created !== shownCreated) {
    setShownCreated(created);
    if (createdDay) setDay(createdDay);
  }
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const data = selectReservations(state, day, query, status);
  const statuses = [
    { value: "", label: "Tất cả" },
    ...Object.entries(STATUS_LABELS).map(([value, label]) => ({ value, label })),
  ];
  return (
    <Screen tabbed scroll={false}>
      <FlatList
        data={data}
        keyExtractor={(r) => r.id}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[ui.content, { paddingTop: 6, gap: 8 }]}
        ListHeaderComponent={
          <View style={{ gap: 6 }}>
            <DateField
              compact
              label="Ngày đặt bàn"
              value={new Date(`${day}T12:00:00`)}
              onChange={(d) => setDay(dayKey(d))}
              leading={
                <IconButton
                  icon="chevron-back"
                  label="Ngày trước"
                  onPress={() => setDay(shiftDay(day, -1))}
                />
              }
              trailing={
                <>
                  <IconButton
                    icon="chevron-forward"
                    label="Ngày sau"
                    onPress={() => setDay(shiftDay(day, 1))}
                  />
                  <IconButton
                    icon="add-outline"
                    label="Tạo đặt bàn"
                    strong
                    onPress={() =>
                      router.push({ pathname: "/reception/reservations/form", params: { day } })
                    }
                  />
                </>
              }
            />
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <SearchInput
                  compact
                  value={query}
                  onChangeText={setQuery}
                  placeholder="Tên, SĐT, mã lịch…"
                />
              </View>
              <View style={{ width: "38%" }}>
                <Select
                  compact
                  strong
                  label="Trạng thái lịch đặt"
                  value={status}
                  options={statuses}
                  onChange={setStatus}
                />
              </View>
            </View>
            <SectionHeader
              title="Lịch trong ngày"
              count={data.length}
              action={day !== dayKey(now) ? "Về hôm nay" : undefined}
              onPress={() => setDay(dayKey(now))}
            />
          </View>
        }
        renderItem={({ item }) => (
          <ReservationListItem reservation={item} justCreated={item.id === created} />
        )}
        ListEmptyComponent={
          <EmptyState
            title={query || status ? "Không tìm thấy lịch phù hợp" : "Chưa có lịch trong ngày này"}
            description={
              query || status
                ? "Thử đổi từ khóa hoặc chọn lại trạng thái."
                : "Dùng nút + để tạo lịch cho ngày này."
            }
          />
        }
      />
    </Screen>
  );
}
