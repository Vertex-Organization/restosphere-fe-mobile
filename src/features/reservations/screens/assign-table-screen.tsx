import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { Text } from "@/components/ui/text";
import { Screen } from "@/components/layout/screen";
import { Button, ConfirmDialog, EmptyState, Message, ui } from "@/components/ui";
import { TableGridList } from "@/features/tables/components/table-grid";
import { colors, layout } from "@/theme";
import { TableItem } from "@/features/tables/components/table-item";
import { useApp } from "@/store/app-store";
import { dateTimeLabel } from "@/utils/dates";
import {
  canAssignTable,
  canAssignTables,
  getReservationActions,
  reservationTableIds,
  tableCodes,
} from "../rules";
export default function AssignTableScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { state, now, run, busy } = useApp();
  const [selected, setSelected] = useState<string[]>([]);
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState("");
  const [showUnavailable, setShowUnavailable] = useState(false);
  const r = state.reservations.find((item) => item.id === id);
  if (
    !r ||
    !getReservationActions(r, now, state.session!.role, state.settings.noShowMinutes).includes(
      "assign",
    )
  )
    return (
      <Screen>
        <EmptyState
          title="Không thể gán bàn"
          description="Chỉ gán hoặc đổi bàn cho lịch đã xác nhận khi khách chưa đến."
        />
      </Screen>
    );
  const guests = r.guests;
  const checks = state.tables
    .map((table) => ({
      table,
      check: canAssignTable(state, { ...r, guests: 1 }, table.id, now),
    }))
    .sort((a, b) => Number(b.check.ok) - Number(a.check.ok));

  const available = checks.filter(({ check }) => check.ok);
  const unavailableCount = checks.length - available.length;
  const selectedCapacity = checks.reduce(
    (total, { table }) => total + (selected.includes(table.id) ? table.capacity : 0),
    0,
  );
  const selection = canAssignTables(state, r, selected, now);

  return (
    <Screen scroll={false}>
      <TableGridList
        data={
          showUnavailable
            ? checks
            : checks.filter(({ check, table }) => check.ok || selected.includes(table.id))
        }
        keyExtractor={(item) => item.table.id}
        ListHeaderComponent={
          <View style={{ gap: 6 }}>
            <View style={[ui.panel, { gap: 5 }]}>
              <Text style={ui.heading}>
                {r.customer.name} · {guests} khách
              </Text>
              <Text style={ui.caption}>
                {dateTimeLabel(r.startsAt)} · {r.duration} phút
              </Text>
              <Text style={ui.label}>
                Bàn hiện tại: {tableCodes(state.tables, reservationTableIds(r)) || "Chưa xếp"}
              </Text>
            </View>
            {!!error && <Message>{error}</Message>}
            {!available.length && (
              <Message kind="info">Chưa có bàn phù hợp cho lượt khách này.</Message>
            )}
            {!!unavailableCount && (
              <Button
                title={
                  showUnavailable
                    ? "Ẩn bàn không phù hợp"
                    : `Xem ${unavailableCount} bàn không phù hợp`
                }
                variant="secondary"
                size="sm"
                onPress={() => setShowUnavailable((visible) => !visible)}
              />
            )}
          </View>
        }
        renderCard={(item) => (
          <TableItem
            table={item.table}
            selected={selected.includes(item.table.id)}
            reason={item.check.ok ? undefined : item.check.reason}
            onPress={() =>
              setSelected(
                selected.includes(item.table.id)
                  ? selected.filter((id) => id !== item.table.id)
                  : [...selected, item.table.id],
              )
            }
          />
        )}
      />
      <View
        style={{
          paddingHorizontal: layout.pagePadding,
          paddingVertical: 8,
          gap: 4,
          borderTopWidth: 1,
          borderTopColor: colors.border,
          backgroundColor: colors.background,
        }}
      >
        <Text style={ui.label}>
          {selected.length
            ? `${selected.length} bàn · ${selectedCapacity} chỗ / ${guests} khách`
            : `Chọn bàn đủ chỗ cho ${guests} khách`}
        </Text>
        {!!selected.length && !selection.ok && (
          <Text style={ui.caption}>{selection.reason}</Text>
        )}
        <View style={{ flexDirection: "row", gap: 8 }}>
          <Button
            title="Hủy"
            variant="secondary"
            onPress={() =>
              router.canGoBack() ? router.back() : router.replace(`/reception/reservations/${r.id}`)
            }
          />
          <Button
            title={selected.length ? `Xác nhận ${selected.length} bàn` : "Chọn bàn"}
            disabled={busy || !selection.ok}
            onPress={() => setConfirm(true)}
            style={{ flex: 1 }}
          />
        </View>
      </View>
      {confirm && (
        <ConfirmDialog
          title={reservationTableIds(r).length ? "Xác nhận đổi bàn" : "Xác nhận gán bàn"}
          message={`Bàn cũ: ${tableCodes(state.tables, reservationTableIds(r)) || "Chưa có"} → bàn mới: ${tableCodes(state.tables, selected)}. Kiểm tra lại xung đột trước khi lưu.`}
          onCancel={() => setConfirm(false)}
          onConfirm={async () => {
            try {
              await run({ type: "assign", id: r.id, tableIds: selected });
              if (router.canGoBack()) router.back();
              else router.replace(`/reception/reservations/${r.id}`);
            } catch (e) {
              setError((e as Error).message);
            }
            setConfirm(false);
          }}
        />
      )}
    </Screen>
  );
}
