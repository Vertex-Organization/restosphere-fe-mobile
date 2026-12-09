import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { FlatList, Pressable, ScrollView, View } from "react-native";
import { Text } from "@/components/ui/text";
import { Screen } from "@/components/layout/screen";
import { AppIcon, Button, EmptyState, FilterChip, Message, SearchInput, ui } from "@/components/ui";
import { useApp } from "@/store/app-store";
import { colors, fonts, layout, radius, spacing } from "@/theme";
import { normalizeSearch } from "@/utils/search";
import {
  canOrder,
  groupSessions,
  money,
  sessionDrafts,
  groupLabel,
} from "@/features/waiter/selectors";
import {
  MissingSession,
  SessionHeading,
  openServiceScreen,
  useServiceSession,
} from "@/features/waiter/components/service-ui";
import { FoodThumbnail } from "../components/food-thumbnail";

/** The consultation catalog and ordering screen share the same live menu and availability. */
export default function OrderMenuScreen({ browse = false }: { browse?: boolean }) {
  const { state, addDraft, adjustDraft, draftError } = useApp();
  const session = useServiceSession();
  const { group } = useLocalSearchParams<{ group?: string }>();
  const error = !browse && draftError?.sessionId === session?.id ? draftError?.message : undefined;
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("all");
  const [expanded, setExpanded] = useState<string | null>(null);
  if (!browse && !session) return <MissingSession />;
  if (!browse && session && !canOrder(state, session))
    return (
      <Screen>
        <SessionHeading session={session} />
        <Message kind="info">
          Bàn chưa tiếp nhận, đã kết thúc hoặc đang khóa gọi thêm món để thanh toán.
        </Message>
      </Screen>
    );
  const drafts = !browse && session ? sessionDrafts(state, session.id) : [];
  const count = drafts.reduce((n, d) => n + d.quantity, 0);
  const total = drafts.reduce(
    (n, d) => n + d.quantity * (state.menuItems.find((m) => m.id === d.menuItemId)?.price ?? 0),
    0,
  );
  const codeOf = (s: { tableId: string }) =>
    state.tables.find((t) => t.id === s.tableId)?.code ?? s.tableId;
  const members = session ? groupSessions(state, session) : [];
  const forGroup = !!group && members.length > 1;
  const search = normalizeSearch(query);
  const data = state.menuItems.filter(
    (m) =>
      (category === "all" || m.categoryId === category) &&
      normalizeSearch(`${m.name} ${m.notes}`).includes(search),
  );
  return (
    <Screen scroll={false}>
      {!!error && <Message>{error}</Message>}
      <FlatList
        data={data}
        keyExtractor={(m) => m.id}
        contentContainerStyle={[ui.content, { gap: 8, paddingTop: 10 }]}
        keyboardShouldPersistTaps="handled"
        contentInsetAdjustmentBehavior="automatic"
        ListHeaderComponent={
          <View style={{ gap: spacing.sm, paddingBottom: spacing.sm }}>
            {browse ? (
              <View style={{ gap: spacing.xs }}>
                <View style={[ui.row, { gap: spacing.sm }]}>
                  <AppIcon name="fish-outline" size={22} />
                  <Text accessibilityRole="header" style={ui.heading}>
                    Thực đơn hải sản
                  </Text>
                </View>
              </View>
            ) : (
              session && (
                <View style={{ gap: spacing.xs }}>
                  <Text accessibilityRole="header" style={ui.heading}>
                    {forGroup
                      ? `Gọi cho nhóm ${groupLabel(members.map(codeOf))}`
                      : `Gọi cho bàn ${codeOf(session)}`}
                  </Text>
                  {forGroup && <Text style={ui.caption}>Món ghi vào bàn {codeOf(session)}</Text>}
                </View>
              )
            )}
            <SearchInput
              compact
              value={query}
              onChangeText={setQuery}
              placeholder="Tìm tên món hoặc thành phần…"
            />
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: spacing.sm }}
              keyboardShouldPersistTaps="handled"
            >
              {[{ id: "all", name: "Tất cả" }, ...state.menuCategories].map((c) => (
                <FilterChip
                  key={c.id}
                  title={c.name}
                  selected={category === c.id}
                  onPress={() => setCategory(c.id)}
                />
              ))}
            </ScrollView>
            <Text accessibilityLiveRegion="polite" style={ui.caption}>
              {data.length} món
              {category !== "all"
                ? ` · ${state.menuCategories.find((c) => c.id === category)?.name}`
                : " trong thực đơn"}
            </Text>
          </View>
        }
        renderItem={({ item }) => {
          const all = drafts.filter((d) => d.menuItemId === item.id);
          const quantity = all.reduce((n, d) => n + d.quantity, 0);
          const rows = all.filter((d) => !d.preorder);
          const available = item.status === "AVAILABLE";
          const detail = expanded === item.id;
          const last = rows[rows.length - 1];
          return (
            <View
              style={{
                padding: spacing.sm,
                gap: spacing.sm,
                backgroundColor: colors.white,
                borderRadius: radius.control,
              }}
            >
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Thông tin món ${item.name}`}
                  accessibilityState={{ expanded: detail }}
                  onPress={() => setExpanded(detail ? null : item.id)}
                  style={({ pressed }) => ({
                    flexDirection: "row",
                    flex: 1,
                    minWidth: 0,
                    minHeight: 44,
                    gap: spacing.sm,
                    alignItems: "center",
                    opacity: pressed ? 0.7 : 1,
                  })}
                >
                  <View style={{ opacity: available ? 1 : 0.6 }}>
                    <FoodThumbnail itemId={item.id} name={item.name} size={36} />
                  </View>
                  <View style={{ flex: 1, minWidth: 0, gap: spacing.xs }}>
                    <View
                      style={{ flexDirection: "row", alignItems: "flex-start", gap: spacing.xs }}
                    >
                      <Text style={[ui.label, { flex: 1, fontFamily: fonts.medium }]}>
                        {item.name}
                      </Text>
                      <AppIcon
                        name={detail ? "chevron-up-outline" : "chevron-down-outline"}
                        size={16}
                        color={colors.muted}
                      />
                    </View>
                    <Text
                      selectable
                      style={[
                        ui.label,
                        {
                          color: colors.primary,
                          fontFamily: fonts.bold,
                          fontVariant: ["tabular-nums"],
                        },
                      ]}
                    >
                      {money(item.price)}
                    </Text>
                    {!available && (
                      <Text style={[ui.caption, { color: colors.warning }]}>
                        {item.status === "SOLD_OUT" ? "Tạm hết món" : "Ngừng bán"}
                      </Text>
                    )}
                  </View>
                </Pressable>
                {!browse && session && (
                  <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.xs }}>
                    {last && (
                      <Button
                        title="−"
                        accessibilityLabel={`Giảm số lượng ${item.name}`}
                        size="sm"
                        variant="secondary"
                        style={{ minWidth: 44 }}
                        onPress={() => adjustDraft(last, -1)}
                      />
                    )}
                    {quantity > 0 && (
                      <Text
                        accessibilityLabel={`${quantity} phần ${item.name} trong giỏ`}
                        style={[
                          ui.label,
                          {
                            color: colors.primary,
                            backgroundColor: colors.primarySoft,
                            borderRadius: radius.badge,
                            paddingHorizontal: spacing.xs,
                            paddingVertical: spacing.xs,
                            minWidth: 24,
                            textAlign: "center",
                            fontVariant: ["tabular-nums"],
                          },
                        ]}
                      >
                        {quantity}
                      </Text>
                    )}
                    <Button
                      title="Thêm"
                      accessibilityLabel={`Thêm ${item.name}`}
                      disabled={!available || quantity >= 99}
                      size="sm"
                      variant="secondary"
                      onPress={() => addDraft(session.id, item.id)}
                    />
                  </View>
                )}
              </View>
              {detail && (
                <View
                  style={{
                    padding: spacing.compact,
                    gap: spacing.sm,
                    backgroundColor: colors.white,
                    borderRadius: radius.control,
                  }}
                >
                  <Text style={ui.caption}>
                    Nhóm món · {state.menuCategories.find((c) => c.id === item.categoryId)?.name}
                  </Text>
                  <Text style={ui.text}>{item.notes}</Text>
                </View>
              )}
              {detail && !!quantity && session && (
                <View style={[ui.row, { gap: spacing.sm }]}>
                  <Button
                    title="Sửa ghi chú"
                    accessibilityLabel={`Sửa ghi chú ${item.name} trong giỏ`}
                    size="sm"
                    icon="create-outline"
                    variant="secondary"
                    onPress={() => openServiceScreen("cart", session, forGroup)}
                  />
                </View>
              )}
            </View>
          );
        }}
        ListEmptyComponent={
          <EmptyState
            title="Không tìm thấy món"
            description="Thử tên món khác hoặc chọn danh mục Tất cả."
          />
        }
      />
      {!browse && session && (
        <View
          style={{
            paddingHorizontal: layout.pagePadding,
            paddingTop: spacing.compact,
            paddingBottom: spacing.compact,
            borderTopWidth: 1,
            borderTopColor: colors.border,
            backgroundColor: colors.white,
          }}
        >
          <View
            style={{
              width: "100%",
              maxWidth: layout.maxWidth - layout.pagePadding * 2,
              alignSelf: "center",
              gap: spacing.sm,
            }}
          >
            <View
              style={{ flexDirection: "row", justifyContent: "space-between", gap: spacing.sm }}
            >
              <Text style={ui.label}>{count} phần trong giỏ</Text>
              <Text style={[ui.label, { color: colors.primary, fontFamily: fonts.bold }]}>
                {money(total)}
              </Text>
            </View>
            <Button
              title="Xem giỏ và ghi chú món"
              icon="bag-outline"
              disabled={!count}
              onPress={() => openServiceScreen("cart", session, forGroup)}
            />
          </View>
        </View>
      )}
    </Screen>
  );
}
