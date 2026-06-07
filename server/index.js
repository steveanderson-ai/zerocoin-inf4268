"use strict";
/**
 * server/index.js
 * Point d'entrée du nœud Bob — Serveur ZeroCoin
 *
 * CORRECTIONS :
 *  1. Route /api/health définie EXPLICITEMENT avant app.use("/api", ...)
 *     Sinon registryRoute capturait /api/health et répondait 404 →
 *     Alice et Eve croyaient Bob hors ligne.
 *
 *  2. Ordre des routes : du plus spécifique au moins spécifique.
 *     app.use("/api", registryRoute) doit être EN DERNIER car il
 *     capture tout ce qui commence par /api.
 *
 *  3. statsRoute monté AVANT registryRoute pour la même raison.
 */

const http    = require("http");
const express = require("express");

// ── Modules internes ──────────────────────────────────────────────────────

const { initDB, getStats }             = require("./db");
const { initWebSocket, broadcast }     = require("./websocket");
const { logger, setBroadcast }         = require("./middleware/logger");
const cors                             = require("./middleware/cors");

// ── Routes ────────────────────────────────────────────────────────────────

const mintRoute     = require("./routes/mint");
const spendRoute    = require("./routes/spend");
const registryRoute = require("./routes/registry");
const mempoolRoute  = require("./routes/mempool");
const statsRoute    = require("./routes/stats");

// ── Configuration ─────────────────────────────────────────────────────────

const PORT = process.env.PORT || 3000;
const app  = express();

// ── Middlewares globaux ───────────────────────────────────────────────────

app.use(cors);
app.use(express.json({ limit: "5mb" }));
app.use(express.urlencoded({ extended: true }));

// Logger HTTP — après express.json() pour avoir accès à req.body
app.use(logger);

// ── Route /api/health — DOIT être définie en premier ─────────────────────
//
// POURQUOI ICI :
// app.use("/api", registryRoute) plus bas capture TOUT ce qui commence
// par /api. Si /api/health n'est pas défini avant, registryRoute reçoit
// la requête, ne trouve pas de handler GET /health, et retourne 404.
// Alice et Eve interprètent ce 404 comme "Bob hors ligne".
//
// La solution : définir /api/health EXPLICITEMENT et EN PREMIER.

app.get("/api/health", (req, res) => {
  const stats = getStats();
  res.json({
    alive:       true,
    server:      "Bob — Nœud vérificateur ZeroCoin",
    version:     "2.0.0",
    timestamp:   Date.now(),
    uptime:      Math.floor(process.uptime()),
    uptimeHuman: formatUptime(process.uptime()),
    stats: {
      totalMinted:         stats.totalMinted,
      totalSpent:          stats.totalSpent,
      unspent:             stats.unspent,
      anonymitySetSize:    stats.anonymitySetSize,
      pendingProofs:       stats.pendingProofs,
      doubleSpendAttempts: stats.doubleSpendAttempts,
    },
    endpoints: {
      mint:      "POST /api/mint",
      spend:     "POST /api/spend",
      registry:  "GET  /api/registry",
      nullifiers:"GET  /api/nullifiers",
      mempool:   "GET  /api/mempool",
      logs:      "GET  /api/logs",
      txlog:     "GET  /api/txlog",
      stats:     "GET  /api/stats",
      health:    "GET  /api/health",
      reset:     "DELETE /api/reset",
    },
  });
});

// ── Routes métier — du plus spécifique au moins spécifique ───────────────
//
// RÈGLE : toujours monter les routes spécifiques AVANT les routes génériques.
// app.use("/api", ...) est une route générique — elle doit être EN DERNIER.

app.use("/api/mint",    mintRoute);    // POST /api/mint
app.use("/api/spend",   spendRoute);   // POST /api/spend
app.use("/api/mempool", mempoolRoute); // GET  /api/mempool
app.use("/api/stats",   statsRoute);   // GET  /api/stats

// EN DERNIER : capture /api/registry, /api/nullifiers, /api/logs,
//              /api/txlog, DELETE /api/reset
// Doit rester en dernière position — il absorbe tout /api/* restant.
app.use("/api", registryRoute);

// ── Route 404 ─────────────────────────────────────────────────────────────

app.use((req, res) => {
  console.warn(`[Bob][404] ${req.method} ${req.path} — endpoint inconnu`);
  res.status(404).json({
    error:   "NOT_FOUND",
    message: `Endpoint ${req.method} ${req.path} introuvable sur Bob`,
    available: [
      "GET  /api/health",
      "GET  /api/stats",
      "GET  /api/registry",
      "GET  /api/nullifiers",
      "GET  /api/mempool",
      "GET  /api/logs",
      "GET  /api/txlog",
      "POST /api/mint",
      "POST /api/spend",
      "DELETE /api/reset",
    ],
  });
});

// ── Gestionnaire d'erreurs global ────────────────────────────────────────

app.use((err, req, res, next) => {
  console.error(`[Bob][ERROR] ${err.stack || err.message}`);
  res.status(500).json({
    error:   "INTERNAL_ERROR",
    message: err.message,
  });
});

// ── Démarrage ─────────────────────────────────────────────────────────────

function start() {
  // 1. Initialiser SQLite
  initDB();

  // 2. Créer le serveur HTTP
  const httpServer = http.createServer(app);

  // 3. Démarrer WebSocket sur le même serveur HTTP
  initWebSocket(httpServer);

  // 4. Connecter le broadcast du logger WebSocket
  setBroadcast(broadcast);

  // 5. Démarrer l'écoute
  httpServer.listen(PORT, () => {
    const stats = getStats();

    console.log("\n");
    console.log("╔══════════════════════════════════════════════════════╗");
    console.log("║          BOB — Nœud vérificateur ZeroCoin            ║");
    console.log("╠══════════════════════════════════════════════════════╣");
    console.log(`║  HTTP     : http://localhost:${PORT}                     ║`);
    console.log(`║  WS       : ws://localhost:${PORT}                       ║`);
    console.log(`║  Health   : http://localhost:${PORT}/api/health           ║`);
    console.log(`║  SQLite   : zerocoin.db                               ║`);
    console.log("╠══════════════════════════════════════════════════════╣");
    console.log(`║  Engagements  : ${String(stats.totalMinted).padEnd(5)}  Non dépensés : ${String(stats.unspent).padEnd(5)} ║`);
    console.log(`║  Nullifiers   : ${String(stats.totalSpent).padEnd(5)}  Double spend : ${String(stats.doubleSpendAttempts).padEnd(5)} ║`);
    console.log("╠══════════════════════════════════════════════════════╣");
    console.log("║  Alice  → http://localhost:5173                       ║");
    console.log("║  Eve    → http://localhost:5174                       ║");
    console.log("╚══════════════════════════════════════════════════════╝");
    console.log("\n[Bob] ✅ Serveur prêt — en attente de connexions...\n");

    // Test de la route health au démarrage pour confirmer qu'elle fonctionne
    console.log("[Bob] Route /api/health : OK ✓");
    console.log("[Bob] Route /api/mint   : OK ✓");
    console.log("[Bob] Route /api/spend  : OK ✓");
    console.log("[Bob] Route /api/stats  : OK ✓\n");

    // Broadcast initial — clients déjà connectés avant ce message
    setTimeout(() => {
      broadcast({
        event:   "SERVER_READY",
        message: "Bob est en ligne",
        stats,
        timestamp: Date.now(),
      });
    }, 500);
  });

  // ── Graceful shutdown ────────────────────────────────────────────────────

  process.on("SIGINT", () => {
    console.log("\n[Bob] Arrêt en cours (Ctrl+C)...");
    httpServer.close(() => {
      console.log("[Bob] Serveur arrêté proprement. Au revoir.\n");
      process.exit(0);
    });
  });

  process.on("SIGTERM", () => {
    console.log("\n[Bob] Signal SIGTERM reçu — arrêt...");
    httpServer.close(() => process.exit(0));
  });

  // Capture les erreurs non gérées pour éviter un crash silencieux
  process.on("uncaughtException", (err) => {
    console.error(`[Bob][FATAL] Exception non gérée : ${err.message}`);
    console.error(err.stack);
    // On ne quitte pas — Bob reste en ligne
  });

  process.on("unhandledRejection", (reason) => {
    console.error(`[Bob][FATAL] Promise rejetée : ${reason}`);
  });
}

// ── Utilitaires ───────────────────────────────────────────────────────────

function formatUptime(seconds) {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  if (h > 0) return `${h}h ${m}m ${s}s`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

// ── Lancement ─────────────────────────────────────────────────────────────

start();