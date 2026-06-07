"use strict";
/**
 * server/routes/mint.js
 * POST /api/mint
 *
 * Alice envoie : { Chex, rangeProof, label }
 * Bob vérifie  : range proof + unicité de C
 * Bob stocke   : dans commitments (SQLite)
 * Bob broadcast: MINT_ACCEPTED via WebSocket
 *
 * IMPORTANT : Bob ne reçoit JAMAIS s ni r
 *             Bob ne connaît JAMAIS le montant réel
 */

const express  = require("express");
const { randomUUID } = require("crypto");
const router   = express.Router();

const db = require("../db");
const { validateCommitmentHex } = require("../crypto/pedersen");
const { verifyRangeProof } = require("../crypto/rangeproof");
const {
  broadcastMintAccepted,
  broadcastStatsUpdate,
} = require("../websocket");

/**
 * POST /api/mint
 * Corps attendu :
 * {
 *   Chex       : string (128 hex chars) — engagement C
 *   rangeProof : object — données publiques de la range proof
 *   label      : string (optionnel)
 * }
 */
router.post("/", (req, res) => {
  const ip = req.ip || "unknown";

  console.log("\n[Bob][MINT] ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━");
  console.log(`[Bob][MINT] Requête reçue depuis ${ip}`);

  const { Chex, rangeProof, label } = req.body;

  // ── Validation des champs ──────────────────────────────────────────────

  if (!Chex) {
    console.log("[Bob][MINT] ❌ Champ Chex manquant");
    return res.status(400).json({
      error:   "MISSING_FIELD",
      message: "Le champ Chex (engagement) est requis",
    });
  }

  console.log(`[Bob][MINT] C = ${Chex.slice(0, 20)}…`);

  // ── Vérification que C est un point valide sur secp256k1 ──────────────

  const pointCheck = validateCommitmentHex(Chex);
  if (!pointCheck.valid) {
    console.log(`[Bob][MINT] ❌ Point invalide : ${pointCheck.reason}`);
    return res.status(400).json({
      error:   "INVALID_POINT",
      message: `C n'est pas un point valide sur secp256k1 : ${pointCheck.reason}`,
    });
  }

  console.log("[Bob][MINT] ✓ C est un point valide sur secp256k1");

  // ── Vérification que C n'existe pas déjà ──────────────────────────────

  const existing = db.findCommitment(Chex);
  if (existing) {
    console.log("[Bob][MINT] ❌ C déjà dans le registre");
    return res.status(409).json({
      error:   "COMMITMENT_EXISTS",
      message: "Cet engagement existe déjà dans le registre",
    });
  }

  // ── Vérification de la range proof ────────────────────────────────────

  let rangeProofValid = true;
  let rangeProofResult = null;
  let rangeProofBits = null;

  if (rangeProof && rangeProof.bitProofs) {
    console.log(`[Bob][MINT] Vérification range proof (${rangeProof.bits || 16} bits)…`);

    rangeProofResult = verifyRangeProof(Chex, rangeProof);
    rangeProofValid  = rangeProofResult.valid;
    rangeProofBits   = rangeProof.bits || 16;

    if (!rangeProofValid) {
      console.log("[Bob][MINT] ❌ Range proof invalide");
      db.addTxLog({
        type:   "MINT_REJECTED",
        Chex,
        reason: "RANGE_PROOF_INVALID",
        ip,
      });
      return res.status(400).json({
        error:   "RANGE_PROOF_INVALID",
        message: "La range proof est invalide — s ∉ [0, 65535]",
        steps:   rangeProofResult.steps,
      });
    }

    console.log("[Bob][MINT] ✓ Range proof valide — s ∈ [0, 65535] prouvé");
  } else {
    console.log("[Bob][MINT] ⚠ Pas de range proof — accepté sans vérification de plage");
  }

  // ── Insertion dans la base de données ─────────────────────────────────

  const id = randomUUID();

  try {
    db.addCommitment({
      id,
      Chex,
      rangeProof: rangeProof || null,
      label: label || "",
      ip,
    });
  } catch (err) {
    console.error(`[Bob][MINT] ❌ Erreur DB : ${err.message}`);
    return res.status(500).json({
      error:   "DB_ERROR",
      message: "Erreur lors de l'insertion en base",
    });
  }

  // ── Broadcast WebSocket ────────────────────────────────────────────────

  broadcastMintAccepted({
    id,
    Chex,
    label: label || "",
    rangeProofBits,
    ip,
  });

  // Stats mises à jour
  broadcastStatsUpdate(db.getStats());

  console.log(`[Bob][MINT] ✅ ACCEPTÉ — id=${id.slice(0, 8)}… | label="${label || ""}" | RP=${rangeProofBits || "non"}`);
  console.log("[Bob][MINT] ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n");

  // ── Réponse à Alice ───────────────────────────────────────────────────

  return res.status(201).json({
    success:        true,
    id,
    Chex,
    timestamp:      Date.now(),
    rangeProofValid,
    rangeProofBits,
    message:        "Engagement enregistré dans le registre public",
    bobNote:        "Bob ne connaît pas le montant — caché par la range proof",
  });
});

module.exports = router;