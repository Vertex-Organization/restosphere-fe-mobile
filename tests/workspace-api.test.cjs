const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");

function load(path, dependencies = {}) {
  const code = ts.transpileModule(fs.readFileSync(path, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const exports = {};
  // Expo defines __DEV__ at runtime; the module is evaluated outside Metro here.
  new Function("exports", "require", "__DEV__", code)(exports, (name) => dependencies[name], false);
  return exports;
}

test("staff API shares auth, sends commands unchanged, adapts reads and rejects server errors without fallback", async () => {
  const auth = load("src/features/auth/api.ts");
  const api = load("src/store/workspace-api.ts", { "../features/auth/api": auth });
  const original = global.fetch;
  const previousUrl = process.env.EXPO_PUBLIC_API_URL;
  process.env.EXPO_PUBLIC_API_URL = "https://api.example/api/v1";
  const data = { settings: { bufferMinutes: 15, noShowMinutes: 30 } };
  for (const key of [
    "areas",
    "tables",
    "reservations",
    "notifications",
    "assignments",
    "employees",
    "tableSessions",
    "menuCategories",
    "menuItems",
    "orders",
    "orderItems",
    "drafts",
    "bills",
    "waiterNotifications",
    "requests",
    "outbox",
  ])
    data[key] = [];
  data.reservations = [{ id: "reservation-uuid", notes: null }];
  data.tableSessions = [
    {
      id: "session-uuid",
      tableId: "table-a",
      startedAt: "2026-12-04T11:30:00Z",
      waiterId: "staff-uuid",
      guestName: "Khách Lan",
      billId: "shared-bill",
    },
    { id: "session-b", tableId: "table-b", handedOverAt: "2026-12-04T11:30:01Z" },
  ];
  data.notifications = [
    { id: "notification-uuid", targetId: "reservation-uuid", readBy: ["staff-uuid"] },
  ];
  data.waiterNotifications = [
    {
      id: "arrival-notification-uuid",
      kind: "HANDOVER",
      sessionId: "session-uuid",
      title: "Bàn A02 chờ tiếp nhận",
      readBy: [],
    },
    {
      id: "current-arrival-notification",
      kind: "RESERVATION_ARRIVED",
      sessionId: "session-b",
      title: "Khách đặt đã đến, chờ nhận bàn B02",
      readBy: [],
    },
  ];
  const waiterTables = [
    { id: "table-a", areaId: "area-a", openable: true, reservation: null },
    { id: "table-b", areaId: "area-a", openable: true, reservation: null },
    {
      id: "table-c",
      areaId: "area-a",
      openable: false,
      blockCode: "TABLE_RESERVED",
      reservation: { startsAt: "2026-12-04T12:30:00Z" },
    },
  ];
  const calls = [];
  let status = 200;
  let problem;
  global.fetch = async (url, options) => {
    calls.push({ url, ...options });
    if (url.endsWith("/login"))
      return Response.json({ accessToken: "token", refreshToken: "refresh", expiresIn: 900 });
    if (url.endsWith("/me"))
      return Response.json({
        id: "staff-uuid",
        email: "staff@example.com",
        fullName: "Staff",
        role: "WAITER",
      });
    if (status !== 200)
      return Response.json(problem ?? { message: "Ownership conflict" }, { status });
    if (url.endsWith("/waiter/tables")) return Response.json(waiterTables);
    if (url.endsWith("/waiter/tables/open"))
      return Response.json(
        {
          ...data,
          opened: {
            billId: "shared-bill",
            sessions: [
              { tableId: "table-b", id: "session-b" },
              { tableId: "table-a", id: "session-uuid" },
            ],
          },
        },
        { status: 201 },
      );
    return Response.json(
      url.endsWith("/commands")
        ? { data, state: data, summary: "Command completed", reservationId: "reservation-uuid" }
        : data,
    );
  };
  try {
    await assert.rejects(api.loadWorkspace(), /đăng nhập/);
    await auth.signIn("staff@example.com", "secret");
    const snapshot = api.mapSnapshot(await api.loadWorkspace(), "staff-uuid");
    assert.equal(snapshot.notifications[0].read, true);
    assert.equal(snapshot.notifications[0].reservationId, "reservation-uuid");
    assert.equal(snapshot.reservations[0].notes, "");
    assert.equal(snapshot.waiterNotifications[0].title, "Khách đặt đã đến, chờ nhận bàn");
    assert.equal(snapshot.waiterNotifications[0].sessionId, "session-uuid");
    assert.equal(snapshot.waiterNotifications[1].sessionId, "session-b");
    assert.match(snapshot.waiterNotifications[1].title, /B02$/);
    assert.equal(snapshot.tableSessions[0].handedOverAt, data.tableSessions[0].startedAt);
    assert.equal(snapshot.tableSessions[1].handedOverAt, data.tableSessions[1].handedOverAt);
    assert.deepEqual(snapshot.tables, []);
    assert.deepEqual(await api.loadWaiterTables(), waiterTables);
    assert.equal(calls.at(-1).url, "https://api.example/api/v1/waiter/tables");
    assert.equal(calls.at(-1).method, "GET");
    const openInput = { tableIds: ["table-a", "table-b"], guests: 5, guestName: "Khách Lan" };
    const opened = await api.openWaiterTables(openInput);
    assert.equal(opened.sessionId, "session-uuid");
    assert.equal(opened.data.tableSessions[0].waiterId, "staff-uuid");
    assert.equal(opened.data.tableSessions[0].guestName, "Khách Lan");
    assert.equal(calls.at(-1).url, "https://api.example/api/v1/waiter/tables/open");
    assert.equal(calls.at(-1).method, "POST");
    assert.deepEqual(JSON.parse(calls.at(-1).body), openInput);
    for (const [httpStatus, code, field] of [
      [409, "TABLE_IN_USE", "tableIds"],
      [409, "TABLE_RESERVED", "tableIds"],
      [403, "OTHER_AREA", "tableIds"],
      [400, "INSUFFICIENT_CAPACITY", "guests"],
    ]) {
      status = httpStatus;
      problem = { code, field, detail: "Máy chủ từ chối mở bàn." };
      await assert.rejects(api.openWaiterTables(openInput), { code, field, status: httpStatus });
    }
    status = 200;
    problem = undefined;
    const command = { type: "accept", sessionId: "session-uuid" };
    const result = await api.sendCommand(command);
    assert.equal(result.reservationId, "reservation-uuid");
    assert.equal(calls.at(-1).url, "https://api.example/api/v1/workspaces/staff/commands");
    assert.equal(calls.at(-1).method, "POST");
    assert.equal(calls.at(-1).headers.Authorization, "Bearer token");
    assert.deepEqual(JSON.parse(calls.at(-1).body), command);
    status = 409;
    await assert.rejects(api.sendCommand(command), /Ownership conflict/);
    global.fetch = async () => {
      throw new TypeError("offline");
    };
    await assert.rejects(api.loadWorkspace(), /offline/);
    assert.throws(() => api.mapSnapshot({}, "staff-uuid"), /không hợp lệ/);
    global.fetch = async () => Response.json({ data, summary: "Created" });
    await assert.rejects(api.sendCommand({ type: "create", input: {} }), /không hợp lệ/);
    let refreshes = 0;
    global.fetch = async (url, options) => {
      if (url.endsWith("/refresh")) {
        refreshes++;
        return Response.json({
          accessToken: "renewed",
          refreshToken: "renewed-refresh",
          expiresIn: 900,
        });
      }
      return options.headers.Authorization === "Bearer renewed"
        ? Response.json(data)
        : Response.json({}, { status: 401 });
    };
    await Promise.all([api.loadWorkspace(), api.loadWorkspace()]);
    assert.equal(refreshes, 1, "concurrent requests share one refresh");
    let release;
    global.fetch = (url) =>
      url.endsWith("/logout")
        ? Promise.resolve(new Response(null, { status: 204 }))
        : new Promise((resolve) => {
            release = resolve;
          });
    const pending = api.loadWorkspace();
    await auth.signOut();
    release(Response.json({}, { status: 401 }));
    await assert.rejects(pending, /đã thay đổi/);
  } finally {
    global.fetch = original;
    if (previousUrl === undefined) delete process.env.EXPO_PUBLIC_API_URL;
    else process.env.EXPO_PUBLIC_API_URL = previousUrl;
  }
});
