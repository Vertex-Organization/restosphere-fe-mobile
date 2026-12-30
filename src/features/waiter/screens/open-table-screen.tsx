import { router } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, View } from "react-native";
import { Text } from "@/components/ui/text";
import { Screen } from "@/components/layout/screen";
import { Button, EmptyState, Field, Loading, Message, Select, ui } from "@/components/ui";
import { ServerError } from "@/features/auth/api";
import { TableGridList } from "@/features/tables/components/table-grid";
import { TABLE_LABELS } from "@/features/tables/labels";
import { useApp } from "@/store/app-store";
import { loadWaiterTables, markTableCleaned } from "@/store/workspace-api";
import { colors, spacing } from "@/theme";
import { dateTimeLabel } from "@/utils/dates";
import { needsCleaning } from "../selectors";
import type { WaiterTable } from "../types";

function tableStatus(table: WaiterTable) {
  if (table.blockCode === "TABLE_RESERVED")
    return table.reservation ? `Đã đặt · ${dateTimeLabel(table.reservation.startsAt)}` : "Đã đặt";
  if (table.blockCode === "OTHER_AREA") return "Ngoài khu phụ trách";
  if (table.blockCode === "TABLE_IN_USE" && table.status === "AVAILABLE")
    return TABLE_LABELS.OCCUPIED;
  return TABLE_LABELS[table.status];
}

const openErrors: Record<string, string> = {
  TABLE_IN_USE: "Có bàn đang dùng, đang dọn hoặc vừa được người khác mở.",
  TABLE_RESERVED: "Có bàn vừa được đặt hoặc đã vào khung giờ giữ chỗ.",
  TABLE_OUT_OF_SERVICE: "Có bàn đang tạm ngưng phục vụ.",
  INSUFFICIENT_CAPACITY: "Các bàn đã chọn không đủ chỗ cho số khách.",
  GUESTS_BELOW_TABLES: "Mỗi bàn cần ít nhất một khách.",
  OTHER_AREA: "Có bàn thuộc khu khác. Hãy chọn bàn trong khu mình phụ trách.",
  DUPLICATE_TABLE: "Mỗi bàn chỉ được chọn một lần.",
};

function openErrorMessage(error: unknown) {
  if (error instanceof ServerError) {
    if (error.code && Object.hasOwn(openErrors, error.code)) return openErrors[error.code];
    if (error.status === 401) return "Phiên đã hết hạn. Vui lòng đăng nhập lại.";
    if (error.status === 403) return "Bạn không có quyền mở các bàn đã chọn.";
    if (error.status === 404) return "Có bàn đã chọn không còn trong danh sách.";
    if (error.status === 409) return "Trạng thái bàn đã thay đổi. Vui lòng chọn lại.";
    if (error.status === 400) return "Hãy kiểm tra bàn đã chọn, số khách và tên khách.";
  }
  return "Chưa xác nhận được kết quả mở bàn. Hãy kiểm tra danh sách bàn.";
}

export default function OpenTableScreen() {
  const { state, openTables } = useApp();
  const [requestId, setRequestId] = useState(0);
  const [list, setList] = useState<{
    requestId: number;
    tables: WaiterTable[];
    error?: string;
  }>();
  const [openError, setOpenError] = useState("");
  const [areaId, setAreaId] = useState("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [review, setReview] = useState(false);
  const [guestCount, setGuestCount] = useState("");
  const [guestName, setGuestName] = useState("");

  useEffect(() => {
    let active = true;
    loadWaiterTables().then(
      (tables) => {
        if (!active) return;
        const openable = new Set(tables.filter((table) => table.openable).map((table) => table.id));
        setSelectedIds((ids) => ids.filter((id) => openable.has(id)));
        setList({ requestId, tables });
      },
      () => {
        if (active)
          setList({
            requestId,
            tables: [],
            error: "Không thể tải danh sách bàn. Vui lòng thử lại.",
          });
      },
    );
    return () => {
      active = false;
    };
  }, [requestId]);

  const allTables = list?.tables ?? [];
  const areas = [...new Map(allTables.map((table) => [table.areaId, table.area])).entries()].map(
    ([value, label]) => ({ value, label }),
  );
  const area = areas.find(({ value }) => value === (areaId || state.session?.areaId)) ?? areas[0];
  const areaActive = state.areas.find((item) => item.id === area?.value)?.active !== false;
  const tables = allTables.filter((table) => table.areaId === area?.value);
  const selected = tables.filter(
    (table) => areaActive && table.openable && selectedIds.includes(table.id),
  );
  const capacity = selected.reduce((total, table) => total + table.capacity, 0);
  const guests = Number(guestCount);
  let guestError: string | undefined;
  if (guestCount) {
    if (!/^\d+$/.test(guestCount.trim()) || !Number.isSafeInteger(guests) || guests < 1)
      guestError = "Nhập số khách là số nguyên lớn hơn 0.";
    else if (guests > 200) guestError = "Số khách tối đa là 200.";
    else if (guests < selected.length) guestError = "Mỗi bàn cần ít nhất một khách.";
    else if (guests > capacity) guestError = `Các bàn đã chọn chỉ có ${capacity} chỗ.`;
  }
  const reload = () => setRequestId((id) => id + 1);

  // A paid table is cleaned from its session; one that a party moved away from has none.
  const movedFrom = (table: WaiterTable) =>
    table.status === "CLEANING" &&
    !state.tableSessions.some((s) => s.tableId === table.id && needsCleaning(state, s));

  async function finishCleaning(tableId: string) {
    setOpenError("");
    try {
      await markTableCleaned(tableId);
    } catch {
      setOpenError("Chưa xác nhận được đã dọn bàn. Vui lòng thử lại.");
    }
    reload();
  }

  async function submit() {
    const tableIds = selected.map((table) => table.id);
    if (!tableIds.length || tableIds.length > 20 || guestError || !guests) return;
    setOpenError("");
    try {
      const id = await openTables({ tableIds, guests, guestName: guestName.trim() || undefined });
      // Straight into ordering; back from the menu lands on the table.
      router.replace({ pathname: "/waiter/tables/[id]", params: { id } });
      router.push({ pathname: "/waiter/menu", params: { sessionId: id } });
    } catch (error) {
      setOpenError(openErrorMessage(error));
      setReview(false);
      reload();
    }
  }

  if (list?.requestId !== requestId || list.error) {
    return (
      <Screen scroll={false}>
        {!!openError && <Message>{openError}</Message>}
        {list?.requestId !== requestId ? (
          <Loading />
        ) : (
          <View style={ui.content}>
            <Message>{list.error}</Message>
            <Button title="Tải lại danh sách" onPress={reload} />
          </View>
        )}
      </Screen>
    );
  }
  if (review) {
    return (
      <Screen>
        <View style={ui.panel}>
          <Text style={ui.heading}>Bàn {selected.map((table) => table.code).join(" + ")}</Text>
          <Text style={ui.caption}>
            {area?.label} · {capacity} chỗ
          </Text>
        </View>
        <Field
          label="Số khách (bắt buộc)"
          keyboardType="number-pad"
          value={guestCount}
          onChangeText={setGuestCount}
          error={guestError}
        />
        <Field
          label="Tên khách (không bắt buộc)"
          autoCapitalize="words"
          value={guestName}
          onChangeText={setGuestName}
          maxLength={150}
        />
        {!areaActive && <Message>Khu vực đang tạm ngưng phục vụ.</Message>}
        <Button
          title="Mở bàn"
          disabled={!selected.length || !guests || !!guestError}
          onPress={submit}
        />
        <Button title="Chọn lại bàn" variant="secondary" onPress={() => setReview(false)} />
      </Screen>
    );
  }

  return (
    <Screen scroll={false}>
      <TableGridList
        data={tables}
        keyExtractor={(table) => table.id}
        ListHeaderComponent={
          <View style={{ gap: spacing.sm }}>
            {!!openError && <Message>{openError}</Message>}
            {areas.length > 0 && (
              <Select
                label="Khu vực"
                value={area?.value ?? ""}
                options={areas}
                onChange={(next) => {
                  setAreaId(next);
                  setSelectedIds([]);
                }}
              />
            )}
            <Button title="Tải lại danh sách" variant="secondary" size="sm" onPress={reload} />
          </View>
        }
        ListEmptyComponent={<EmptyState title="Không có bàn trong khu vực này" />}
        renderCard={(table) => {
          const selectable = areaActive && table.openable;
          const checked = selectedIds.includes(table.id) && selectable;
          const status = areaActive ? tableStatus(table) : "Khu vực tạm ngưng";
          if (areaActive && movedFrom(table))
            return (
              <View style={ui.panel}>
                <Text style={ui.heading}>Bàn {table.code}</Text>
                <Text style={ui.label}>{status}</Text>
                <Button title="Đã dọn xong" size="sm" onPress={() => finishCleaning(table.id)} />
              </View>
            );
          return (
            <Pressable
              accessibilityRole="checkbox"
              accessibilityLabel={`Bàn ${table.code}, ${table.capacity} chỗ, ${status}`}
              accessibilityState={{ checked, disabled: !selectable }}
              disabled={!selectable}
              onPress={() =>
                setSelectedIds((ids) =>
                  ids.includes(table.id) ? ids.filter((id) => id !== table.id) : [...ids, table.id],
                )
              }
              style={[
                ui.panel,
                {
                  borderColor: checked ? colors.primary : colors.border,
                  backgroundColor: checked ? colors.primarySoft : colors.white,
                  opacity: selectable ? 1 : 0.6,
                },
              ]}
            >
              <Text style={ui.heading}>Bàn {table.code}</Text>
              <Text style={ui.label}>{status}</Text>
              <Text style={ui.caption}>
                {table.capacity} chỗ{checked ? " · Đã chọn" : ""}
              </Text>
            </Pressable>
          );
        }}
      />
      <View style={{ paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, gap: spacing.sm }}>
        <Text style={ui.label}>
          {selected.length
            ? `${selected.length} bàn · ${capacity} chỗ`
            : "Chọn bàn trong cùng khu vực"}
        </Text>
        {selected.length > 20 && <Message>Mở tối đa 20 bàn cùng lúc.</Message>}
        <Button
          title="Tiếp tục"
          disabled={!selected.length || selected.length > 20}
          onPress={() => setReview(true)}
        />
      </View>
    </Screen>
  );
}
