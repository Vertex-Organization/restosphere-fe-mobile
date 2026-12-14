import type { ReactNode } from "react";
import { FlatList, View, useWindowDimensions, type FlatListProps } from "react-native";
import { ui } from "@/components/ui";
import { useWideLayout } from "@/hooks/use-wide-layout";
import { layout } from "@/theme";

const gap = 10;

type Cards<T> = {
  data: readonly T[];
  keyExtractor(item: T): string;
  renderCard(item: T): ReactNode;
};

export function useTableColumns() {
  const { width } = useWindowDimensions();
  const wide = useWideLayout();
  return wide ? (width - layout.sidebarWidth >= 1000 ? 4 : 3) : 2;
}

export function tableRows<T>(data: readonly T[], columns: number) {
  const rows: T[][] = [];
  for (let index = 0; index < data.length; index += columns) {
    rows.push(data.slice(index, index + columns));
  }
  return rows;
}

function TableRow<T>({
  row,
  columns,
  keyExtractor,
  renderCard,
}: Omit<Cards<T>, "data"> & { row: T[]; columns: number }) {
  return (
    <View style={{ flexDirection: "row", gap }}>
      {row.map((item) => (
        <View key={keyExtractor(item)} style={{ flex: 1, minWidth: 0 }}>
          {renderCard(item)}
        </View>
      ))}
      {Array.from({ length: columns - row.length }, (_, index) => (
        <View key={index} style={{ flex: 1 }} />
      ))}
    </View>
  );
}

export function TableGrid<T>({ data, keyExtractor, renderCard }: Cards<T>) {
  const columns = useTableColumns();
  return (
    <View style={{ gap }}>
      {tableRows(data, columns).map((row) => (
        <TableRow
          key={keyExtractor(row[0])}
          row={row}
          columns={columns}
          keyExtractor={keyExtractor}
          renderCard={renderCard}
        />
      ))}
    </View>
  );
}

export function TableGridList<T>({
  data,
  keyExtractor,
  renderCard,
  contentContainerStyle,
  ...props
}: Cards<T> &
  Pick<FlatListProps<T>, "ListHeaderComponent" | "ListEmptyComponent" | "contentContainerStyle">) {
  const columns = useTableColumns();
  return (
    <FlatList
      {...props}
      data={tableRows(data, columns)}
      keyExtractor={(row) => keyExtractor(row[0])}
      keyboardShouldPersistTaps="handled"
      contentInsetAdjustmentBehavior="automatic"
      style={{ flex: 1 }}
      contentContainerStyle={[ui.content, { gap }, contentContainerStyle]}
      renderItem={({ item: row }) => (
        <TableRow row={row} columns={columns} keyExtractor={keyExtractor} renderCard={renderCard} />
      )}
    />
  );
}
