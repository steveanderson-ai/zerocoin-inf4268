"use strict";
/**
 * server/routes/registry.js
 * GET /api/registry        — engagements publics (sans montant)
 * GET /api/nullifiers      — serials dépensés
 * GET /api/logs            — journal HTTP (pour Eve/sniffer)
 * DELETE /api/reset        — réinitialise toute la base (démo uniquement)
 */

const express = require("express");
const router  = express.Router();

const db = require("../db");
const { getHttpLogs } = require("../middleware/logger");

/**
 * GET /api/registry
 * Retourne tous les engagements publics.
 * Bob ne retourne JAMAIS le montant — il ne le connaît pas.
 * La range proof est publique (données de vérification) mais pas le secret.
 */
router.get("/registry", (req, res) => {
  const commitments = db.getAllCommitments();

  // On retourne les données publiques uniquement
  const publicData = commitments.map(c => ({
    id:            c.id,
    Chex:          c.Chex,
    label:         c.label,
    timestamp:     c.timestamp,
    spent:         c.spent,
    spent_at:      c.spent_at,
    // Range proof : données publiques de vérification (pas le montant)
    hasRangeProof: !!c.rangeProof,
    rangeProofBits: c.rangeProof?.bits || null,
    // Bob confirme explicitement ne pas connaître le montant
    montant:       "🔒 Inconnu de Bob — caché par range proof",
  }));

  res.json({
    success: true,
    count:   publicData.length,
    commitments: publicData,
    note:    "Bob ne connaît jamais le montant réel des pièces",
  });
});

/**
 * GET /api/nullifiers
 * Retourne tous les serials dépensés.
 * Public — nécessaire pour que n'importe qui puisse vérifier
 * qu'une pièce n'a pas déjà été dépensée.
 */
router.get("/nullifiers", (req, res) => {
  const nullifiers = db.getAllNullifiers();

  res.json({
    success: true,
    count:   nullifiers.length,
    nullifiers: nullifiers.map(n => ({
      serial:   n.serial,
      Chex:     n.Chex,
      added_at: n.added_at,
      ip:       n.ip,
    })),
  });
});

/**
 * GET /api/logs
 * Retourne le journal des requêtes HTTP — utilisé par Eve pour le sniffer.
 * Contient : méthode, URL, status, durée, résumé du body (jamais s ni r)
 */
router.get("/logs", (req, res) => {
  const logs = getHttpLogs();

  res.json({
    success: true,
    count:   logs.length,
    logs,
    note:    "s et r ne sont jamais présents dans les logs — ils ne quittent jamais IndexedDB",
  });
});

/**
 * GET /api/txlog
 * Journal des transactions (type, C, serial, raison, IP, timestamp)
 */
router.get("/txlog", (req, res) => {
  const txlog = db.getTxLog();
  res.json({
    success: true,
    count:   txlog.length,
    txlog,
  });
});

/**
 * DELETE /api/reset
 * Remet à zéro toute la base — pour les démonstrations uniquement.
 * En production, cet endpoint serait supprimé ou protégé.
 */
router.delete("/reset", (req, res) => {
  console.log("[Bob][RESET] ⚠️ Réinitialisation complète de la base demandée");
  db.resetAll();
  res.json({
    success: true,
    message: "Base de données réinitialisée — tous les engagements et nullifiers supprimés",
    warning: "Cet endpoint n'existe qu'en mode démo",
  });
});

module.exports = router;