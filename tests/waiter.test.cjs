const { test } = require("node:test");
const assert = require("node:assert/strict");
const {
  createMockState,
  DEMO_STAFF,
  restoreDemoState,
} = require("../.cache/tests/tests/fixtures/demo-data.js");
const {
  DEMO_WAITER,
  OTHER_WAITER,
  emptyServiceData,
} = require("../.cache/tests/tests/fixtures/waiter-data.js");
const {
  executeWaiterCommand: execute,
} = require("../.cache/tests/tests/fixtures/waiter-commands.js");
const {
  executeCommand: reception,
} = require("../.cache/tests/tests/fixtures/reception-commands.js");
const {
  applyMockServiceEvent: event,
} = require("../.cache/tests/tests/fixtures/service-workflow.js");
const {
  mockAuthenticationRepository: auth,
} = require("../.cache/tests/tests/fixtures/auth-repository.js");
const { workspaceHref } = require("../.cache/tests/src/features/auth/roles.js");
const {
  WAITER_PERMISSIONS,
  hasPermission,
} = require("../.cache/tests/src/features/auth/permissions.js");
const selectors = require("../.cache/tests/src/features/waiter/selectors.js");
const { normalizeSearch } = require("../.cache/tests/src/utils/search.js");
const now = new Date("2026-11-11T12:00:00+07:00");
const seed = () => ({ ...createMockState(now), session: { ...DEMO_WAITER } });
const run = (s, c) => execute(s, c, now);
const mock = (s, e) => event(s, e, now);
const pendingId = (s) => s.tableSessions.find((t) => t.tableId === "A03").id;
function accepted() {
  const s = seed();
  return run(s, { type: "accept", sessionId: pendingId(s) });
}
function withDraft() {
  const s = accepted();
  return run(s, { type: "add-draft", sessionId: pendingId(s), menuItemId: "beef" });
}
function submitted() {
  const s = withDraft();
  return run(s, { type: "submit", sessionId: pendingId(s) });
}
function served() {
  let s = submitted();
  const item = selectors.sessionItems(s, pendingId(s))[0];
  s = mock(s, { type: "kitchen-accept", itemId: item.id });
  s = mock(s, { type: "kitchen-ready", itemId: item.id });
  return run(s, { type: "serve", sessionId: pendingId(s), itemId: item.id });
}

test("only the latest session can require cleaning for a reused table", () => {
  const s = seed();
  const old = s.tableSessions[0];
  old.closedAt = now.toISOString();
  s.tables.find((t) => t.id === old.tableId).status = "CLEANING";
  const latest = {
    ...old,
    id: "later-cycle",
    handedOverAt: new Date(now.getTime() + 1000).toISOString(),
  };
  s.tableSessions.push(latest);
  assert.equal(selectors.needsCleaning(s, old), false);
  assert.equal(selectors.needsCleaning(s, latest), true);
});

test("WAITER login, role routing and known permissions", async () => {
  const staff = await auth.signIn("waiter", "123456");
  assert.equal(staff.id, DEMO_WAITER.id);
  assert.equal(workspaceHref(staff.role), "/waiter/overview");
  assert.equal(workspaceHref("RECEPTIONIST"), "/reception/overview");
  assert.equal(workspaceHref("KITCHEN"), "/login");
  assert.equal(workspaceHref(), "/login");
  for (const permission of WAITER_PERMISSIONS) assert.ok(hasPermission(staff, permission));
  await assert.rejects(auth.signIn("waiter", "wrong"));
});
test("every waiter command rejects unsigned and foreign roles", () => {
  const commands = [
    { type: "accept", sessionId: "waiter-s0" },
    { type: "add-draft", sessionId: "waiter-s0", menuItemId: "water" },
    { type: "edit-draft", sessionId: "waiter-s0", draftId: "x", quantity: 1, note: "" },
    { type: "remove-draft", sessionId: "waiter-s0", draftId: "x" },
    { type: "submit", sessionId: "waiter-s0" },
    { type: "serve", sessionId: "waiter-s0", itemId: "x" },
    { type: "clean", sessionId: "waiter-s0", confirmed: true },
    { type: "read-notification" },
  ];
  for (const role of [null, "RECEPTIONIST", "KITCHEN", "CASHIER", "MANAGER"]) {
    const s = seed();
    s.session = role ? { ...DEMO_WAITER, role } : null;
    for (const c of commands) assert.throws(() => run(s, c), /không có quyền/);
    assert.equal(selectors.visibleSessions(s).length, 0);
  }
});
test("waiter cannot use receptionist commands or kitchen/cashier events as commands", () => {
  const s = seed();
  assert.throws(() => reception(s, { type: "handover", id: "r6" }, now), /không có quyền/);
  for (const type of ["kitchen-ready", "cashier-paid", "cancel", "discount"])
    assert.throws(() => run(s, { type, sessionId: "waiter-s0" }), /không thuộc quyền/);
});
test("reception handover creates shared session and bill atomically", () => {
  let s = createMockState(now);
  s.session = { ...DEMO_STAFF };
  const before = s.tableSessions.length;
  s = reception(s, { type: "handover", id: "r6" }, now).state;
  const session = s.tableSessions.find((t) => t.reservationId === "r6");
  assert.equal(s.tableSessions.length, before + 1);
  assert.equal(session.tableId, "B01");
  assert.equal(session.waiterId, undefined);
  assert.equal(s.bills.find((b) => b.sessionId === session.id).status, "UNPAID");
  s.session = { ...DEMO_WAITER };
  s = run(s, { type: "accept", sessionId: session.id });
  assert.equal(s.tableSessions.find((t) => t.id === session.id).waiterId, DEMO_WAITER.id);
  assert.throws(() => run(s, { type: "accept", sessionId: session.id }));
});
test("cannot create guests, self assign an available table or order before acceptance", () => {
  const s = seed();
  assert.throws(() => run(s, { type: "accept", sessionId: "A01" }));
  assert.throws(() => run(s, { type: "add-draft", sessionId: pendingId(s), menuItemId: "water" }));
  const corrupt = seed();
  corrupt.tables.find((t) => t.id === "A03").status = "AVAILABLE";
  assert.throws(() => run(corrupt, { type: "accept", sessionId: pendingId(corrupt) }));
});
test("other waiter can view but not change an assigned session", () => {
  let s = accepted();
  s.session = { ...OTHER_WAITER };
  const session = s.tableSessions.find((t) => t.tableId === "A03");
  assert.equal(selectors.canViewSession(s, session), true);
  assert.throws(
    () => run(s, { type: "add-draft", sessionId: session.id, menuItemId: "water" }),
    /không phụ trách/,
  );
  assert.throws(() => run(s, { type: "accept", sessionId: session.id }));
});
test("search ignores Vietnamese accents, and categories filter independently", () => {
  const s = seed();
  assert.ok(
    s.menuItems
      .filter((m) => normalizeSearch(m.name).includes(normalizeSearch("com chien")))
      .some((m) => m.id === "seafood-rice"),
  );
  assert.ok(
    s.menuItems
      .filter((m) => m.categoryId === "drink")
      .every((m) => ["water", "peach-tea"].includes(m.id)),
  );
});
test("draft quantities, notes and removal are persisted together", () => {
  let s = withDraft();
  const sessionId = pendingId(s);
  s = run(s, { type: "add-draft", sessionId, menuItemId: "beef" });
  let d = selectors.sessionDrafts(s, sessionId)[0];
  assert.equal(d.quantity, 2);
  s = run(s, { type: "edit-draft", sessionId, draftId: d.id, quantity: 3, note: "Không hành " });
  d = selectors.sessionDrafts(s, sessionId)[0];
  assert.equal(d.note, "Không hành ");
  assert.equal(d.quantity, 3);
  const restored = restoreDemoState(JSON.parse(JSON.stringify(s)), now);
  assert.equal(selectors.sessionDrafts(restored, sessionId)[0].note, "Không hành ");
  s = run(s, { type: "remove-draft", sessionId, draftId: d.id });
  assert.equal(selectors.sessionDrafts(s, sessionId).length, 0);
});
test("saving a note targets one draft, preserves quantity and allows more ordering", () => {
  let s = withDraft();
  const sessionId = pendingId(s);
  const draft = selectors.sessionDrafts(s, sessionId)[0];
  s = run(s, { type: "add-draft", sessionId, menuItemId: "water" });
  const other = selectors.sessionDrafts(s, sessionId).find((d) => d.id !== draft.id);
  s = run(s, { type: "edit-draft", sessionId, draftId: draft.id, quantity: draft.quantity, note: "Ít cay" });
  const saved = selectors.sessionDrafts(s, sessionId).find((d) => d.id === draft.id);
  assert.equal(saved.quantity, draft.quantity);
  assert.equal(saved.note, "Ít cay");
  assert.deepEqual(selectors.sessionDrafts(s, sessionId).find((d) => d.id === other.id), other);
  s = run(s, { type: "add-draft", sessionId, menuItemId: "water" });
  assert.equal(selectors.sessionDrafts(s, sessionId).find((d) => d.id === other.id).quantity, other.quantity + 1);
  assert.equal(selectors.sessionDrafts(s, sessionId).find((d) => d.id === draft.id).note, "Ít cay");
});

test("invalid quantities and oversized notes fail without mutating state", () => {
  const s = withDraft();
  const d = selectors.sessionDrafts(s, pendingId(s))[0];
  const before = JSON.stringify(s);
  for (const quantity of [0, -1, 1.5, 100, NaN])
    assert.throws(() =>
      run(s, { type: "edit-draft", sessionId: pendingId(s), draftId: d.id, quantity, note: "" }),
    );
  assert.throws(() =>
    run(s, {
      type: "edit-draft",
      sessionId: pendingId(s),
      draftId: d.id,
      quantity: 1,
      note: "x".repeat(301),
    }),
  );
  assert.equal(JSON.stringify(s), before);
});
test("empty cart and unavailable menu items cannot be submitted", () => {
  const s = accepted();
  const sessionId = pendingId(s);
  assert.throws(() => run(s, { type: "submit", sessionId }), /trống/);
  for (const menuItemId of ["chicken", "old-pot", "missing"])
    assert.throws(() => run(s, { type: "add-draft", sessionId, menuItemId }), /hết|ngừng/);
});
test("sellout between add and submit keeps draft and creates no partial order", () => {
  const s = withDraft();
  const sessionId = pendingId(s);
  s.menuItems.find((m) => m.id === "beef").status = "SOLD_OUT";
  const orderCount = s.orders.length;
  assert.throws(() => run(s, { type: "submit", sessionId }), /hết|ngừng/);
  assert.equal(s.orders.length, orderCount);
  assert.equal(selectors.sessionDrafts(s, sessionId).length, 1);
});
test("submit snapshots name, price, quantity and note then clears only the sent draft", () => {
  let s = withDraft();
  const sessionId = pendingId(s);
  const d = selectors.sessionDrafts(s, sessionId)[0];
  s = run(s, { type: "edit-draft", sessionId, draftId: d.id, quantity: 2, note: "Ít cay" });
  s = run(s, { type: "add-draft", sessionId: "waiter-s0", menuItemId: "water" });
  s = run(s, { type: "submit", sessionId });
  const item = selectors.sessionItems(s, sessionId)[0];
  assert.equal(item.status, "SUBMITTED");
  assert.equal(item.note, "Ít cay");
  assert.equal(item.quantity, 2);
  assert.equal(selectors.sessionDrafts(s, sessionId).length, 0);
  assert.equal(selectors.sessionDrafts(s, "waiter-s0").length, 1);
  s.menuItems.find((m) => m.id === "beef").price = 1;
  assert.equal(selectors.sessionTotal(s, sessionId), 330000);
  assert.throws(() =>
    run(s, { type: "edit-draft", sessionId, draftId: item.id, quantity: 1, note: "" }),
  );
});
test("calling more food appends a batch without overwriting earlier states", () => {
  let s = served();
  const sessionId = pendingId(s);
  const first = selectors.sessionItems(s, sessionId)[0];
  s = run(s, { type: "add-draft", sessionId, menuItemId: "water" });
  s = run(s, { type: "submit", sessionId });
  const items = selectors.sessionItems(s, sessionId);
  assert.equal(items.length, 2);
  assert.equal(items[0].status, "SERVED");
  assert.equal(items[0].id, first.id);
  assert.equal(items[1].status, "SUBMITTED");
  assert.deepEqual(
    s.orders.filter((o) => o.sessionId === sessionId).map((o) => o.sequence),
    [1, 2],
  );
});
test("kitchen transitions are explicit and ordered, waiter can only serve READY", () => {
  let s = submitted();
  const sessionId = pendingId(s);
  const itemId = selectors.sessionItems(s, sessionId)[0].id;
  const before = JSON.stringify(s);
  selectors.visibleSessions(s);
  selectors.sessionItems(s, sessionId);
  assert.equal(JSON.stringify(s), before);
  assert.throws(() => run(s, { type: "serve", sessionId, itemId }));
  assert.throws(() => mock(s, { type: "kitchen-ready", itemId }));
  s = mock(s, { type: "kitchen-accept", itemId });
  assert.throws(() => run(s, { type: "serve", sessionId, itemId }));
  s = mock(s, { type: "kitchen-ready", itemId });
  assert.ok(
    selectors.visibleNotifications(s).some((n) => n.kind === "READY" && n.sessionId === sessionId),
  );
  s = run(s, { type: "serve", sessionId, itemId });
  assert.equal(selectors.sessionItems(s, sessionId)[0].status, "SERVED");
  assert.throws(() => run(s, { type: "serve", sessionId, itemId }));
});
test("serving an item through another table session is rejected", () => {
  const s = accepted();
  const ready = selectors.sessionItems(s, "waiter-s0").find((i) => i.status === "READY");
  assert.throws(() => run(s, { type: "serve", sessionId: pendingId(s), itemId: ready.id }));
});
test("another waiter can serve for the table owner and is recorded as servedBy", () => {
  let s = submitted();
  const sessionId = pendingId(s);
  const owner = s.tableSessions.find((t) => t.id === sessionId).waiterId;
  const itemId = selectors.sessionItems(s, sessionId)[0].id;
  s = mock(s, { type: "kitchen-accept", itemId });
  s = mock(s, { type: "kitchen-ready", itemId });
  s.session = { ...OTHER_WAITER };
  s = run(s, { type: "serve", sessionId, itemId });
  const item = selectors.sessionItems(s, sessionId)[0];
  assert.equal(item.status, "SERVED");
  assert.equal(item.servedBy, OTHER_WAITER.id);
  assert.equal(s.tableSessions.find((t) => t.id === sessionId).waiterId, owner);
  assert.notEqual(item.servedBy, owner);
});
test("delivery tables put dishes waiting first, split mine from all and keep the owner", () => {
  let s = submitted();
  const sessionId = pendingId(s);
  const itemId = selectors.sessionItems(s, sessionId)[0].id;
  s = mock(s, { type: "kitchen-accept", itemId });
  let mine = selectors.deliveryTables(s, "mine").find((t) => t.session.id === sessionId);
  assert.equal(mine.ready.length, 0);
  assert.equal(mine.cooking.length, 1, "kitchen still working");
  s = mock(s, { type: "kitchen-ready", itemId });
  const all = selectors.deliveryTables(s, "all");
  const waiting = all.filter((t) => t.ready.length).length;
  assert.ok(waiting >= 2, "fixture already has one table with a dish waiting");
  assert.ok(
    all.slice(0, waiting).every((t) => t.ready.length) &&
      all.slice(waiting).every((t) => !t.ready.length),
    "tables with dishes waiting come first",
  );
  assert.ok(all.slice(0, waiting).some((t) => t.session.id === sessionId));
  const times = all.slice(0, waiting).map((t) => t.ready[0].readyAt);
  assert.deepEqual(times, [...times].sort(), "longest wait first");
  s.session = { ...OTHER_WAITER };
  assert.equal(
    selectors.deliveryTables(s, "mine").some((t) => t.session.id === sessionId),
    false,
    "not in the other waiter's own tab",
  );
  const theirs = selectors.deliveryTables(s, "all").find((t) => t.session.id === sessionId);
  assert.equal(theirs.mine, false);
  assert.equal(theirs.owner, DEMO_WAITER.name);
});
test("delivery history lists only today's own dishes and counts the covered ones", () => {
  let s = submitted();
  const sessionId = pendingId(s);
  const itemId = selectors.sessionItems(s, sessionId)[0].id;
  s = mock(s, { type: "kitchen-accept", itemId });
  s = mock(s, { type: "kitchen-ready", itemId });
  s.session = { ...OTHER_WAITER };
  s = run(s, { type: "serve", sessionId, itemId });
  const covered = selectors.deliveryHistory(s, now);
  assert.equal(covered.length, 1);
  assert.equal(covered[0].proxy, true);
  assert.equal(selectors.deliveryTotal(covered), "Tổng trong ca: 1 món · 1 mang hộ");
  s.session = { ...DEMO_WAITER };
  assert.equal(selectors.deliveryHistory(s, now).length, 0, "the owner did not carry it out");
  const tomorrow = new Date(now.getTime() + 36 * 3600_000);
  s.session = { ...OTHER_WAITER };
  assert.equal(selectors.deliveryHistory(s, tomorrow).length, 0, "only today");
  const own = served();
  const mineRows = selectors.deliveryHistory(own, now);
  assert.equal(mineRows[0].proxy, false);
  assert.equal(selectors.deliveryTotal(mineRows), "Tổng trong ca: 1 món · 0 mang hộ");
  const later = new Date(now.getTime() + 60_000).toISOString();
  own.session = { ...own.session, shiftStartsAt: later };
  assert.equal(
    selectors.deliveryHistory(own, new Date(now.getTime() + 120_000)).length,
    0,
    "a dish served before the current shift started is not in its history",
  );
});
test("tables on one open bill collapse into the first card", () => {
  const a = { id: "a", billId: "b1" };
  const b = { id: "b", billId: "b1" };
  const c = { id: "c", billId: "b2" };
  const d = { id: "d", billId: "b1", closedAt: "x" };
  const empty = { tables: [], tableSessions: [] };
  assert.equal(selectors.mergedBefore(empty, a, []), false);
  assert.equal(selectors.mergedBefore(empty, b, [a]), true);
  assert.equal(selectors.mergedBefore(empty, c, [a, b]), false);
  assert.equal(selectors.mergedBefore(empty, d, [a]), false);
  assert.equal(selectors.mergedBefore(empty, { id: "e" }, [a]), false);
});
test("serving by the owner records the owner without a cover flag", () => {
  const s = served();
  const item = selectors.sessionItems(s, pendingId(s))[0];
  assert.equal(item.servedBy, DEMO_WAITER.id);
});
test("waiter request-cancel emits CANCEL_ITEM and manager decision applies cancellation", () => {
  let s = submitted();
  const sessionId = pendingId(s);
  const itemId = selectors.sessionItems(s, sessionId)[0].id;
  assert.throws(
    () => run(s, { type: "request-cancel", sessionId, itemId, reason: "Khách đổi ý" }),
    /đang chế biến/,
  );
  s = mock(s, { type: "kitchen-accept", itemId });
  assert.throws(
    () => run(s, { type: "request-cancel", sessionId, itemId, reason: "ngắn" }),
    /ký tự/,
  );
  s = run(s, { type: "request-cancel", sessionId, itemId, reason: "Khách đổi ý sang món khác" });
  assert.equal(s.requests.length, 1);
  assert.equal(s.requests[0].status, "PENDING");
  assert.throws(
    () => run(s, { type: "request-cancel", sessionId, itemId, reason: "Khách đổi ý lần hai" }),
    /chờ duyệt/,
  );
  s = mock(s, {
    type: "manager-cancel-decision",
    requestId: s.requests[0].id,
    approve: true,
    reason: "Đồng ý cho hủy món",
  });
  assert.equal(selectors.sessionItems(s, sessionId)[0].status, "CANCELLED");
  assert.equal(s.requests[0].status, "APPROVED");
  assert.ok(selectors.visibleNotifications(s).some((n) => n.kind === "REQUEST_DECIDED"));
});

test("cancellation rejects foreign sessions, stale decisions and corrupt restored requests", () => {
  let s = seed();
  const sessionId = "waiter-s0";
  const item = selectors.sessionItems(s, sessionId).find((i) => i.status === "READY");
  const c = { type: "request-cancel", sessionId, itemId: item.id, reason: "Khách muốn đổi món" };
  assert.throws(() => run({ ...s, session: OTHER_WAITER }, c));
  assert.throws(() => run(s, { ...c, sessionId: pendingId(s) }));
  s = run(s, c);
  assert.equal(s.orderItems.find((i) => i.id === item.id).status, "READY");
  assert.equal(s.outbox[0].kind, "APPROVAL");
  assert.equal(restoreDemoState(JSON.parse(JSON.stringify(s)), now).requests[0].status, "PENDING");
  const rejected = mock(s, {
    type: "manager-cancel-decision",
    requestId: s.requests[0].id,
    approve: false,
    reason: "Món đã chuẩn bị xong",
  });
  assert.equal(rejected.orderItems.find((i) => i.id === item.id).status, "READY");
  assert.throws(() =>
    mock(rejected, {
      type: "manager-cancel-decision",
      requestId: s.requests[0].id,
      approve: true,
      reason: "Đồng ý hủy món",
    }),
  );
  const servedState = run(s, { type: "serve", sessionId, itemId: item.id });
  assert.throws(() =>
    mock(servedState, {
      type: "manager-cancel-decision",
      requestId: s.requests[0].id,
      approve: true,
      reason: "Đồng ý hủy món",
    }),
  );
  const broken = JSON.parse(JSON.stringify(s));
  broken.requests[0].targetId = "missing";
  assert.throws(() => restoreDemoState(broken, now));
});

test("kitchen refusal requires a reason and excludes only the rejected item from total", () => {
  let s = submitted();
  const sessionId = pendingId(s);
  const itemId = selectors.sessionItems(s, sessionId)[0].id;
  assert.throws(() => mock(s, { type: "kitchen-reject", itemId, reason: "" }));
  s = mock(s, { type: "kitchen-reject", itemId, reason: "Hết nguyên liệu" });
  assert.equal(selectors.sessionTotal(s, sessionId), 0);
  assert.equal(selectors.sessionItems(s, sessionId)[0].rejectionReason, "Hết nguyên liệu");
  assert.ok(selectors.visibleNotifications(s).some((n) => n.kind === "ITEM_REJECTED"));
});
test("sharedBillSessions lists other open sessions on the same bill with table codes", () => {
  const s = accepted();
  const mine = s.tableSessions.find((t) => t.id === pendingId(s));
  assert.deepEqual(selectors.sharedBillSessions(s, mine), []);
  mine.billId = "shared-bill";
  const otherTable = s.tables.find((t) => t.id !== mine.tableId);
  s.tableSessions.push({ ...mine, id: "shared-2", tableId: otherTable.id });
  s.tableSessions.push({
    ...mine,
    id: "closed-3",
    tableId: otherTable.id,
    closedAt: now.toISOString(),
  });
  s.tableSessions.push({ ...mine, id: "other-4", billId: "another-bill" });
  const result = selectors.sharedBillSessions(s, mine);
  assert.deepEqual(
    result.map((m) => [m.session.id, m.code]),
    [["shared-2", otherTable.code]],
  );
  assert.deepEqual(
    selectors
      .sharedBillSessions(
        s,
        s.tableSessions.find((t) => t.id === "shared-2"),
      )
      .map((m) => m.session.id),
    [mine.id],
  );
});
test("search text of a split session without a reservation does not throw", () => {
  const s = accepted();
  const mine = s.tableSessions.find((t) => t.id === pendingId(s));
  const split = { ...mine, id: "split-1" };
  delete split.reservationId;
  s.tableSessions.push(split);
  const text = selectors.sessionSearchText(s, split);
  assert.ok(text.includes(mine.tableId));
  assert.doesNotMatch(text, /undefined/);
});
function changeRequest(over) {
  return {
    id: "chg-1",
    code: "YC-1",
    type: "MERGE_TABLE",
    status: "PENDING",
    targetType: "TABLE_SESSION",
    targetId: "",
    reason: "",
    requestedBy: DEMO_WAITER.id,
    requestedAt: now.toISOString(),
    payload: "{}",
    ...over,
  };
}
test("pending merge and split requests are found from either table and block payment", () => {
  const s = served();
  const mine = s.tableSessions.find((t) => t.id === pendingId(s));
  const otherTable = s.tables.find((t) => t.id !== mine.tableId);
  const other = { ...mine, id: "other-1", tableId: otherTable.id, billId: undefined };
  s.tableSessions.push(other);
  assert.equal(selectors.pendingChange(s, mine), undefined);
  assert.equal(selectors.paymentBlockReason(s, mine), "");
  s.requests.push(
    changeRequest({ targetId: mine.id, payload: JSON.stringify({ otherSessionId: other.id }) }),
  );
  const fromMine = selectors.pendingChange(s, mine);
  assert.equal(fromMine.text, `Đang chờ duyệt yêu cầu ghép với ${otherTable.code}`);
  assert.equal(fromMine.canWithdraw, true);
  const fromOther = selectors.pendingChange(s, other);
  assert.equal(fromOther.text, `Đang chờ duyệt yêu cầu ghép với ${mine.tableId}`);
  assert.match(selectors.paymentBlockReason(s, mine), /Đang chờ duyệt yêu cầu ghép/);
  s.requests.length = 0;
  s.requests.push(
    changeRequest({
      type: "SPLIT_TABLE",
      targetId: mine.id,
      payload: JSON.stringify({ targetTableId: otherTable.id, guestCount: 1, items: [] }),
    }),
  );
  assert.equal(
    selectors.pendingChange(s, mine).text,
    `Đang chờ duyệt yêu cầu tách sang ${otherTable.code}`,
  );
  s.requests[0].status = "WITHDRAWN";
  assert.equal(selectors.pendingChange(s, mine), undefined);
  s.requests[0].payload = "không phải JSON";
  s.requests[0].status = "PENDING";
  assert.ok(selectors.pendingChange(s, mine));
});
test("the latest rejected request of a session is reported with its reason", () => {
  const s = served();
  const mine = s.tableSessions.find((t) => t.id === pendingId(s));
  assert.equal(selectors.lastRejectedChange(s, mine), undefined);
  s.requests.push(
    changeRequest({
      id: "a",
      status: "REJECTED",
      targetId: mine.id,
      decidedAt: "2026-11-11T10:00:00Z",
      decisionNote: "Cũ",
    }),
    changeRequest({
      id: "b",
      type: "SPLIT_TABLE",
      status: "REJECTED",
      targetId: mine.id,
      decidedAt: "2026-11-11T11:00:00Z",
      decisionNote: "Hết bàn",
    }),
    changeRequest({
      id: "c",
      status: "REJECTED",
      targetId: "someone-else",
      decidedAt: "2026-11-11T12:00:00Z",
      decisionNote: "Khác",
    }),
  );
  assert.deepEqual(selectors.lastRejectedChange(s, mine), { kind: "tách", reason: "Hết bàn" });
});
test("payment is blocked while another table of the shared bill has unserved items", () => {
  const s = served();
  const sessionId = pendingId(s);
  const mine = s.tableSessions.find((t) => t.id === sessionId);
  mine.billId = selectors.sessionBill(s, sessionId).id;
  const otherTable = s.tables.find((t) => t.id !== mine.tableId);
  s.tableSessions.push({ ...mine, id: "shared-2", tableId: otherTable.id });
  s.orders.push({
    ...s.orders.find((o) => o.sessionId === sessionId),
    id: "shared-order",
    sessionId: "shared-2",
  });
  s.orderItems.push({
    ...selectors.sessionItems(s, sessionId)[0],
    id: "shared-item",
    orderId: "shared-order",
    status: "PREPARING",
  });
  const reason = selectors.paymentBlockReason(s, mine);
  assert.match(reason, new RegExp(`Bàn ${otherTable.code} còn món chưa phục vụ`));
  s.orderItems.find((i) => i.id === "shared-item").status = "SERVED";
  assert.equal(selectors.paymentBlockReason(s, mine), "");
});
test("cashier PAID closes the session at once and leaves the table to be cleaned", () => {
  let s = served();
  const sessionId = pendingId(s);
  const billId = selectors.sessionBill(s, sessionId).id;
  s = mock(s, { type: "cashier-paid", billId });
  assert.equal(selectors.sessionBill(s, sessionId).status, "PAID");
  const session = s.tableSessions.find((t) => t.id === sessionId);
  assert.ok(session.closedAt, "payment closes the session");
  assert.equal(s.tables.find((t) => t.id === "A03").status, "CLEANING");
  assert.equal(selectors.needsCleaning(s, session), true);
  assert.equal(s.reservations.find((r) => r.id === "r7").status, "SEATED");
  assert.throws(() => mock(s, { type: "cashier-paid", billId }));
  assert.throws(() => run(s, { type: "add-draft", sessionId, menuItemId: "water" }));
});
test("cleaning frees the table and records when the guests left", () => {
  let s = served();
  const sessionId = pendingId(s);
  s = mock(s, { type: "cashier-paid", billId: selectors.sessionBill(s, sessionId).id });
  assert.throws(() => run(s, { type: "clean", sessionId, confirmed: false }));
  s = run(s, { type: "clean", sessionId, confirmed: true });
  assert.ok(s.tableSessions.find((t) => t.id === sessionId).guestLeftAt);
  assert.equal(s.tables.find((t) => t.id === "A03").status, "AVAILABLE");
  assert.equal(s.reservations.find((r) => r.id === "r7").status, "COMPLETED");
  assert.ok(s.assignments.filter((a) => a.reservationId === "r7").every((a) => a.releasedAt));
  assert.equal(
    selectors.needsCleaning(
      s,
      s.tableSessions.find((t) => t.id === sessionId),
    ),
    false,
  );
  assert.throws(() => run(s, { type: "clean", sessionId, confirmed: true }));
  assert.ok(s.notifications.some((n) => n.tableId === "A03" && n.title === "Bàn đã sẵn sàng"));
});
test("cleaning can be done without ever marking the guest as left", () => {
  let s = served();
  const sessionId = pendingId(s);
  s = mock(s, { type: "cashier-paid", billId: selectors.sessionBill(s, sessionId).id });
  s = run(s, { type: "clean", sessionId, confirmed: true });
  assert.equal(s.tables.find((t) => t.id === "A03").status, "AVAILABLE");
});
test("a second active turn prevents releasing a cleaned table", () => {
  let s = served();
  const sessionId = pendingId(s);
  s = mock(s, { type: "cashier-paid", billId: selectors.sessionBill(s, sessionId).id });
  const paid = s.tableSessions.find((t) => t.id === sessionId);
  s.tableSessions.push({ ...paid, id: "conflict", closedAt: undefined });
  assert.throws(() => run(s, { type: "clean", sessionId, confirmed: true }), /lượt sử dụng khác/);
  assert.equal(s.tables.find((t) => t.id === "A03").status, "CLEANING");
});
test("notification reads are scoped and ready items disappear after serving", () => {
  let s = seed();
  const ready = selectors.sessionItems(s, "waiter-s0").find((i) => i.status === "READY");
  s = run(s, { type: "serve", sessionId: "waiter-s0", itemId: ready.id });
  assert.equal(
    selectors.sessionItems(s, "waiter-s0").filter((i) => i.status === "READY").length,
    0,
  );
  s = run(s, { type: "read-notification" });
  assert.ok(selectors.visibleNotifications(s).every((n) => n.readBy.includes(DEMO_WAITER.id)));
  s.session = { ...OTHER_WAITER };
  assert.ok(selectors.visibleNotifications(s).every((n) => !n.readBy.includes(OTHER_WAITER.id)));
});
test("waiter session survives restore and old reception-only data migrates in place", () => {
  const s = withDraft();
  assert.equal(restoreDemoState(JSON.parse(JSON.stringify(s)), now).session.role, "WAITER");
  const legacy = JSON.parse(JSON.stringify(createMockState(now)));
  for (const key of Object.keys(emptyServiceData(DEMO_STAFF))) delete legacy[key];
  const restored = restoreDemoState(legacy, now);
  assert.deepEqual(restored.tables, legacy.tables);
  assert.deepEqual(restored.reservations, legacy.reservations);
  assert.ok(restored.tableSessions.some((t) => t.reservationId === "r7"));
  assert.equal(restored.orders.length, 0);
});
test("corrupt service storage is rejected, and stored elevated roles are never trusted", () => {
  const s = seed();
  s.orderItems[0].quantity = -1;
  assert.throws(() => restoreDemoState(s, now), /không hợp lệ/);
  const spoofed = seed();
  spoofed.session.role = "MANAGER";
  assert.equal(restoreDemoState(spoofed, now).session, null);
});

test("kitchen incident event notifies the waiter with INCIDENT and validates description", () => {
  const s = submitted();
  const sessionId = pendingId(s);
  const itemId = selectors.sessionItems(s, sessionId)[0].id;
  assert.throws(() => mock(s, { type: "kitchen-incident", itemId, description: "ng" }));
  const next = mock(s, { type: "kitchen-incident", itemId, description: "Thiet bi gap su co" });
  assert.equal(next.waiterNotifications[0].kind, "INCIDENT");
  assert.equal(next.waiterNotifications[0].sessionId, sessionId);
  assert.equal(selectors.sessionItems(next, sessionId)[0].status, "SUBMITTED");
});
test("kitchen menu status event updates menu and notifies every waiter without a session", () => {
  const s = submitted();
  const menu = s.menuItems.find((m) => m.status === "AVAILABLE");
  const next = mock(s, { type: "kitchen-menu-status", menuItemId: menu.id, status: "SOLD_OUT" });
  assert.equal(next.menuItems.find((m) => m.id === menu.id).status, "SOLD_OUT");
  assert.equal(next.waiterNotifications[0].kind, "MENU_AVAILABILITY");
  assert.ok(selectors.visibleNotifications(next).some((n) => n.kind === "MENU_AVAILABILITY"));
  assert.throws(() =>
    mock(next, { type: "kitchen-menu-status", menuItemId: menu.id, status: "SOLD_OUT" }),
  );
  assert.throws(() =>
    run(next, { type: "add-draft", sessionId: pendingId(next), menuItemId: menu.id }),
  );
});
test("waiter priority request requires a reason, is sent once and reaches the kitchen outbox", () => {
  const s = submitted();
  const sessionId = pendingId(s);
  const orderId = s.orders.find((o) => o.sessionId === sessionId).id;
  assert.throws(() => run(s, { type: "request-priority", sessionId, orderId, reason: "ng" }));
  assert.throws(() =>
    run(s, { type: "request-priority", sessionId, orderId: "missing", reason: "Khach can di som" }),
  );
  const next = run(s, { type: "request-priority", sessionId, orderId, reason: "Khach can di som" });
  assert.equal(next.orders.find((o) => o.id === orderId).priority.reason, "Khach can di som");
  assert.equal(next.outbox[0].kind, "PRIORITY");
  assert.equal(next.outbox[0].audience, "KITCHEN");
  assert.throws(() =>
    run(next, { type: "request-priority", sessionId, orderId, reason: "Khach can di som" }),
  );
});
test("unaccepted handovers are visible only to waiters assigned to the same area", () => {
  const s = seed();
  const session = s.tableSessions.find((t) => t.tableId === "A03");
  assert.equal(s.tables.find((t) => t.id === "A03").areaId, "floor-1");
  assert.equal(selectors.canViewSession(s, session), true);
  assert.equal(selectors.canViewSession({ ...s, session: { ...OTHER_WAITER } }, session), false);
  assert.equal(
    selectors.canViewSession({ ...s, session: { ...OTHER_WAITER, areaId: undefined } }, session),
    true,
  );
  assert.ok(DEMO_WAITER.shift.includes("Tầng 1") && DEMO_WAITER.shiftId);
});
test("web reservation and manager exception events reach reception notifications with explicit kinds", () => {
  const s = seed();
  assert.throws(() =>
    mock(s, {
      type: "web-reservation",
      customer: "",
      phone: "0901234567",
      guests: 2,
      startsAt: now.toISOString(),
    }),
  );
  assert.throws(() =>
    mock(s, {
      type: "web-reservation",
      customer: "Khach",
      phone: "abc",
      guests: 2,
      startsAt: now.toISOString(),
    }),
  );
  const created = mock(s, {
    type: "web-reservation",
    customer: "Khach web",
    phone: "0901234567",
    guests: 2,
    startsAt: new Date(now.getTime() + 240 * 60000).toISOString(),
  });
  assert.equal(created.notifications[0].kind, "NEW_WEB_RESERVATION");
  assert.equal(created.reservations[0].source, "WEB");
  assert.equal(created.reservations[0].status, "PENDING");
  const rid = created.reservations[0].id;
  assert.throws(() =>
    mock(created, {
      type: "manager-exception-decision",
      reservationId: rid,
      approve: true,
      reason: "Dong y ngoai le",
    }),
  );
  const asked = reception(
    { ...created, session: { ...DEMO_STAFF } },
    { type: "request-exception", id: rid, reason: "Doan khach dong" },
    now,
  ).state;
  assert.throws(() =>
    mock(asked, {
      type: "manager-exception-decision",
      reservationId: rid,
      approve: true,
      reason: "ng",
    }),
  );
  const decided = mock(asked, {
    type: "manager-exception-decision",
    reservationId: rid,
    approve: true,
    reason: "Dong y ngoai le",
  });
  assert.equal(decided.notifications[0].kind, "REQUEST_DECIDED");
});
test("merge and split are offered only for the waiter's own plain sessions", () => {
  const s = accepted();
  const session = s.tableSessions.find((t) => t.id === pendingId(s));
  assert.equal(selectors.canChangeSession(s, session), true);

  const other = { ...s, session: { ...OTHER_WAITER } };
  assert.equal(selectors.canChangeSession(other, session), false, "another waiter is refused");

  const reception = { ...s, session: { ...DEMO_STAFF } };
  assert.equal(selectors.canChangeSession(reception, session), false, "Q&A 47: reception cannot");
});

test("merge and split are blocked while a payOS link exists, not by a deposit", () => {
  const linked = accepted();
  const linkedSession = linked.tableSessions.find((t) => t.id === pendingId(linked));
  const bill = selectors.sessionBill(linked, linkedSession.id);
  if (bill) bill.payos = { paymentId: "p1", orderCode: 1, qrCode: "x" };
  assert.equal(selectors.canChangeSession(linked, linkedSession), !bill, "live payOS QR");

  const deposited = accepted();
  const depositedSession = deposited.tableSessions.find((t) => t.id === pendingId(deposited));
  const reservation = deposited.reservations.find((r) => r.id === depositedSession.reservationId);
  reservation.deposit = {
    amount: 100000,
    dueAt: now.toISOString(),
    paidAt: now.toISOString(),
    reference: "COC",
  };
  assert.equal(selectors.canChangeSession(deposited, depositedSession), true, "Q&A 46: deposit ok");
});

test("every session of a shared bill must be allowed before the bill can be merged or split", () => {
  const s = accepted();
  const mine = s.tableSessions.find((t) => t.id === pendingId(s));
  const shared = {
    ...mine,
    id: "shared-2",
    billId: mine.billId ?? "shared-bill",
    waiterId: "someone-else",
  };
  mine.billId = mine.billId ?? "shared-bill";
  s.tableSessions.push(shared);
  assert.equal(
    selectors.canChangeSession(s, mine),
    false,
    "a session of the same bill belongs to another waiter",
  );
});

test("helping unlocks ordering but never cancelling or merging", () => {
  const s = createMockState(now);
  s.session = DEMO_WAITER;
  const session = s.tableSessions.find(
    (x) => x.waiterId === DEMO_WAITER.id && selectors.canOrder(s, x),
  );
  const item = { status: "SUBMITTED" };
  assert.equal(selectors.canCancelItem(s, session, item), true);
  assert.equal(selectors.cancelNeedsApproval(item), false);
  for (const status of ["PREPARING", "READY", "SERVED"]) {
    assert.equal(selectors.canCancelItem(s, session, { status }), true);
    // Cooking, ready and served dishes all wait for a manager or cashier to approve.
    assert.equal(selectors.cancelNeedsApproval({ status }), true);
  }
  assert.equal(selectors.canCancelItem(s, session, { status: "CANCELLED" }), false);
  assert.equal(selectors.cancelNeedsApproval({ status: "SUBMITTED" }), false);
  assert.equal(selectors.cancelNeedsApproval({ status: "CANCELLED" }), false);

  const other = { ...s, session: OTHER_WAITER };
  assert.equal(selectors.canOrder(other, session), false);
  assert.equal(selectors.canOfferHelp(other, session), true);

  const helping = { ...other, assisting: [session.id] };
  assert.equal(selectors.canOrder(helping, session), true);
  assert.equal(selectors.canOfferHelp(helping, session), false);
  assert.equal(selectors.canCancelItem(helping, session, item), false);
  assert.equal(selectors.canChangeSession(helping, session), false);
});

test("a dish the kitchen has not picked up is withdrawn without a reason", () => {
  assert.equal(selectors.cancelIsWithdrawal({ status: "SUBMITTED" }), true);
  assert.equal(selectors.cancelIsWithdrawal({ status: "SUBMITTED", preorder: true }), false);
  for (const status of ["PREPARING", "READY", "SERVED", "CANCELLED"])
    assert.equal(selectors.cancelIsWithdrawal({ status }), false);
});

test("a merged group lists the same tables in the same order from any member", () => {
  const s = createMockState(now);
  const [first, second] = s.tableSessions.filter((x) => !x.closedAt);
  first.billId = second.billId = "shared";
  const ids = (x) => selectors.groupSessions(s, x).map((member) => member.id);
  assert.equal(ids(first).length, 2);
  assert.deepEqual(ids(first), ids(second));
});

function paidGroup() {
  const closedAt = new Date().toISOString();
  const session = (id) => ({ id, tableId: id, billId: "b1", handedOverAt: closedAt, closedAt });
  return {
    tables: ["A08", "A07", "A09"].map((id) => ({ id, code: id, status: "CLEANING" })),
    tableSessions: ["A08", "A07", "A09"].map(session),
    bills: [{ id: "b1", status: "PAID" }],
  };
}

test("paid tables of one bill stay one group until they are cleaned", () => {
  const s = paidGroup();
  const [a08, a07, a09] = s.tableSessions;
  const ids = (x) => selectors.groupSessions(s, x).map((member) => member.id);
  assert.deepEqual(ids(a08), ["A07", "A08", "A09"]);
  assert.equal(selectors.mergedBefore(s, a09, [a08]), true);
  assert.equal(selectors.groupTitle(s, a08), "A07 · ghép 3 bàn");

  s.tables.find((t) => t.id === "A07").status = "AVAILABLE";
  s.tables.find((t) => t.id === "A08").status = "AVAILABLE";
  assert.deepEqual(ids(a09), ["A09"]);
  assert.deepEqual(ids(a07), ["A07"]);
  assert.equal(selectors.needsCleaning(s, a09), true);
});

test("a merged group is named by its representative table and the number of tables", () => {
  const s = paidGroup();
  const [a08, a07, a09] = s.tableSessions;
  // No choice yet: the first table of the bill, as the server decides.
  assert.equal(selectors.representativeSession(s, a09).id, "A07");
  assert.equal(selectors.groupTitle(s, a09), "A07 · ghép 3 bàn");
  s.bills[0].representativeTableId = "A09";
  assert.equal(selectors.representativeSession(s, a07).id, "A09");
  assert.equal(selectors.groupTitle(s, a08), "A09 · ghép 3 bàn");
  s.bills[0].representativeSessionId = "A08";
  assert.equal(selectors.groupTitle(s, a07), "A08 · ghép 3 bàn");
});

test("a single table is named by its code alone", () => {
  const s = createMockState(now);
  const session = s.tableSessions.find((x) => !x.closedAt);
  const code = s.tables.find((t) => t.id === session.tableId).code;
  assert.equal(selectors.groupTitle(s, session), code);
  assert.equal(selectors.representativeSession(s, session).id, session.id);
});

test("a merged group shows the dishes of every table as one list", () => {
  const s = createMockState(now);
  const [first, second] = s.tableSessions.filter((x) => !x.closedAt);
  first.billId = second.billId = "shared";
  const expected = [
    ...selectors.sessionItems(s, first.id),
    ...selectors.sessionItems(s, second.id),
  ].map((i) => i.id);
  assert.deepEqual(
    selectors
      .groupItems(s, second)
      .map((i) => i.id)
      .sort(),
    expected.sort(),
  );
});

function mergedGroup() {
  const s = createMockState(now);
  s.session = { ...DEMO_WAITER };
  const base = s.tableSessions.find((t) => t.id === pendingId(s));
  const reservation = s.reservations.find((r) => r.id === base.reservationId);
  const spare = s.tables.filter((t) => t.id !== base.tableId).slice(0, 2);
  base.billId = base.billId ?? s.bills.find((b) => b.sessionId === base.id).id;
  const extras = spare.map((table, n) => {
    table.status = "OCCUPIED";
    return { ...base, id: `group-${n}`, tableId: table.id, billId: base.billId };
  });
  s.tableSessions.push(...extras);
  return { s, ids: [base.id, ...extras.map((e) => e.id)], reservation };
}
test("accepting one table of a merged group takes every table with one timestamp", () => {
  const { s, ids } = mergedGroup();
  const next = run(s, { type: "accept", sessionId: ids[1] });
  const taken = next.tableSessions.filter((t) => ids.includes(t.id));
  assert.equal(taken.length, 3);
  assert.ok(taken.every((t) => t.waiterId === DEMO_WAITER.id));
  assert.equal(new Set(taken.map((t) => t.acceptedAt)).size, 1);
  assert.throws(() => run(next, { type: "accept", sessionId: ids[2] }));
});
test("accept-tables on a whole merged group still works and a taken group is refused", () => {
  const { s, ids } = mergedGroup();
  const next = run(s, { type: "accept-tables", sessionIds: ids });
  assert.ok(next.tableSessions.filter((t) => ids.includes(t.id)).every((t) => t.waiterId));
  assert.throws(() => run(next, { type: "accept-tables", sessionIds: ids }));
});
test("a single waiting table is offered one accept button and a group is offered one for all", () => {
  const { s, ids } = mergedGroup();
  const group = selectors.awaitingAcceptance(
    s,
    s.tableSessions.find((t) => t.id === ids[1]),
  );
  assert.deepEqual(group.map((x) => x.id).sort(), [...ids].sort());
});
test("the whole group waits to be accepted in table order", () => {
  const session = (id) => ({ id, tableId: id, billId: "b1", handedOverAt: "x" });
  const s = {
    session: { ...DEMO_WAITER, areaId: undefined },
    tables: ["A08", "A07"].map((id) => ({ id, code: id, status: "OCCUPIED" })),
    tableSessions: ["A08", "A07"].map(session),
    bills: [],
  };
  assert.deepEqual(
    selectors.awaitingAcceptance(s, s.tableSessions[0]).map((x) => x.id),
    ["A07", "A08"],
  );
});

test("table cards and quick filters follow the table status", () => {
  const waiting = seed();
  const session = waiting.tableSessions.find((t) => t.id === pendingId(waiting));
  assert.equal(selectors.tableTone(waiting, session), "waiting");
  assert.equal(selectors.matchesTableFilter(waiting, session, "waiting"), true);
  assert.equal(selectors.matchesTableFilter(waiting, session, "serving"), false);
  assert.equal(selectors.matchesTableFilter(waiting, session, "all"), true);

  const s = submitted();
  const open = s.tableSessions.find((t) => t.id === pendingId(s));
  assert.equal(selectors.tableTone(s, open), "serving");
  const card = selectors.tableCardSummary(s, open);
  const items = selectors.sessionItems(s, open.id);
  assert.equal(card.tables, 1);
  assert.equal(card.code, "A03");
  assert.equal(
    card.unserved,
    items.reduce((n, i) => n + i.quantity, 0),
  );
  assert.equal(card.total, selectors.sessionTotal(s, open.id));
  assert.ok(card.total > 0);

  const done = served();
  assert.equal(
    selectors.tableCardSummary(
      done,
      done.tableSessions.find((t) => t.id === pendingId(done)),
    ).unserved,
    0,
  );
});

test("a merged group card shows its representative table and the number of tables", () => {
  const s = { ...paidGroup(), orders: [], orderItems: [] };
  const card = selectors.tableCardSummary(s, s.tableSessions[0]);
  assert.equal(card.code, "A07");
  assert.equal(card.tables, 3);
  assert.equal(selectors.tableTone(s, s.tableSessions[0]), "idle");
});

test("menu display groups use categories without reclassifying dish ingredients", () => {
  const { categoryGroup, menuDisplayGroup } = require("../.cache/tests/src/features/menu/category-icon.js");
  for (const [name, group] of [
    ["Cua & tôm", "shellfish"], ["Mực & cá", "fish"], ["Lẩu", "hotpot"],
    ["Cơm & mì", "rice"], ["Tráng miệng", "dessert"], ["Bia & rượu", "alcohol"],
    ["Cà phê & trà", "coffee"], ["Nước ép", "water"], ["Dừa tươi", "water"],
  ]) assert.equal(categoryGroup(name), group);
  const source = { id: "special", name: "Đặc sản" };
  assert.equal(menuDisplayGroup("Cua rang", source), "specialty");
  assert.equal(menuDisplayGroup("Mì xào ga", source), "specialty");
  assert.deepEqual(source, { id: "special", name: "Đặc sản" });
  assert.equal(menuDisplayGroup("Cá kho nước dừa", { id: "fish", name: "Mực & cá" }), "fish");
});

test("food filters start with specialty, drinks stay separate and seasonal dishes are hidden", () => {
  const { menuFilters, isDrinkGroup, categoryGroup, visibleMenuItems } = require("../.cache/tests/src/features/menu/category-icon.js");
  const sources = [
    { id: "seasonal", name: "Món theo mùa", visible: false },
    { id: "special", name: "Đặc sản" },
    { id: "shared", name: "Món dùng chung" },
    { id: "drink", name: "Nước ép" },
    { id: "other", name: "Món khác" },
  ];
  const items = sources.slice(1).map((c) => ({ id: c.id, categoryId: c.id, name: c.name, status: "AVAILABLE" }));
  items.push({ id: "old", categoryId: "seasonal", name: "Món cũ", status: "DISCONTINUED" });
  const before = JSON.stringify({ sources, items });
  const filters = menuFilters(items, sources);
  assert.deepEqual(filters.filter((c) => !isDrinkGroup(c.id)).map((c) => c.id), ["all", "specialty", "sharing", "category:other"]);
  assert.deepEqual(filters.filter((c) => isDrinkGroup(c.id)).map((c) => c.id), ["water"]);
  assert.equal(categoryGroup("Món chia sẻ"), "sharing");
  assert.equal(JSON.stringify({ sources, items }), before);
  for (const status of ["AVAILABLE", "SOLD_OUT"]) {
    items[items.length - 1].status = status;
    assert.ok(!menuFilters(items, sources).some((c) => c.id === "category:seasonal"));
    assert.ok(!visibleMenuItems(items, sources).some((i) => i.categoryId === "seasonal"));
  }
});

test("mixed beer and water categories split known drinks and preserve unknown source", () => {
  const { menuDisplayGroup } = require("../.cache/tests/src/features/menu/category-icon.js");
  const source = { id: "mixed", name: "Bia & nước suối" };
  for (const name of ["Nước suối", "Aquafina", "LaVie", "Nước ép cam", "Dừa tươi"])
    assert.equal(menuDisplayGroup(name, source), "water");
  for (const name of ["Tiger", "Heineken", "Bia Sài Gòn", "333"])
    assert.equal(menuDisplayGroup(name, source), "alcohol");
  assert.equal(menuDisplayGroup("Chai đặc biệt", source), "category:mixed");
});
