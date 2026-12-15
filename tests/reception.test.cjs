const { test } = require("node:test");
const assert = require("node:assert/strict");
const {
  createMockState,
  DEMO_STAFF,
  restoreDemoState,
} = require("../.cache/tests/tests/fixtures/demo-data.js");
const { canHandover, executeCommand } = require("../.cache/tests/tests/fixtures/reception-commands.js");
const rules = require("../.cache/tests/src/features/reservations/rules.js");
const { dayKey, addMinutes } = require("../.cache/tests/src/utils/dates.js");
const {
  mockAuthenticationRepository,
} = require("../.cache/tests/tests/fixtures/auth-repository.js");
const now = new Date("2026-11-11T12:00:00+07:00");
function seed() {
  return { ...createMockState(now), session: { ...DEMO_STAFF } };
}
function run(state, command, at = now) {
  return executeCommand(state, command, at).state;
}
function get(state, id) {
  return state.reservations.find((r) => r.id === id);
}
function input(overrides = {}) {
  return {
    customer: { name: "Khách thử", phone: "0912345678" },
    startsAt: addMinutes(now, 360).toISOString(),
    guests: 2,
    duration: 90,
    notes: "",
    specialRequests: "",
    ...overrides,
  };
}

test("multi-table handover validates total capacity and every selected table", () => {
  const state = seed();
  state.reservations = [];
  state.tables = [
    { id: "a", code: "A", areaId: "area", capacity: 4, status: "AVAILABLE" },
    { id: "b", code: "B", areaId: "area", capacity: 4, status: "AVAILABLE" },
  ];
  const reservation = {
    ...input({ guests: 6 }),
    id: "multi",
    status: "ARRIVED",
    arrivedAt: now.toISOString(),
    tableId: "a",
    tableIds: ["a", "b"],
  };
  const confirmed = { ...reservation, status: "CONFIRMED", arrivedAt: undefined };
  assert.equal(rules.canAssignTables(state, confirmed, ["a", "b"], now).ok, true);
  assert.equal(rules.canAssignTables(state, confirmed, ["a"], now).ok, false);
  assert.equal(rules.canAssignTables(state, reservation, ["a", "b"], now).ok, false);
  assert.deepEqual(rules.getReservationActions(reservation, now), []);
  assert.equal(canHandover(state, reservation, now).ok, true);
  state.tables[1].status = "OCCUPIED";
  assert.equal(canHandover(state, reservation, now).ok, false);
});

test("suggestTables prefers the smallest single table, else fewest tables of one area", () => {
  const state = seed();
  state.reservations = [];
  state.areas = [
    { id: "x", name: "X", active: true },
    { id: "y", name: "Y", active: true },
  ];
  state.tables = [
    { id: "x1", code: "X1", areaId: "x", capacity: 4, status: "AVAILABLE" },
    { id: "x2", code: "X2", areaId: "x", capacity: 4, status: "AVAILABLE" },
    { id: "x3", code: "X3", areaId: "x", capacity: 4, status: "AVAILABLE" },
    { id: "y1", code: "Y1", areaId: "y", capacity: 8, status: "AVAILABLE" },
    { id: "y2", code: "Y2", areaId: "y", capacity: 6, status: "AVAILABLE" },
    { id: "y3", code: "Y3", areaId: "y", capacity: 10, status: "OUT_OF_SERVICE" },
  ];
  const ids = (guests, areaId) =>
    rules.suggestTables(state, input({ guests, areaId }), undefined, now).map((t) => t.id);
  assert.deepEqual(ids(5), ["y2"]);
  assert.deepEqual(ids(12).sort(), ["y1", "y2"]);
  assert.deepEqual(ids(12, "x").sort(), ["x1", "x2", "x3"]);
  assert.deepEqual(ids(15), []);
});

test("confirm combines tables of one area and handover occupies all of them", () => {
  const state = seed();
  state.reservations = [];
  state.areas = [{ id: "x", name: "X", active: true }];
  state.tables = [
    { id: "x1", code: "X1", areaId: "x", capacity: 4, status: "AVAILABLE" },
    { id: "x2", code: "X2", areaId: "x", capacity: 4, status: "AVAILABLE" },
  ];
  const created = executeCommand(
    state,
    { type: "create", input: input({ guests: 7, startsAt: addMinutes(now, 30).toISOString() }) },
    now,
  );
  const confirmed = run(created.state, { type: "confirm", id: created.reservationId });
  const r = get(confirmed, created.reservationId);
  assert.deepEqual([...r.tableIds].sort(), ["x1", "x2"]);
  assert.equal(rules.tableCodes(confirmed.tables, r.tableIds).split(" + ").length, 2);
  const seated = run(confirmed, { type: "check-in", id: r.id, actualGuests: 7 });
  assert.deepEqual(
    seated.tables.map((t) => t.status),
    ["OCCUPIED", "OCCUPIED"],
  );
});

test("same phone with an overlapping live booking is flagged, never blocked", () => {
  const at = addMinutes(now, 600).toISOString();
  const booking = (id, overrides) => ({
    ...input({ startsAt: at, customer: { name: "A", phone: "0903111222" } }),
    id,
    code: id.toUpperCase(),
    status: "PENDING",
    source: "WEB",
    history: [],
    ...overrides,
  });
  const state = {
    reservations: [
      booking("a"),
      booking("b", { customer: { name: "B", phone: "+84 903 111 222" } }),
      booking("c", { startsAt: addMinutes(now, 900).toISOString() }),
      booking("d", { status: "CANCELLED" }),
      booking("e", { customer: { name: "E", phone: "0909999999" } }),
    ],
  };
  const ids = (r) => rules.samePhoneOverlaps(state, r, r.id).map((x) => x.id);
  assert.deepEqual(ids(state.reservations[0]), ["b"]);
  assert.deepEqual(ids(state.reservations[2]), []);
  assert.deepEqual(ids(state.reservations[4]), []);
  const created = executeCommand(
    seed(),
    {
      type: "create",
      input: input({ customer: { name: "Khách", phone: get(seed(), "r1").customer.phone } }),
    },
    now,
  );
  assert.ok(created.reservationId);
});

test("a booking whose deposit was received cannot be rejected", () => {
  const r = get(seed(), "r1");
  assert.ok(rules.getReservationActions(r, now).includes("reject"));
  const unpaid = { ...r, deposit: { amount: 100000, dueAt: now.toISOString(), reference: "COC" } };
  assert.ok(rules.getReservationActions(unpaid, now).includes("reject"));
  const paid = { ...unpaid, deposit: { ...unpaid.deposit, paidAt: now.toISOString() } };
  assert.deepEqual(rules.getReservationActions(paid, now), ["confirm", "edit", "cancel"]);
});

test("reservation edits preserve preorder metadata and reject invalid preorder input", () => {
  const s = seed();
  const r = get(s, "r1");
  const updated = run(s, { type: "edit", id: r.id, input: input() });
  assert.deepEqual(get(updated, r.id).preorder, r.preorder);
  assert.equal(get(updated, r.id).email, r.email);
  for (const quantity of [0, -1, 1.5, 100, NaN]) {
    assert.throws(() =>
      run(s, { type: "create", input: input({ preorder: [{ menuItemId: "beef", quantity }] }) }),
    );
    assert.throws(() =>
      run(s, {
        type: "edit",
        id: r.id,
        input: input({ preorder: [{ menuItemId: "beef", quantity }] }),
      }),
    );
  }
  const changed = run(s, {
    type: "edit",
    id: r.id,
    input: input({ preorder: [{ menuItemId: "beef", quantity: 2 }], email: "guest@example.com" }),
  });
  assert.equal(get(changed, r.id).preorder[0].menuItemId, "beef");
  assert.equal(get(changed, r.id).email, "guest@example.com");
});

test("đăng nhập đúng và sai mật khẩu", async () => {
  assert.equal(
    (await mockAuthenticationRepository.signIn("receptionist", "123456")).role,
    "RECEPTIONIST",
  );
  await assert.rejects(mockAuthenticationRepository.signIn("receptionist", "wrong"), /không đúng/);
  await assert.rejects(mockAuthenticationRepository.signIn("manager", "123456"), /không đúng/);
});
test("chặn mọi command khi chưa đăng nhập hoặc khác vai trò", () => {
  for (const role of [undefined, "WAITER", "KITCHEN", "CASHIER", "MANAGER"]) {
    const s = seed();
    s.session = role ? { ...DEMO_STAFF, role } : null;
    assert.throws(() => run(s, { type: "confirm", id: "r1" }), /không có quyền/);
    assert.deepEqual(rules.getReservationActions(get(s, "r1"), now, role ?? "WAITER"), []);
  }
});
test("tạo lịch PENDING, không tự xác nhận hoặc chiếm bàn", () => {
  const result = executeCommand(seed(), { type: "create", input: input() }, now);
  const r = get(result.state, result.reservationId);
  assert.equal(r.status, "PENDING");
  assert.equal(r.tableId, undefined);
  assert.equal(result.state.notifications[0].reservationId, r.id);
});
test("validation tên, phone, số khách, thời lượng, ngày quá khứ", () => {
  for (const bad of [
    input({ customer: { name: "", phone: "" } }),
    input({ customer: { name: "A", phone: "123" } }),
    input({ guests: 0 }),
    input({ guests: 2.5 }),
    input({ duration: 0 }),
    input({ startsAt: "invalid" }),
    input({ startsAt: addMinutes(now, -1).toISOString() }),
  ]) {
    assert.throws(() => run(seed(), { type: "create", input: bad }));
  }
});
test("số điện thoại nhận 0…, +84… và số quốc tế", () => {
  for (const ok of [
    "0706710269",
    "+84 706 710 269",
    "(070) 671-0269",
    "+14155552671",
    "+44 7700 900123",
  ])
    assert.equal(rules.isValidPhone(ok), true, ok);
  for (const bad of ["123", "abc", "+0123456789", "070671026", "84706710269"])
    assert.equal(rules.isValidPhone(bad), false, bad);
});
test("xác nhận kiểm tra chỗ, giữ bàn; không xác nhận lần hai", () => {
  const before = seed();
  const after = run(before, { type: "confirm", id: "r1" });
  const r = get(after, "r1");
  assert.equal(r.status, "CONFIRMED");
  assert.ok(r.tableId);
  assert.equal(
    after.assignments.filter((a) => a.reservationId === r.id && !a.releasedAt).length,
    1,
  );
  assert.equal(get(before, "r1").status, "PENDING");
  assert.throws(() => run(after, { type: "confirm", id: "r1" }));
});
test("không xác nhận lịch khi không còn khả năng tiếp nhận", () => {
  const s = seed();
  get(s, "r1").guests = 99;
  assert.equal(rules.canConfirmReservation(s, get(s, "r1"), now).ok, false);
  assert.throws(() => run(s, { type: "confirm", id: "r1" }), /Không có bàn/);
});
test("lịch đang chờ hết khung giờ không được xác nhận", () => {
  const s = seed();
  get(s, "r1").startsAt = addMinutes(now, -300).toISOString();
  assert.throws(() => run(s, { type: "confirm", id: "r1" }), /đã kết thúc/);
});
test("giao thời gian tính bằng timestamp, có đệm và qua ngày", () => {
  const a = { startsAt: "2026-11-11T23:30:00+07:00", duration: 90 };
  assert.equal(
    rules.hasTimeConflict(a, {
      startsAt: "2026-11-12T01:14:00+07:00",
      duration: 30,
    }),
    true,
  );
  assert.equal(
    rules.hasTimeConflict(a, {
      startsAt: "2026-11-12T01:15:00+07:00",
      duration: 30,
    }),
    false,
  );
});
test("không gán bàn thiếu chỗ hoặc đang tạm ngưng / dọn", () => {
  const s = seed();
  for (const tableId of ["A01", "V02", "A04"])
    assert.throws(() => run(s, { type: "assign", id: "r3", tableId }));
});
test("bàn AVAILABLE vẫn bị chặn bởi giữ chỗ trùng giờ", () => {
  const s = seed();
  const table = s.tables.find((t) => t.id === "A02");
  const reservation = get(s, "r6");
  assert.equal(table.status, "AVAILABLE");
  const result = rules.isTableAvailableForTimeRange(
    s,
    table,
    { ...reservation, startsAt: reservation.arrivedAt },
    reservation.id,
    now,
  );
  assert.equal(result.ok, false);
  assert.match(result.reason, /trùng khung giờ/);
});
test("bàn có lịch tương lai vẫn dùng được ở giờ khác", () => {
  const s = seed();
  assert.equal(
    rules.isTableAvailableForTimeRange(
      s,
      s.tables.find((t) => t.id === "A02"),
      input({ startsAt: addMinutes(now, 500).toISOString(), guests: 4 }),
      undefined,
      now,
    ).ok,
    true,
  );
});
test("đổi bàn giải phóng assignment cũ và tạo assignment mới", () => {
  const s = run(seed(), { type: "assign", id: "r3", tableId: "G02" });
  assert.equal(get(s, "r3").tableId, "G02");
  assert.ok(s.assignments.find((a) => a.reservationId === "r3" && a.tableId === "A02").releasedAt);
  assert.equal(s.assignments.filter((a) => a.reservationId === "r3" && !a.releasedAt).length, 1);
});
test("sửa thông tin phải kiểm tra lại sức chứa và xung đột", () => {
  const s = seed();
  const original = get(s, "r3");
  assert.throws(
    () => run(s, { type: "edit", id: "r3", input: { ...original, guests: 9 } }),
    /tối đa/,
  );
  assert.throws(
    () =>
      run(s, {
        type: "edit",
        id: "r3",
        input: { ...original, startsAt: get(s, "r11").startsAt },
      }),
    /trùng khung giờ/,
  );
  assert.throws(
    () =>
      run(s, {
        type: "edit",
        id: "r3",
        input: { ...original, tableId: undefined },
      }),
    /cần giữ một bàn/,
  );
});
test("check-in mở phiên và chiếm bàn, chặn quá sức chứa và check-in trùng", () => {
  assert.throws(() => run(seed(), { type: "check-in", id: "r3", actualGuests: 5 }), /sức chứa/);
  const s = run(seed(), { type: "check-in", id: "r3", actualGuests: 4 });
  const r = get(s, "r3");
  assert.equal(r.status, "SEATED");
  assert.equal(r.actualGuests, 4);
  assert.equal(r.arrivedAt, now.toISOString());
  assert.ok(s.tableSessions.some((t) => t.reservationId === r.id));
  assert.equal(s.tables.find((t) => t.id === "A02").status, "OCCUPIED");
  assert.throws(() => run(s, { type: "check-in", id: "r3", actualGuests: 4 }), /trước đó/);
  assert.equal(canHandover(s, r, now).ok, false);
});
test("chặn check-in sai trạng thái hoặc số khách sai", () => {
  assert.throws(() => run(seed(), { type: "check-in", id: "r1", actualGuests: 2 }), /đã xác nhận/);
  assert.throws(() => run(seed(), { type: "check-in", id: "r3", actualGuests: 0 }), /số nguyên/);
});
test("bàn giao chuyển SEATED + OCCUPIED, khóa thao tác của lễ tân", () => {
  const s = run(seed(), { type: "handover", id: "r6" });
  assert.equal(get(s, "r6").status, "SEATED");
  assert.equal(s.tables.find((t) => t.id === "B01").status, "OCCUPIED");
  assert.deepEqual(rules.getReservationActions(get(s, "r6"), now), []);
  assert.equal(run(s, { type: "handover", id: "r6" }).tableSessions.length, s.tableSessions.length);
  for (const type of ["edit", "assign", "check-in", "cancel"])
    assert.throws(() =>
      run(s, {
        type,
        id: "r6",
        tableId: "B03",
        actualGuests: 4,
        input: input(),
        reason: "test",
      }),
    );
});
test("không bàn giao nếu chưa đến, thiếu bàn, bàn không sẵn sàng", () => {
  for (const tableStatus of ["OCCUPIED", "CLEANING", "OUT_OF_SERVICE"]) {
    const s = seed();
    s.tables.find((t) => t.id === "B01").status = tableStatus;
    assert.throws(() => run(s, { type: "handover", id: "r6" }), /chưa sẵn sàng/);
  }
  const s = seed();
  get(s, "r6").tableId = undefined;
  assert.throws(() => run(s, { type: "handover", id: "r6" }), /gán bàn/);
  assert.throws(() => run(seed(), { type: "handover", id: "r3" }));
});
test("handover chuyển preorder thành draft món cho phục vụ", () => {
  const s = seed();
  const r = get(s, "r6");
  r.preorder = [{ menuItemId: "grilled-shrimp", quantity: 3, note: "Khách dặn làm chín kỹ" }];
  const after = run(s, { type: "handover", id: r.id });
  const session = after.tableSessions.find((ts) => ts.reservationId === r.id);
  assert.ok(session);
  const drafts = after.drafts.filter((d) => d.sessionId === session.id);
  assert.equal(drafts.length, 1);
  assert.equal(drafts[0].menuItemId, "grilled-shrimp");
  assert.equal(drafts[0].quantity, 3);
  assert.equal(drafts[0].note, "Khách dặn làm chín kỹ");
});

test("bàn giao sớm/trễ phải kiểm tra khoảng dùng từ giờ hiện tại", () => {
  const s = seed();
  const arrived = get(s, "r6");
  s.reservations.push({
    ...get(s, "r3"),
    id: "conflict",
    tableId: "B01",
    startsAt: addMinutes(now, 100).toISOString(),
  });
  assert.throws(() => run(s, { type: "handover", id: arrived.id }), /trùng khung giờ/);
});
test("khách đang sử dụng quá giờ vẫn chặn tiếp nhận ngay", () => {
  const s = seed();
  const r = get(s, "r7");
  r.startsAt = addMinutes(now, -300).toISOString();
  r.handedOverAt = r.startsAt;
  assert.equal(
    rules.isTableAvailableForTimeRange(
      s,
      s.tables.find((t) => t.id === "A03"),
      input({ startsAt: now.toISOString() }),
      undefined,
      now,
    ).ok,
    false,
  );
});
test("NO_SHOW cần 30 phút chờ, lý do và giải phóng giữ chỗ", () => {
  const s = seed();
  assert.equal(rules.canMarkNoShow(get(s, "r5"), now).ok, false);
  assert.throws(() => run(s, { type: "no-show", id: "r5", reason: "Chưa đến" }), /30 phút/);
  assert.throws(() => run(s, { type: "no-show", id: "r4", reason: "" }), /lý do/);
  const after = run(s, {
    type: "no-show",
    id: "r4",
    reason: "Không liên hệ được sau 45 phút",
  });
  assert.equal(get(after, "r4").status, "NO_SHOW");
  assert.equal(
    after.assignments.filter((a) => a.reservationId === "r4" && !a.releasedAt).length,
    0,
  );
});
test("hủy lịch đã cọc không bao giờ hoàn cọc và không hỏi hoàn cọc", () => {
  const s = seed();
  get(s, "r3").deposit = {
    amount: 100000,
    dueAt: now.toISOString(),
    paidAt: now.toISOString(),
    reference: "COC R3",
  };
  const after = run(s, { type: "cancel", id: "r3", reason: "Khách báo bận" });
  assert.equal(get(after, "r3").status, "CANCELLED");
  assert.equal(get(after, "r3").history.at(-1).text, "Không hoàn cọc");
  assert.ok(get(after, "r3").deposit.paidAt, "the deposit stays recorded as received");
});
test("lễ tân không có lệnh nhận cọc: tiền cọc chỉ vào qua payOS hoặc thu ngân", () => {
  assert.throws(() => run(seed(), { type: "confirm-deposit", id: "r3" }));
  assert.throws(() => run(seed(), { type: "deposit-cash", id: "r3" }), /máy chủ/);
});
test("hủy / từ chối yêu cầu lý do và không giữ chỗ nữa", () => {
  const s = run(seed(), {
    type: "cancel",
    id: "r3",
    reason: "Khách đổi kế hoạch",
  });
  assert.equal(get(s, "r3").status, "CANCELLED");
  assert.equal(s.assignments.filter((a) => a.reservationId === "r3" && !a.releasedAt).length, 0);
  assert.equal(
    rules.isTableAvailableForTimeRange(
      s,
      s.tables.find((t) => t.id === "A02"),
      { ...get(s, "r3"), guests: 4 },
      undefined,
      now,
    ).ok,
    true,
  );
  assert.equal(
    get(
      run(seed(), {
        type: "reject",
        id: "r1",
        reason: "Không đáp ứng yêu cầu",
      }),
      "r1",
    ).status,
    "REJECTED",
  );
});
test("walk-in không bắt buộc tên/phone, phải chọn bàn, chỉ ARRIVED", () => {
  const walk = input({
    customer: { name: "", phone: "" },
    tableId: "G01",
    startsAt: now.toISOString(),
  });
  const result = executeCommand(seed(), { type: "create", input: walk, walkIn: true }, now);
  const r = get(result.state, result.reservationId);
  assert.equal(r.status, "ARRIVED");
  assert.equal(r.actualGuests, 2);
  assert.equal(r.source, "WALK_IN");
  assert.equal(result.state.tables.find((t) => t.id === "G01").status, "AVAILABLE");
  assert.throws(
    () =>
      run(seed(), {
        type: "create",
        input: { ...walk, tableId: undefined },
        walkIn: true,
      }),
    /Chọn bàn/,
  );
});
test("không tạo walk-in khi không còn bàn, không tạo SEATED giả", () => {
  const s = seed();
  s.tables.forEach((t) => (t.status = "OUT_OF_SERVICE"));
  const before = JSON.stringify(s);
  assert.throws(
    () => run(s, { type: "create", input: input(), walkIn: true }),
    /khả năng tiếp nhận/,
  );
  assert.equal(JSON.stringify(s), before);
});
test("dashboard tính lại từ state sau xác nhận / check-in / bàn giao", () => {
  let s = seed();
  const before = rules.getReceptionDashboardSummary(s, now);
  s = run(s, { type: "confirm", id: "r1" });
  assert.equal(rules.getReceptionDashboardSummary(s, now).pending, before.pending - 1);
  s = run(s, { type: "check-in", id: "r3", actualGuests: 4 });
  assert.equal(rules.getReceptionDashboardSummary(s, now).arrived, before.arrived);
  s = run(s, { type: "handover", id: "r6" });
  assert.equal(rules.getReceptionDashboardSummary(s, now).available, before.available - 2);
});
test("tìm tên không dấu, số điện thoại, mã; lọc ngày và trạng thái", () => {
  const s = seed();
  assert.equal(rules.matchesReservation(get(s, "r3"), "nguyen huong"), true);
  assert.equal(rules.matchesReservation(get(s, "r3"), get(s, "r3").customer.phone), true);
  assert.equal(rules.matchesReservation(get(s, "r3"), "rs0003"), true);
  const results = rules.selectReservations(s, dayKey(now), "", "PENDING");
  assert.equal(results.length, 2);
  assert.ok(results.every((r) => r.status === "PENDING"));
});
test("thông báo liên kết đúng lịch và đánh dấu đã đọc", () => {
  const s = seed();
  const n = s.notifications.find((n) => !n.read);
  const after = run(s, { type: "read", id: n.id });
  assert.ok(get(after, n.reservationId));
  assert.equal(after.notifications.find((item) => item.id === n.id).read, true);
  assert.ok(run(after, { type: "read" }).notifications.every((n) => n.read));
});
test("khôi phục phiên đúng role, không lưu password; ngày mới reseed", () => {
  const s = seed();
  const restored = restoreDemoState(JSON.parse(JSON.stringify(s)), now);
  assert.equal(restored.session.role, "RECEPTIONIST");
  assert.equal("password" in restored.session, false);
  assert.equal(Object.values(restored.session).includes("123456"), false);
  assert.equal(
    restoreDemoState({ ...s, session: { ...DEMO_STAFF, role: "MANAGER" } }, now).session,
    null,
  );
  const tomorrow = addMinutes(now, 1440);
  const fresh = restoreDemoState(s, tomorrow);
  assert.equal(fresh.seedDay, dayKey(tomorrow));
  assert.equal(fresh.session.role, "RECEPTIONIST");
  assert.equal(restoreDemoState({ ...s, session: null }, now).session, null);
  assert.throws(() => restoreDemoState({}, now));
});

test("luồng điện thoại đầy đủ: tạo → xác nhận → check-in → bàn giao", () => {
  const created = executeCommand(seed(), { type: "create", input: input() }, now);
  const id = created.reservationId;
  let s = run(created.state, { type: "confirm", id });
  const arrival = new Date(get(s, id).startsAt);
  s = run(s, { type: "check-in", id, actualGuests: 2 }, arrival);
  s = run(s, { type: "handover", id }, arrival);
  const r = get(s, id);
  assert.equal(r.status, "SEATED");
  assert.equal(s.tables.find((t) => t.id === r.tableId).status, "OCCUPIED");
  assert.equal(r.history.length, 4);
});
test("không bán trùng khả năng tiếp nhận cho hai yêu cầu chưa gán bàn", () => {
  let s = seed();
  s.tables = s.tables.filter((t) => t.id === "G01");
  s.reservations = s.reservations
    .slice(0, 2)
    .map((r) => ({ ...r, guests: 2, startsAt: input().startsAt }));
  s = run(s, { type: "confirm", id: "r1" });
  assert.equal(get(s, "r1").tableId, "G01");
  assert.throws(() => run(s, { type: "confirm", id: "r2" }), /Không có bàn/);
});
test("ngưỡng NO_SHOW chính xác là 30 phút và không tự đổi trạng thái", () => {
  const r = get(seed(), "r3");
  r.startsAt = addMinutes(now, -30).toISOString();
  assert.equal(rules.canMarkNoShow(r, addMinutes(now, -0.01)).ok, false);
  assert.equal(rules.canMarkNoShow(r, now).ok, true);
  assert.equal(r.status, "CONFIRMED");
});
test("edit không thể thay ID, trạng thái hoặc lịch sử qua payload", () => {
  const s = seed();
  const original = get(s, "r1");
  const updated = run(s, {
    type: "edit",
    id: "r1",
    input: {
      ...original,
      id: "evil",
      status: "COMPLETED",
      history: [],
      customer: { name: "Đã sửa", phone: "" },
    },
  });
  const r = get(updated, "r1");
  assert.equal(r.status, "PENDING");
  assert.equal(r.customer.name, "Đã sửa");
  assert.equal(r.history.length, original.history.length + 1);
});
test("dữ liệu lưu bị hỏng bị từ chối trước khi đưa vào UI", () => {
  const s = seed();
  s.reservations[0].customer = null;
  assert.throws(() => restoreDemoState(s, now), /không hợp lệ/);
});

test("request-exception sends APPROVAL to manager with reason and history", () => {
  const s = seed();
  const r = get(s, "r1");
  assert.throws(() => run(s, { type: "request-exception", id: r.id, reason: "ngan" }));
  assert.throws(() =>
    run(s, { type: "request-exception", id: "missing", reason: "Doan khach dong" }),
  );
  const next = run(s, {
    type: "request-exception",
    id: r.id,
    reason: "Doan khach dong, can ghep ban",
  });
  assert.equal(next.outbox[0].kind, "APPROVAL");
  assert.equal(next.outbox[0].audience, "MANAGER");
  assert.equal(next.outbox[0].targetId, r.id);
  assert.match(get(next, r.id).history.at(-1).text, /Doan khach dong/);
  assert.equal(get(next, r.id).status, r.status);
});
test("buffer and no-show thresholds come from settings and old saved state falls back to defaults", () => {
  const s = seed();
  assert.deepEqual(s.settings, { bufferMinutes: 15, noShowMinutes: 30 });
  const r = get(s, "r3");
  r.startsAt = addMinutes(now, -20).toISOString();
  assert.equal(rules.canMarkNoShow(r, now, 30).ok, false);
  assert.equal(rules.canMarkNoShow(r, now, s.settings.noShowMinutes).ok, false);
  assert.equal(rules.canMarkNoShow(r, now, 15).ok, true);
  const a = { startsAt: now.toISOString(), duration: 60 };
  const b = { startsAt: addMinutes(now, 80).toISOString(), duration: 60 };
  assert.equal(rules.hasTimeConflict(a, b, 15), false);
  assert.equal(rules.hasTimeConflict(a, b, 30), true);
  const old = JSON.parse(JSON.stringify(s));
  delete old.settings;
  assert.deepEqual(restoreDemoState(old, now).settings, { bufferMinutes: 15, noShowMinutes: 30 });
  const bad = {
    ...JSON.parse(JSON.stringify(s)),
    settings: { bufferMinutes: -5, noShowMinutes: "x" },
  };
  assert.deepEqual(restoreDemoState(bad, now).settings, { bufferMinutes: 15, noShowMinutes: 30 });
  const custom = {
    ...JSON.parse(JSON.stringify(s)),
    settings: { bufferMinutes: 30, noShowMinutes: 45 },
  };
  assert.deepEqual(restoreDemoState(custom, now).settings, {
    bufferMinutes: 30,
    noShowMinutes: 45,
  });
});
test("assign to a different table emits TABLE_REASSIGNED for reception and waiter when a session exists", () => {
  const s = seed();
  const r = get(s, "r3");
  const old = r.tableId;
  const target = ["G02", "G03", "A02"].find(
    (id) => id !== old && rules.canAssignTable(s, r, id, now).ok,
  );
  assert.ok(target);
  const next = run(s, { type: "assign", id: r.id, tableId: target });
  assert.equal(next.notifications[0].kind, old ? "TABLE_REASSIGNED" : undefined);
  const withSession = JSON.parse(JSON.stringify(s));
  withSession.tableSessions.push({
    id: "ts-x",
    tableId: old,
    reservationId: r.id,
    waiterId: "NV002",
    handedOverAt: now.toISOString(),
  });
  const moved = run(withSession, { type: "assign", id: r.id, tableId: target });
  if (old) {
    assert.equal(moved.tableSessions.find((x) => x.id === "ts-x").tableId, target);
    assert.equal(moved.waiterNotifications[0].kind, "TABLE_REASSIGNED");
    assert.equal(moved.waiterNotifications[0].waiterId, "NV002");
  }
});

test("booking window follows the server's last bookable date, whole last day allowed", () => {
  const settings = { bufferMinutes: 15, noShowMinutes: 30, lastBookableDate: "2026-12-03" };
  const base = { customer: { name: "A", phone: "0901234567" }, guests: 2, duration: 90 };
  const at = (iso) => ({ ...base, startsAt: new Date(iso).toISOString() });
  const today = new Date("2026-11-26T10:00:00");
  assert.equal(
    rules.validateReservationInput(at("2026-12-03T22:00:00"), today, true, false, settings)
      .startsAt,
    undefined,
  );
  assert.equal(
    rules.validateReservationInput(at("2026-12-04T00:30:00"), today, true, false, settings)
      .startsAt,
    "Chỉ nhận đặt bàn đến hết ngày 03/12/2026.",
  );
  assert.equal(
    rules.validateReservationInput(at("2027-06-01T12:00:00"), today, true, false, {
      bufferMinutes: 15,
      noShowMinutes: 30,
    }).startsAt,
    undefined,
    "no window known yet: the server decides",
  );
  assert.equal(rules.lastBookableDay(settings).getDate(), 3);
  assert.equal(rules.lastBookableDay({ bufferMinutes: 0, noShowMinutes: 0 }), undefined);
});

test("booking dates use the restaurant timezone at midnight", () => {
  const settings = {
    timezone: "Asia/Ho_Chi_Minh",
    bufferMinutes: 0,
    noShowMinutes: 0,
    lastBookableDate: "2026-12-01",
    closedDays: [{ startDate: "2026-12-02", endDate: "2026-12-02", reason: "" }],
  };
  assert.equal(rules.bookingDay("2026-12-01T17:00:00Z", settings), "2026-12-02");
  const input = {
    customer: { name: "A", phone: "0901234567" },
    guests: 2,
    duration: 90,
    startsAt: "2026-12-01T17:00:00Z",
  };
  assert.equal(
    rules.validateReservationInput(input, new Date("2026-12-01T16:00:00Z"), true, true, settings)
      .startsAt,
    "Chỉ nhận đặt bàn đến hết ngày 01/12/2026.",
  );
  assert.equal(
    rules.validateReservationInput(input, new Date("2026-12-01T16:00:00Z"), true, true, {
      ...settings,
      lastBookableDate: "2026-12-03",
    }).startsAt,
    "Nhà hàng nghỉ ngày 02/12/2026, vui lòng chọn ngày khác.",
  );
});

test("closed days block reservations including walk-ins today", () => {
  const settings = {
    bufferMinutes: 15,
    noShowMinutes: 30,
    lastBookableDate: "2026-12-31",
    closedDays: [{ startDate: "2026-12-01", endDate: "2026-12-02", reason: "Nghỉ lễ" }],
  };
  const base = { customer: { name: "A", phone: "0901234567" }, guests: 2, duration: 90 };
  const at = (iso) => ({ ...base, startsAt: new Date(iso).toISOString() });
  const today = new Date("2026-11-26T10:00:00");
  for (const day of ["2026-12-01T19:00:00", "2026-12-02T11:00:00"])
    assert.equal(
      rules.validateReservationInput(at(day), today, true, false, settings).startsAt,
      `Nhà hàng nghỉ ngày ${day.slice(8, 10)}/12/2026 (Nghỉ lễ), vui lòng chọn ngày khác.`,
    );
  assert.equal(
    rules.validateReservationInput(at("2026-12-03T19:00:00"), today, true, false, settings)
      .startsAt,
    undefined,
  );
  assert.equal(
    rules.validateReservationInput(at("2026-11-30T19:00:00"), today, true, false, settings)
      .startsAt,
    undefined,
  );
  assert.equal(
    rules.closedDayMessage("2026-12-01", ""),
    "Nhà hàng nghỉ ngày 01/12/2026, vui lòng chọn ngày khác.",
  );
  assert.equal(rules.closedDayOn("2026-12-01", { bufferMinutes: 0, noShowMinutes: 0 }), undefined);
  assert.equal(
    rules.validateReservationInput(
      at("2026-12-01T12:00:00"),
      new Date("2026-12-01T12:00:00"),
      true,
      true,
      settings,
    ).startsAt,
    "Nhà hàng nghỉ ngày 01/12/2026 (Nghỉ lễ), vui lòng chọn ngày khác.",
  );
});

test("preorder lines show the kitchen state of each dish for reception", () => {
  const menu = [
    { id: "m1", name: "Cua rang me" },
    { id: "m2", name: "Canh chua" },
    { id: "m3", name: "Gỏi ngó sen" },
  ];
  const lines = rules.preorderLines(
    [
      { menuItemId: "m1", quantity: 2, status: "READY" },
      { menuItemId: "m2", quantity: 1, status: "REJECTED", rejectionReason: "Hết nguyên liệu" },
      { menuItemId: "m3", quantity: 1 },
      { menuItemId: "gone", quantity: 1, status: "WAITING" },
    ],
    menu,
  );
  assert.deepEqual(
    lines.map((l) => [l.text, l.label, l.tone]),
    [
      ["Cua rang me x 2", "Đã xong", "success"],
      ["Canh chua x 1", "Bếp từ chối: Hết nguyên liệu", "danger"],
      ["Gỏi ngó sen x 1", "Chờ làm", "neutral"],
      ["Món không còn bán x 1", "Chờ làm", "neutral"],
    ],
  );
});

test("a rejected preorder dish is flagged so reception calls the guest", () => {
  assert.equal(rules.needsGuestCall([{ menuItemId: "a", quantity: 1, status: "REJECTED" }]), true);
  assert.equal(rules.needsGuestCall([{ menuItemId: "a", quantity: 1, status: "READY" }]), false);
  assert.equal(rules.needsGuestCall(undefined), false);
});

test("a guest's own web changes are listed newest first, one line per change", () => {
  const changes = rules.guestChanges({
    history: [
      { at: "2026-12-13T08:00:00Z", text: "Khách đặt bàn qua web", action: "CREATED" },
      {
        at: "2026-12-13T09:00:00Z",
        text: "Khách đổi: 19:00 16/12/2026 → 20:00 16/12/2026 · 4 → 6 khách",
        action: "guest-change",
      },
      { at: "2026-12-13T10:00:00Z", text: "Khách đổi: ghi chú mới" },
    ],
  });
  assert.deepEqual(changes, [
    { at: "2026-12-13T10:00:00Z", changes: ["Ghi chú mới"] },
    {
      at: "2026-12-13T09:00:00Z",
      changes: ["19:00 16/12/2026 → 20:00 16/12/2026", "4 → 6 khách"],
    },
  ]);
  assert.deepEqual(rules.guestChanges({ history: [{ at: "x", text: "Xác nhận" }] }), []);
});

test("a guest's changes mark each changed field with its value before the first change", () => {
  const summary = rules.summarizeGuestChanges({
    history: [
      {
        at: "2026-12-13T09:00:00Z",
        text: "Khách đổi: 18:00 15/12/2026 → 19:30 15/12/2026 · 4 → 6 khách · ghi chú mới",
        action: "guest-change",
      },
      {
        at: "2026-12-13T10:00:00Z",
        text: "Khách đổi: 19:30 15/12/2026 → 19:30 16/12/2026 · 6 → 8 khách · chờ lễ tân xếp lại bàn",
        action: "guest-change",
      },
    ],
  });
  assert.equal(summary.count, 2);
  assert.equal(summary.lastAt, "2026-12-13T10:00:00Z");
  assert.deepEqual(summary.time, { from: "18:00" });
  assert.deepEqual(summary.date, { from: "15/12/2026" });
  assert.deepEqual(summary.guests, { from: "4" });
  assert.equal(summary.note, true);
  assert.deepEqual(summary.other, ["Chờ lễ tân xếp lại bàn"]);
  assert.equal(rules.summarizeGuestChanges({ history: [] }), null);
});

test("dashboard queues: every pending booking oldest first, arrivals by time", () => {
  const day = dayKey(now);
  const at = (min) => addMinutes(now, min).toISOString();
  const base = {
    customer: { name: "A", phone: "0912345678" },
    guests: 2,
    duration: 90,
    notes: "",
    specialRequests: "",
    source: "WEB",
  };
  const state = {
    reservations: [
      {
        ...base,
        id: "p-new",
        code: "P1",
        status: "PENDING",
        startsAt: at(60),
        history: [{ at: at(-10), text: "Tạo" }],
      },
      {
        ...base,
        id: "p-old",
        code: "P2",
        status: "PENDING",
        startsAt: at(600),
        history: [{ at: at(-300), text: "Tạo" }],
      },
      {
        ...base,
        id: "p-past",
        code: "P3",
        status: "PENDING",
        startsAt: at(-1500),
        history: [{ at: at(-2000), text: "Tạo" }],
      },
      { ...base, id: "c-late", code: "C1", status: "CONFIRMED", startsAt: at(-20), history: [] },
      { ...base, id: "c-soon", code: "C2", status: "CONFIRMED", startsAt: at(30), history: [] },
      {
        ...base,
        id: "c-in",
        code: "C3",
        status: "CONFIRMED",
        startsAt: at(10),
        arrivedAt: at(0),
        history: [],
      },
      {
        ...base,
        id: "c-tomorrow",
        code: "C4",
        status: "CONFIRMED",
        startsAt: at(1440),
        history: [],
      },
    ],
  };
  assert.equal(day, dayKey(now));
  assert.deepEqual(
    rules.pendingQueue(state).map((r) => r.id),
    ["p-past", "p-old", "p-new"],
  );
  assert.deepEqual(
    rules.arrivalQueue(state, now).map((r) => r.id),
    ["c-late", "c-soon"],
  );
});

test("booking chips split guest and restaurant cancellations and sort per chip", () => {
  const at = (min) => addMinutes(now, min).toISOString();
  const base = {
    customer: { name: "A", phone: "0912345678" },
    guests: 2,
    duration: 90,
    notes: "",
    specialRequests: "",
    source: "WEB",
  };
  const list = [
    {
      ...base,
      id: "p2",
      code: "P2",
      status: "PENDING",
      startsAt: at(60),
      history: [{ at: at(-5), text: "Tạo" }],
    },
    {
      ...base,
      id: "p1",
      code: "P1",
      status: "PENDING",
      startsAt: at(120),
      history: [{ at: at(-50), text: "Tạo" }],
    },
    { ...base, id: "c2", code: "C2", status: "CONFIRMED", startsAt: at(90), history: [] },
    { ...base, id: "c1", code: "C1", status: "CONFIRMED", startsAt: at(30), history: [] },
    {
      ...base,
      id: "g",
      code: "G",
      status: "CANCELLED",
      startsAt: at(30),
      history: [{ at: at(-3), text: "Hủy lịch: Bận", action: "cancel", byStaff: false }],
    },
    {
      ...base,
      id: "s",
      code: "S",
      status: "CANCELLED",
      startsAt: at(30),
      history: [{ at: at(-9), text: "Hủy lịch: Hết bàn", action: "cancel", byStaff: true }],
    },
    {
      ...base,
      id: "auto",
      code: "AU",
      status: "CANCELLED",
      startsAt: at(30),
      history: [
        { at: at(-1), text: "Hủy lịch: Quá giờ chưa xác nhận", action: "cancel", byStaff: false },
      ],
    },
    {
      ...base,
      id: "old",
      code: "OL",
      status: "CANCELLED",
      startsAt: at(30),
      history: [{ at: at(-20), text: "Hủy lịch", action: "cancel" }],
    },
    {
      ...base,
      id: "rj",
      code: "RJ",
      status: "REJECTED",
      startsAt: at(30),
      history: [{ at: at(-30), text: "Từ chối", action: "reject", byStaff: true }],
    },
    { ...base, id: "in", code: "IN", status: "SEATED", startsAt: at(-30), history: [] },
  ];
  assert.deepEqual(
    rules.filterBookings(list, "PENDING").map((r) => r.id),
    ["p1", "p2"],
  );
  assert.deepEqual(
    rules.filterBookings(list, "CONFIRMED").map((r) => r.id),
    ["c1", "c2"],
  );
  assert.deepEqual(
    rules.filterBookings(list, "GUEST_CANCELLED").map((r) => r.id),
    ["g"],
  );
  assert.deepEqual(
    rules.filterBookings(list, "RESTAURANT_CANCELLED").map((r) => r.id),
    ["auto", "s", "old", "rj"],
  );
  const counts = rules.countBookingFilters(list);
  assert.equal(counts.ALL, 10);
  assert.equal(counts.IN, 1);
  assert.equal(counts.NO_SHOW, 0);
});

test("a table with guests now only blocks bookings within one sitting from now", () => {
  const state = seed();
  state.reservations = [];
  const table = {
    id: "busy",
    code: "A01",
    areaId: state.areas[0].id,
    capacity: 4,
    status: "OCCUPIED",
  };
  state.tables = [table];
  const soon = rules.isTableAvailableForTimeRange(
    state,
    table,
    input({ startsAt: addMinutes(now, 60).toISOString() }),
    undefined,
    now,
  );
  assert.equal(soon.ok, false);
  const tomorrow = rules.isTableAvailableForTimeRange(
    state,
    table,
    input({ startsAt: addMinutes(now, 24 * 60).toISOString() }),
    undefined,
    now,
  );
  assert.equal(tomorrow.ok, true);
  const cleaning = { ...table, status: "CLEANING" };
  assert.equal(
    rules.isTableAvailableForTimeRange(
      state,
      cleaning,
      input({ startsAt: addMinutes(now, 60).toISOString() }),
      undefined,
      now,
    ).ok,
    false,
  );
  assert.equal(
    rules.isTableAvailableForTimeRange(
      state,
      cleaning,
      input({ startsAt: addMinutes(now, 300).toISOString() }),
      undefined,
      now,
    ).ok,
    true,
  );
});
test("weekly opening hours: each day has its own window, a weekly day off is refused", () => {
  // Monday off, Tuesday-Friday 10:00-22:00, Saturday and Sunday 17:00-02:00.
  const weeklyHours = [1, 2, 3, 4, 5, 6, 7].map((dayOfWeek) =>
    dayOfWeek === 1
      ? { dayOfWeek, open: false, openMinutes: null, closeMinutes: null }
      : dayOfWeek >= 6
        ? { dayOfWeek, open: true, openMinutes: 1020, closeMinutes: 1560 }
        : { dayOfWeek, open: true, openMinutes: 600, closeMinutes: 1320 },
  );
  const settings = {
    bufferMinutes: 15,
    noShowMinutes: 30,
    openMinutes: 600,
    closeMinutes: 1560,
    weeklyHours,
  };
  // Local wall clock: 14/12/2026 is a Monday, 15/12 a Tuesday, 19/12 a Saturday, 21/12 a Monday.
  const at = (day, h, m = 0) => new Date(2026, 11, day, h, m).toISOString();
  assert.match(rules.openingHoursError(at(14, 12), 120, settings), /Thứ Hai hằng tuần/);
  assert.equal(rules.openingHoursError(at(15, 12), 120, settings), undefined);
  assert.match(rules.openingHoursError(at(15, 21), 120, settings), /10:00–22:00/);
  assert.match(rules.openingHoursError(at(19, 12), 120, settings), /17:00–02:00/);
  assert.equal(rules.openingHoursError(at(19, 23, 30), 120, settings), undefined);
  // Sunday's shift runs into Monday morning even though Monday itself is off.
  assert.equal(rules.openingHoursError(at(21, 0), 120, settings), undefined);
  assert.match(rules.openingHoursError(at(21, 0, 30), 60, settings), /muộn nhất là 00:00/);
  assert.deepEqual(
    rules.bookingHours(settings, new Date(2026, 11, 15)),
    [10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20],
  );
  assert.equal(rules.bookingHours(settings, new Date(2026, 11, 14)), undefined);
  assert.equal(rules.lastArrivalMinutes(settings, new Date(2026, 11, 19)), 1440);
  // Old servers without weeklyHours keep the single window for every day.
  const legacy = { bufferMinutes: 15, noShowMinutes: 30, openMinutes: 600, closeMinutes: 1320 };
  assert.equal(rules.openingHoursError(at(14, 12), 120, legacy), undefined);
});
