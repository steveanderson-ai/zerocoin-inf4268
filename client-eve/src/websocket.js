/**
 * client-eve/src/websocket.js
 * Connexion WebSocket d'Eve vers Bob
 *
 * Eve reçoit exactement les mêmes broadcasts qu'Alice :
 *   MINT_ACCEPTED, SPEND_ACCEPTED, SPEND_REJECTED,
 *   DOUBLE_SPEND_DETECTED, STATS_UPDATE, HTTP_LOG
 *
 * Elle ne reçoit jamais s ni r — ils ne sont pas dans les broadcasts.
 */

const BOB_WS = "ws://localhost:3000";

let ws             = null;
let listeners      = {};
let reconnectTimer = null;

export function connectEve() {
  if (ws && ws.readyState === WebSocket.OPEN) return;

  ws = new WebSocket(BOB_WS);

  ws.onopen = () => {
    console.log("[Eve][WS] Connectée à Bob — observation en cours");
    emit("CONNECTION", { status: "connected" });
    if (reconnectTimer) { clearTimeout(reconnectTimer); reconnectTimer = null; }
  };

  ws.onmessage = (event) => {
    try {
      const payload = JSON.parse(event.data);
      emit(payload.event, payload);
      emit("ANY", payload);
    } catch { /* ignore */ }
  };

  ws.onerror = () => {
    emit("ERROR", { error: "WebSocket perdu" });
  };

  ws.onclose = () => {
    emit("CONNECTION", { status: "disconnected" });
    reconnectTimer = setTimeout(connectEve, 3000);
  };
}

export function onWsEvent(event, fn) {
  if (!listeners[event]) listeners[event] = [];
  listeners[event].push(fn);
  return () => {
    listeners[event] = (listeners[event] || []).filter(f => f !== fn);
  };
}

function emit(event, data) {
  (listeners[event] || []).forEach(fn => fn(data));
}

export function isConnected() {
  return ws?.readyState === WebSocket.OPEN;
}