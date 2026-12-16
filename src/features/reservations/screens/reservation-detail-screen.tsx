import { router, useLocalSearchParams, useNavigation } from "expo-router";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { Animated, Easing, Modal, Platform, Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text } from "@/components/ui/text";
import { PaymentQr } from "@/components/ui/payment-qr";
import { Screen } from "@/components/layout/screen";
import {
  AppIcon,
  Button,
  ConfirmDialog,
  EmptyState,
  Message,
  Section,
  ui,
  type IconName,
} from "@/components/ui";
import { useApp } from "@/store/app-store";
import { colors, fonts, radius } from "@/theme";
import { dateTimeLabel, timeLabel } from "@/utils/dates";
import { HomeButton } from "../components/header-buttons";
import { ReservationSummaryCard } from "../components/reservation-summary-card";
import { useOpenInStack } from "../hooks/use-open-in-stack";
import { SOURCE_LABELS } from "../labels";
import {
  awaitingDepositPayment,
  depositApprovalText,
  depositReceived,
  depositShortfall,
  getReservationActions,
  needsDepositApproval,
  needsGuestCall,
  owesDepositTopUp,
  preorderLines,
  reservationTableIds,
  samePhoneOverlaps,
  suggestTables,
} from "../rules";
import type { ReservationAction } from "../types";

const ACTION_LABELS: Record<ReservationAction, string> = {
  confirm: "Xác nhận",
  reject: "Từ chối",
  cancel: "Hủy lịch",
  edit: "Sửa thông tin",
  "check-in": "Đón khách",
  "no-show": "Khách không đến",
};
const ACTION_ICONS: Record<ReservationAction, IconName> = {
  confirm: "checkmark-circle-outline",
  reject: "close-circle-outline",
  cancel: "trash-outline",
  edit: "create-outline",
  "check-in": "log-in-outline",
  "no-show": "person-remove-outline",
};
const DANGER: ReservationAction[] = ["reject", "cancel", "no-show"];

/** Rises 12px into place while fading in; blocks lower on the page start a little later. */
function Appear({
  delay = 0,
  rise = 12,
  children,
}: {
  delay?: number;
  rise?: number;
  children: ReactNode;
}) {
  const [shown] = useState(() => new Animated.Value(0));
  useEffect(() => {
    Animated.timing(shown, {
      toValue: 1,
      duration: 220,
      delay,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [shown, delay]);
  return (
    <Animated.View
      style={{
        opacity: shown,
        transform: [
          { translateY: shown.interpolate({ inputRange: [0, 1], outputRange: [rise, 0] }) },
        ],
      }}
    >
      {children}
    </Animated.View>
  );
}

const TAG_TONES = {
  neutral: { ink: colors.muted, background: colors.surface },
  info: { ink: colors.info, background: colors.infoSoft },
  success: { ink: colors.success, background: colors.successSoft },
  warning: { ink: colors.warning, background: colors.warningSoft },
  danger: { ink: colors.danger, background: colors.dangerSoft },
} as const;

/** Small status label; the colour carries the state. */
function Tag({
  tone,
  icon,
  children,
}: {
  tone: keyof typeof TAG_TONES;
  icon?: IconName;
  children: ReactNode;
}) {
  const t = TAG_TONES[tone];
  return (
    <View style={[styles.tag, { backgroundColor: t.background }]}>
      {icon && <AppIcon name={icon} size={14} color={t.ink} />}
      <Text style={[styles.tagText, { color: t.ink }]}>{children}</Text>
    </View>
  );
}

/** Label on the left, value on the right; tappable rows end in a chevron. */
function InfoRow({ label, value, onPress }: { label: string; value: string; onPress?(): void }) {
  const body = (
    <>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text selectable={!onPress} style={[styles.rowValue, onPress && { color: colors.primary }]}>
        {value}
      </Text>
      {onPress && <AppIcon name="chevron-forward" size={16} color={colors.primary} />}
    </>
  );
  return onPress ? (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${value}`}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && { opacity: 0.6 }]}
    >
      {body}
    </Pressable>
  ) : (
    <View style={styles.row}>{body}</View>
  );
}

/** The ⋮ in the header: every action except the main one, in a small menu under it. */
function ActionMenu({
  actions,
  onPick,
}: {
  actions: ReservationAction[];
  onPick(action: ReservationAction): void;
}) {
  const [open, setOpen] = useState(false);
  const insets = useSafeAreaInsets();
  // The next dialog opens only after this menu has finished closing: on iOS a modal presented
  // while another one is still dismissing never appears, so the item looked dead.
  const picked = useRef<ReservationAction | null>(null);
  function flush() {
    const action = picked.current;
    picked.current = null;
    if (action) onPick(action);
  }
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Thao tác khác"
        hitSlop={6}
        onPress={() => setOpen(true)}
        style={({ pressed }) => [styles.more, pressed && { backgroundColor: colors.surface }]}
      >
        <AppIcon name="ellipsis-vertical" size={20} color={colors.ink} />
      </Pressable>
      <Modal
        visible={open}
        transparent
        animationType="fade"
        onRequestClose={() => setOpen(false)}
        onDismiss={flush}
      >
        <Pressable
          accessibilityLabel="Đóng menu"
          style={styles.backdrop}
          onPress={() => setOpen(false)}
        >
          <View style={[styles.menu, { top: insets.top + 52 }]}>
            {actions.map((action, index) => (
              <Pressable
                key={action}
                accessibilityRole="menuitem"
                onPress={() => {
                  picked.current = action;
                  setOpen(false);
                  // Only iOS reports the end of the close animation (onDismiss).
                  if (Platform.OS !== "ios") setTimeout(flush, 120);
                }}
                style={({ pressed }) => [
                  styles.menuItem,
                  index > 0 && styles.menuLine,
                  pressed && { backgroundColor: colors.surface },
                ]}
              >
                <AppIcon
                  name={ACTION_ICONS[action]}
                  size={18}
                  color={DANGER.includes(action) ? colors.danger : colors.ink}
                />
                <Text
                  style={[styles.menuText, DANGER.includes(action) && { color: colors.danger }]}
                >
                  {ACTION_LABELS[action]}
                </Text>
              </Pressable>
            ))}
          </View>
        </Pressable>
      </Modal>
    </>
  );
}

export default function ReservationDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { state, now, run, changeSession, busy } = useApp();
  const navigation = useNavigation();
  const openInStack = useOpenInStack();
  const [dialog, setDialog] = useState<"confirm" | "reject" | "cancel" | "no-show" | null>(null);
  const [depositOpen, setDepositOpen] = useState(false);
  const [error, setError] = useState<string>();
  const r = state.reservations.find((item) => item.id === id);
  const actions = r
    ? getReservationActions(r, now, state.session!.role, state.settings.noShowMinutes)
    : [];
  // Approved and waiting for the guest's money (phone bookings wait from creation).
  const awaitingDeposit = !!r && awaitingDepositPayment(r);
  // A web preorder: approving it (confirm) emails the guest the deposit link.
  const approveDeposit = !!r && needsDepositApproval(r);
  // Confirmed, but dishes added later still owe a top-up; the booking stays confirmed.
  const topUp = !!r && owesDepositTopUp(r);
  const nextAction: ReservationAction | undefined =
    r?.status === "PENDING" ? "confirm" : r?.status === "CONFIRMED" ? "check-in" : undefined;
  // Confirming is blocked server-side until the deposit arrives, so don't offer it.
  const primaryAction =
    !awaitingDeposit && nextAction && actions.includes(nextAction) ? nextAction : undefined;
  const menuActions = actions.filter(
    (action) => action !== primaryAction && !(awaitingDeposit && action === "confirm"),
  );
  const menuKey = menuActions.join(",");

  function act(action: ReservationAction) {
    setError(undefined);
    if (action === "confirm" || action === "reject" || action === "cancel" || action === "no-show")
      setDialog(action);
    else if (action === "edit") router.push(`/reception/reservations/form?id=${id}`);
    else if (action === "check-in") router.push(`/reception/check-in?id=${id}`);
  }
  useEffect(() => {
    const list = menuKey ? (menuKey.split(",") as ReservationAction[]) : [];
    const routeKey = (navigation.getState()?.routes.at(-1)?.key as string | undefined) ?? "";
    navigation.setOptions({
      headerRight: () =>
        list.length ? (
          <ActionMenu actions={list} onPick={act} />
        ) : (
          <HomeButton routeKey={routeKey} />
        ),
    });
    // act only routes by id and opens dialogs through state setters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navigation, menuKey, id]);

  if (!r)
    return (
      <Screen>
        <EmptyState
          title="Không tìm thấy lịch đặt"
          description="Lịch này không còn tồn tại hoặc đã bị xóa."
        />
      </Screen>
    );
  const tables = reservationTableIds(r)
    .map((tableId) => state.tables.find((t) => t.id === tableId))
    .filter((t) => !!t);
  const areaName = (areaId?: string) => state.areas.find((a) => a.id === areaId)?.name;
  const tableLabel = tables.map((t) => t.code).join(" + ");
  const suggested = suggestTables(state, r, r.id, now);
  const duplicates = ["PENDING", "CONFIRMED", "ARRIVED"].includes(r.status)
    ? samePhoneOverlaps(state, r, r.id)
    : [];
  const candidate = tableLabel || suggested.map((t) => t.code).join(" + ");
  const askRefund = dialog === "cancel" && !!r.deposit?.paidAt;
  const vnd = (n: number) => `${n.toLocaleString("vi-VN")}đ`;
  const depositAmount = r.deposit ? vnd(r.deposit.amount) : "";
  const received = depositReceived(r);
  const shortfall = depositShortfall(r);
  // What reception asks the guest for now: the whole deposit, or only the top-up.
  const owedLabel = vnd(shortfall);
  const preorder = preorderLines(r.preorder, state.menuItems);
  function fail(e: unknown) {
    setError((e as Error).message);
  }

  const footer = (primaryAction || error) && (
    <View style={{ gap: 8 }}>
      {error && <Message>{error}</Message>}
      {primaryAction && (
        <Appear key={primaryAction} delay={120} rise={16}>
          <Button
            title={
              approveDeposit && primaryAction === "confirm"
                ? "Duyệt & gửi link cọc"
                : ACTION_LABELS[primaryAction]
            }
            onPress={() => act(primaryAction)}
          />
        </Appear>
      )}
    </View>
  );
  return (
    <Screen contentContainerStyle={{ gap: 12, paddingTop: 10 }} footer={footer || undefined}>
      <Appear>
        <ReservationSummaryCard reservation={r} tableLabel={tableLabel} />
      </Appear>
      {needsGuestCall(r.preorder) && (
        <Message>Bếp đã từ chối một món đặt trước. Hãy gọi báo khách trước khi khách đến.</Message>
      )}
      {duplicates.length > 0 && (
        <Message>
          Cùng số điện thoại có lịch trùng giờ:{" "}
          {duplicates.map((d) => `${d.code} (${timeLabel(d.startsAt)})`).join(", ")}. Gọi khách để
          xác nhận là hai nhóm khác nhau hay đặt nhầm.
        </Message>
      )}
      {duplicates.map((d) => (
        <Button
          key={d.id}
          title={`Xem lịch ${d.code}`}
          variant="secondary"
          onPress={() => openInStack("reservations/[id]", d.id)}
        />
      ))}
      {tables.length > 1 && ["CONFIRMED", "ARRIVED"].includes(r.status) && (
        <Message kind="info">
          Lịch đang ghép {tables.length} bàn ({tableLabel}). Kiểm tra các bàn có đặt cạnh nhau được
          không; nếu không, báo quản lý để đổi bàn.
        </Message>
      )}
      {(!!r.notes || !!r.specialRequests) && (
        <View style={[ui.panel, styles.note]}>
          <Text style={[ui.label, { color: colors.warning }]}>Lưu ý của khách</Text>
          <Text style={ui.text}>{[r.notes, r.specialRequests].filter(Boolean).join("\n")}</Text>
        </View>
      )}
      {r.deposit && (
        <Appear delay={40}>
          <View style={[ui.panel, styles.block]}>
            <View style={styles.blockHead}>
              <Text style={styles.blockTitle}>Tiền cọc</Text>
              <Tag
                tone={
                  received > 0 && shortfall > 0
                    ? "warning"
                    : r.deposit.paidAt
                      ? "success"
                      : approveDeposit
                        ? "info"
                        : "warning"
                }
              >
                {received > 0 && shortfall > 0
                  ? "Thiếu cọc"
                  : r.deposit.paidAt
                    ? "Đã nhận"
                    : approveDeposit
                      ? "Chờ duyệt"
                      : "Chưa nhận"}
              </Tag>
            </View>
            {received > 0 && shortfall > 0 ? (
              // Dishes were added after the deposit: show what is asked, what came in, what is owed.
              <View>
                <InfoRow label="Cọc yêu cầu" value={depositAmount} />
                <InfoRow label="Đã nhận" value={vnd(received)} />
                <InfoRow label="Còn thiếu" value={owedLabel} />
                <Text style={ui.caption}>
                  {r.deposit.dueAt
                    ? `Món đặt thêm cần cọc bổ sung, hạn thu ${dateTimeLabel(r.deposit.dueAt)}. `
                    : "Món đặt thêm cần cọc bổ sung. "}
                  Quá hạn chưa trả thì món thêm vẫn làm và tính vào hóa đơn.
                </Text>
              </View>
            ) : (
              <View style={{ gap: 2 }}>
                <Text style={styles.amount}>{depositAmount}</Text>
                <Text style={ui.caption}>
                  {r.deposit.paidAt
                    ? `Nhận lúc ${dateTimeLabel(r.deposit.paidAt)}`
                    : r.deposit.dueAt
                      ? `Hạn thu: ${dateTimeLabel(r.deposit.dueAt)} · không hoàn khi khách hủy hoặc không đến`
                      : "Duyệt đơn sẽ gửi link cọc qua email cho khách; hạn chuyển tính từ lúc duyệt."}
                </Text>
              </View>
            )}
            {!!r.deposit.cashRequestedAt && shortfall > 0 && (
              <Tag tone="info" icon="cash-outline">
                Đã chuyển thu ngân thu tiền mặt
              </Tag>
            )}
            {(awaitingDeposit || topUp) && actions.length > 0 && (
              <>
                {/* A live link is never replaced: the server would hand back the same one. */}
                <View style={styles.pair}>
                  {!r.deposit.payos?.checkoutUrl && (
                    <View style={{ flex: 1 }}>
                      <Button
                        title="Tạo link payOS"
                        disabled={busy}
                        onPress={async () => {
                          try {
                            await run({ type: "deposit-link", id: r.id });
                          } catch (e) {
                            fail(e);
                          }
                        }}
                      />
                    </View>
                  )}
                  <View style={{ flex: 1 }}>
                    <Button
                      title="Thu tiền mặt"
                      disabled={busy}
                      variant="secondary"
                      onPress={() => setDepositOpen(true)}
                    />
                  </View>
                </View>
                {!!r.deposit?.payos?.checkoutUrl && (
                  <View style={styles.payos}>
                    <Text style={ui.caption}>
                      Khách quét mã hoặc mở link để chuyển {topUp ? "cọc bổ sung " : "cọc "}
                      {owedLabel}
                    </Text>
                    <PaymentQr
                      size={168}
                      value={r.deposit.payos.qrCode || r.deposit.payos.checkoutUrl}
                    />
                    {r.email ? (
                      <Button
                        title="Gửi lại link qua email"
                        disabled={busy}
                        onPress={async () => {
                          try {
                            await run({ type: "deposit-link", id: r.id, mail: true });
                          } catch (e) {
                            fail(e);
                          }
                        }}
                      />
                    ) : (
                      <Text style={ui.caption}>
                        Lịch chưa có email khách. Sửa thông tin để thêm email rồi gửi lại link.
                      </Text>
                    )}
                    <Button
                      title="Kiểm tra đã nhận cọc chưa"
                      disabled={busy}
                      variant="secondary"
                      onPress={async () => {
                        try {
                          await changeSession({
                            type: "refresh-payment",
                            paymentId: r.deposit!.payos!.paymentId,
                          });
                        } catch (e) {
                          fail(e);
                        }
                      }}
                    />
                  </View>
                )}
              </>
            )}
          </View>
        </Appear>
      )}
      {preorder.length > 0 && (
        <Appear delay={60}>
          <View style={[ui.panel, styles.block]}>
            <View style={styles.blockHead}>
              <Text style={styles.blockTitle}>Món đặt trước</Text>
              <Text style={ui.caption}>{preorder.length} món</Text>
            </View>
            {preorder.map((line, index) => (
              <View key={`${line.text}-${index}`} style={styles.dish}>
                <Text style={styles.dishName}>{line.text.replace(/ x (\d+)$/, " × $1")}</Text>
                <Tag tone={line.tone}>{line.label}</Tag>
              </View>
            ))}
          </View>
        </Appear>
      )}
      <Appear delay={70}>
        <View style={[ui.panel, styles.details]}>
          <Text style={[styles.blockTitle, { paddingTop: 8, paddingBottom: 2 }]}>
            Thông tin thực tế
          </Text>
          <InfoRow
            label="Số khách"
            value={r.actualGuests ? `${r.actualGuests} khách` : "Chưa đến"}
          />
          {tables.length ? (
            tables.map((t, index) => (
              <InfoRow
                key={t.id}
                label={index === 0 ? "Bàn / khu vực" : ""}
                // "Khu A · Trong nhà" -> "Khu A" keeps the row on one line.
                value={[t.code, areaName(t.areaId)?.split("·")[0].trim()]
                  .filter(Boolean)
                  .join(" · ")}
                onPress={() => openInStack("tables/[id]", t.id)}
              />
            ))
          ) : (
            <InfoRow label="Bàn / khu vực" value="Chưa gán bàn" />
          )}
          <InfoRow label="Khu vực mong muốn" value={areaName(r.areaId) ?? "Không yêu cầu"} />
          <InfoRow label="Nguồn đặt bàn" value={SOURCE_LABELS[r.source]} />
          {!!r.email && <InfoRow label="Email" value={r.email} />}
          {!!r.occasion && <InfoRow label="Dịp đặc biệt" value={r.occasion} />}
          {!!r.arrivedAt && <InfoRow label="Khách đến lúc" value={dateTimeLabel(r.arrivedAt)} />}
          {!!r.reason && <InfoRow label="Lý do" value={r.reason} />}
        </View>
      </Appear>
      {depositOpen && r.deposit && (
        <ConfirmDialog
          title="Chuyển thu ngân thu cọc"
          message={`Chuyển yêu cầu thu ${topUp ? "cọc bổ sung " : ""}${owedLabel} cho thu ngân? Link payOS hiện tại sẽ bị hủy để tránh thu hai lần.`}
          onCancel={() => setDepositOpen(false)}
          onConfirm={async () => {
            try {
              await run({ type: "deposit-cash", id: r.id });
            } catch (e) {
              fail(e);
            }
            setDepositOpen(false);
          }}
        />
      )}
      <Section title={`Lịch sử (${r.history.length})`} collapsible>
        <View style={[ui.panel, styles.history]}>
          {r.history
            .slice()
            .reverse()
            .map((event, index) => (
              <View key={`${event.at}-${index}`} style={styles.event}>
                <View style={[styles.dot, index === 0 && { backgroundColor: colors.primary }]} />
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={ui.text}>{event.text}</Text>
                  <Text style={ui.caption}>{dateTimeLabel(event.at)}</Text>
                </View>
              </View>
            ))}
        </View>
      </Section>
      {dialog && (
        <ConfirmDialog
          key={dialog}
          title={
            dialog === "confirm" && approveDeposit ? "Duyệt & gửi link cọc" : ACTION_LABELS[dialog]
          }
          requireReason={dialog !== "confirm"}
          message={
            dialog === "confirm" && approveDeposit
              ? depositApprovalText(r, candidate)
              : dialog === "confirm"
                ? `Xác nhận ${r.code} và giữ bàn ${candidate || "phù hợp"}?`
                : `${ACTION_LABELS[dialog]} ${r.code}? Bàn đang giữ cho lịch này sẽ được trả lại.`
          }
          onCancel={() => setDialog(null)}
          onConfirm={async (reason) => {
            try {
              await run({
                type: dialog,
                id: r.id,
                reason,
              });
              setDialog(null);
            } catch (e) {
              fail(e);
              setDialog(null);
            }
          }}
        >
          {askRefund && (
            <View style={{ gap: 8 }}>
              <Text style={ui.label}>Tiền cọc đã nhận {vnd(received)} *</Text>
              <Text style={ui.text}>Không hoàn cọc trong mọi trường hợp.</Text>
            </View>
          )}
        </ConfirmDialog>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  note: { gap: 4, backgroundColor: colors.warningSoft, borderColor: colors.warningSoft },
  details: { gap: 0, paddingVertical: 4 },
  block: { gap: 12 },
  blockHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  blockTitle: { fontSize: 16, lineHeight: 22, fontFamily: fonts.bold, color: colors.ink },
  amount: {
    fontSize: 22,
    lineHeight: 28,
    fontFamily: fonts.bold,
    color: colors.ink,
    fontVariant: ["tabular-nums"],
  },
  pair: { flexDirection: "row", gap: 8 },
  payos: {
    gap: 10,
    padding: 12,
    borderRadius: radius.control,
    backgroundColor: colors.background,
  },
  dish: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  dishName: { flex: 1, fontSize: 15, lineHeight: 21, fontFamily: fonts.medium, color: colors.ink },
  tag: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.badge,
  },
  tagText: { fontSize: 12, lineHeight: 16, fontFamily: fonts.bold },
  row: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 44, paddingVertical: 8 },
  rowLabel: { ...StyleSheet.flatten(ui.caption), color: colors.muted, width: 128 },
  rowValue: {
    flex: 1,
    textAlign: "right",
    fontSize: 15,
    lineHeight: 21,
    fontFamily: fonts.bold,
    color: colors.ink,
  },
  history: { gap: 14 },
  event: { flexDirection: "row", gap: 10 },
  dot: {
    width: 8,
    height: 8,
    marginTop: 7,
    borderRadius: 4,
    backgroundColor: colors.border,
  },
  more: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.full,
    marginHorizontal: 8,
  },
  backdrop: { flex: 1, backgroundColor: "rgba(22, 50, 59, 0.18)" },
  menu: {
    position: "absolute",
    right: 12,
    minWidth: 210,
    paddingVertical: 4,
    borderRadius: radius.panel,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
    boxShadow: "0 8px 24px rgba(22, 50, 59, 0.16)",
  },
  menuItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    minHeight: 46,
    paddingHorizontal: 14,
  },
  menuLine: { borderTopWidth: 1, borderTopColor: colors.border },
  menuText: { fontSize: 15, lineHeight: 20, fontFamily: fonts.medium, color: colors.ink },
});
