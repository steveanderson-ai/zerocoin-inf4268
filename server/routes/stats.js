"use strict";
/**
 * server/routes/stats.js
 * GET /api/stats — statistiques globales du nœud Bob
 *
 * Utilisé par Alice et Eve pour afficher les métriques en temps réel.
 * Sert aussi de "ping" pour vérifier que Bob est vivant.
 */

const express = require("express");
const router  = express.Router();
const db      = require("../db");
const { getConnectedCount } = require("../websocket");

/**
 * GET /api/stats
 */
router.get("/", (req, res) => {
  const stats = db.getStats();

  res.json({
    success: true,
    node:    "Bob — Nœud vérificateur ZeroCoin",
    uptime:  Math.floor(process.uptime()),
    wsClients: getConnectedCount(),
    ...stats,
    anonymitySet: {
      size:        stats.anonymitySetSize,
      description: "Nombre de pièces non dépensées dans le registre",
      note:        "Plus l'anonymity set est grand, plus il est difficile d'attribuer une dépense à un minter",
    },
    timestamp: Date.now(),
  });
});

/**
 * GET /api/health
 * Vérification rapide que Bob est en vie — utilisé par Alice au démarrage.
 */
router.get("/health", (req, res) => {
  res.json({
    status:  "OK",
    node:    "Bob",
    version: "1.0.0",
    timestamp: Date.now(),
  });
});

module.exports = router;