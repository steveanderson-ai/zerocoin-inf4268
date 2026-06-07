"use strict";
/**
 * server/routes/mempool.js
 * GET /api/mempool — toutes les preuves soumises (PENDING, ACCEPTED, REJECTED)
 *
 * Le mempool est public — Eve peut observer toutes les preuves soumises.
 * Aucune information secrète ne s'y trouve (jamais s ni r).
 */

const express = require("express");
const router  = express.Router();
const db      = require("../db");

/**
 * GET /api/mempool
 * Retourne toutes les entrées du mempool, les plus récentes en premier.
 */
router.get("/", (req, res) => {
  const mempool = db.getMempool();

  res.json({
    success: true,
    count:   mempool.length,
    mempool: mempool.map(entry => ({
      id:           entry.id,
      Chex:         entry.Chex,
      Ahex:         entry.Ahex,
      // e, z1, z2 sont publics — c'est la preuve ZKP, pas les secrets
      e:            entry.e,
      z1:           entry.z1,
      z2:           entry.z2,
      serial:       entry.serial,
      ctx:          entry.ctx,
      submitted_at: entry.submitted_at,
      status:       entry.status,
      reason:       entry.reason,
      verified_at:  entry.verified_at,
      ip:           entry.ip,
      // Confirmation explicite que les secrets sont absents
      secrets_present: false,
      note: "s et r sont absents — la preuve ZKP ne les contient pas",
    })),
  });
});

/**
 * GET /api/mempool/pending
 * Retourne uniquement les preuves en attente de vérification.
 */
router.get("/pending", (req, res) => {
  const pending = db.getPendingMempool();

  res.json({
    success: true,
    count:   pending.length,
    mempool: pending,
  });
});

module.exports = router;