import { useEffect, useState } from "react";
import {
  AccessibilityInfo,
  Animated,
  Easing,
  FlatList,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text } from "@/components/ui/text";
import {
  AppIcon,
  Button,
  Field,
  FilterChip,
  KeyboardSafeView,
  SearchInput,
  ui,
} from "@/components/ui";
import { FoodThumbnail } from "@/features/menu/components/food-thumbnail";
import { money } from "@/features/waiter/selectors";
import { useApp } from "@/store/app-store";
import { colors, fonts, layout, radius } from "@/theme";
import { normalizeSearch } from "@/utils/search";
import type { PreorderItem } from "../types";

export const isEmail = (text: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(text.trim());

/**
 * Full-screen menu for a phone booking: the guest's email (the deposit link goes there) and
 * the dishes they want ready. Nothing reaches the form until "Xác nhận".
 */
export function PreorderSheet({
  initialItems,
  initialEmail,
  floor = {},
  canMail = true,
  onCancel,
  onDone,
}: {
  initialItems: PreorderItem[];
  initialEmail: string;
  /** A confirmed booking may only add: each dish keeps at least the quantity it has. */
  floor?: Record<string, number>;
  /** Hidden when there is no deposit link to send (a confirmed booking). */
  canMail?: boolean;
  onCancel(): void;
  /** sendMail: the deposit link should go to the guest's email once the booking is saved. */
  onDone(items: PreorderItem[], email: string, sendMail: boolean): void;
}) {
  const { state } = useApp();
  const insets = useSafeAreaInsets();
  const [email, setEmail] = useState(initialEmail);
  const [lines, setLines] = useState<Record<string, number>>(() =>
    Object.fromEntries(initialItems.map((item) => [item.menuItemId, item.quantity])),
  );
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("all");
  // Which button was pressed last: an email is only required to send one.
  const [tried, setTried] = useState<"" | "confirm" | "mail">("");
  const search = normalizeSearch(query);
  const menu = state.menuItems.filter(
    (m) =>
      m.status === "AVAILABLE" &&
      (category === "all" || m.categoryId === category) &&
      normalizeSearch(`${m.name} ${m.notes}`).includes(search),
  );
  const chosen = Object.entries(lines).filter(([, quantity]) => quantity > 0);
  const count = chosen.reduce((n, [, quantity]) => n + quantity, 0);
  const total = chosen.reduce(
    (n, [id, quantity]) => n + quantity * (state.menuItems.find((m) => m.id === id)?.price ?? 0),
    0,
  );
  // Email is optional (a guest at the desk pays on the spot); "Gửi mail" needs one.
  const emailError = (sending: boolean) =>
    email.trim()
      ? isEmail(email)
        ? ""
        : "Email chưa đúng định dạng."
      : sending
        ? "Nhập email để gửi link thanh toán cọc."
        : "";
  // Each +1 replays a small "+1" over the dish; the key remounts it.
  const [pops, setPops] = useState<Record<string, number>>({});
  const step = (id: string, by: number) => {
    if (by > 0 && (lines[id] ?? 0) < 99) setPops((p) => ({ ...p, [id]: (p[id] ?? 0) + 1 }));
    setLines((current) => ({
      ...current,
      [id]: Math.max(floor[id] ?? 0, Math.min(99, (current[id] ?? 0) + by)),
    }));
  };
  function confirm(sendMail: boolean) {
    setTried(sendMail ? "mail" : "confirm");
    if (emailError(sendMail)) return;
    onDone(
      chosen.map(([menuItemId, quantity]) => ({ menuItemId, quantity })),
      email.trim(),
      sendMail,
    );
  }
  return (
    <Modal visible animationType="slide" onRequestClose={onCancel}>
      <KeyboardSafeView style={[styles.page, { paddingTop: insets.top }]}>
        <View style={styles.top}>
          <Text accessibilityRole="header" style={ui.heading}>
            Đặt món trước
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Đóng, không lưu món"
            onPress={onCancel}
            style={({ pressed }) => [styles.close, pressed && { backgroundColor: colors.surface }]}
          >
            <AppIcon name="close" size={22} />
          </Pressable>
        </View>
        <FlatList
          data={menu}
          keyExtractor={(m) => m.id}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.list}
          ListHeaderComponent={
            <View style={styles.head}>
              <Field
                label="Email khách"
                value={email}
                onChangeText={setEmail}
                placeholder="ten@email.com"
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                error={tried ? emailError(tried === "mail") || undefined : undefined}
              />
              {canMail && (
                <Text style={ui.caption}>
                  Không bắt buộc. Cần khi bấm “Gửi mail” để gửi link thanh toán cọc cho khách.
                </Text>
              )}
              <SearchInput value={query} onChangeText={setQuery} placeholder="Tìm món…" compact />
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: 8 }}
              >
                <FilterChip
                  title="Tất cả"
                  selected={category === "all"}
                  onPress={() => setCategory("all")}
                />
                {state.menuCategories.map((c) => (
                  <FilterChip
                    key={c.id}
                    title={c.name}
                    selected={category === c.id}
                    onPress={() => setCategory(c.id)}
                  />
                ))}
              </ScrollView>
            </View>
          }
          ListEmptyComponent={<Text style={ui.caption}>Không có món phù hợp.</Text>}
          renderItem={({ item }) => {
            const quantity = lines[item.id] ?? 0;
            return (
              // A tap anywhere on the dish adds one (a scroll that starts on it does not); the
              // +/- buttons inside keep their own presses.
              <Pressable
                accessible={false}
                onPress={() => step(item.id, 1)}
                style={({ pressed }) => [
                  ui.panel,
                  styles.dish,
                  quantity > 0 && styles.dishOn,
                  pressed && { opacity: 0.85 },
                ]}
              >
                {!!pops[item.id] && <PlusOne key={pops[item.id]} />}
                <FoodThumbnail itemId={item.id} name={item.name} size={56} />
                <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                  <Text style={styles.dishName}>{item.name}</Text>
                  <Text style={styles.price}>{money(item.price)}</Text>
                </View>
                {quantity === 0 ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Thêm ${item.name}`}
                    onPress={() => step(item.id, 1)}
                    style={({ pressed }) => [styles.add, pressed && styles.pressed]}
                  >
                    <AppIcon name="add" size={20} color={colors.primary} />
                  </Pressable>
                ) : (
                  <View style={styles.counter}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Bớt ${item.name}`}
                      accessibilityState={{ disabled: quantity <= (floor[item.id] ?? 0) }}
                      disabled={quantity <= (floor[item.id] ?? 0)}
                      onPress={() => step(item.id, -1)}
                      style={({ pressed }) => [
                        styles.countBtn,
                        pressed && styles.pressed,
                        quantity <= (floor[item.id] ?? 0) && { opacity: 0.35 },
                      ]}
                    >
                      <AppIcon name="remove" size={18} color={colors.primary} />
                    </Pressable>
                    <Text style={styles.count}>{quantity}</Text>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Thêm ${item.name}`}
                      onPress={() => step(item.id, 1)}
                      style={({ pressed }) => [styles.countBtn, pressed && styles.pressed]}
                    >
                      <AppIcon name="add" size={18} color={colors.primary} />
                    </Pressable>
                  </View>
                )}
              </Pressable>
            );
          }}
        />
        <View style={[styles.footer, { paddingBottom: 12 + insets.bottom }]}>
          <View style={styles.sum}>
            <Text style={ui.caption}>{count ? `${count} món` : "Chưa chọn món"}</Text>
            <Text style={styles.total}>{money(total)}</Text>
          </View>
          <View style={styles.buttons}>
            {canMail && (
              <View style={{ flex: 1 }}>
                <Button title="Gửi mail" variant="secondary" onPress={() => confirm(true)} />
              </View>
            )}
            <View style={{ flex: 1 }}>
              <Button title="Xác nhận" onPress={() => confirm(false)} />
            </View>
          </View>
        </View>
      </KeyboardSafeView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.background },
  top: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    paddingHorizontal: layout.pagePadding,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    backgroundColor: colors.white,
  },
  close: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.control,
  },
  list: {
    gap: 8,
    padding: layout.pagePadding,
    paddingBottom: 24,
    width: "100%",
    maxWidth: layout.maxWidth,
    alignSelf: "center",
  },
  head: { gap: 10, paddingBottom: 6 },
  dish: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 10,
    borderWidth: 1,
    borderColor: colors.border,
  },
  plusOne: {
    position: "absolute",
    top: 6,
    right: 44,
    fontSize: 15,
    lineHeight: 20,
    fontFamily: fonts.bold,
    color: colors.primary,
  },
  dishOn: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
  dishName: { fontSize: 15, lineHeight: 21, fontFamily: fonts.medium, color: colors.ink },
  price: { fontSize: 14, lineHeight: 20, fontFamily: fonts.bold, color: colors.primary },
  add: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: colors.primaryBorder,
    borderRadius: radius.control,
    backgroundColor: colors.white,
  },
  counter: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderColor: colors.primaryBorder,
    borderRadius: radius.control,
    backgroundColor: colors.white,
  },
  countBtn: { width: 36, height: 38, alignItems: "center", justifyContent: "center" },
  count: {
    minWidth: 24,
    textAlign: "center",
    fontSize: 15,
    lineHeight: 20,
    fontFamily: fonts.bold,
    color: colors.ink,
    fontVariant: ["tabular-nums"],
  },
  pressed: { transform: [{ scale: 0.94 }] },
  footer: {
    gap: 10,
    paddingHorizontal: layout.pagePadding,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.white,
  },
  sum: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: 8 },
  buttons: { flexDirection: "row", gap: 8 },
  total: {
    fontSize: 18,
    lineHeight: 24,
    fontFamily: fonts.bold,
    color: colors.ink,
    fontVariant: ["tabular-nums"],
  },
});

// "+1" that hops up over the counter, drops back a little and fades out (~550 ms, eased).
function PlusOne() {
  const [t] = useState(() => new Animated.Value(0));
  const [shown, setShown] = useState(true);
  useEffect(() => {
    let cancelled = false;
    void AccessibilityInfo.isReduceMotionEnabled().then((reduced) => {
      if (cancelled) return;
      if (reduced) return setShown(false);
      Animated.timing(t, {
        toValue: 1,
        duration: 550,
        easing: Easing.linear,
        useNativeDriver: Platform.OS !== "web",
      }).start(() => !cancelled && setShown(false));
    });
    return () => {
      cancelled = true;
    };
  }, [t]);
  if (!shown) return null;
  return (
    <Animated.Text
      pointerEvents="none"
      style={[
        styles.plusOne,
        {
          opacity: t.interpolate({ inputRange: [0, 0.15, 0.6, 1], outputRange: [0, 1, 1, 0] }),
          transform: [
            {
              translateY: t.interpolate({
                inputRange: [0, 0.4, 1],
                outputRange: [6, -16, -6],
                easing: Easing.inOut(Easing.quad),
              }),
            },
          ],
        },
      ]}
    >
      +1
    </Animated.Text>
  );
}
