import { Text as NativeText, type TextProps } from "react-native";
import { fonts } from "@/theme";

const defaultFont = { fontFamily: fonts.regular };

export function Text({ style, ...props }: TextProps) {
  return <NativeText {...props} style={[defaultFont, style]} />;
}
