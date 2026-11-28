import { useState } from "react";
import { Text, View } from "react-native";
import {
  Button,
  ConfirmDialog,
  Field,
  FilterChip,
  Message,
  Section,
  Select,
  ui,
} from "@/components/ui";
import { useApp } from "@/store/app-store";
import { colors, radius } from "@/theme";
import { canChangeSession, sessionItems, sharedBillSessions } from "../selectors";
import type { TableSession } from "../types";

export function SessionOperations({ session }: { session: TableSession }) {
  const { state, busy, changeSession } = useApp();
  const [source, setSource] = useState("");
  const [target, setTarget] = useState("");
  const [guests, setGuests] = useState("");
  const [items, setItems] = useState<string[]>([]);
  const [confirm, setConfirm] = useState<"merge" | "split">();
  const [error, setError] = useState("");
  const [mode, setMode] = useState<"merge" | "split">();
  const reset = () => {
    setMode(undefined);
    setItems([]);
    setSource("");
    setTarget("");
    setGuests("");
  };
  const allowed = (s: TableSession) => canChangeSession(state, s);
  if (!allowed(session)) return null;
  const count = Number(guests);
  const available = state.tables.filter(
    (t) =>
      t.status === "AVAILABLE" &&
      state.areas.find((a) => a.id === t.areaId)?.active !== false &&
      !state.tableSessions.some((s) => s.tableId === t.id && !s.closedAt),
  );
  const shared = sharedBillSessions(state, session);
  const mergeable = state.tableSessions.filter(
    (s) => s.id !== session.id && allowed(s) && !shared.some((m) => m.session.id === s.id),
  );
  return (
    <Section title="Ghép / tách bàn">
      {!!shared.length && (
        <View
          style={{
            padding: 10,
            borderRadius: radius.control,
            backgroundColor: colors.primarySoft,
          }}
        >
          <Text style={[ui.label, { color: colors.primaryDark, fontWeight: "600" }]}>
            Đang dùng chung hóa đơn với: {shared.map((m) => m.code).join(", ")}
          </Text>
        </View>
      )}
      {!!error && <Message>{error}</Message>}
      {!mode && (
        <View style={{ flexDirection: "row", gap: 8 }}>
          <View style={{ flex: 1 }}>
            <Button title="Ghép hóa đơn" variant="secondary" onPress={() => setMode("merge")} />
          </View>
          <View style={{ flex: 1 }}>
            <Button title="Tách bàn" variant="secondary" onPress={() => setMode("split")} />
          </View>
        </View>
      )}
      {!!mode && (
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
          <View style={{ flexDirection: "row", gap: 8 }}>
            <View style={{ flex: 1 }}>
              <Button title="Hủy" variant="secondary" onPress={reset} />
            </View>
            <View style={{ flex: 1 }}>
              <Button
                title="Xác nhận ghép"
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
          <Field
            label={`Số khách chuyển (nhỏ hơn ${session.guests ?? "số khách hiện tại"}) *`}
            value={guests}
            onChangeText={setGuests}
            keyboardType="number-pad"
          />
          {!!target &&
            sessionItems(state, session.id)
              .filter((i) => !["DRAFT", "CANCELLED", "VOIDED", "REJECTED"].includes(i.status))
              .map((i) => (
                <FilterChip
                  key={i.id}
                  title={`${i.quantity} × ${i.name}`}
                  selected={items.includes(i.id)}
                  onPress={() =>
                    setItems(
                      items.includes(i.id) ? items.filter((id) => id !== i.id) : [...items, i.id],
                    )
                  }
                />
              ))}
          <View style={{ flexDirection: "row", gap: 8 }}>
            <View style={{ flex: 1 }}>
              <Button title="Hủy" variant="secondary" onPress={reset} />
            </View>
            <View style={{ flex: 1 }}>
              <Button
                title="Xác nhận tách"
                disabled={
                  busy ||
                  !target ||
                  !items.length ||
                  !Number.isInteger(count) ||
                  count < 1 ||
                  session.guests == null ||
                  count >= session.guests
                }
                onPress={() => setConfirm("split")}
              />
            </View>
          </View>
        </>
      )}
      {confirm && (
        <ConfirmDialog
          title={confirm === "merge" ? "Ghép hóa đơn" : "Tách bàn"}
          message={
            confirm === "merge"
              ? "Các bàn giữ phiên riêng và dùng chung hóa đơn."
              : `Chuyển ${count} khách và các món đã chọn sang bàn mới, hóa đơn riêng.`
          }
          onCancel={() => setConfirm(undefined)}
          onConfirm={async () => {
            try {
              await changeSession(
                confirm === "merge"
                  ? { type: "merge", sessionId: session.id, sourceSessionId: source }
                  : {
                      type: "split",
                      sessionId: session.id,
                      targetTableId: target,
                      itemIds: items,
                      guestCount: count,
                    },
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
