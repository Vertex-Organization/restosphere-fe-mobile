import { useState } from "react";
import { router, useLocalSearchParams } from "expo-router";
import { ScrollView, View } from "react-native";
import { Screen } from "@/components/layout/screen";
import { Button, EmptyState, FilterChip, SearchInput } from "@/components/ui";
import { useApp } from "@/store/app-store";
import { TableGridList } from "@/features/tables/components/table-grid";
import { spacing } from "@/theme";
import { normalizeSearch } from "@/utils/search";
import {
  TABLE_FILTERS,
  type TableFilter,
  matchesTableFilter,
  mergedBefore,
  needsCleaning,
  sessionSearchText,
  visibleSessions,
} from "../selectors";
import { SessionCard } from "../components/service-ui";

const filterLabels = { all: "Tất cả", mine: "Của tôi" } as const;

export default function WaiterTablesScreen() {
  const { state } = useApp();
  const { filter: requestedFilter, status: requestedStatus } = useLocalSearchParams<{
    filter?: string;
    status?: string;
  }>();
  const keys = Object.keys(filterLabels) as (keyof typeof filterLabels)[];
  const filter = keys.find((key) => key === requestedFilter) ?? "mine";
  const statuses = Object.keys(TABLE_FILTERS) as TableFilter[];
  const status = statuses.find((key) => key === requestedStatus) ?? "all";
  const [query, setQuery] = useState("");
  const all = visibleSessions(state)
    .filter((session) => !session.closedAt || needsCleaning(state, session))
    .map((session) => ({
      session,
      matches: { all: true, mine: session.waiterId === state.session?.id },
    }));
  const scopeLabel = (value: keyof typeof filterLabels) =>
    `${filterLabels[value]} · ${all.filter(({ matches }) => matches[value]).length}`;
  const otherFilter = filter === "mine" ? "all" : "mine";
  const search = normalizeSearch(query);
  // One card per table group, so the status counts match the cards on screen.
  const owned = all
    .filter(({ matches }) => matches[filter])
    .map(({ session }) => session)
    .filter((session, index, rows) => !mergedBefore(state, session, rows.slice(0, index)));
  const statusCounts = Object.fromEntries(
    statuses.map((key) => [
      key,
      owned.filter((session) => matchesTableFilter(state, session, key)).length,
    ]),
  ) as Record<TableFilter, number>;
  const data = owned.filter(
    (session) =>
      matchesTableFilter(state, session, status) &&
      normalizeSearch(sessionSearchText(state, session)).includes(search),
  );
  return (
    <Screen tabbed scroll={false}>
      <TableGridList
        data={data}
        contentContainerStyle={{ paddingTop: 6 }}
        keyExtractor={(session) => session.id}
        ListHeaderComponent={
          <View style={{ gap: spacing.sm }}>
            <Button title="Mở bàn" onPress={() => router.push("/waiter/open-table")} />
            <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm }}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <SearchInput compact value={query} onChangeText={setQuery} placeholder="Tìm bàn…" />
              </View>
              <View style={{ width: "46%", maxWidth: 200 }}>
                {/* One tap switches between my tables and all tables; the count stays visible. */}
                <Button
                  title={scopeLabel(filter)}
                  accessibilityLabel={`Đang xem ${scopeLabel(filter)}. Chạm để xem ${scopeLabel(otherFilter)}`}
                  icon="swap-horizontal"
                  size="sm"
                  variant="secondary"
                  singleLine
                  onPress={() => router.setParams({ filter: otherFilter })}
                />
              </View>
            </View>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: spacing.sm }}
              accessibilityLabel="Lọc theo trạng thái bàn"
            >
              {statuses.map((key) => (
                <FilterChip
                  key={key}
                  title={`${TABLE_FILTERS[key]} · ${statusCounts[key]}`}
                  selected={status === key}
                  onPress={() => router.setParams({ status: key })}
                />
              ))}
            </ScrollView>
          </View>
        }
        renderCard={(session) => <SessionCard session={session} showOwner={filter === "all"} />}
        ListEmptyComponent={
          <EmptyState
            title="Không có bàn phù hợp"
            description="Thay đổi bộ lọc hoặc từ khóa tìm kiếm."
          />
        }
      />
    </Screen>
  );
}
