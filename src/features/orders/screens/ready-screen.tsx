import { useState } from "react";
import { FlatList, Pressable, View } from "react-native";
import { Text } from "@/components/ui/text";
import { Screen } from "@/components/layout/screen";
import { AppIcon, Button, EmptyState, Message, ui } from "@/components/ui";
import { FoodThumbnail } from "@/features/menu/components/food-thumbnail";
import { colors, fonts, radius, spacing } from "@/theme";
import { useApp } from "@/store/app-store";
import { tableCode } from "@/features/tables/labels";
import {
  deliveryHistory,
  deliveryTables,
  deliveryTotal,
  type DeliveryTable,
} from "@/features/waiter/selectors";
import { openTable, useWaiterAction } from "@/features/waiter/components/service-ui";
import { timeLabel } from "@/utils/dates";

type Tab = "mine" | "all" | "history";

const TABS: { id: Tab; label: string }[] = [
  { id: "mine", label: "Bàn của tôi" },
  { id: "all", label: "Tất cả" },
  { id: "history", label: "Lịch sử đi món" },
];

function TableCard({ table, act }: { table: DeliveryTable; act: ReturnType<typeof useWaiterAction>["act"] }) {
  const { session, code, owner, mine, ready, cooking } = table;
  const edge = ready.length ? colors.success : colors.border;
  const serve = (itemId: string) => act({ type: "serve", sessionId: session.id, itemId });
  return (
    <View
      style={{
        gap: spacing.sm,
        padding: spacing.sm,
        backgroundColor: ready.length ? colors.successSoft : colors.white,
        borderRadius: radius.control,
        borderCurve: "continuous",
        borderWidth: ready.length ? 2 : 1,
        borderColor: edge,
      }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Xem bàn ${code}`}
        onPress={() => openTable(session)}
        style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm, minHeight: 44 }}
      >
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={ui.heading}>Bàn {code}</Text>
          {!mine && (
            <Text style={[ui.caption, { color: colors.info, fontFamily: fonts.medium }]}>
              Của {owner ?? "người khác"}
            </Text>
          )}
        </View>
        {!!ready.length && (
          <Text style={[ui.label, { color: colors.success, fontFamily: fonts.bold }]}>
            {ready.length} món chờ đi
          </Text>
        )}
        <AppIcon name="chevron-forward" size={17} color={colors.muted} />
      </Pressable>
      {ready.map((item) => (
        <View key={item.id} style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm }}>
          <FoodThumbnail itemId={item.menuItemId} name={item.name} size={36} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={[ui.label, { fontFamily: fonts.medium }]}>
              {item.quantity} × {item.name}
            </Text>
            {!!item.note && <Text style={ui.caption}>{item.note}</Text>}
          </View>
          <Button
            title={mine ? "Đã đi món" : "Đi hộ"}
            accessibilityLabel={`${mine ? "Đã đi món" : "Đi hộ"} ${item.quantity} phần ${item.name} cho bàn ${code}`}
            size="sm"
            onPress={() => serve(item.id)}
          />
        </View>
      ))}
      {cooking.map((item) => (
        <View key={item.id} style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm }}>
          <View style={{ flex: 1 }}>
            <Text style={[ui.label, { color: colors.muted }]}>
              {item.quantity} × {item.name}
            </Text>
          </View>
          <Text style={[ui.caption, { color: colors.warning, fontFamily: fonts.medium }]}>
            Bếp đang làm
          </Text>
        </View>
      ))}
      {!ready.length && !cooking.length && <Text style={ui.caption}>Chưa có món chờ đi.</Text>}
    </View>
  );
}

export default function ReadyScreen() {
  const { state, now } = useApp();
  const { act, error } = useWaiterAction();
  const [tab, setTab] = useState<Tab>("mine");
  const mine = deliveryTables(state, "mine");
  const all = deliveryTables(state, "all");
  const history = deliveryHistory(state, now);
  const counts: Record<Tab, number> = {
    mine: mine.reduce((n, t) => n + t.ready.length, 0),
    all: all.reduce((n, t) => n + t.ready.length, 0),
    history: history.length,
  };
  const header = (
    <View style={{ gap: spacing.sm }}>
      <View accessibilityRole="tablist" style={{ flexDirection: "row", gap: spacing.xs }}>
        {TABS.map(({ id, label }) => {
          const selected = tab === id;
          return (
            <Pressable
              key={id}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              accessibilityLabel={`${label}, ${counts[id]} món`}
              onPress={() => setTab(id)}
              style={{
                flex: 1,
                minHeight: 44,
                alignItems: "center",
                justifyContent: "center",
                paddingHorizontal: spacing.xs,
                borderRadius: radius.control,
                borderCurve: "continuous",
                backgroundColor: selected ? colors.primary : colors.primarySoft,
              }}
            >
              <Text
                style={[
                  ui.caption,
                  {
                    fontFamily: fonts.medium,
                    textAlign: "center",
                    color: selected ? colors.white : colors.primary,
                  },
                ]}
              >
                {label} · {counts[id]}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {!!error && <Message>{error}</Message>}
    </View>
  );
  const empty = (
    <EmptyState
      title={tab === "history" ? "Hôm nay chưa đi món nào" : "Không có bàn đang phục vụ"}
      description={
        tab === "history"
          ? 'Món bạn bấm "Đã đi món" hoặc "Đi hộ" sẽ được ghi lại tại đây.'
          : "Bàn nhận phục vụ sẽ hiện tại đây cùng món bếp vừa xong."
      }
    />
  );
  if (tab === "history")
    return (
      <Screen tabbed scroll={false}>
        <FlatList
          data={history}
          keyExtractor={({ item }) => item.id}
          contentContainerStyle={[ui.content, { gap: spacing.sm }]}
          contentInsetAdjustmentBehavior="automatic"
          ListHeaderComponent={header}
          ListEmptyComponent={empty}
          ListFooterComponent={
            history.length ? (
              <Text style={[ui.label, { fontFamily: fonts.bold, paddingTop: spacing.sm }]}>
                {deliveryTotal(history)}
              </Text>
            ) : undefined
          }
          renderItem={({ item: { item, session, proxy } }) => (
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: spacing.sm,
                padding: spacing.sm,
                backgroundColor: colors.white,
                borderRadius: radius.control,
                borderCurve: "continuous",
              }}
            >
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={[ui.label, { fontFamily: fonts.medium }]}>
                  {item.quantity} × {item.name}
                </Text>
                <Text style={ui.caption}>
                  Bàn {tableCode(state.tables, session?.tableId)} ·{" "}
                  {item.servedAt ? timeLabel(item.servedAt) : ""}
                </Text>
              </View>
              {proxy && (
                <Text style={[ui.caption, { color: colors.info, fontFamily: fonts.medium }]}>
                  Đi hộ
                </Text>
              )}
            </View>
          )}
        />
      </Screen>
    );
  return (
    <Screen tabbed scroll={false}>
      <FlatList
        data={tab === "mine" ? mine : all}
        keyExtractor={({ session }) => session.id}
        contentContainerStyle={[ui.content, { gap: spacing.sm }]}
        contentInsetAdjustmentBehavior="automatic"
        ListHeaderComponent={header}
        ListEmptyComponent={empty}
        renderItem={({ item }) => <TableCard table={item} act={act} />}
      />
    </Screen>
  );
}
