import { useEffect, useRef } from "react";
import {
  ScrollView,
  View,
  type ScrollViewInstance,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from "react-native";
import { Text } from "@/components/ui/text";
import { colors, fonts, radius } from "@/theme";

const ROW = 40;
const VISIBLE = 5;
const PAD = ((VISIBLE - 1) / 2) * ROW;
const pad = (n: number) => String(n).padStart(2, "0");

/** Minutes offered by the wheel; bookings use 5-minute steps. */
export const MINUTE_STEP = 5;

/**
 * One scrolling column: the row under the band in the middle is the value, like the iPhone
 * time spinner. Snaps to a row and reports it once scrolling stops.
 */
function Wheel({
  values,
  value,
  onChange,
  label,
}: {
  values: number[];
  value: number;
  onChange(value: number): void;
  label: string;
}) {
  const ref = useRef<ScrollViewInstance>(null);
  const index = Math.max(0, values.indexOf(value));
  useEffect(() => {
    ref.current?.scrollTo({ y: index * ROW, animated: false });
  }, [index]);
  const settle = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const i = Math.min(
      values.length - 1,
      Math.max(0, Math.round(e.nativeEvent.contentOffset.y / ROW)),
    );
    if (values[i] !== value) onChange(values[i]);
  };
  return (
    <ScrollView
      ref={ref}
      accessibilityLabel={`${label}, ${pad(value)}`}
      style={{ height: ROW * VISIBLE, flex: 1 }}
      contentContainerStyle={{ paddingVertical: PAD }}
      contentOffset={{ x: 0, y: index * ROW }}
      showsVerticalScrollIndicator={false}
      snapToInterval={ROW}
      decelerationRate="fast"
      nestedScrollEnabled
      onMomentumScrollEnd={settle}
      onScrollEndDrag={(e) => {
        // No fling: Android sends no momentum end, so settle here.
        if (!e.nativeEvent.velocity?.y) settle(e);
      }}
    >
      {values.map((v) => (
        <View key={v} style={{ height: ROW, alignItems: "center", justifyContent: "center" }}>
          <Text
            style={{
              fontSize: v === value ? 22 : 18,
              fontFamily: v === value ? fonts.bold : fonts.regular,
              color: v === value ? colors.ink : colors.muted,
              fontVariant: ["tabular-nums"],
            }}
          >
            {pad(v)}
          </Text>
        </View>
      ))}
    </ScrollView>
  );
}

/**
 * Hour and minute wheels (24h). `hours` limits the hours offered, e.g. to opening hours;
 * a value outside the list is shown on the nearest offered row.
 */
export function TimeWheel({
  value,
  onChange,
  hours = Array.from({ length: 24 }, (_, h) => h),
}: {
  value: Date;
  onChange(value: Date): void;
  hours?: number[];
}) {
  const minutes = Array.from({ length: 60 / MINUTE_STEP }, (_, i) => i * MINUTE_STEP);
  const minute = Math.round(value.getMinutes() / MINUTE_STEP) * MINUTE_STEP;
  const set = (h: number, m: number) => {
    const next = new Date(value);
    next.setHours(h, m, 0, 0);
    onChange(next);
  };
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        alignSelf: "stretch",
        backgroundColor: colors.white,
        borderRadius: radius.control,
        borderWidth: 1,
        borderColor: colors.border,
        overflow: "hidden",
      }}
    >
      <View
        pointerEvents="none"
        style={{
          position: "absolute",
          left: 8,
          right: 8,
          top: PAD,
          height: ROW,
          borderRadius: radius.control,
          backgroundColor: colors.primarySoft,
        }}
      />
      <Wheel
        label="Giờ"
        values={hours}
        value={hours.includes(value.getHours()) ? value.getHours() : hours[0]}
        onChange={(h) => set(h, minute % 60)}
      />
      <Text style={{ fontSize: 22, fontFamily: fonts.bold, color: colors.ink }}>:</Text>
      <Wheel
        label="Phút"
        values={minutes}
        value={minute % 60}
        onChange={(m) => set(value.getHours(), m)}
      />
    </View>
  );
}
