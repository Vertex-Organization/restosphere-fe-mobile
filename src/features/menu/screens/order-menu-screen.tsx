import { useState } from "react";
import { FlatList, Pressable, ScrollView, View } from "react-native";
import { Text } from "@/components/ui/text";
import { Screen } from "@/components/layout/screen";
import {
  AppIcon,
  Button,
  ConfirmDialog,
  EmptyState,
  Field,
  Message,
  SearchInput,
  ui,
} from "@/components/ui";
import { useApp } from "@/store/app-store";
import { colors, fonts, layout, radius, spacing } from "@/theme";
import { normalizeSearch } from "@/utils/search";
import { canOrder, groupTitle, money, sessionDrafts } from "@/features/waiter/selectors";
import {
  MissingSession,
  SessionHeading,
  openServiceScreen,
  useServiceSession,
} from "@/features/waiter/components/service-ui";
import { FoodThumbnail } from "../components/food-thumbnail";
import { isDrinkGroup, menuFilters, menuDisplayGroup, visibleMenuItems } from "../category-icon";
import { CategoryIcon } from "../components/category-icon";

/** The consultation catalog and ordering screen share the same live menu and availability. */
export default function OrderMenuScreen({ browse = false }: { browse?: boolean }) {
  const { state, addDraft, adjustDraft, saveDraftNote, draftError } = useApp();
  const session = useServiceSession();
  const error = !browse && draftError?.sessionId === session?.id ? draftError?.message : undefined;
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<string>("all");
  const [noteFor, setNoteFor] = useState<string>();
  const [note, setNote] = useState("");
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
  const search = normalizeSearch(query);
  const itemGroups = new Map(state.menuItems.map((item) => {
    const source = state.menuCategories.find((c) => c.id === item.categoryId);
    return [item.id, source ? menuDisplayGroup(item.name, source) : `category:${item.categoryId}`];
  }));
  const categories = menuFilters(state.menuItems, state.menuCategories);
  const selectedCategory = categories.some((c) => c.id === category) ? category : "all";
  const categoryRows = [
    categories.filter((c) => !isDrinkGroup(c.id)),
    categories.filter((c) => isDrinkGroup(c.id)),
  ].filter((row) => row.length);
  const data = visibleMenuItems(state.menuItems, state.menuCategories).filter(
    (m) =>
      (selectedCategory === "all" || itemGroups.get(m.id) === selectedCategory) &&
      normalizeSearch(`${m.name} ${m.notes}`).includes(search),
  );
  const noteDraft = drafts.find((d) => d.id === noteFor);
  const noteItem = state.menuItems.find((m) => m.id === noteDraft?.menuItemId);
  return (
    <Screen scroll={false}>
      {!!error && <Message>{error}</Message>}
      {noteDraft && noteItem && (
        <ConfirmDialog
          title="Ghi chú"
          confirmLabel="Lưu ghi chú"
          message={`${noteItem.name} · ${noteDraft.quantity} phần trong giỏ`}
          onCancel={() => setNoteFor(undefined)}
          onConfirm={() => {
            saveDraftNote(noteDraft, note);
            setNoteFor(undefined);
          }}
        >
          <Field
            label="Ghi chú cho bếp"
            placeholder="Ít cay, không hành, ít đá…"
            multiline
            autoFocus
            maxLength={300}
            value={note}
            onChangeText={setNote}
          />
        </ConfirmDialog>
      )}
      <FlatList
        data={data}
        keyExtractor={(item) => item.id}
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
                    Gọi món · Bàn {groupTitle(state, session)}
                  </Text>
                </View>
              )
            )}
            <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.xs }}>
              <View style={{ flex: 1 }}>
                <SearchInput value={query} onChangeText={setQuery} placeholder="Tìm tên món…" />
              </View>
              {!!query && (
                <Button
                  title="Xóa"
                  accessibilityLabel="Xóa tìm kiếm"
                  size="sm"
                  variant="secondary"
                  onPress={() => setQuery("")}
                />
              )}
            </View>
            {categoryRows.map((row, index) => (
            <ScrollView
              key={index}
              accessibilityLabel={index === 0 ? "Danh mục món ăn" : "Danh mục đồ uống"}
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: spacing.xs }}
              keyboardShouldPersistTaps="handled"
            >
              {row.map((c) => {
                const selected = selectedCategory === c.id;
                return (
                  <Pressable
                    key={c.id}
                    accessibilityRole="button"
                    accessibilityLabel={`Lọc ${c.name}`}
                    accessibilityState={{ selected }}
                    onPress={() => setCategory(c.id)}
                    style={({ pressed }) => ({
                      width: 64,
                      minHeight: 52,
                      alignItems: "center",
                      justifyContent: "center",
                      gap: 1,
                      paddingHorizontal: 2,
                      paddingVertical: 4,
                      borderRadius: radius.control,
                      borderWidth: 1,
                      borderColor: selected ? colors.primary : colors.border,
                      backgroundColor: selected
                        ? colors.primary
                        : pressed
                          ? colors.surface
                          : colors.white,
                    })}
                  >
                    <CategoryIcon group={c.id} color={selected ? colors.white : colors.primary} />
                    <Text
                      numberOfLines={1}
                      style={[
                        ui.caption,
                        {
                          fontSize: 10,
                          lineHeight: 13,
                          textAlign: "center",
                          color: selected ? colors.white : colors.primaryDark,
                        },
                      ]}
                    >
                      {c.name}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
            ))}
            <Text accessibilityLiveRegion="polite" style={ui.caption}>
              {data.length} món
              {selectedCategory !== "all"
                ? ` · ${categories.find((g) => g.id === selectedCategory)?.name}`
                : " trong thực đơn"}
            </Text>
          </View>
        }
        renderItem={({ item }) => {
          const all = drafts.filter((d) => d.menuItemId === item.id);
          const quantity = all.reduce((n, d) => n + d.quantity, 0);
          const rows = all.filter((d) => !d.preorder);
          const available = item.status === "AVAILABLE";
          const last = rows[rows.length - 1];
          const ordering = !browse && !!session;
          const addable = ordering && available && quantity < 99;
          return (
            <View style={{ gap: 8 }}>

              <View
                style={{
                  padding: spacing.sm,
                  gap: spacing.sm,
                  backgroundColor: colors.white,
                  borderRadius: radius.control,
                }}
              >
                <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={ordering ? `Thêm ${item.name}` : item.name}
                    accessibilityState={{ disabled: !addable }}
                    disabled={!addable}
                    onPress={() => session && addDraft(session.id, item.id)}
                    style={({ pressed }) => ({
                      flexDirection: "row",
                      flex: 1,
                      minWidth: 160,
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
                      <Text style={[ui.label, { fontFamily: fonts.medium }]}>{item.name}</Text>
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
                  {ordering && session && quantity > 0 && (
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
                      {last && (
                        <Button
                          title="Ghi chú"
                          accessibilityLabel={`Ghi chú cho ${item.name}`}
                          size="sm"
                          icon="create-outline"
                          variant="secondary"
                          onPress={() => {
                            setNote(last.note);
                            setNoteFor(last.id);
                          }}
                        />
                      )}
                    </View>
                  )}
                </View>
                {ordering && !!last?.note && (
                  <Text style={[ui.caption, { color: colors.muted }]} numberOfLines={2}>
                    Ghi chú: {last.note}
                  </Text>
                )}
              </View>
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
              onPress={() => openServiceScreen("cart", session)}
            />
          </View>
        </View>
      )}
    </Screen>
  );
}
