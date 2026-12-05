import Constants from "expo-constants";
import { Platform } from "react-native";
import { setDetectedApiBaseUrl } from "./api";

const DEV_API_PORT = 8080;

const host =
  Platform.OS === "web"
    ? typeof window === "undefined"
      ? undefined
      : window.location.hostname
    : Constants.expoConfig?.hostUri?.split(":")[0];

if (host && /(?:^|\.)(?:on\.expo\.app|exp\.direct)$/i.test(host)) {
  const localDevApiUrl = Constants.expoConfig?.extra?.localDevApiUrl;
  setDetectedApiBaseUrl(
    typeof localDevApiUrl === "string" ? localDevApiUrl : "",
    "Expo tunnel chỉ chuyển mã ứng dụng. Hãy mở app qua Wi-Fi cùng máy chạy backend hoặc cấu hình EXPO_PUBLIC_API_URL trỏ đến API.",
  );
} else if (host) {
  setDetectedApiBaseUrl(`http://${host}:${DEV_API_PORT}/api/v1`);
}
