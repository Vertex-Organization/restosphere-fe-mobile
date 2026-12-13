import { type ReactNode, useState } from "react";
import { KeyboardAvoidingView, Modal, Platform, ScrollView, View } from "react-native";
import { Text } from "@/components/ui/text";
import { SafeAreaView } from "react-native-safe-area-context";
import { colors } from "@/theme";
import { Button } from "./button";
import { Field } from "./field";
import { Message } from "./message";
import { ui } from "./styles";

export function ConfirmDialog({
  title,
  message,
  requireReason = false,
  confirmLabel = "Xác nhận",
  children,
  validate,
  onConfirm,
  onCancel,
}: {
  title: string;
  message: string;
  requireReason?: boolean;
  confirmLabel?: string;
  children?: ReactNode;
  validate?(): string | undefined;
  onConfirm(reason: string): void;
  onCancel(): void;
}) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onCancel}>
      <SafeAreaView
        style={{
          flex: 1,
          backgroundColor: colors.overlay,
          justifyContent: "center",
          padding: 20,
        }}
      >
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"}>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ flexGrow: 1, justifyContent: "center" }}
          >
            <View
              accessibilityViewIsModal
              style={[ui.panel, { width: "100%", maxWidth: 480, alignSelf: "center", gap: 16 }]}
            >
              <Text accessibilityRole="header" style={ui.heading}>
                {title}
              </Text>
              <Text style={ui.text}>{message}</Text>
              {requireReason && (
                <Field
                  label="Lý do *"
                  multiline
                  value={reason}
                  onChangeText={setReason}
                  autoFocus
                />
              )}
              {children}
              {!!error && <Message>{error}</Message>}
              <Button
                title={confirmLabel}
                onPress={() => {
                  if (requireReason && !reason.trim()) return setError("Vui lòng nhập lý do.");
                  const invalid = validate?.();
                  if (invalid) return setError(invalid);
                  onConfirm(reason);
                }}
              />
              <Button title="Quay lại" variant="secondary" onPress={onCancel} />
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  );
}
