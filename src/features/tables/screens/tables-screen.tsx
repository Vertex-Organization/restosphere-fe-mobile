import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { Text } from "@/components/ui/text";
import { Screen } from "@/components/layout/screen";
import { Button, EmptyState, Field, IconButton, SectionHeader, Select, ui } from "@/components/ui";
import { useApp } from "@/store/app-store";
import { TableGridList } from "../components/table-grid";
import { TableItem } from "../components/table-item";
import { TABLE_LABELS } from "../labels";

export default function TablesScreen() {
  const { state } = useApp();
  const params = useLocalSearchParams<{ status?: string }>();
  const [area, setArea] = useState("");
  const [capacityOpen, setCapacityOpen] = useState(false);
  const status = params.status && params.status in TABLE_LABELS ? params.status : "";
  const setStatus = (value: string) => router.setParams({ status: value });
  const [capacity, setCapacity] = useState("");
  const valid = !capacity || /^\d+$/.test(capacity);
  const tables = state.tables.filter(
    (t) =>
      (!area || t.areaId === area) &&
      (!status || t.status === status) &&
      valid &&
      (!capacity || t.capacity >= Number(capacity)),
  );
  const areaTables = state.tables.filter((t) => !area || t.areaId === area);
  const areas = [
    { value: "", label: "Mọi khu vực" },
    ...state.areas.map((a) => ({ value: a.id, label: a.name })),
  ];
  const statuses = [
    { value: "", label: "Mọi trạng thái" },
    ...Object.entries(TABLE_LABELS).map(([value, label]) => ({
      value,
      label: `${label} · ${areaTables.filter((table) => table.status === value).length}`,
    })),
  ];
  const filtered = !!(area || status || capacity);
  return (
    <Screen tabbed scroll={false}>
      <TableGridList
        data={tables}
        contentContainerStyle={{ paddingTop: 6 }}
        keyExtractor={(table) => table.id}
        ListHeaderComponent={
          <View style={{ gap: 8 }}>
            <View style={{ flexDirection: "row", alignItems: "stretch", gap: 6 }}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Select
                  compact
                  strong
                  label="Khu vực"
                  value={area}
                  options={areas}
                  onChange={setArea}
                />
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Select
                  compact
                  strong
                  label="Trạng thái bàn"
                  value={status}
                  options={statuses}
                  onChange={setStatus}
                />
              </View>
              <IconButton
                icon="options-outline"
                label={capacity ? `Lọc sức chứa: từ ${capacity} chỗ` : "Lọc theo sức chứa"}
                selected={capacityOpen || !!capacity}
                onPress={() => setCapacityOpen((shown) => !shown)}
              />
            </View>
            {capacityOpen && (
              <View style={ui.panel}>
                <Field
                  label="Sức chứa tối thiểu"
                  keyboardType="number-pad"
                  value={capacity}
                  onChangeText={setCapacity}
                  placeholder="Số khách"
                  error={valid ? undefined : "Nhập số nguyên không âm."}
                />
                {!!capacity && (
                  <Button
                    title="Xóa lọc sức chứa"
                    variant="secondary"
                    onPress={() => setCapacity("")}
                  />
                )}
              </View>
            )}
            <SectionHeader
              title="Danh sách bàn"
              count={tables.length}
              action={filtered ? "Xóa lọc" : undefined}
              onPress={() => {
                setArea("");
                setStatus("");
                setCapacity("");
                setCapacityOpen(false);
              }}
            />
            {!!capacity && valid && !capacityOpen && (
              <Text style={ui.caption}>Từ {capacity} chỗ</Text>
            )}
          </View>
        }
        renderCard={(table) => <TableItem table={table} />}
        ListEmptyComponent={
          <EmptyState
            title="Không có bàn phù hợp"
            description="Thử đổi khu vực, trạng thái hoặc số khách."
          />
        }
      />
    </Screen>
  );
}
