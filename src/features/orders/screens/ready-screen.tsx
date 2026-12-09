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
  groupKey,
  groupLabel,
  type DeliveryTable,
} from "@/features/waiter/selectors";
import { openTable, useWaiterAction } from "@/features/waiter/components/service-ui";
import { durationLabel, timeLabel } from "@/utils/dates";
import { ITEM_LABELS } from "@/features/orders/labels";

type Tab = "mine" | "all" | "history";

const TABS: { id: Tab; label: string }[] = [
  { id: "mine", label: "Bàn của tôi" },
  { id: "all", label: "Tất cả" },
  { id: "history", label: "Lịch sử" },
];

type Act = ReturnType<typeof useWaiterAction>["act"];
type ServeTarget = { sessionId: string; itemId: string };
type ReadyRow = {
  key: string;
  menuItemId: string;
  name: string;
  quantity: number;
  notes: string[];
  targets: ServeTarget[];
  readyAt?: string;
};
type Section = { table: DeliveryTable; rows: ReadyRow[] };
type Block = {
  key: string;
  title: string;
  session: DeliveryTable["session"];
  sections: Section[];
  count: number;
  mineCount: number;
  oldest?: string;
};

const LATE_MINUTES = 10;
const COLLAPSE_OVER = 5;
const COLLAPSE_TO = 3;

const waitMinutes = (readyAt: string | undefined, now: Date) =>
  readyAt ? Math.max(0, Math.floor((now.getTime() - new Date(readyAt).getTime()) / 60_000)) : 0;

function toRows(table: DeliveryTable): ReadyRow[] {
  const byMenu = new Map<string, ReadyRow>();
  for (const item of table.ready) {
    const row = byMenu.get(item.menuItemId);
    const target = { sessionId: table.session.id, itemId: item.id };
    if (row) {
      row.quantity += item.quantity;
      row.targets.push(target);
      if (item.note && !row.notes.includes(item.note)) row.notes.push(item.note);
    } else {
      byMenu.set(item.menuItemId, {
        key: `${table.session.id}:${item.menuItemId}`,
        menuItemId: item.menuItemId,
        name: item.name,
        quantity: item.quantity,
        notes: item.note ? [item.note] : [],
        targets: [target],
        readyAt: item.readyAt,
      });
    }
  }
  return [...byMenu.values()];
}

const portions = (rows: ReadyRow[]) => rows.reduce((n, row) => n + row.quantity, 0);

function buildBlocks(tables: DeliveryTable[]): Block[] {
  const groups = new Map<string, DeliveryTable[]>();
  for (const table of tables) {
    const key = groupKey(table.session);
    groups.set(key, [...(groups.get(key) ?? []), table]);
  }
  const oldestOf = (rows: ReadyRow[]) => rows[0]?.readyAt ?? "";
  return [...groups.entries()]
    .map(([key, group]): Block => {
      const sections = group
        .map((table) => ({ table, rows: toRows(table) }))
        .filter(({ table, rows }) => rows.length || table.cooking.length)
        .sort(
          (a, b) =>
            Number(!!b.rows.length) - Number(!!a.rows.length) ||
            oldestOf(a.rows).localeCompare(oldestOf(b.rows)) ||
            a.table.code.localeCompare(b.table.code, "vi", { numeric: true }),
        );
      const codes = group
        .map((table) => table.code)
        .sort((a, b) => a.localeCompare(b, "vi", { numeric: true }));
      return {
        key,
        title: groupLabel(codes),
        session: group[0].session,
        sections,
        count: sections.reduce((n, s) => n + portions(s.rows), 0),
        mineCount: sections.reduce((n, s) => n + (s.table.mine ? portions(s.rows) : 0), 0),
        oldest: sections.flatMap((s) => s.rows).find((row) => row.readyAt)?.readyAt,
      };
    })
    .filter(({ sections }) => sections.length)
    .sort(
      (a, b) =>
        Number(!!b.count) - Number(!!a.count) ||
        (a.oldest ?? "").localeCompare(b.oldest ?? "") ||
        a.title.localeCompare(b.title, "vi", { numeric: true }),
    );
}

function serveAll(act: Act, targets: ServeTarget[]) {
  if (targets.length) act({ type: "serve-items", itemIds: targets.map((t) => t.itemId) });
}

function ReadyBlock({ block, now, act }: { block: Block; now: Date; act: Act }) {
  const [expanded, setExpanded] = useState(false);
  const { title, session, sections, count, mineCount, oldest } = block;
  const flat = sections.flatMap((s) => s.rows);
  const collapsed = !expanded && flat.length > COLLAPSE_OVER;
  const shown = new Set((collapsed ? flat.slice(0, COLLAPSE_TO) : flat).map((row) => row.key));
  const foreign = sections.every((s) => !s.table.mine);
  const owner = sections[0].table.owner;
  const mineTargets = sections
    .filter((s) => s.table.mine)
    .flatMap((s) => s.rows.flatMap((row) => row.targets));
  const edge = count ? colors.success : colors.border;
  return (
    <View
      style={{
        gap: spacing.sm,
        padding: spacing.sm,
        backgroundColor: count ? colors.successSoft : colors.white,
        borderRadius: radius.control,
        borderCurve: "continuous",
        borderWidth: count ? 2 : 1,
        borderColor: edge,
      }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Xem bàn ${title}`}
        onPress={() => openTable(session)}
        style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm, minHeight: 44 }}
      >
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={ui.heading}>Bàn {title}</Text>
          {foreign && (
            <Text style={[ui.caption, { color: colors.info, fontFamily: fonts.medium }]}>
              Của {owner ?? "người khác"}
            </Text>
          )}
          {!!count && (
            <Text style={[ui.caption, { color: colors.success, fontFamily: fonts.medium }]}>
              {count} phần chờ mang · lâu nhất {durationLabel(waitMinutes(oldest, now))}
            </Text>
          )}
        </View>
        <AppIcon name="chevron-forward" size={17} color={colors.muted} />
      </Pressable>
      {!!mineCount && (
        <Button
          title={`Mang hết ${mineCount} phần`}
          accessibilityLabel={`Mang hết ${mineCount} phần cho bàn ${title}`}
          size="sm"
          onPress={() => serveAll(act, mineTargets)}
        />
      )}
      {sections.map(({ table, rows }) => {
        const visibleRows = rows.filter((row) => shown.has(row.key));
        if (!visibleRows.length && !table.cooking.length) return null;
        return (
          <View key={table.session.id} style={{ gap: spacing.sm }}>
            {sections.length > 1 && (
              <Text style={[ui.caption, { fontFamily: fonts.bold, color: colors.muted }]}>
                {table.code}
              </Text>
            )}
            {visibleRows.map((row) => {
              const minutes = waitMinutes(row.readyAt, now);
              const label = table.mine ? "Mang món" : "Mang hộ";
              return (
                <View
                  key={row.key}
                  style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm }}
                >
                  <FoodThumbnail itemId={row.menuItemId} name={row.name} size={36} />
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={[ui.label, { fontFamily: fonts.medium }]}>
                      {row.quantity} × {row.name}
                    </Text>
                    {!!row.notes.length && <Text style={ui.caption}>{row.notes.join(", ")}</Text>}
                    {!!row.readyAt && (
                      <Text
                        style={[
                          ui.caption,
                          minutes >= LATE_MINUTES && {
                            color: colors.danger,
                            fontFamily: fonts.medium,
                          },
                        ]}
                      >
                        {durationLabel(minutes)}
                      </Text>
                    )}
                  </View>
                  <Button
                    title={label}
                    accessibilityLabel={`${label} ${row.quantity} phần ${row.name} cho bàn ${table.code}`}
                    size="sm"
                    variant="secondary"
                    onPress={() => serveAll(act, row.targets)}
                  />
                </View>
              );
            })}
            {table.cooking.map((item) => (
              <View
                key={item.id}
                style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm }}
              >
                <View style={{ flex: 1 }}>
                  <Text style={[ui.label, { color: colors.muted }]}>
                    {item.quantity} × {item.name}
                  </Text>
                </View>
                <Text style={[ui.caption, { color: colors.muted }]}>
                  {ITEM_LABELS[item.status]}
                </Text>
              </View>
            ))}
          </View>
        );
      })}
      {flat.length > COLLAPSE_OVER && (
        <Button
          title={collapsed ? `Xem thêm ${flat.length - COLLAPSE_TO} món` : "Thu gọn"}
          size="sm"
          variant="secondary"
          onPress={() => setExpanded(!expanded)}
        />
      )}
    </View>
  );
}
export default function ReadyScreen() {
  const { state, now } = useApp();
  const { act, error } = useWaiterAction();
  const [tab, setTab] = useState<Tab>("mine");
  const all = buildBlocks(deliveryTables(state, "all"));
  const mine = all.filter(({ sections }) => sections.some((s) => s.table.mine));
  const history = deliveryHistory(state, now);
  const counts: Record<Tab, number> = {
    mine: mine.reduce((n, b) => n + b.mineCount, 0),
    all: all.reduce((n, b) => n + b.count, 0),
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
              accessibilityLabel={`${label}, ${counts[id]} ${id === "history" ? "món" : "phần"}`}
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
      title={tab === "history" ? "Hôm nay chưa mang món nào" : "Không có bàn đang phục vụ"}
      description={
        tab === "history"
          ? 'Món bạn bấm "Mang món" hoặc "Mang hộ" sẽ được ghi lại tại đây.'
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
                  Mang hộ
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
        keyExtractor={({ key }) => key}
        contentContainerStyle={[ui.content, { gap: spacing.sm }]}
        contentInsetAdjustmentBehavior="automatic"
        ListHeaderComponent={header}
        ListEmptyComponent={empty}
        renderItem={({ item }) => <ReadyBlock block={item} now={now} act={act} />}
      />
    </Screen>
  );
}
