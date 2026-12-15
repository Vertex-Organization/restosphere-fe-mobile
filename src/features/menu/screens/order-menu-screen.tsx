import { useState } from "react";
import { FlatList, Pressable, View } from "react-native";
import { Text } from "@/components/ui/text";
import { Screen } from "@/components/layout/screen";
import {
  AppIcon,
  Button,
  ConfirmDialog,
  EmptyState,
  Field,
  type IconName,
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
  NOTE_MAX_LENGTH,
  NoteCounter,
  SessionHeading,
  openServiceScreen,
  useServiceSession,
} from "@/features/waiter/components/service-ui";
import { FoodThumbnail } from "../components/food-thumbnail";
import { visibleMenuItems } from "../category-icon";

/** A 36dp round icon control with a 44dp touch area. */
function RoundButton({
  icon,
  label,
  tone,
  onPress,
}: {
  icon: IconName;
  label: string;
  tone: "danger" | "primary" | "filled";
  onPress(): void;
}) {
  const { busy } = useApp();
  const color = tone === "danger" ? colors.danger : tone === "filled" ? colors.white : colors.primary;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: busy }}
      disabled={busy}
      hitSlop={4}
      onPress={onPress}
      style={({ pressed }) => ({
        width: 36,
        height: 36,
        borderRadius: radius.full,
        borderWidth: 1,
        alignItems: "center",
        justifyContent: "center",
        borderColor: tone === "danger" ? colors.danger : colors.primary,
        backgroundColor:
          tone === "danger"
            ? colors.dangerSoft
            : tone === "filled"
              ? colors.primary
              : colors.primarySoft,
        opacity: busy ? 0.45 : pressed ? 0.7 : 1,
      })}
    >
      <AppIcon name={icon} size={16} color={color} />
    </Pressable>
  );
}

function PillButton({
  title,
  label,
  disabled,
  onPress,
}: {
  title: string;
  label: string;
  disabled: boolean;
  onPress(): void;
}) {
  const { busy } = useApp();
  const off = disabled || busy;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: off }}
      disabled={off}
      hitSlop={4}
      onPress={onPress}
      style={({ pressed }) => ({
        width: 34,
        height: 34,
        alignItems: "center",
        justifyContent: "center",
        opacity: off ? 0.35 : pressed ? 0.6 : 1,
      })}
    >
      <Text style={[ui.label, { color: colors.primary, fontFamily: fonts.bold, fontSize: 18 }]}>
        {title}
      </Text>
    </Pressable>
  );
}

/** The consultation catalog and ordering screen share the same live menu and availability. */
export default function OrderMenuScreen({ browse = false }: { browse?: boolean }) {
  const { state, addDraft, adjustDraft, saveDraftNote, draftError } = useApp();
  const session = useServiceSession();
  const error = !browse && draftError?.sessionId === session?.id ? draftError?.message : undefined;
  const [query, setQuery] = useState("");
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
  const data = visibleMenuItems(state.menuItems, state.menuCategories).filter(
    (m) => normalizeSearch(`${m.name} ${m.notes}`).includes(search),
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
            maxLength={NOTE_MAX_LENGTH}
            trailing={<NoteCounter length={note.length} />}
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
            <Text accessibilityLiveRegion="polite" style={ui.caption}>
              {data.length} món trong thực đơn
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
                <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.xs }}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={ordering ? `Thêm ${item.name}` : item.name}
                    accessibilityState={{ disabled: !addable }}
                    disabled={!addable}
                    onPress={() => session && addDraft(session.id, item.id)}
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
                    <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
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
                      {ordering && !!last?.note && (
                        <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 4 }}>
                          <AppIcon name="create-outline" size={12} color={colors.muted} />
                          <Text
                            style={[ui.caption, { flex: 1, color: colors.muted }]}
                            numberOfLines={2}
                            ellipsizeMode="tail"
                          >
                            {last.note}
                          </Text>
                        </View>
                      )}
                    </View>
                  </Pressable>
                  {ordering && session && quantity > 0 && (
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                      {rows.length > 0 && (
                        <RoundButton
                          icon="trash-outline"
                          label={`Xóa ${item.name} khỏi giỏ`}
                          tone="danger"
                          onPress={() => rows.forEach((d) => adjustDraft(d, "remove"))}
                        />
                      )}
                      <View
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          height: 36,
                          borderRadius: radius.full,
                          borderWidth: 1,
                          borderColor: colors.primary,
                          backgroundColor: colors.primarySoft,
                        }}
                      >
                        <PillButton
                          title="−"
                          label={`Giảm số lượng ${item.name}`}
                          disabled={!last}
                          onPress={() => last && adjustDraft(last, -1)}
                        />
                        <Text
                          accessibilityLabel={`${quantity} phần ${item.name} trong giỏ`}
                          style={[
                            ui.label,
                            {
                              minWidth: 22,
                              textAlign: "center",
                              color: colors.ink,
                              fontFamily: fonts.bold,
                              fontVariant: ["tabular-nums"],
                            },
                          ]}
                        >
                          {quantity}
                        </Text>
                        <PillButton
                          title="+"
                          label={`Tăng số lượng ${item.name}`}
                          disabled={!addable}
                          onPress={() => addDraft(session.id, item.id)}
                        />
                      </View>
                      {last && (
                        <RoundButton
                          icon="create-outline"
                          label={last.note ? `Sửa ghi chú ${item.name}` : `Ghi chú cho ${item.name}`}
                          tone={last.note ? "filled" : "primary"}
                          onPress={() => {
                            setNote(last.note);
                            setNoteFor(last.id);
                          }}
                        />
                      )}
                    </View>
                  )}
                </View>
              </View>
            </View>
          );
        }}
        ListEmptyComponent={
          <EmptyState
            title="Không tìm thấy món"
            description="Thử tìm bằng tên món khác."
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
