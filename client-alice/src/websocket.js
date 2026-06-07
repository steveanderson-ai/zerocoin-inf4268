/**
 * client-alice/src/websocket.js
 * Connexion WebSocket avec Bob — événements temps réel
 */

const BOB_WS = "ws://localhost:3000";

let ws          = null;
let listeners   = {};
let reconnectTimer = null;

/**
 * Initialise la connexion WebSocket avec Bob
 */
export function connectToBO() {
  if (ws && ws.readyState === WebSocket.OPEN) return;

  ws = new WebSocket(BOB_WS);

  ws.onopen = () => {
    console.log("[Alice][WS] Connectée à Bob");
    emit("CONNECTION", { status: "connected" });
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
  };

  ws.onmessage = (event) => {
    try {
      const payload = JSON.parse(event.data);
      console.log(`[Alice][WS] Event reçu : ${payload.event}`);
      emit(payload.event, payload);
      emit("ANY", payload); // Listener générique
    } catch (err) {
      console.error("[Alice][WS] Erreur parsing message :", err);
    }
  };

  ws.onerror = (err) => {
    console.error("[Alice][WS] Erreur WebSocket");
    emit("ERROR", { error: "Connexion WebSocket perdue" });
  };

  ws.onclose = () => {
    console.log("[Alice][WS] Déconnectée de Bob — reconnexion dans 3s");
    emit("CONNECTION", { status: "disconnected" });
    reconnectTimer = setTimeout(connectToBO, 3000);
  };
}

/**
 * S'abonne à un événement WebSocket
 * @returns {Function} fonction de désinscription
 */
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
  return ws && ws.readyState === WebSocket.OPEN;
}

export function disconnect() {
  if (reconnectTimer) clearTimeout(reconnectTimer);
  if (ws) ws.close();
}