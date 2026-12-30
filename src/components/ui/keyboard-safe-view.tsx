import { type ComponentRef, type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import {
  Dimensions,
  Keyboard,
  Platform,
  View,
  type KeyboardEvent,
  type StyleProp,
  type ViewStyle,
} from "react-native";

/** Never let the keyboard inset eat more than this share of the view. */
const MAX_INSET_RATIO = 0.7;

/**
 * Lifts its content above the on-screen keyboard by padding the bottom by exactly
 * the part of this view the keyboard covers.
 *
 * Replaces KeyboardAvoidingView, whose fixed keyboardVerticalOffset and trust in the
 * keyboard frame could pad by more than the screen height (blank white page), or
 * shrink twice on Android when the window had already resized for the keyboard.
 * Here the overlap is measured in window coordinates, so:
 * - no header offset to guess;
 * - if the system already resized the window, the overlap is 0 and nothing is added;
 * - a bogus keyboard frame is ignored and the inset is capped, so the content can
 *   never collapse to nothing.
 */
export function KeyboardSafeView({
  children,
  style,
  enabled = true,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  enabled?: boolean;
}) {
  const ref = useRef<ComponentRef<typeof View>>(null);
  const keyboardTop = useRef<number | null>(null);
  const [inset, setInset] = useState(0);

  const update = useCallback(() => {
    const top = keyboardTop.current;
    if (!enabled || top == null) {
      setInset(0);
      return;
    }
    ref.current?.measureInWindow((_x, y, _w, height) => {
      if (!height || Number.isNaN(y)) return setInset(0);
      const overlap = y + height - top;
      setInset(Math.max(0, Math.min(Math.round(overlap), Math.round(height * MAX_INSET_RATIO))));
    });
  }, [enabled]);

  useEffect(() => {
    if (!enabled || Platform.OS === "web") {
      keyboardTop.current = null;
      setInset(0);
      return;
    }
    const onShow = (event: KeyboardEvent) => {
      const windowHeight = Dimensions.get("window").height;
      const { screenY, height } = event.endCoordinates ?? { screenY: 0, height: 0 };
      if (!(height > 0)) keyboardTop.current = null;
      else if (screenY > 0 && screenY < windowHeight) keyboardTop.current = screenY;
      else if (screenY >= windowHeight)
        keyboardTop.current = null; // keyboard moved off screen
      else keyboardTop.current = windowHeight - height; // bogus frame (screenY 0)
      update();
    };
    const onHide = () => {
      keyboardTop.current = null;
      setInset(0);
    };
    const subs =
      Platform.OS === "ios"
        ? [
            Keyboard.addListener("keyboardWillChangeFrame", onShow),
            Keyboard.addListener("keyboardWillHide", onHide),
          ]
        : [
            Keyboard.addListener("keyboardDidShow", onShow),
            Keyboard.addListener("keyboardDidHide", onHide),
          ];
    return () => subs.forEach((sub) => sub.remove());
  }, [enabled, update]);

  return (
    <View ref={ref} onLayout={update} style={[style, inset > 0 && { paddingBottom: inset }]}>
      {children}
    </View>
  );
}
