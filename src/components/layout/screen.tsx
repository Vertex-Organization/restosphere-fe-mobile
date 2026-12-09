import type { ReactNode } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  View,
  type ScrollViewProps,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Button, Message, ui } from "@/components/ui";
import { useApp } from "@/store/app-store";
import { colors, layout, spacing } from "@/theme";

export function Screen({
  children,
  scroll = true,
  login = false,
  tabbed = false,
  contentContainerStyle,
  footer,
}: {
  children: ReactNode;
  scroll?: boolean;
  login?: boolean;
  tabbed?: boolean;
  contentContainerStyle?: ScrollViewProps["contentContainerStyle"];
  /** Pinned under the scrolling content. */
  footer?: ReactNode;
}) {
  const { notice, storageError, retrySave, dismissNotice, busy } = useApp();
  return (
    <SafeAreaView
      edges={
        login
          ? ["top", "bottom", "left", "right"]
          : tabbed
            ? ["left", "right"]
            : ["bottom", "left", "right"]
      }
      style={{
        flex: 1,
        backgroundColor: colors.background,
        overflow: "hidden",
      }}
    >
      {!!storageError && (
        <View style={{ padding: 10, gap: 6 }}>
          <Message>{storageError}</Message>
          <Button title="Tải lại" onPress={retrySave} variant="secondary" />
        </View>
      )}
      {busy && <Message kind="info">Đang lưu…</Message>}
      {!!notice && !login && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Đóng thông báo thành công"
          onPress={dismissNotice}
          style={{ paddingHorizontal: 16, paddingTop: 8 }}
        >
          <Message kind="success">✓ {notice}</Message>
        </Pressable>
      )}
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        keyboardVerticalOffset={login ? 0 : 100}
        style={{ flex: 1 }}
      >
        {scroll ? (
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={[ui.content, contentContainerStyle]}
          >
            {children}
          </ScrollView>
        ) : (
          children
        )}
        {footer && (
          <View
            style={{
              paddingHorizontal: layout.pagePadding,
              paddingVertical: spacing.sm,
              borderTopWidth: 1,
              borderTopColor: colors.border,
              backgroundColor: colors.white,
            }}
          >
            {footer}
          </View>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
