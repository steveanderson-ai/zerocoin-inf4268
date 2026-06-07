"use strict";
/**
 * server/db.js
 * Base de données SQLite — persistance complète de Bob
 *
 * 4 tables :
 *  - commitments : engagements publics C
 *  - nullifiers  : serials dépensés (anti-double-spend)
 *  - mempool     : preuves reçues en attente ou traitées
 *  - tx_log      : journal immuable de toutes les opérations
 */

const Database = require("better-sqlite3");
const path     = require("path");
const { randomUUID } = require("crypto");

// Chemin de la base de données
const DB_PATH = path.join(__dirname, "zerocoin.db");

let db;

/**
 * Initialise la base de données et crée les tables si elles n'existent pas
 */
function initDB() {
  db = new Database(DB_PATH);

  // Performance : WAL mode pour les lectures concurrentes
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");

  // ── Table des engagements publics ──
  db.exec(`
    CREATE TABLE IF NOT EXISTS commitments (
      id          TEXT PRIMARY KEY,
      Chex        TEXT NOT NULL UNIQUE,
      range_proof TEXT,
      label       TEXT DEFAULT '',
      timestamp   INTEGER NOT NULL,
      spent       INTEGER DEFAULT 0,
      spent_at    INTEGER,
      ip          TEXT DEFAULT ''
    );
  `);

  // ── Table des nullifiers (anti-double-spend) ──
  db.exec(`
    CREATE TABLE IF NOT EXISTS nullifiers (
      serial    TEXT PRIMARY KEY,
      Chex      TEXT NOT NULL,
      added_at  INTEGER NOT NULL,
      ip        TEXT DEFAULT ''
    );
  `);

  // ── Table du mempool (preuves reçues) ──
  db.exec(`
    CREATE TABLE IF NOT EXISTS mempool (
      id           TEXT PRIMARY KEY,
      Chex         TEXT NOT NULL,
      Ahex         TEXT NOT NULL,
      e            TEXT NOT NULL,
      z1           TEXT NOT NULL,
      z2           TEXT NOT NULL,
      serial       TEXT NOT NULL,
      montant      INTEGER,
      ctx          TEXT DEFAULT '',
      submitted_at INTEGER NOT NULL,
      status       TEXT DEFAULT 'PENDING',
      reason       TEXT,
      verified_at  INTEGER,
      ip           TEXT DEFAULT ''
    );
  `);

  // ── Journal des transactions ──
  db.exec(`
    CREATE TABLE IF NOT EXISTS tx_log (
      txid      TEXT PRIMARY KEY,
      type      TEXT NOT NULL,
      Chex      TEXT,
      serial    TEXT,
      label     TEXT,
      reason    TEXT,
      ip        TEXT DEFAULT '',
      ts        INTEGER NOT NULL
    );
  `);

  console.log(`[Bob][DB] SQLite initialisé — ${DB_PATH}`);
  logStats();

  return db;
}

// ── Statistiques ──────────────────────────────────────────────────────────

function logStats() {
  const totalCommits  = db.prepare("SELECT COUNT(*) as n FROM commitments").get().n;
  const totalNulls    = db.prepare("SELECT COUNT(*) as n FROM nullifiers").get().n;
  const totalPending  = db.prepare("SELECT COUNT(*) as n FROM mempool WHERE status='PENDING'").get().n;
  console.log(`[Bob][DB] ${totalCommits} engagements | ${totalNulls} nullifiers | ${totalPending} en attente`);
}

// ── COMMITMENTS ───────────────────────────────────────────────────────────

const stmtInsertCommitment = () => db.prepare(`
  INSERT INTO commitments (id, Chex, range_proof, label, timestamp, ip)
  VALUES (@id, @Chex, @range_proof, @label, @timestamp, @ip)
`);

const stmtFindCommitment = () => db.prepare(
  "SELECT * FROM commitments WHERE Chex = ?"
);

const stmtGetAllCommitments = () => db.prepare(
  "SELECT id, Chex, range_proof, label, timestamp, spent, spent_at FROM commitments ORDER BY timestamp DESC"
);

const stmtMarkSpent = () => db.prepare(
  "UPDATE commitments SET spent = 1, spent_at = ? WHERE Chex = ?"
);

function addCommitment({ id, Chex, rangeProof, label, ip }) {
  const now = Date.now();
  stmtInsertCommitment().run({
    id:          id || randomUUID(),
    Chex,
    range_proof: rangeProof ? JSON.stringify(rangeProof) : null,
    label:       label || "",
    timestamp:   now,
    ip:          ip || "",
  });
  addTxLog({ type: "MINT", Chex, label, ip });
  return now;
}

function findCommitment(Chex) {
  const row = stmtFindCommitment().get(Chex);
  if (!row) return null;
  return {
    ...row,
    rangeProof: row.range_proof ? JSON.parse(row.range_proof) : null,
    spent: row.spent === 1,
  };
}

function getAllCommitments() {
  return stmtGetAllCommitments().all().map(row => ({
    ...row,
    rangeProof: row.range_proof ? JSON.parse(row.range_proof) : null,
    spent: row.spent === 1,
  }));
}

function markCommitmentSpent(Chex) {
  stmtMarkSpent().run(Date.now(), Chex);
}

// ── NULLIFIERS ────────────────────────────────────────────────────────────

const stmtInsertNullifier = () => db.prepare(`
  INSERT OR IGNORE INTO nullifiers (serial, Chex, added_at, ip)
  VALUES (@serial, @Chex, @added_at, @ip)
`);

const stmtIsNullified = () => db.prepare(
  "SELECT serial FROM nullifiers WHERE serial = ?"
);

const stmtGetAllNullifiers = () => db.prepare(
  "SELECT * FROM nullifiers ORDER BY added_at DESC"
);

function addNullifier({ serial, Chex, ip }) {
  stmtInsertNullifier().run({
    serial,
    Chex,
    added_at: Date.now(),
    ip: ip || "",
  });
  markCommitmentSpent(Chex);
  addTxLog({ type: "NULLIFIER_ADDED", Chex, serial, ip });
}

function isNullified(serial) {
  return !!stmtIsNullified().get(serial);
}

function getAllNullifiers() {
  return stmtGetAllNullifiers().all();
}

// ── MEMPOOL ───────────────────────────────────────────────────────────────

const stmtInsertMempool = () => db.prepare(`
  INSERT INTO mempool (id, Chex, Ahex, e, z1, z2, serial, montant, ctx, submitted_at, ip)
  VALUES (@id, @Chex, @Ahex, @e, @z1, @z2, @serial, @montant, @ctx, @submitted_at, @ip)
`);

const stmtUpdateMempool = () => db.prepare(`
  UPDATE mempool SET status = @status, reason = @reason, verified_at = @verified_at
  WHERE id = @id
`);

const stmtGetMempool = () => db.prepare(
  "SELECT * FROM mempool ORDER BY submitted_at DESC"
);

const stmtGetPendingMempool = () => db.prepare(
  "SELECT * FROM mempool WHERE status = 'PENDING' ORDER BY submitted_at ASC"
);

function addToMempool({ id, Chex, Ahex, e, z1, z2, serial, montant, ctx, ip }) {
  stmtInsertMempool().run({
    id:           id || randomUUID(),
    Chex, Ahex, e, z1, z2, serial,
    montant:      montant || null,
    ctx:          ctx || "",
    submitted_at: Date.now(),
    ip:           ip || "",
  });
}

function updateMempoolEntry({ id, status, reason }) {
  stmtUpdateMempool().run({
    id,
    status,
    reason: reason || null,
    verified_at: Date.now(),
  });
}

function getMempool() {
  return stmtGetMempool().all();
}

function getPendingMempool() {
  return stmtGetPendingMempool().all();
}

// ── TX LOG ────────────────────────────────────────────────────────────────

const stmtInsertTxLog = () => db.prepare(`
  INSERT INTO tx_log (txid, type, Chex, serial, label, reason, ip, ts)
  VALUES (@txid, @type, @Chex, @serial, @label, @reason, @ip, @ts)
`);

const stmtGetTxLog = () => db.prepare(
  "SELECT * FROM tx_log ORDER BY ts DESC LIMIT 100"
);

function addTxLog({ type, Chex, serial, label, reason, ip }) {
  stmtInsertTxLog().run({
    txid:   randomUUID(),
    type,
    Chex:   Chex || null,
    serial: serial || null,
    label:  label || null,
    reason: reason || null,
    ip:     ip || "",
    ts:     Date.now(),
  });
}

function getTxLog() {
  return stmtGetTxLog().all();
}

// ── STATS ─────────────────────────────────────────────────────────────────

function getStats() {
  const totalMinted  = db.prepare("SELECT COUNT(*) as n FROM commitments").get().n;
  const totalSpent   = db.prepare("SELECT COUNT(*) as n FROM nullifiers").get().n;
  const unspent      = db.prepare("SELECT COUNT(*) as n FROM commitments WHERE spent = 0").get().n;
  const pending      = db.prepare("SELECT COUNT(*) as n FROM mempool WHERE status='PENDING'").get().n;
  const doubleSpends = db.prepare("SELECT COUNT(*) as n FROM tx_log WHERE type='DOUBLE_SPEND_REJECTED'").get().n;

  return {
    totalMinted,
    totalSpent,
    unspent,
    anonymitySetSize: unspent,
    pendingProofs: pending,
    doubleSpendAttempts: doubleSpends,
  };
}

// ── RESET ─────────────────────────────────────────────────────────────────

function resetAll() {
  db.exec("DELETE FROM commitments");
  db.exec("DELETE FROM nullifiers");
  db.exec("DELETE FROM mempool");
  db.exec("DELETE FROM tx_log");
  console.log("[Bob][DB] Base de données réinitialisée");
}

// ── Export ────────────────────────────────────────────────────────────────

module.exports = {
  initDB,
  getStats,
  resetAll,
  addTxLog,
  getTxLog,
  // Commitments
  addCommitment,
  findCommitment,
  getAllCommitments,
  markCommitmentSpent,
  // Nullifiers
  addNullifier,
  isNullified,
  getAllNullifiers,
  // Mempool
  addToMempool,
  updateMempoolEntry,
  getMempool,
  getPendingMempool,
};