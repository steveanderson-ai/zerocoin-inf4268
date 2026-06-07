"use strict";
/**
 * server/routes/spend.js
 * POST /api/spend
 *
 * Alice envoie : { Chex, Ahex, e, z1, z2, serial, ctx }
 * Bob vérifie  :
 *   1. C existe dans le registre
 *   2. Serial absent du nullifier set
 *   3. Équation Schnorr : z1·G + z2·H = A + e·C
 * Bob stocke   : serial dans nullifiers, C marqué spent
 * Bob broadcast: SPEND_ACCEPTED ou DOUBLE_SPEND_DETECTED
 *
 * IMPORTANT : s et r ne sont JAMAIS dans ce payload
 *             Bob vérifie sans jamais connaître les secrets
 */

const express = require("express");
const { randomUUID } = require("crypto");
const router  = express.Router();

const db = require("../db");
const { verifySchnorr } = require("../crypto/schnorr");
const { verifyRangeProof } = require("../crypto/rangeproof");
const {
  broadcastSpendAccepted,
  broadcastSpendRejected,
  broadcastDoubleSpend,
  broadcastStatsUpdate,
} = require("../websocket");

/**
 * POST /api/spend
 * Corps attendu :
 * {
 *   Chex   : string — engagement C (128 hex)
 *   Ahex   : string — commit de nonce A (128 hex)
 *   e      : string — challenge Fiat-Shamir
 *   z1     : string — réponse z1
 *   z2     : string — réponse z2
 *   serial : string — nullifier (SHA256(s))
 *   ctx    : string — contexte de la preuve
 * }
 *
 * ABSENT du payload : s, r, k1, k2, montant réel
 */
router.post("/", async (req, res) => {
  const ip = req.ip || "unknown";

  console.log("\n[Bob][SPEND] ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━");
  console.log(`[Bob][SPEND] Requête reçue depuis ${ip}`);

  const { Chex, Ahex, e, z1, z2, serial, ctx, montant } = req.body;

  // Vérification de présence — s et r ne doivent PAS être présents
  if (req.body.s !== undefined || req.body.r !== undefined) {
    console.log("[Bob][SPEND] ❌ s ou r présents dans le payload — REJET");
    return res.status(400).json({
      error:   "SECRETS_EXPOSED",
      message: "Erreur de protocole : s et r ne doivent jamais être transmis",
    });
  }

  // Vérification des champs obligatoires
  if (!Chex || !Ahex || !e || !z1 || !z2 || !serial) {
    console.log("[Bob][SPEND] ❌ Champs manquants");
    return res.status(400).json({
      error:   "MISSING_FIELDS",
      message: "Champs requis : Chex, Ahex, e, z1, z2, serial",
    });
  }

  console.log(`[Bob][SPEND] C      = ${Chex.slice(0, 20)}…`);
  console.log(`[Bob][SPEND] A      = ${Ahex.slice(0, 20)}…`);
  console.log(`[Bob][SPEND] serial = ${serial.slice(0, 20)}…`);

  const proofId = randomUUID();

  // Enregistrer dans le mempool
  db.addToMempool({ id: proofId, Chex, Ahex, e, z1, z2, serial, montant, ctx, ip });

  // ── Étape 1 : C existe dans le registre ? ─────────────────────────────

  console.log("[Bob][SPEND] Étape 1 — Recherche de C dans le registre…");

  const commitment = db.findCommitment(Chex);
  if (!commitment) {
    console.log("[Bob][SPEND] ❌ C introuvable dans le registre");
    db.updateMempoolEntry({ id: proofId, status: "REJECTED", reason: "COMMITMENT_NOT_FOUND" });
    db.addTxLog({ type: "SPEND_REJECTED", Chex, serial, reason: "COMMITMENT_NOT_FOUND", ip });
    broadcastSpendRejected({ Chex, serial, reason: "COMMITMENT_NOT_FOUND", proofId, ip });
    broadcastStatsUpdate(db.getStats());
    return res.status(404).json({
      error:   "COMMITMENT_NOT_FOUND",
      message: "Cet engagement n'existe pas dans le registre public",
      step:    1,
    });
  }

  console.log("[Bob][SPEND] ✓ C trouvé dans le registre");

  // ── Étape 2 : Serial déjà dans le nullifier set ? ─────────────────────

  console.log("[Bob][SPEND] Étape 2 — Vérification du nullifier set…");

  if (db.isNullified(serial)) {
    console.log("[Bob][SPEND] 🚨 DOUBLE DÉPENSE DÉTECTÉE — serial déjà nullifié !");
    db.updateMempoolEntry({ id: proofId, status: "REJECTED", reason: "DOUBLE_SPEND" });
    db.addTxLog({ type: "DOUBLE_SPEND_REJECTED", Chex, serial, reason: "DOUBLE_SPEND", ip });

    broadcastDoubleSpend({ Chex, serial, ip });
    broadcastStatsUpdate(db.getStats());

    return res.status(409).json({
      error:      "DOUBLE_SPEND",
      message:    "⚠️ DOUBLE DÉPENSE — Ce serial est déjà dans le nullifier set",
      step:       2,
      serial,
      detectedAt: "Nullifier Set — vérification pre-ZKP",
      note:       "La preuve ZKP n'a pas été vérifiée — le rejet est décidé uniquement par le nullifier set",
    });
  }

  console.log("[Bob][SPEND] ✓ Serial absent du nullifier set — première utilisation");

  // ── Étape 3 : Vérification Schnorr ────────────────────────────────────

  console.log("[Bob][SPEND] Étape 3 — Vérification Schnorr z1·G + z2·H = A + e·C…");

  let schnorrResult;
  try {
    schnorrResult = verifySchnorr(Chex, Ahex, e, z1, z2, ctx || "");
  } catch (err) {
    console.log(`[Bob][SPEND] ❌ Erreur Schnorr : ${err.message}`);
    db.updateMempoolEntry({ id: proofId, status: "ERROR", reason: err.message });
    return res.status(500).json({
      error:   "SCHNORR_ERROR",
      message: `Erreur lors de la vérification Schnorr : ${err.message}`,
    });
  }

  if (!schnorrResult.valid) {
    console.log(`[Bob][SPEND] ❌ Schnorr invalide — ${schnorrResult.reason}`);
    db.updateMempoolEntry({ id: proofId, status: "REJECTED", reason: schnorrResult.reason });
    db.addTxLog({ type: "SPEND_REJECTED", Chex, serial, reason: schnorrResult.reason, ip });
    broadcastSpendRejected({ Chex, serial, reason: schnorrResult.reason, proofId, ip });
    broadcastStatsUpdate(db.getStats());

    return res.status(400).json({
      error:   "SCHNORR_INVALID",
      message: schnorrResult.message,
      reason:  schnorrResult.reason,
      steps:   schnorrResult.steps,
      step:    3,
    });
  }

  console.log("[Bob][SPEND] ✓ Schnorr valide — Alice connaît (s,r) sans les révéler");

  // ── Étape 4 : Vérification range proof (si présente) ──────────────────

  if (commitment.rangeProof && commitment.rangeProof.bitProofs) {
    console.log("[Bob][SPEND] Étape 4 — Vérification range proof…");

    const rpResult = verifyRangeProof(Chex, commitment.rangeProof);
    if (!rpResult.valid) {
      console.log("[Bob][SPEND] ❌ Range proof invalide");
      db.updateMempoolEntry({ id: proofId, status: "REJECTED", reason: "RANGE_PROOF_INVALID" });
      db.addTxLog({ type: "SPEND_REJECTED", Chex, serial, reason: "RANGE_PROOF_INVALID", ip });
      broadcastSpendRejected({ Chex, serial, reason: "RANGE_PROOF_INVALID", proofId, ip });

      return res.status(400).json({
        error:   "RANGE_PROOF_INVALID",
        message: "La range proof stockée est invalide",
        step:    4,
        steps:   rpResult.steps,
      });
    }
    console.log("[Bob][SPEND] ✓ Range proof valide");
  } else {
    console.log("[Bob][SPEND] ⚠ Pas de range proof — vérification ignorée");
  }

  // ── Acceptation : insertion nullifier + mise à jour registre ──────────

  console.log("[Bob][SPEND] Insertion du serial dans le nullifier set…");

  db.addNullifier({ serial, Chex, ip });
  db.updateMempoolEntry({ id: proofId, status: "ACCEPTED" });
  db.addTxLog({ type: "SPEND_ACCEPTED", Chex, serial, ip });

  broadcastSpendAccepted({ Chex, serial, proofId, ip });
  broadcastStatsUpdate(db.getStats());

  console.log(`[Bob][SPEND] ✅ ACCEPTÉ — serial nullifié : ${serial.slice(0, 20)}…`);
  console.log(`[Bob][SPEND] ℹ Bob ne connaît pas le montant réel (caché par range proof)`);
  console.log("[Bob][SPEND] ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n");

  // ── Réponse à Alice ───────────────────────────────────────────────────

  return res.status(200).json({
    success:  true,
    accepted: true,
    proofId,
    serial,
    Chex,
    steps:    schnorrResult.steps,
    message:  "Preuve valide — pièce dépensée, serial nullifié",
    bobNote:  "Bob a vérifié z1·G + z2·H = A + e·C sans jamais voir s ni r",
    schnorr: {
      equation: "z1·G + z2·H = A + e·C ✓",
      lhsHex:   schnorrResult.lhsHex?.slice(0, 20) + "…",
      rhsHex:   schnorrResult.rhsHex?.slice(0, 20) + "…",
    },
  });
});

module.exports = router;