const RETRY_MS = [500, 1000, 2000, 4000, 8000];

/** Keeps one connection to the server open and subscribed to one belt. */
export function connectToBelt({ url, deviceId, token, onOpen, onClose, onMessage }) {
  let socket;
  let retryTimer;
  let attempts = 0;
  let finished = false;

  function open() {
    const current = new WebSocket(url);
    socket = current;
    current.onopen = () => {
      attempts = 0;
      current.send(JSON.stringify({ type: "CLIENT_SUBSCRIBE", deviceId, token }));
      onOpen();
    };
    current.onmessage = (event) => onMessage(JSON.parse(event.data));
    current.onclose = () => {
      if (finished) return;
      onClose();
      retryTimer = setTimeout(open, RETRY_MS[Math.min(attempts++, RETRY_MS.length - 1)]);
    };
  }

  open();

  return {
    send(message) {
      if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ deviceId, ...message }));
    },
    retryNow() {
      if (socket.readyState !== WebSocket.CLOSED) return;
      clearTimeout(retryTimer);
      open();
    },
    close() {
      finished = true;
      clearTimeout(retryTimer);
      socket.onmessage = null;
      // Closing during the handshake logs a browser error, so wait for it.
      if (socket.readyState === WebSocket.CONNECTING) socket.onopen = () => socket.close();
      else socket.close();
    },
  };
}
