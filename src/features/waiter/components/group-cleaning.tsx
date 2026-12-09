import { router } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Screen } from "@/components/layout/screen";
import { AppIcon, Button, Message, ui } from "@/components/ui";
import { Text } from "@/components/ui/text";
import { useApp } from "@/store/app-store";
import { colors, radius, spacing } from "@/theme";
import { canHandle, canOfferHelp, groupLabel, isAssisting } from "../selectors";
import type { TableSession } from "../types";
import { SessionHeading, useWaiterAction } from "./service-ui";

/** Paid tables of one bill: tick the clean ones and confirm them together. */
export function GroupCleaning({ members }: { members: TableSession[] }) {
  const { state, assist, busy } = useApp();
  const { act, error } = useWaiterAction();
  const [unticked, setUnticked] = useState<string[]>([]);
  const codeOf = (s: TableSession) =>
    state.tables.find((t) => t.id === s.tableId)?.code ?? s.tableId;
  const ownerName = (s: TableSession) => state.employees.find((e) => e.id === s.waiterId)?.name;
  const chosen = members.filter((s) => canHandle(state, s) && !unticked.includes(s.id));
  const helpable = members.filter((s) => canOfferHelp(state, s));
  const helping = [
    ...new Set(
      members
        .filter((s) => isAssisting(state, s))
        .map(ownerName)
        .filter(Boolean),
    ),
  ];
  const leave = () => (router.canGoBack() ? router.back() : router.replace("/waiter/tables"));
  const footer = (
    <View style={styles.footer}>
      <Button
        title={`Đã dọn ${chosen.length} bàn`}
        icon="checkmark-done-outline"
        disabled={!chosen.length || busy}
        onPress={() =>
          act({ type: "clean-tables", sessionIds: chosen.map((s) => s.id), confirmed: true }, leave)
        }
      />
    </View>
  );

  return (
    <Screen contentContainerStyle={styles.content} footer={footer}>
      <SessionHeading session={members[0]} detail group />
      {!!error && <Message>{error}</Message>}
      {!!helping.length && <Message kind="info">Đang làm hộ {helping.join(", ")}</Message>}
      {!!helpable.length && (
        <Button
          title={`Hỗ trợ bàn ${groupLabel(helpable.map(codeOf))}`}
          icon="hand-left-outline"
          variant="secondary"
          onPress={() => assist(helpable.map((s) => s.id))}
        />
      )}
      {members.map((s) => {
        const mine = canHandle(state, s);
        const checked = chosen.includes(s);
        const owner = ownerName(s);
        return (
          <Pressable
            key={s.id}
            accessibilityRole="checkbox"
            accessibilityLabel={`Bàn ${codeOf(s)}`}
            accessibilityState={{ checked, disabled: !mine }}
            disabled={!mine}
            onPress={() =>
              setUnticked((ids) =>
                ids.includes(s.id) ? ids.filter((id) => id !== s.id) : [...ids, s.id],
              )
            }
            style={[styles.row, !mine && styles.locked]}
          >
            <AppIcon
              name={checked ? "checkbox" : "square-outline"}
              size={24}
              color={checked ? colors.primary : colors.muted}
            />
            <View style={styles.rowText}>
              <Text style={ui.heading}>Bàn {codeOf(s)}</Text>
              {!mine && !!owner && <Text style={ui.caption}>Phụ trách: {owner}</Text>}
            </View>
          </Pressable>
        );
      })}
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { maxWidth: 720, paddingTop: spacing.compact, gap: spacing.compact },
  footer: { width: "100%", maxWidth: 720, alignSelf: "center" },
  row: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 52,
    gap: spacing.sm,
    padding: spacing.compact,
    borderRadius: radius.control,
    borderCurve: "continuous",
    backgroundColor: colors.white,
  },
  rowText: { flex: 1, minWidth: 0 },
  locked: { opacity: 0.6 },
});
