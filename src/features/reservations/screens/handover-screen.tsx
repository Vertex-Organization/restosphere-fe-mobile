import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Text, View } from "react-native";
import { Screen } from "@/components/layout/screen";
import { Button, ConfirmDialog, DetailRow, EmptyState, Message, ui } from "@/components/ui";
import { useApp } from "@/store/app-store";
import { dateTimeLabel } from "@/utils/dates";
import { reservationTableIds } from "../rules";

export default function HandoverScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { state, run } = useApp();
  const [error, setError] = useState("");
  const [confirm, setConfirm] = useState(false);
  const r = state.reservations.find((item) => item.id === id);
  if (!r)
    return (
      <Screen>
        <EmptyState title="Không tìm thấy lịch đặt" />
      </Screen>
    );
  const tables = state.tables.filter((t) => reservationTableIds(r).includes(t.id));
  const codes = tables.map((t) => t.code).join(" + ");
  const areaNames = [
    ...new Set(tables.map((t) => state.areas.find((a) => a.id === t.areaId)?.name)),
  ];
  return (
    <Screen>
      <Text style={ui.heading}>
        {r.customer.name} · {r.code}
      </Text>
      <View style={ui.panel}>
        <DetailRow label="Số khách thực tế" value={r.actualGuests} />
        <DetailRow label="Bàn" value={codes || "Chưa gán"} />
        <DetailRow label="Khu vực" value={areaNames.join(", ")} />
        <DetailRow label="Đến lúc" value={r.arrivedAt ? dateTimeLabel(r.arrivedAt) : "Chưa đến"} />
        <DetailRow label="Ghi chú" value={r.notes || "Không có"} />
        <DetailRow label="Yêu cầu đặc biệt" value={r.specialRequests || "Không có"} />
      </View>
      {!!error && <Message>{error}</Message>}
      <Button title="Xác nhận bàn giao" onPress={() => setConfirm(true)} />
      {r.status === "ARRIVED" && (
        <Button
          title="Gán / đổi bàn"
          variant="secondary"
          onPress={() => router.push(`/reception/reservations/assign?id=${r.id}`)}
        />
      )}
      <Button
        title="Chi tiết đặt bàn"
        variant="secondary"
        onPress={() => router.replace(`/reception/reservations/${r.id}`)}
      />
      {confirm && (
        <ConfirmDialog
          title="Bàn giao cho phục vụ"
          message={`${r.actualGuests} khách vào bàn ${codes || "—"}. Sau khi bàn giao, phục vụ sẽ tiếp nhận ${tables.length > 1 ? `${tables.length} bàn này, dùng chung một hóa đơn` : "bàn này"}.`}
          onCancel={() => setConfirm(false)}
          onConfirm={async () => {
            try {
              await run({ type: "handover", id: r.id });
              router.replace(`/reception/reservations/${r.id}`);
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
