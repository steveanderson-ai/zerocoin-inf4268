"use strict";
/**
 * server/websocket.js
 * Serveur WebSocket — broadcast temps réel à Alice et Eve
 *
 * Événements émis :
 *  MINT_ACCEPTED        → nouvelle pièce dans le registre
 *  SPEND_ACCEPTED       → pièce dépensée, serial nullifié
 *  SPEND_REJECTED       → preuve invalide
 *  DOUBLE_SPEND_DETECTED → tentative de double dépense
 *  HTTP_LOG             → requête HTTP loguée (pour Eve/sniffer)
 *  STATS_UPDATE         → statistiques globales mises à jour
 */

const { WebSocketServer } = require("ws");

let wss = null;
const clients = new Set();

/**
 * Initialise le serveur WebSocket sur le serveur HTTP existant
 */
function initWebSocket(httpServer) {
  wss = new WebSocketServer({ server: httpServer });

  wss.on("connection", (ws, req) => {
    const ip = req.socket.remoteAddress || "unknown";
    clients.add(ws);
    console.log(`[Bob][WS] Client connecté — ${ip} — total: ${clients.size}`);

    // Envoyer l'état initial au nouveau client
    ws.send(JSON.stringify({
      event: "CONNECTED",
      message: "Connecté au nœud Bob ZeroCoin",
      timestamp: Date.now(),
    }));

    ws.on("close", () => {
      clients.delete(ws);
      console.log(`[Bob][WS] Client déconnecté — total: ${clients.size}`);
    });

    ws.on("error", (err) => {
      console.error(`[Bob][WS] Erreur client : ${err.message}`);
      clients.delete(ws);
    });
  });

  console.log("[Bob][WS] Serveur WebSocket prêt");
  return wss;
}

/**
 * Broadcast un événement à tous les clients connectés
 */
function broadcast(payload) {
  if (!wss) return;

  const message = JSON.stringify({
    ...payload,
    timestamp: Date.now(),
  });

  let sent = 0;
  for (const client of clients) {
    if (client.readyState === 1) { // OPEN
      try {
        client.send(message);
        sent++;
      } catch (err) {
        console.error(`[Bob][WS] Erreur envoi : ${err.message}`);
        clients.delete(client);
      }
    }
  }

  if (sent > 0) {
    console.log(`[Bob][WS] Broadcast "${payload.event}" → ${sent} client(s)`);
  }
}

/**
 * Événements spécifiques — fonctions d'aide pour chaque type
 */

function broadcastMintAccepted({ id, Chex, label, rangeProofBits, ip }) {
  broadcast({
    event:         "MINT_ACCEPTED",
    id,
    Chex,
    label,
    rangeProofBits,
    ip,
  });
}

function broadcastSpendAccepted({ Chex, serial, proofId, ip }) {
  broadcast({
    event:  "SPEND_ACCEPTED",
    Chex,
    serial,
    proofId,
    ip,
  });
}

function broadcastSpendRejected({ Chex, serial, reason, proofId, ip }) {
  broadcast({
    event:  "SPEND_REJECTED",
    Chex,
    serial,
    reason,
    proofId,
    ip,
  });
}

function broadcastDoubleSpend({ Chex, serial, ip }) {
  broadcast({
    event:  "DOUBLE_SPEND_DETECTED",
    Chex,
    serial,
    ip,
    alert: "⚠️ Tentative de double dépense détectée et bloquée",
  });
}

function broadcastStatsUpdate(stats) {
  broadcast({
    event: "STATS_UPDATE",
    stats,
  });
}

function getConnectedCount() {
  return clients.size;
}

module.exports = {
  initWebSocket,
  broadcast,
  broadcastMintAccepted,
  broadcastSpendAccepted,
  broadcastSpendRejected,
  broadcastDoubleSpend,
  broadcastStatsUpdate,
  getConnectedCount,
};