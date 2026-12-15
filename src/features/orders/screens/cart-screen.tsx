import { useState } from "react";
import { Pressable, View } from "react-native";
import { Text } from "@/components/ui/text";
import { Stack, router } from "expo-router";
import { Screen } from "@/components/layout/screen";
import { AppIcon, Button, ConfirmDialog, EmptyState, Field, Message, ui } from "@/components/ui";
import { useApp } from "@/store/app-store";
import { FoodThumbnail } from "@/features/menu/components/food-thumbnail";
import { colors, fonts, radius } from "@/theme";
import { canOrder, groupTitle, money, sessionDrafts } from "@/features/waiter/selectors";
import {
  MissingSession,
  NOTE_MAX_LENGTH,
  NoteCounter,
  SessionHeading,
  openServiceScreen,
  useServiceSession,
  useWaiterAction,
} from "@/features/waiter/components/service-ui";

function DraftNote({
  note,
  name,
  editable,
  save,
}: {
  note: string;
  name: string;
  editable: boolean;
  save(note: string): void;
}) {
  const [text, setText] = useState(note);
  return (
    <View style={{ gap: 6 }}>
      <Field
        label={`Ghi chú ${name}`}
        hideLabel
        placeholder="Ghi chú cho món"
        multiline
        maxLength={NOTE_MAX_LENGTH}
        trailing={<NoteCounter length={text.length} />}
        value={text}
        editable={editable}
        onChangeText={setText}
      />
      {text !== note && (
        <Button title="Lưu ghi chú" disabled={!editable} onPress={() => save(text)} />
      )}
    </View>
  );
}

export default function CartScreen() {
  const { state, adjustDraft, saveDraftNote, draftError } = useApp();
  const session = useServiceSession();
  const { act, error } = useWaiterAction();
  const [confirm, setConfirm] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [expandedDraft, setExpandedDraft] = useState<string>();
  if (!session) return <MissingSession />;
  const drafts = sessionDrafts(state, session.id);
  const editable = canOrder(state, session);
  const syncError = draftError?.sessionId === session.id ? draftError.message : undefined;
  const total = drafts.reduce(
    (n, d) => n + d.quantity * (state.menuItems.find((m) => m.id === d.menuItemId)?.price ?? 0),
    0,
  );
  const unavailable = drafts.some(
    (d) => state.menuItems.find((m) => m.id === d.menuItemId)?.status !== "AVAILABLE",
  );
  const removable = drafts.filter((d) => !d.preorder);
  const removableCount = removable.reduce((n, d) => n + d.quantity, 0);
  const keptPreorders = drafts.length > removable.length;
  return (
    <Screen
      contentContainerStyle={{ gap: 8, paddingTop: 10, paddingBottom: 24 }}
      footer={
        <View style={{ gap: 8 }}>
          <View style={[ui.row, { justifyContent: "space-between" }]}>
            <Text style={ui.heading}>Tạm tính lượt này</Text>
            <Text
              selectable
              style={[ui.heading, { color: colors.primary, fontVariant: ["tabular-nums"] }]}
            >
              {money(total)}
            </Text>
          </View>
          <Button
            title="Gửi xuống bếp"
            icon="send-outline"
            disabled={!editable || !drafts.length || unavailable}
            onPress={() => setConfirm(true)}
          />
          {editable && (
            <Button
              title="Chọn thêm món"
              variant="secondary"
              onPress={() => openServiceScreen("menu", session)}
            />
          )}
        </View>
      }
    >
      <Stack.Screen
        options={{
          headerRight: () =>
            editable && removable.length > 0 ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Xóa tất cả món trong giỏ"
                hitSlop={6}
                onPress={() => setConfirmClear(true)}
                style={({ pressed }) => ({
                  minHeight: 36,
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 4,
                  paddingHorizontal: 10,
                  borderRadius: radius.full,
                  backgroundColor: pressed ? colors.dangerSoft : "transparent",
                })}
              >
                <AppIcon name="trash-outline" size={17} color={colors.danger} />
                <Text style={[ui.label, { color: colors.danger }]}>Xóa giỏ</Text>
              </Pressable>
            ) : null,
        }}
      />
      <SessionHeading session={session} />
      {!!(error || syncError) && <Message>{error || syncError}</Message>}
      {!editable && <Message kind="info">Lượt phục vụ đang khóa chỉnh sửa giỏ.</Message>}
      {!drafts.length && (
        <EmptyState
          title="Giỏ món đang trống"
          description="Chọn món từ thực đơn trước khi gửi bếp."
        />
      )}
      {drafts.map((draft) => {
        const menu = state.menuItems.find((m) => m.id === draft.menuItemId)!;
        const expanded = expandedDraft === draft.id;
        return (
          <View
            key={draft.id}
            style={{
              backgroundColor: colors.white,
              borderRadius: radius.control,
              borderCurve: "continuous",
              padding: 8,
              gap: 4,
            }}
          >
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ expanded }}
              accessibilityLabel={`Số lượng và ghi chú ${menu.name}`}
              onPress={() => setExpandedDraft(expanded ? undefined : draft.id)}
              style={{ flexDirection: "row", alignItems: "center", gap: 8, minHeight: 44 }}
            >
              <FoodThumbnail itemId={menu.id} name={menu.name} size={36} />
              <View style={{ flex: 1, gap: 4 }}>
                <Text style={[ui.label, { fontFamily: fonts.medium }]}>
                  {draft.quantity} × {menu.name}
                </Text>
                {!!draft.note && (
                  <Text style={ui.caption} numberOfLines={2} ellipsizeMode="tail">
                    {draft.note}
                  </Text>
                )}
              </View>
              <Text style={[ui.caption, { color: colors.primary, maxWidth: "34%" }]}>
                {money(menu.price * draft.quantity)}
              </Text>
              <AppIcon name={expanded ? "chevron-up" : "chevron-down"} size={14} />
              {!draft.preorder && editable && (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Xóa ${menu.name} khỏi giỏ`}
                  hitSlop={8}
                  onPress={() => adjustDraft(draft, "remove")}
                  style={({ pressed }) => ({
                    width: 36,
                    height: 36,
                    alignItems: "center",
                    justifyContent: "center",
                    borderRadius: radius.control,
                    backgroundColor: pressed ? colors.dangerSoft : "transparent",
                  })}
                >
                  <AppIcon name="trash-outline" size={18} color={colors.danger} />
                </Pressable>
              )}
            </Pressable>
            {menu.status !== "AVAILABLE" && (
              <Message>Món hết hoặc ngừng bán. Xóa món để gửi bếp.</Message>
            )}
            {expanded && (
              <View style={{ gap: 6 }}>
                <View style={ui.row}>
                  <Button
                    title="−"
                    accessibilityLabel={`Giảm số lượng ${menu.name}`}
                    variant="secondary"
                    disabled={!editable || draft.quantity <= 1}
                    onPress={() => adjustDraft(draft, -1)}
                  />
                  <Text accessibilityLabel={`Số lượng ${menu.name}`} style={ui.heading}>
                    {draft.quantity}
                  </Text>
                  <Button
                    title="+"
                    accessibilityLabel={`Tăng số lượng ${menu.name}`}
                    variant="secondary"
                    disabled={!editable || draft.quantity >= 99 || menu.status !== "AVAILABLE"}
                    onPress={() => adjustDraft(draft, 1)}
                  />
                </View>
                {draft.preorder && (
                  <View style={{ gap: 8 }}>
                    <Text style={ui.caption}>Món đặt trước · bỏ món cần chọn lý do</Text>
                    <View style={ui.row}>
                      {(
                        [
                          ["CUSTOMER_DROPPED", "Khách bỏ"],
                          ["SOLD_OUT", "Hết món"],
                        ] as const
                      ).map(([reason, label]) => (
                        <Button
                          key={reason}
                          title={`Bỏ · ${label}`}
                          accessibilityLabel={`Bỏ ${menu.name}, lý do ${label}`}
                          variant="danger"
                          disabled={!editable}
                          onPress={() =>
                            act({
                              type: "remove-draft",
                              sessionId: session.id,
                              draftId: draft.id,
                              reason,
                            })
                          }
                        />
                      ))}
                    </View>
                  </View>
                )}
                <DraftNote
                  key={draft.id}
                  name={menu.name}
                  note={draft.note}
                  editable={editable}
                  save={(note) => saveDraftNote(draft, note)}
                />
              </View>
            )}
          </View>
        );
      })}
      {confirmClear && (
        <ConfirmDialog
          title="Xóa giỏ món"
          confirmLabel="Xóa tất cả"
          message={`Xóa ${removableCount} phần chưa gửi khỏi giỏ của bàn ${groupTitle(state, session)}?${
            keptPreorders ? " Món đặt trước được giữ lại vì cần chọn lý do khi bỏ." : ""
          }`}
          onCancel={() => setConfirmClear(false)}
          onConfirm={() => {
            setConfirmClear(false);
            setExpandedDraft(undefined);
            removable.forEach((d) => adjustDraft(d, "remove"));
          }}
        />
      )}
      {confirm && (
        <ConfirmDialog
          title="Gửi lượt gọi món"
          message={`Gửi ${drafts.reduce((n, d) => n + d.quantity, 0)} phần cho bàn ${groupTitle(state, session)}? Món đã gửi sẽ không thể sửa trực tiếp.`}
          onCancel={() => setConfirm(false)}
          onConfirm={() => {
            setConfirm(false);
            act({ type: "submit", sessionId: session.id }, () =>
              router.dismissTo({ pathname: "/waiter/tables/[id]", params: { id: session.id } }),
            );
          }}
        />
      )}
    </Screen>
  );
}
