"use strict";
/**
 * server/middleware/logger.js — CORRIGÉ
 *
 * PROBLÈME D'ORIGINE :
 *   Bob broadcastait HTTP_LOG pour CHAQUE requête, y compris :
 *   - GET /api/stats    (polling Alice toutes les 10s)
 *   - GET /api/registry (polling Eve toutes les 30s)
 *   - GET /api/logs     (polling Sniffer)
 *   Ces broadcasts déclenchaient des re-renders dans Eve → qui appelait
 *   de nouvelles requêtes → nouveaux HTTP_LOG → boucle infinie → 31 000 événements.
 *
 * CORRECTIONS :
 *   1. Les routes de lecture/polling (GET /api/registry, /stats, /logs, etc.)
 *      ne sont PAS broadcastées via WebSocket.
 *   2. Seules les routes d'action (POST /api/mint, POST /api/spend) et les
 *      erreurs (4xx, 5xx) génèrent un broadcast HTTP_LOG.
 *   3. Le buffer en mémoire est conservé pour GET /api/logs (Eve peut lire
 *      l'historique manuellement), mais sans broadcast WS.
 */

const { addTxLog } = require("../db");

const httpLogs = [];
const MAX_LOGS = 100;

let broadcast = null;

function setBroadcast(fn) {
  broadcast = fn;
}

function getHttpLogs() {
  return [...httpLogs].slice(0, MAX_LOGS);
}

/**
 * Routes qui NE génèrent PAS de broadcast WebSocket.
 * Ce sont des routes de lecture pure — les broadcaster créait une boucle infinie.
 */
const SILENT_ROUTES = [
  "/api/registry",
  "/api/nullifiers",
  "/api/logs",
  "/api/txlog",
  "/api/stats",
  "/api/health",
  "/api/mempool",
];

function isSilentRoute(url) {
  return SILENT_ROUTES.some(r => url.includes(r));
}

/**
 * Middleware Express
 */
function logger(req, res, next) {
  const start = Date.now();
  const ip    = req.ip || req.connection.remoteAddress || "unknown";

  res.on("finish", () => {
    const duration = Date.now() - start;
    const status   = res.statusCode;
    const method   = req.method;
    const url      = req.originalUrl;

    // Couleur terminal
    const c = status < 300 ? "\x1b[32m" : status < 400 ? "\x1b[33m" : "\x1b[31m";
    const r = "\x1b[0m";
    console.log(`[Bob][HTTP] ${method.padEnd(6)} ${url.padEnd(25)} ${c}${status}${r}  ${duration}ms  ${ip}`);

    // Entrée dans le buffer mémoire (pour GET /api/logs)
    const logEntry = {
      id:          Date.now() + Math.random(),
      ts:          Date.now(),
      method,
      url,
      status,
      duration,
      ip,
      bodySummary: buildBodySummary(req.body, url),
    };

    httpLogs.unshift(logEntry);
    if (httpLogs.length > MAX_LOGS) httpLogs.pop();

    // Broadcast WebSocket UNIQUEMENT pour les actions (POST) et les erreurs
    // Les routes GET de polling sont EXCLUES pour éviter la boucle infinie
    const shouldBroadcast =
      broadcast &&
      !isSilentRoute(url) &&
      (method === "POST" || method === "DELETE" || status >= 400);

    if (shouldBroadcast) {
      broadcast({
        event:    "HTTP_LOG",
        logEntry,
      });
    }
  });

  next();
}

/**
 * Construit un résumé du body pour les logs — jamais s ni r
 */
function buildBodySummary(body, url) {
  if (!body || typeof body !== "object") return null;

  if (url.includes("/mint")) {
    return {
      Chex:           body.Chex ? body.Chex.slice(0, 20) + "…" : null,
      label:          body.label || "",
      rangeProofBits: body.rangeProof?.bits || null,
      s_present:      false,
      r_present:      false,
    };
  }

  if (url.includes("/spend")) {
    return {
      Chex:      body.Chex   ? body.Chex.slice(0, 20)   + "…" : null,
      Ahex:      body.Ahex   ? body.Ahex.slice(0, 20)   + "…" : null,
      e:         body.e      ? body.e.toString().slice(0, 20) + "…" : null,
      z1:        body.z1     ? body.z1.toString().slice(0, 20) + "…" : null,
      z2:        body.z2     ? body.z2.toString().slice(0, 20) + "…" : null,
      serial:    body.serial ? body.serial.slice(0, 20) + "…" : null,
      s_present: "s" in (body || {}),
      r_present: "r" in (body || {}),
    };
  }

  return null;
}

module.exports = { logger, getHttpLogs, setBroadcast };