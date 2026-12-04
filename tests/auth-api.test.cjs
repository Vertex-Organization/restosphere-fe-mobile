const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");

function loadAuthModule(file, modules = {}) {
  const code = ts.transpileModule(fs.readFileSync(`src/features/auth/${file}.ts`, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const exports = {};
  // Expo defines __DEV__ at runtime; the module is evaluated outside Metro here.
  new Function("exports", "require", "__DEV__", code)(exports, (name) => modules[name], false);
  return exports;
}

test("API login uses email, loads real identity, rejects web roles and revokes logout", async () => {
  const api = loadAuthModule("api");
  const original = global.fetch;
  const previousUrl = process.env.EXPO_PUBLIC_API_URL;
  process.env.EXPO_PUBLIC_API_URL = "https://api.example/api/v1";
  const calls = [];
  let role = "WAITER";
  global.fetch = async (url, options) => {
    calls.push({ url, ...options });
    if (url.endsWith("/login"))
      return Response.json({ accessToken: "access", refreshToken: "refresh", expiresIn: 900 });
    if (url.endsWith("/me"))
      return Response.json({ id: "real-id", email: "staff@example.com", fullName: "Staff", role });
    return new Response(null, { status: 204 });
  };
  try {
    const staff = await api.signIn(" staff@example.com ", "secret");
    assert.equal(staff.id, "real-id");
    assert.deepEqual(JSON.parse(calls[0].body), { email: "staff@example.com", password: "secret" });
    assert.equal(calls[1].headers.Authorization, "Bearer access");
    await api.signOut();
    assert.equal(calls.at(-1).url, "https://api.example/api/v1/auth/logout");
    role = "ADMIN";
    await assert.rejects(api.signIn("staff@example.com", "secret"), /web/);
    assert.equal(calls.at(-1).url.endsWith("/logout"), true);
    global.fetch = async () => new Response(null, { status: 401 });
    await assert.rejects(api.signIn("staff@example.com", "wrong"), /Email hoặc mật khẩu/);
    global.fetch = async () => {
      throw new TypeError("offline");
    };
    await assert.rejects(api.signIn("staff@example.com", "secret"), /kết nối/);
  } finally {
    global.fetch = original;
    if (previousUrl === undefined) delete process.env.EXPO_PUBLIC_API_URL;
    else process.env.EXPO_PUBLIC_API_URL = previousUrl;
  }
});

test("tunnel hosts require an explicit API URL while LAN hosts still use port 8080", async () => {
  const api = loadAuthModule("api");
  const previousUrl = process.env.EXPO_PUBLIC_API_URL;
  function start(hostUri, extra) {
    loadAuthModule("dev-api-url", {
      "expo-constants": { __esModule: true, default: { expoConfig: { hostUri, extra } } },
      "react-native": { Platform: { OS: "ios" } },
      "./api": api,
    });
  }
  try {
    process.env.EXPO_PUBLIC_API_URL = "auto";
    for (const host of ["dev.on.expo.app", "dev.exp.direct"]) {
      start(host);
      assert.equal(api.apiBaseUrl(), "");
      await assert.rejects(api.signIn("staff@example.com", "demo"), /Expo tunnel/);
    }
    start("dev.on.expo.app", { localDevApiUrl: "http://192.168.1.18:8080/api/v1" });
    assert.equal(api.apiBaseUrl(), "http://192.168.1.18:8080/api/v1");
    process.env.EXPO_PUBLIC_API_URL = "https://api.example/api/v1/";
    assert.equal(api.apiBaseUrl(), "https://api.example/api/v1");
    process.env.EXPO_PUBLIC_API_URL = "auto";
    start("192.168.1.18:8082");
    assert.equal(api.apiBaseUrl(), "http://192.168.1.18:8080/api/v1");
  } finally {
    if (previousUrl === undefined) delete process.env.EXPO_PUBLIC_API_URL;
    else process.env.EXPO_PUBLIC_API_URL = previousUrl;
  }
});
