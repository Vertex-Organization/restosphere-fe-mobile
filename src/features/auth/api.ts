import type { Staff } from "./types";

const defaultMissingBaseUrlMessage =
  "Chưa cấu hình địa chỉ máy chủ. Kiểm tra EXPO_PUBLIC_API_URL.";
let detectedBaseUrl = "";
let missingBaseUrlMessage = defaultMissingBaseUrlMessage;

export function setDetectedApiBaseUrl(url: string, missingMessage = defaultMissingBaseUrlMessage) {
  detectedBaseUrl = url.replace(/\/+$/, "");
  missingBaseUrlMessage = missingMessage;
}

export function apiBaseUrl() {
  const configured = process.env.EXPO_PUBLIC_API_URL?.trim().replace(/\/+$/, "");
  return configured && configured.toLowerCase() !== "auto" ? configured : detectedBaseUrl;
}

interface Tokens {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}
// shortcut: tokens stay in memory; add SecureStore when persistent sign-in is required.
let tokens: Tokens | null = null;
let tokensExpireAt = 0;
let sessionGeneration = 0;

let refreshing: Promise<Tokens> | null = null;

function saveTokens(next: Tokens) {
  tokens = next;
  tokensExpireAt = Date.now() + next.expiresIn * 1000;
}

function refreshTokens(current: Tokens): Promise<Tokens> {
  refreshing ??= request<Tokens>("refresh", { refreshToken: current.refreshToken })
    .then((next) => {
      if (!next?.accessToken || !next.refreshToken || !(next.expiresIn > 0))
        throw new Error("Phản hồi làm mới phiên không hợp lệ.");
      if (tokens === current) saveTokens(next);
      return next;
    })
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

/** Token for connections that do not go through `authenticatedRequest`, such as the WebSocket. */
export async function getAccessToken(): Promise<string> {
  if (!tokens) throw new Error("Vui lòng đăng nhập lại.");
  if (tokensExpireAt > Date.now() + 30000) return tokens.accessToken;
  return (await refreshTokens(tokens)).accessToken;
}

/** Server rejection; {@link field} names the request field at fault for validation errors. */
export class ServerError extends Error {
  constructor(
    message: string,
    readonly field?: string,
    readonly code?: string,
    readonly status?: number,
  ) {
    super(message);
  }
}

export const errorField = (e: unknown) => (e instanceof ServerError ? e.field : undefined);
export async function authenticatedRequest<T>(
  path: string,
  body?: unknown,
  method = body === undefined ? "GET" : "POST",
): Promise<T> {
  if (!tokens) throw new Error("Vui lòng đăng nhập lại.");
  const generation = sessionGeneration;
  const base = apiBaseUrl();
  if (!base) throw new Error(missingBaseUrlMessage);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const current = tokens;
    const send = () =>
      fetch(`${base}/${path}`, {
        method,
        body: body === undefined ? undefined : JSON.stringify(body),
        headers: {
          Authorization: `Bearer ${tokens?.accessToken}`,
          Accept: "application/json",
          "Content-Type": "application/json",
        },
        signal: controller.signal,
      });
    let response = await send();
    if (generation !== sessionGeneration) throw new Error("Phiên đăng nhập đã thay đổi.");
    if (response.status === 401 && tokens === current) {
      const next = await refreshTokens(current);
      if (tokens !== next) throw new Error("Phiên đăng nhập đã thay đổi.");
      response = await send();
    } else if (response.status === 401 && tokens) response = await send();
    if (generation !== sessionGeneration) throw new Error("Phiên đăng nhập đã thay đổi.");
    if (__DEV__)
      console.log(`[api] ${base}/${path} -> ${response.status}${response.ok ? "" : await debugDetail(response)}`);
    if (!response.ok) {
      const error = await response.json().catch(() => null);
      throw new ServerError(
        error?.detail ||
          error?.message ||
          (response.status === 401
            ? "Phiên đã hết hạn. Vui lòng đăng nhập lại."
            : "Không thể hoàn tất yêu cầu máy chủ."),
        typeof error?.field === "string" ? error.field : undefined,
        typeof error?.code === "string" ? error.code : undefined,
        response.status,
      );
    }
    return (await response.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}
export const authenticatedGet = <T>(path: string) => authenticatedRequest<T>(path);

async function debugDetail(response: Response) {
  const e = await response
    .clone()
    .json()
    .catch(() => null);
  const msg = e?.detail || e?.message || e?.title;
  return msg ? ` ${String(msg).slice(0, 200)}` : "";
}

async function request<T>(path: string, body?: unknown, accessToken?: string): Promise<T> {
  const base = apiBaseUrl();
  if (!base) throw new Error(missingBaseUrlMessage);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    let response: Response;
    const url = `${base}/auth/${path}`;
    const method = body ? "POST" : "GET";
    try {
      response = await fetch(url, {
        method,
        headers: {
          "Content-Type": "application/json",
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
        signal: controller.signal,
      });
      if (__DEV__) {
        const detail = response.ok ? "" : await debugDetail(response);
        console.log(`[auth] ${method} ${url} -> ${response.status}${detail}`);
      }
    } catch (e) {
      if (__DEV__) console.warn(`[auth] ${method} ${url} failed: ${(e as Error)?.message}`);
      throw new Error(
        `Không thể kết nối máy chủ (${base}). Kiểm tra backend và EXPO_PUBLIC_API_URL.`,
      );
    }
    if (!response.ok)
      throw new Error(
        response.status === 401
          ? "Email hoặc mật khẩu không đúng hoặc phiên đã hết hạn."
          : "Không thể hoàn tất yêu cầu. Vui lòng kiểm tra thông tin và thử lại.",
      );
    return response.status === 204 ? (undefined as T) : ((await response.json()) as T);
  } finally {
    clearTimeout(timer);
  }
}

export async function signIn(email: string, password: string): Promise<Staff> {
  const generation = ++sessionGeneration;
  const next = await request<Tokens>("login", { email: email.trim(), password });
  if (!next || !next.accessToken || !next.refreshToken || !(next.expiresIn > 0))
    throw new Error("Phản hồi đăng nhập không hợp lệ.");
  try {
    const user = await request<{ id: string; email: string; fullName: string; role: string }>(
      "me",
      undefined,
      next.accessToken,
    );
    if (!user.id || !user.email || !user.fullName)
      throw new Error("Thông tin nhân viên không hợp lệ.");
    if (user.role !== "RECEPTIONIST" && user.role !== "WAITER")
      throw new Error("Tài khoản này sử dụng khu làm việc trên web.");
    if (generation !== sessionGeneration) throw new Error("Phiên đăng nhập đã thay đổi.");
    saveTokens(next);
    return {
      id: user.id,
      username: user.email,
      name: user.fullName,
      role: user.role,
      shift: "Chưa phân ca",
    };
  } catch (error) {
    await request("logout", { refreshToken: next.refreshToken }).catch(() => {});
    throw error;
  }
}

export async function signOut() {
  sessionGeneration++;
  const current = tokens;
  tokens = null;
  if (current) await request("logout", { refreshToken: current.refreshToken });
}
