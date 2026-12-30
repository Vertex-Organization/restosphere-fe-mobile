import { Client, ReconnectionTimeMode } from "@stomp/stompjs";
import { apiBaseUrl, getAccessToken } from "@/features/auth/api";

/**
 * Listens for "something changed" messages. They carry no data: the app loads the workspace again
 * through the REST API. The client reconnects by itself, with a fresh token each time.
 */
export function openStaffChannel(handlers: {
  onChange: () => void;
  onStatus: (connected: boolean) => void;
}) {
  const client = new Client({
    brokerURL: `${apiBaseUrl().replace(/^http/i, "ws")}/ws`,
    connectionTimeout: 10_000,
    reconnectDelay: 1000,
    maxReconnectDelay: 10_000,
    reconnectTimeMode: ReconnectionTimeMode.EXPONENTIAL,
    heartbeatIncoming: 10_000,
    heartbeatOutgoing: 10_000,
    // React Native cuts text frames at the NULL character that ends every STOMP frame.
    forceBinaryWSFrames: true,
    appendMissingNULLonIncoming: true,
    beforeConnect: async () => {
      // A failed refresh leaves the header empty; the server refuses it and the client retries.
      const token = await getAccessToken().catch(() => "");
      client.connectHeaders = { Authorization: `Bearer ${token}` };
    },
    onConnect: () => {
      client.subscribe("/topic/staff", handlers.onChange);
      handlers.onStatus(true);
    },
    onWebSocketClose: () => handlers.onStatus(false),
  });
  let closed = false;
  // `deactivate` finishes later; resuming before that must wait for it.
  let stopping: Promise<void> = Promise.resolve();
  let wanted = true;
  client.activate();
  return {
    pause() {
      wanted = false;
      stopping = client.deactivate();
    },
    resume() {
      wanted = true;
      void stopping.then(() => {
        if (wanted && !closed && !client.active) client.activate();
      });
    },
    close() {
      closed = true;
      void client.deactivate();
    },
  };
}
