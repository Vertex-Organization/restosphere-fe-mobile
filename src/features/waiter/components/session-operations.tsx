import { useState } from "react";
import { Text } from "react-native";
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
import { canChangeSession, pendingTableChange, sessionItems } from "../selectors";
import type { TableSession } from "../types";

export function SessionOperations({ session }: { session: TableSession }) {
  const { state, busy, changeSession } = useApp();
  const [source, setSource] = useState("");
  const [target, setTarget] = useState("");
  const [guests, setGuests] = useState("");
  const [items, setItems] = useState<string[]>([]);
  const [confirm, setConfirm] = useState<"merge" | "split">();
  const [error, setError] = useState("");
  const allowed = (s: TableSession) => canChangeSession(state, s) && !pendingTableChange(state, s);
  const pending = pendingTableChange(state, session);
  const lastDecided = state.requests.find(
    (r) =>
      (r.type === "MERGE_TABLE" || r.type === "SPLIT_TABLE") &&
      r.sessionId === session.id &&
      r.status === "REJECTED",
  );
  if (pending)
    return (
      <Section title="Ghép / tách bàn">
        <Message>
          {`Đang chờ Thu ngân hoặc Quản lý duyệt: ${pending.reason}. Vẫn gọi thêm món được, chưa yêu cầu thanh toán được.`}
        </Message>
      </Section>
    );
  if (!allowed(session)) return null;
  const count = Number(guests);
  const available = state.tables.filter(
    (t) =>
      t.status === "AVAILABLE" &&
      state.areas.find((a) => a.id === t.areaId)?.active !== false &&
      !state.tableSessions.some((s) => s.tableId === t.id && !s.closedAt),
  );
  return (
    <Section title="Ghép / tách bàn">
      <Text style={ui.muted}>
        Gửi yêu cầu để Thu ngân hoặc Quản lý duyệt. Không ghép/tách khi đã giảm giá, đã thu tiền
        hoặc có QR đang chờ. Ghép: cọc theo hóa đơn gộp; tách: cọc ở lại hóa đơn gốc.
      </Text>
      {!!lastDecided?.decisionNote && (
        <Message>{`Yêu cầu trước bị từ chối: ${lastDecided.decisionNote}`}</Message>
      )}
      {!!error && <Message>{error}</Message>}
      <Select
        label="Bàn ghép vào hóa đơn này"
        value={source}
        onChange={setSource}
        options={[
          { value: "", label: "Chọn bàn đang phục vụ" },
          ...state.tableSessions
            .filter((s) => s.id !== session.id && allowed(s))
            .map((s) => ({
              value: s.id,
              label: state.tables.find((t) => t.id === s.tableId)?.code ?? s.tableId,
            })),
        ]}
      />
      <Button
        title="Gửi yêu cầu ghép"
        disabled={busy || !source}
        onPress={() => setConfirm("merge")}
      />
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
      {sessionItems(state, session.id)
        .filter((i) => !["DRAFT", "CANCELLED", "VOIDED", "REJECTED"].includes(i.status))
        .map((i) => (
          <FilterChip
            key={i.id}
            title={`${i.quantity} × ${i.name}`}
            selected={items.includes(i.id)}
            onPress={() =>
              setItems(items.includes(i.id) ? items.filter((id) => id !== i.id) : [...items, i.id])
            }
          />
        ))}
      <Button
        title="Gửi yêu cầu tách"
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
      {confirm && (
        <ConfirmDialog
          title={confirm === "merge" ? "Yêu cầu ghép bàn" : "Yêu cầu tách bàn"}
          message={
            confirm === "merge"
              ? "Sau khi được duyệt, các bàn dùng chung hóa đơn."
              : `Sau khi được duyệt, ${count} khách và các món đã chọn chuyển sang bàn mới, hóa đơn riêng.`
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
              setItems([]);
              setSource("");
              setTarget("");
              setGuests("");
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
