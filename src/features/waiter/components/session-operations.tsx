import { useState } from "react";
import { Pressable, TextInput, View } from "react-native";
import { Text } from "@/components/ui/text";
import { AppIcon, Button, ConfirmDialog, Message, Section, Select, ui } from "@/components/ui";
import { useApp } from "@/store/app-store";
import { colors, fonts, radius } from "@/theme";
import {
  canChangeSession,
  groupItems,
  groupSessions,
  lastRejectedChange,
  pendingChange,
  representativeSession,
  sharedBillSessions,
} from "../selectors";
import type { TableSession } from "../types";

function Stepper({
  value,
  min,
  max,
  label,
  onChange,
}: {
  value: number;
  min: number;
  max: number;
  label: string;
  onChange(value: number): void;
}) {
  const [draft, setDraft] = useState<string>();
  const step = (delta: number) => {
    setDraft(undefined);
    onChange(Math.min(max, Math.max(min, value + delta)));
  };
  const button = (icon: "remove" | "add", delta: number, off: boolean) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${delta < 0 ? "Giảm" : "Tăng"} ${label}`}
      accessibilityState={{ disabled: off }}
      disabled={off}
      onPress={() => step(delta)}
      style={({ pressed }) => ({
        width: 34,
        height: 34,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: pressed ? colors.surface : colors.white,
        opacity: off ? 0.4 : 1,
      })}
    >
      <AppIcon name={icon} size={16} color={colors.ink} />
    </Pressable>
  );
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        borderRadius: radius.control,
        borderCurve: "continuous",
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: colors.white,
        overflow: "hidden",
      }}
    >
      {button("remove", -1, value <= min)}
      <TextInput
        accessibilityLabel={label}
        value={draft ?? String(value)}
        keyboardType="number-pad"
        inputMode="numeric"
        maxLength={3}
        onChangeText={(t) => {
          const digits = t.replace(/\D/g, "");
          if (!digits) return setDraft("");
          const next = Math.min(max, Math.max(min, Number(digits)));
          setDraft(next === Number(digits) ? digits : String(next));
          onChange(next);
        }}
        onBlur={() => setDraft(undefined)}
        style={[
          ui.text,
          {
            width: 40,
            height: 34,
            padding: 0,
            textAlign: "center",
            borderLeftWidth: 1,
            borderRightWidth: 1,
            borderColor: colors.border,
            fontVariant: ["tabular-nums"],
          },
        ]}
      />
      {button("add", 1, value >= max)}
    </View>
  );
}

export function SessionOperations({ session }: { session: TableSession }) {
  const { state, busy, changeSession } = useApp();
  const [source, setSource] = useState("");
  const [target, setTarget] = useState("");
  const [guests, setGuests] = useState(1);
  const [picked, setPicked] = useState<Record<string, number>>({});
  const [confirm, setConfirm] = useState<"merge" | "split" | "move">();
  const [error, setError] = useState("");
  const [mode, setMode] = useState<"merge" | "split" | "move">();
  const [splitBlock, setSplitBlock] = useState("");
  // Representative of the merged group: empty lets the server pick (the table with dishes, else
  // the first table).
  const [representative, setRepresentative] = useState("");
  const reset = () => {
    setMode(undefined);
    setSplitBlock("");
    setPicked({});
    setSource("");
    setTarget("");
    setGuests(1);
    setRepresentative("");
  };
  const allowed = (s: TableSession) => canChangeSession(state, s);
  if (!allowed(session)) return null;
  const count = guests;
  const maxGuests = (session.guests ?? 1) - 1;
  const pickedList = Object.entries(picked).map(([itemId, quantity]) => ({ itemId, quantity }));
  // A merged bill's dishes belong to the bill, so any of them can move with the split.
  const splitRows = groupItems(state, session)
    .filter((i) => !["DRAFT", "CANCELLED", "VOIDED", "REJECTED"].includes(i.status))
    .map((item) => ({
      item,
      sequence: state.orders.find((o) => o.id === item.orderId)?.sequence,
    }));
  const nameCount = (name: string) => splitRows.filter((row) => row.item.name === name).length;
  const pickedPortions = pickedList.reduce((n, p) => n + p.quantity, 0);
  const available = state.tables.filter(
    (t) =>
      t.status === "AVAILABLE" &&
      state.areas.find((a) => a.id === t.areaId)?.active !== false &&
      !state.tableSessions.some((s) => s.tableId === t.id && !s.closedAt),
  );
  const splitBlockReason =
    session.guests == null
      ? "Chưa có số khách nên không tách được."
      : session.guests < 2
        ? "Bàn này chỉ có 1 khách nên không tách được."
        : "";
  const shared = sharedBillSessions(state, session);
  const pending = pendingChange(state, session);
  const rejected = pending ? undefined : lastRejectedChange(state, session);
  const targetCode = available.find((t) => t.id === target)?.code ?? "";
  async function withdraw(requestId: string) {
    try {
      await changeSession({ type: "withdraw-change", sessionId: session.id, requestId });
      setError("");
    } catch (e) {
      setError((e as Error).message);
    }
  }
  const mergeable = state.tableSessions.filter(
    (s) => s.id !== session.id && allowed(s) && !shared.some((m) => m.session.id === s.id),
  );
  const codeOf = (s: TableSession) =>
    state.tables.find((t) => t.id === s.tableId)?.code ?? s.tableId;
  const current = representativeSession(state, session);
  const sourceSession = state.tableSessions.find((s) => s.id === source);
  // Tables the merged group will have: this group and the group of the table being merged in.
  const mergedTables = [
    ...groupSessions(state, session),
    ...(sourceSession ? groupSessions(state, sourceSession) : []),
  ].sort((a, b) => codeOf(a).localeCompare(codeOf(b), "vi", { numeric: true }));
  async function changeRepresentative(tableId: string) {
    if (!tableId || tableId === current.tableId) return;
    try {
      await changeSession({ type: "representative", sessionId: session.id, tableId });
      setError("");
    } catch (e) {
      setError((e as Error).message);
    }
  }
  return (
    <Section title="Ghép, tách và đổi bàn">
      {!!shared.length && (
        <Select
          label="Bàn đại diện của nhóm"
          value={current.tableId}
          onChange={changeRepresentative}
          options={groupSessions(state, session).map((s) => ({
            value: s.tableId,
            label: codeOf(s),
          }))}
        />
      )}
      {!!pending && (
        <View
          style={{
            gap: 8,
            padding: 10,
            borderRadius: radius.control,
            backgroundColor: colors.warningSoft,
          }}
        >
          <Text style={[ui.label, { color: colors.warning, fontFamily: fonts.medium }]}>
            {pending.text}
          </Text>
          {pending.canWithdraw && (
            <Button
              title="Rút yêu cầu"
              variant="secondary"
              disabled={busy}
              onPress={() => withdraw(pending.request.id)}
            />
          )}
        </View>
      )}
      {!!rejected && (
        <Message>
          Yêu cầu {rejected.kind} gần nhất bị từ chối
          {rejected.reason ? `: ${rejected.reason}` : "."}
        </Message>
      )}
      {!!error && <Message>{error}</Message>}
      {!mode && !pending && (
        <>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            <View style={{ flexGrow: 1, flexBasis: 132 }}>
              <Button
                title="Ghép hóa đơn"
                variant="secondary"
                onPress={() => {
                  setSplitBlock("");
                  setMode("merge");
                }}
              />
            </View>
            <View style={{ flexGrow: 1, flexBasis: 132 }}>
              <Button
                title="Tách bàn"
                variant="secondary"
                onPress={() => {
                  if (splitBlockReason && !splitBlock) return setSplitBlock(splitBlockReason);
                  setSplitBlock("");
                  if (!splitBlockReason) {
                    setGuests(1);
                    setMode("split");
                  }
                }}
              />
            </View>
            <View style={{ flexGrow: 1, flexBasis: 132 }}>
              <Button
                title="Đổi bàn"
                variant="secondary"
                onPress={() => {
                  setSplitBlock("");
                  setMode("move");
                }}
              />
            </View>
          </View>
          {!!splitBlock && <Text style={[ui.caption, { color: colors.danger }]}>{splitBlock}</Text>}
        </>
      )}
      {!!mode && mode !== "move" && (
        <Text style={ui.muted}>
          Không ghép/tách khi có cọc, giảm giá, thanh toán hoặc QR đang chờ. Máy chủ kiểm tra lại
          trước khi lưu.
        </Text>
      )}
      {mode === "merge" && (
        <>
          <Select
            label="Bàn ghép vào hóa đơn này"
            value={source}
            onChange={setSource}
            options={[
              {
                value: "",
                label: mergeable.length ? "Chọn bàn đang phục vụ" : "Không có bàn nào để ghép",
              },
              ...mergeable.map((s) => ({
                value: s.id,
                label: state.tables.find((t) => t.id === s.tableId)?.code ?? s.tableId,
              })),
            ]}
          />
          {!!source && (
            <Select
              label="Bàn đại diện sau khi ghép"
              value={representative}
              onChange={setRepresentative}
              options={[
                { value: "", label: "Tự chọn: bàn đã gọi món, nếu không thì bàn đầu" },
                ...mergedTables.map((s) => ({ value: s.tableId, label: codeOf(s) })),
              ]}
            />
          )}
          <View style={{ flexDirection: "row", gap: 8 }}>
            <View style={{ flex: 1 }}>
              <Button title="Hủy" variant="secondary" onPress={reset} />
            </View>
            <View style={{ flex: 1 }}>
              <Button
                title="Gửi yêu cầu ghép"
                disabled={busy || !source || !mergeable.length}
                onPress={() => setConfirm("merge")}
              />
            </View>
          </View>
        </>
      )}
      {mode === "split" && (
        <>
          <Select
            label="Bàn trống nhận khách"
            value={target}
            onChange={setTarget}
            options={[
              { value: "", label: "Chọn bàn trống" },
              ...available.map((t) => ({ value: t.id, label: `${t.code} · ${t.capacity} chỗ` })),
            ]}
          />
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 12,
              padding: 12,
              borderRadius: radius.control,
              borderCurve: "continuous",
              borderWidth: 1,
              borderColor: colors.border,
              backgroundColor: colors.white,
            }}
          >
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={[ui.label, { fontFamily: fonts.medium }]}>Khách sang bàn mới</Text>
              <Text style={ui.caption}>
                Từ 1 đến {maxGuests} · bàn này còn {session.guests}
              </Text>
            </View>
            <Stepper
              label="số khách chuyển"
              value={guests}
              min={1}
              max={maxGuests}
              onChange={setGuests}
            />
          </View>
          {!!target && !splitRows.length && (
            <Text style={ui.muted}>Bàn chưa gọi món, bàn mới sẽ có hóa đơn riêng trống.</Text>
          )}
          {!!target && !!splitRows.length && (
            <Text style={[ui.label, { fontFamily: fonts.medium }]}>Món chuyển sang (không bắt buộc)</Text>
          )}
          {!!target && !!splitRows.length && (
            <View
              style={{
                borderRadius: radius.control,
                borderCurve: "continuous",
                borderWidth: 1,
                borderColor: colors.border,
                backgroundColor: colors.white,
                overflow: "hidden",
              }}
            >
              {splitRows.map(({ item: i, sequence }, index) => {
                const checked = i.id in picked;
                const splittable = i.quantity >= 2;
                return (
                  <Pressable
                    key={i.id}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked }}
                    onPress={() =>
                      setPicked((p) => {
                        const next = { ...p };
                        if (i.id in next) delete next[i.id];
                        else next[i.id] = i.quantity;
                        return next;
                      })
                    }
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 10,
                      paddingVertical: 10,
                      paddingHorizontal: 12,
                      borderTopWidth: index ? 1 : 0,
                      borderTopColor: colors.border,
                      backgroundColor: checked ? colors.primarySoft : colors.white,
                    }}
                  >
                    <View
                      style={{
                        width: 22,
                        height: 22,
                        alignItems: "center",
                        justifyContent: "center",
                        borderRadius: 6,
                        borderWidth: 1,
                        borderColor: checked ? colors.primary : colors.border,
                        backgroundColor: checked ? colors.primary : colors.white,
                      }}
                    >
                      {checked && <AppIcon name="checkmark" size={15} color={colors.white} />}
                    </View>
                    <Text style={[ui.text, { flex: 1 }]}>
                      {i.name}{" "}
                      <Text style={ui.muted}>
                        ×{i.quantity}
                        {sequence != null && nameCount(i.name) > 1 ? ` · lần gọi ${sequence}` : ""}
                      </Text>
                    </Text>
                    {checked && splittable && (
                      <Stepper
                        label={`số phần ${i.name}`}
                        value={picked[i.id]}
                        min={1}
                        max={i.quantity}
                        onChange={(q) => setPicked((p) => ({ ...p, [i.id]: q }))}
                      />
                    )}
                  </Pressable>
                );
              })}
            </View>
          )}
          {!!target && !!pickedList.length && (
            <Text style={[ui.caption, { color: colors.primaryDark }]}>
              Đã chọn {pickedList.length} món · {pickedPortions} phần
            </Text>
          )}
          <View style={{ flexDirection: "row", gap: 8 }}>
            <View style={{ flex: 1 }}>
              <Button title="Hủy" variant="secondary" onPress={reset} />
            </View>
            <View style={{ flex: 1 }}>
              <Button
                title="Gửi yêu cầu tách"
                disabled={
                  busy || !target || session.guests == null || count < 1 || count >= session.guests
                }
                onPress={() => setConfirm("split")}
              />
            </View>
          </View>
        </>
      )}
      {mode === "move" && (
        <>
          <Text style={ui.muted}>
            Chuyển cả bàn sang một bàn trống, không cần duyệt. Máy chủ kiểm tra lại trước khi lưu.
          </Text>
          <Select
            label="Bàn trống nhận cả bàn"
            value={target}
            onChange={setTarget}
            options={[
              { value: "", label: available.length ? "Chọn bàn trống" : "Không có bàn trống" },
              ...available.map((t) => ({ value: t.id, label: `${t.code} · ${t.capacity} chỗ` })),
            ]}
          />
          <View style={{ flexDirection: "row", gap: 8 }}>
            <View style={{ flex: 1 }}>
              <Button title="Hủy" variant="secondary" onPress={reset} />
            </View>
            <View style={{ flex: 1 }}>
              <Button
                title="Xác nhận đổi bàn"
                disabled={busy || !target}
                onPress={() => setConfirm("move")}
              />
            </View>
          </View>
        </>
      )}
      {confirm && (
        <ConfirmDialog
          title={
            confirm === "merge"
              ? "Gửi yêu cầu ghép"
              : confirm === "split"
                ? "Gửi yêu cầu tách"
                : "Đổi bàn"
          }
          message={
            confirm === "merge"
              ? "Yêu cầu sẽ chờ duyệt trước khi các bàn dùng chung hóa đơn."
              : confirm === "split"
                ? `Gửi yêu cầu chuyển ${count} khách${pickedList.length ? " và các món đã chọn" : ""} sang bàn mới. Chỉ có hiệu lực sau khi được duyệt.`
                : `Chuyển cả bàn sang ${targetCode}?`
          }
          onCancel={() => setConfirm(undefined)}
          onConfirm={async () => {
            try {
              await changeSession(
                confirm === "merge"
                  ? {
                      type: "merge-requests",
                      sessionId: session.id,
                      otherSessionId: source,
                      ...(representative && { representativeTableId: representative }),
                    }
                  : confirm === "split"
                    ? {
                        type: "split-requests",
                        sessionId: session.id,
                        targetTableId: target,
                        items: pickedList,
                        guestCount: count,
                      }
                    : { type: "move", sessionId: session.id, targetTableId: target },
              );
              reset();
              setError("");
            } catch (e) {
              setError((e as Error).message);
            }
            setConfirm(undefined);
          }}
        />
      )}
    </Section>
  );
}
