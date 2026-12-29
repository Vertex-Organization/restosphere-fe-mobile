import {
  createContext,
  useContext,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { AppState } from "react-native";
import * as authentication from "@/features/auth/api";
import type { DraftItem } from "@/features/orders/types";
import type { ReceptionCommand, ReceptionState } from "@/features/reservations/types";
import { canOrder } from "@/features/waiter/selectors";
import type { OpenTablesInput, WaiterCommand } from "@/features/waiter/types";
import { openStaffChannel } from "./realtime";
import { draftCommand, projectDrafts, type DraftEdit } from "./draft-edits";
import {
  changeSession,
  loadWorkspace,
  mapSnapshot,
  openWaiterTables,
  sendCommand,
  type SessionChange,
  type Snapshot,
} from "./workspace-api";

const emptyState = (): ReceptionState => ({
  version: 1,
  serviceVersion: 1,
  seedDay: "",
  nextId: 0,
  settings: { bufferMinutes: 0, noShowMinutes: 0 },
  session: null,
  areas: [],
  tables: [],
  reservations: [],
  notifications: [],
  assignments: [],
  employees: [],
  tableSessions: [],
  menuCategories: [],
  menuItems: [],
  orders: [],
  orderItems: [],
  drafts: [],
  bills: [],
  waiterNotifications: [],
  requests: [],
  outbox: [],
});
interface Store {
  state: ReceptionState;
  ready: boolean;
  now: Date;
  storageError: string;
  notice: string;
  busy: boolean;
  draftError: { sessionId: string; message: string } | null;
  addDraft(sessionId: string, menuItemId: string): void;
  adjustDraft(draft: DraftItem, delta: number | "remove"): void;
  saveDraftNote(draft: DraftItem, note: string): void;
  signIn(username: string, password: string): Promise<void>;
  signOut(): Promise<void>;
  run(command: ReceptionCommand): Promise<string | undefined>;
  runWaiter(command: WaiterCommand): Promise<void>;
  openTables(input: OpenTablesInput): Promise<string>;
  changeSession(command: SessionChange): Promise<void>;
  dismissNotice(): void;
  /** Remember that this waiter is helping with another waiter's tables. */
  assist(sessionIds: string[]): void;
  retrySave(): void;
}
const Context = createContext<Store | null>(null);
/** How long a notice stays before it hides by itself. */
const NOTICE_VISIBLE_MS = 5000;
const POLL_MS = 15000;
/** Safety net while the push channel works, in case one message was lost. */
const POLL_CONNECTED_MS = 30000;
/** One action often saves in several steps; wait briefly so they cause a single reload. */
const COALESCE_MS = 200;
const RETRY_MS = 500;
/** Checked often, so a poll is never late by most of an interval after an announced reload. */
const TICK_MS = 1000;
export function AppProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState(emptyState);
  const current = useRef(state);
  const generation = useRef(0);
  const pending = useRef(false);
  const refreshing = useRef(false);
  const connected = useRef(false);
  const lastRefresh = useRef(0);
  const reloadTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const draftEdits = useRef(new Map<string, DraftEdit>());
  const draftTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const draftSync = useRef<Promise<void> | undefined>(undefined);
  const nextDraft = useRef(0);
  const draftNeedsRefresh = useRef(false);
  const [optimisticEdits, setOptimisticEdits] = useState<DraftEdit[]>([]);
  const [draftError, setDraftError] = useState<Store["draftError"]>(null);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(new Date());
  const [storageError, setStorageError] = useState("");
  const [notice, setNoticeText] = useState("");
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  /** Every notice hides by itself; tapping it still closes it sooner. */
  function setNotice(text: string) {
    clearTimeout(noticeTimer.current);
    setNoticeText(text);
    if (text) noticeTimer.current = setTimeout(() => setNoticeText(""), NOTICE_VISIBLE_MS);
  }
  function commit(next: ReceptionState) {
    current.current = next;
    setState(next);
  }
  function apply(data: Snapshot) {
    const session = current.current.session;
    if (!session) return;
    const mapped = mapSnapshot(data, session.id);
    const employee = mapped.employees.find((e) => e.id === session.id);
    commit({
      ...mapped,
      assisting: current.current.assisting,
      session: employee
        ? {
            ...session,
            shift: employee.shift,
            shiftStartsAt: employee.shiftStartsAt,
            areaId: employee.areaId,
          }
        : session,
    });
  }
  function assist(sessionIds: string[]) {
    const assisting = new Set([...(current.current.assisting ?? []), ...sessionIds]);
    commit({ ...current.current, assisting: [...assisting] });
  }
  function publishDraftEdits() {
    setOptimisticEdits([...draftEdits.current.values()]);
  }
  function clearDraftTimer() {
    clearTimeout(draftTimer.current);
    draftTimer.current = undefined;
  }

  function flushDrafts() {
    clearDraftTimer();
    if (draftSync.current) return draftSync.current;
    if (!draftEdits.current.size) return;

    const attempt = ++generation.current;
    async function sync() {
      let sessionId = "";
      try {
        while (attempt === generation.current) {
          const entry = draftEdits.current.entries().next().value;
          if (!entry) break;
          const [key, edit] = entry;
          sessionId = edit.draft.sessionId;
          const before = current.current.drafts;
          const value = draftCommand(edit, before);
          if (value) {
            const result = await sendCommand(value);
            if (attempt !== generation.current) throw new Error("Phiên đăng nhập đã thay đổi.");
            if (edit.temporary) {
              const createdRows = result.data.drafts.filter(
                (item) =>
                  item.sessionId === sessionId &&
                  item.waiterId === edit.draft.waiterId &&
                  item.menuItemId === edit.draft.menuItemId &&
                  !item.preorder &&
                  !item.note &&
                  !before.some((saved) => saved.id === item.id),
              );
              if (createdRows.length !== 1) throw new Error("Không xác định được món vừa thêm.");
              const [created] = createdRows;
              const latest = draftEdits.current.get(key) ?? edit;
              draftEdits.current.delete(key);
              draftEdits.current.set(created.id, { ...latest, draft: created, temporary: false });
            }
            apply(result.data);
          }
          if (draftEdits.current.get(key) === edit) draftEdits.current.delete(key);
          publishDraftEdits();
        }
      } catch (e) {
        if (attempt === generation.current) {
          const message = `Chưa lưu hết thay đổi trong giỏ. ${(e as Error).message}`;
          draftNeedsRefresh.current = true;
          setDraftError({ sessionId, message });
          draftEdits.current.clear();
          publishDraftEdits();
          try {
            const data = await loadWorkspace();
            if (attempt === generation.current) {
              apply(data);
              draftNeedsRefresh.current = false;
              setStorageError("");
            }
          } catch {
            if (attempt === generation.current)
              setStorageError("Chưa kiểm tra được giỏ trên máy chủ. Hãy tải lại để tiếp tục.");
          }
          throw new Error(message);
        }
        throw e;
      }
    }

    const work = sync().finally(() => {
      if (draftSync.current === work) draftSync.current = undefined;
    });
    draftSync.current = work;
    return work;
  }

  function queueDraft(draft: DraftItem, quantity: number, note = draft.note) {
    if (pending.current || draftNeedsRefresh.current) return;
    const session = current.current.tableSessions.find((item) => item.id === draft.sessionId);
    if (!session || !canOrder(current.current, session)) return;
    const queued = draftEdits.current.get(draft.id);
    draftEdits.current.set(draft.id, {
      draft,
      temporary: queued?.temporary ?? !current.current.drafts.some((item) => item.id === draft.id),
      quantity,
      note,
    });
    setDraftError(null);
    setNotice("");
    publishDraftEdits();
    if (draftSync.current) return;
    clearDraftTimer();
    draftTimer.current = setTimeout(() => {
      void flushDrafts()?.catch(() => {});
    }, 250);
  }

  function visibleDrafts() {
    return projectDrafts(current.current.drafts, draftEdits.current.values());
  }
  function addDraft(sessionId: string, menuItemId: string) {
    const { session, menuItems } = current.current;
    if (
      !session ||
      !menuItems.some((item) => item.id === menuItemId && item.status === "AVAILABLE")
    )
      return;
    const rows = visibleDrafts().filter(
      (item) =>
        item.sessionId === sessionId &&
        item.waiterId === session.id &&
        item.menuItemId === menuItemId,
    );
    if (rows.reduce((total, item) => total + item.quantity, 0) >= 99) return;
    const draft = rows.find((item) => !item.preorder && !item.note) ?? {
      id: `pending-draft-${++nextDraft.current}`,
      sessionId,
      waiterId: session.id,
      menuItemId,
      quantity: 0,
      note: "",
    };
    queueDraft(draft, draft.quantity + 1);
  }
  function adjustDraft(draft: DraftItem, delta: number | "remove") {
    const latest = visibleDrafts().find((item) => item.id === draft.id);
    if (!latest) return;
    const quantity = delta === "remove" ? 0 : latest.quantity + delta;
    if (quantity >= (latest.preorder ? 1 : 0) && quantity <= 99) queueDraft(latest, quantity);
  }
  function saveDraftNote(draft: DraftItem, note: string) {
    const latest = visibleDrafts().find((item) => item.id === draft.id);
    if (latest) queueDraft(latest, latest.quantity, note.trim());
  }
  async function refresh() {
    if (!current.current.session || pending.current || draftSync.current || refreshing.current)
      return;
    refreshing.current = true;
    lastRefresh.current = Date.now();
    const attempt = generation.current;
    try {
      const data = await loadWorkspace();
      if (attempt !== generation.current || pending.current) return;
      apply(data);
      draftNeedsRefresh.current = false;
      setStorageError("");
    } catch (e) {
      if (attempt === generation.current) setStorageError((e as Error).message);
    } finally {
      refreshing.current = false;
    }
  }
  const poll = useEffectEvent(() => {
    const interval = connected.current ? POLL_CONNECTED_MS : POLL_MS;
    if (Date.now() - lastRefresh.current >= interval - 500) void refresh();
  });
  const reloadWhenIdle = useEffectEvent(() => {
    if (!current.current.session) return true;
    if (pending.current || draftSync.current || refreshing.current) return false;
    void refresh();
    return true;
  });
  const staffId = state.session?.id;
  useEffect(() => {
    if (!staffId) return;
    /** Reload after a change elsewhere; wait while a save or an older load is still running. */
    const reloadSoon = (delay: number) => {
      if (reloadTimer.current !== undefined) return;
      reloadTimer.current = setTimeout(() => {
        reloadTimer.current = undefined;
        if (!reloadWhenIdle()) reloadSoon(RETRY_MS);
      }, delay);
    };
    const channel = openStaffChannel({
      onChange: () => reloadSoon(COALESCE_MS),
      onStatus: (next) => {
        connected.current = next;
        // Changes made while disconnected were not announced to this device.
        if (next) reloadSoon(0);
      },
    });
    const appState = AppState.addEventListener("change", (next) => {
      // The system suspends sockets in the background, so close it and catch up on return.
      if (next === "background") channel.pause();
      else if (next === "active") {
        channel.resume();
        reloadSoon(0);
      }
    });
    return () => {
      appState.remove();
      channel.close();
      connected.current = false;
      clearTimeout(reloadTimer.current);
      reloadTimer.current = undefined;
    };
  }, [staffId]);
  useEffect(() => {
    const clock = setInterval(() => setNow(new Date()), POLL_MS);
    const timer = setInterval(poll, TICK_MS);
    return () => {
      clearInterval(clock);
      clearInterval(timer);
      clearTimeout(draftTimer.current);
      clearTimeout(noticeTimer.current);
    };
  }, []);
  async function signIn(username: string, password: string) {
    const attempt = ++generation.current;
    const staff = await authentication.signIn(username, password);
    try {
      const data = await loadWorkspace();
      if (attempt !== generation.current) return;
      const mapped = mapSnapshot(data, staff.id);
      const employee = mapped.employees.find((e) => e.id === staff.id);
      commit({
        ...mapped,
        session: {
          ...staff,
          shift: employee?.shift ?? staff.shift,
          shiftStartsAt: employee?.shiftStartsAt,
          areaId: employee?.areaId,
        },
      });
      setStorageError("");
    } catch (e) {
      await authentication.signOut().catch(() => {});
      throw e;
    }
  }
  async function signOut() {
    generation.current++;
    clearDraftTimer();
    draftSync.current = undefined;
    draftNeedsRefresh.current = false;
    draftEdits.current.clear();
    publishDraftEdits();
    setDraftError(null);
    commit(emptyState());
    setStorageError("");
    setNotice("");
    try {
      await authentication.signOut();
    } catch {
      setNotice("Đã đăng xuất trên thiết bị. Không thể thu hồi phiên trên máy chủ.");
    }
  }
  async function command(value: ReceptionCommand | WaiterCommand) {
    if (pending.current) throw new Error("Đang gửi thao tác. Vui lòng chờ.");
    if (!current.current.session) throw new Error("Vui lòng đăng nhập lại.");
    pending.current = true;
    setBusy(true);
    setNotice("");
    try {
      const syncing = flushDrafts();
      if (syncing) await syncing;
      if (value.type === "submit" && draftNeedsRefresh.current)
        throw new Error("Hãy tải lại giỏ món trước khi gửi bếp.");
      const attempt = ++generation.current;
      const result = await sendCommand(value);
      if (attempt !== generation.current) throw new Error("Phiên đăng nhập đã thay đổi.");
      apply(result.data);
      setStorageError("");
      if (
        !["read", "read-notification", "add-draft", "edit-draft", "remove-draft"].includes(
          value.type,
        )
      )
        setNotice(result.summary);
      return result.reservationId;
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  async function updateSession<T>(request: () => Promise<{ data: Snapshot; result: T }>) {
    if (pending.current) throw new Error("Đang gửi thao tác. Vui lòng chờ.");
    if (!current.current.session) throw new Error("Vui lòng đăng nhập lại.");
    pending.current = true;
    setBusy(true);
    try {
      const syncing = flushDrafts();
      if (syncing) await syncing;
      const attempt = ++generation.current;
      const { data, result } = await request();
      if (attempt !== generation.current) throw new Error("Phiên đăng nhập đã thay đổi.");
      apply(data);
      setStorageError("");
      return result;
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  return (
    <Context.Provider
      value={{
        state: optimisticEdits.length
          ? { ...state, drafts: projectDrafts(state.drafts, optimisticEdits) }
          : state,
        ready: true,
        now,
        storageError,
        notice,
        busy,
        draftError,
        addDraft,
        adjustDraft,
        saveDraftNote,
        signIn,
        signOut,
        run: command,
        runWaiter: async (value) => {
          await command(value);
        },
        openTables: async (value) => {
          setNotice("");
          const id = await updateSession(async () => {
            const { data, sessionId } = await openWaiterTables(value);
            return { data, result: sessionId };
          });
          setNotice("Đã mở bàn.");
          return id;
        },
        changeSession: async (value) => {
          await updateSession(async () => ({
            data: await changeSession(value),
            result: undefined,
          }));
        },
        dismissNotice: () => setNotice(""),
        assist,
        retrySave: () => {
          void refresh();
        },
      }}
    >
      {children}
    </Context.Provider>
  );
}
export function useApp() {
  const store = useContext(Context);
  if (!store) throw new Error("AppProvider is missing");
  return store;
}
