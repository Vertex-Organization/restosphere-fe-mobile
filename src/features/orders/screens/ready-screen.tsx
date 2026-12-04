import { useState } from "react";
import { FlatList, Pressable, View } from "react-native";
import { Text } from "@/components/ui/text";
import { Screen } from "@/components/layout/screen";
import { AppIcon, Button, ConfirmDialog, EmptyState, Message, ui } from "@/components/ui";
import { FoodThumbnail } from "@/features/menu/components/food-thumbnail";
import { colors, fonts, radius } from "@/theme";
import { useApp } from "@/store/app-store";
import { tableCode } from "@/features/tables/labels";
import { sessionItems, visibleSessions } from "@/features/waiter/selectors";
import { openTable, useWaiterAction } from "@/features/waiter/components/service-ui";
import { timeLabel } from "@/utils/dates";

export default function ReadyScreen() {
  const { state } = useApp();
  const { act, error } = useWaiterAction();
  const [confirmId, setConfirmId] = useState<string>();
  const data = visibleSessions(state)
    .filter((s) => s.waiterId === state.session?.id && !s.guestLeftAt && !s.closedAt)
    .flatMap((s) =>
      sessionItems(state, s.id)
        .filter((i) => i.status === "READY")
        .map((item) => ({ item, session: s })),
    )
    .sort((a, b) => (a.item.readyAt ?? "").localeCompare(b.item.readyAt ?? ""));
  const confirm = data.find(({ item }) => item.id === confirmId);
  return (
    <Screen tabbed scroll={false}>
      <FlatList
        data={data}
        keyExtractor={({ item }) => item.id}
        contentContainerStyle={[ui.content, { gap: 8 }]}
        contentInsetAdjustmentBehavior="automatic"
        ListHeaderComponent={
          <View style={{ gap: 8 }}>
            <View style={[ui.row, { gap: 8 }]}>
              <AppIcon name="restaurant-outline" color={colors.success} />
              <Text style={ui.heading}>
                {data.reduce((n, r) => n + r.item.quantity, 0)} phần chờ mang ra
              </Text>
            </View>
            {!!error && <Message>{error}</Message>}
          </View>
        }
        renderItem={({ item: { item, session } }) => {
          const code = tableCode(state.tables, session.tableId);
          return (
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 8,
                padding: 8,
                backgroundColor: colors.white,
                borderRadius: radius.control,
                borderCurve: "continuous",
                borderLeftWidth: 3,
                borderLeftColor: colors.success,
              }}
            >
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Xem bàn ${code}, ${item.quantity} phần ${item.name}${item.note ? `, ghi chú: ${item.note}` : ""}`}
                onPress={() => openTable(session)}
                style={({ pressed }) => ({
                  flex: 1,
                  minWidth: 0,
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 8,
                  minHeight: 44,
                  opacity: pressed ? 0.6 : 1,
                })}
              >
                <FoodThumbnail itemId={item.menuItemId} name={item.name} size={36} />
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={[ui.label, { fontFamily: fonts.medium }]}>
                    {item.quantity} × {item.name}
                  </Text>
                  <Text style={[ui.caption, { color: colors.success }]}>
                    Bàn {code}
                    {item.readyAt ? ` · ${timeLabel(item.readyAt)}` : ""}
                  </Text>
                  {!!item.note && <Text style={ui.caption}>{item.note}</Text>}
                </View>
              </Pressable>
              <Button
                title="Đã mang"
                accessibilityLabel={`Đã mang ${item.quantity} phần ${item.name} cho bàn ${code}`}
                size="sm"
                onPress={() => setConfirmId(item.id)}
              />
            </View>
          );
        }}
        ListEmptyComponent={
          <EmptyState
            title="Đã mang hết món sẵn sàng"
            description="Món mới hoàn thành từ bếp sẽ xuất hiện tại đây."
          />
        }
      />
      {confirm && (
        <ConfirmDialog
          title="Xác nhận đã phục vụ"
          message={`Bạn đã mang ${confirm.item.quantity} × ${confirm.item.name} cho bàn ${tableCode(state.tables, confirm.session.tableId)}?`}
          onCancel={() => setConfirmId(undefined)}
          onConfirm={() => {
            setConfirmId(undefined);
            void act({ type: "serve", sessionId: confirm.session.id, itemId: confirm.item.id });
          }}
        />
      )}
    </Screen>
  );
}
