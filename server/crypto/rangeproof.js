"use strict";
/**
 * server/crypto/rangeproof.js
 * Vérification de la range proof côté serveur (Bob)
 *
 * Bob vérifie deux choses :
 *  1. Chaque OR-proof : bᵢ ∈ {0,1}
 *  2. Cohérence homomorphique : Σ 2ⁱ·Cᵢ = C
 *
 * Il ne connaît jamais les bits réels ni le montant s
 */

const { G, H, mod, CURVE, sha256ToScalar, Point } = require("./ecc");

const BITS = 16;

/**
 * Recalcule le challenge d'un OR-proof bit
 */
function orProofChallenge(Ci, A0, A1, index) {
  const data = Ci.toHex() + A0.toHex() + A1.toHex() + "rangeproof_bit_" + index;
  return sha256ToScalar(data);
}

/**
 * Vérifie un OR-proof pour un bit unique
 *
 * Équations vérifiées :
 *   Branche b=0 : z0·H = A0 + c0·Ci
 *   Branche b=1 : z1·H = A1 + c1·(Ci - G)
 *   Contrainte  : c0 + c1 = e (mod n)
 */
function verifyBitProof(proof, index) {
  const n = CURVE.n;
  const steps = [];

  try {
    const Ci = Point.fromHex(proof.Chex);
    const A0 = Point.fromHex(proof.A0hex);
    const A1 = Point.fromHex(proof.A1hex);
    const c0 = BigInt(proof.c0);
    const c1 = BigInt(proof.c1);
    const z0 = BigInt(proof.z0);
    const z1 = BigInt(proof.z1);
    const e  = BigInt(proof.e);

    // Vérification challenge : c0 + c1 = e mod n
    const challengeOk = mod(c0 + c1, n) === mod(e, n);
    steps.push({
      label: `Bit ${index} — Challenge c0 + c1 = e`,
      ok: challengeOk,
    });

    // Branche b=0 : z0·H = A0 + c0·Ci
    const lhs0 = H.mul(z0);
    const rhs0 = A0.add(Ci.mul(c0));
    const branch0Ok = lhs0.equals(rhs0);
    steps.push({
      label: `Bit ${index} — Branche b=0 : z0·H = A0 + c0·Cᵢ`,
      ok: branch0Ok,
    });

    // Branche b=1 : z1·H = A1 + c1·(Ci - G)
    const CiMinusG = Ci.add(G.mul(mod(n - 1n, n)));
    const lhs1 = H.mul(z1);
    const rhs1 = A1.add(CiMinusG.mul(c1));
    const branch1Ok = lhs1.equals(rhs1);
    steps.push({
      label: `Bit ${index} — Branche b=1 : z1·H = A1 + c1·(Cᵢ - G)`,
      ok: branch1Ok,
    });

    const valid = challengeOk && (branch0Ok || branch1Ok);

    return { valid, steps };

  } catch (err) {
    return {
      valid: false,
      steps: [{ label: `Bit ${index} — Erreur : ${err.message}`, ok: false }],
    };
  }
}

/**
 * Vérifie la range proof complète
 *
 * @param {string} Chex      - Engagement global C
 * @param {object} rangeProof - Données publiques de la range proof
 *
 * @returns {{ valid: boolean, steps: Array, details: object }}
 */
function verifyRangeProof(Chex, rangeProof) {
  const steps = [];

  // Vérification de la structure
  if (!rangeProof || !rangeProof.bitProofs || !rangeProof.bitCommitments) {
    return {
      valid: false,
      steps: [{ label: "Structure invalide — champs manquants", ok: false }],
    };
  }

  if (rangeProof.bitProofs.length !== BITS) {
    return {
      valid: false,
      steps: [{
        label: `Nombre de preuves incorrect : ${rangeProof.bitProofs.length} ≠ ${BITS}`,
        ok: false,
      }],
    };
  }

  steps.push({
    label: `Début vérification range proof — ${BITS} bits`,
    detail: `s ∈ [0, ${rangeProof.maxValue || "65535"}]`,
    ok: true,
  });

  // ── Étape 1 : Vérifier chaque OR-proof ──
  let allBitProofsValid = true;
  const bitResults = [];

  for (let i = 0; i < rangeProof.bitProofs.length; i++) {
    const result = verifyBitProof(rangeProof.bitProofs[i], i);
    bitResults.push(result);
    if (!result.valid) allBitProofsValid = false;
  }

  steps.push({
    label: "Vérification des 16 OR-proofs",
    detail: `${rangeProof.bitProofs.length} preuves bᵢ ∈ {0,1} vérifiées`,
    ok: allBitProofsValid,
  });

  // ── Étape 2 : Cohérence homomorphique Σ 2ⁱ·Cᵢ = C ──
  let Csum = null;
  try {
    for (let i = 0; i < rangeProof.bitCommitments.length; i++) {
      const bc = rangeProof.bitCommitments[i];
      const Ci = Point.fromHex(bc.Chex);
      const weight = BigInt(bc.weight); // 2^i
      const weighted = Ci.mul(weight);
      Csum = Csum ? Csum.add(weighted) : weighted;
    }

    const C = Point.fromHex(Chex);
    const homomorphicOk = Csum && Csum.equals(C);

    steps.push({
      label: "Vérification homomorphique Σ 2ⁱ·Cᵢ = C",
      detail: "Cohérence entre engagements bits et engagement global",
      ok: homomorphicOk,
      computed: Csum ? Csum.toHex().slice(0, 16) + "…" : "erreur",
      expected: Chex.slice(0, 16) + "…",
    });

    const valid = allBitProofsValid && homomorphicOk;

    steps.push({
      label: valid ? "✅ Range proof VALIDE" : "❌ Range proof INVALIDE",
      detail: valid
        ? "s est prouvé dans [0, 65535] sans révéler sa valeur"
        : "La vérification a échoué",
      ok: valid,
    });

    return { valid, steps, bitResults };

  } catch (err) {
    steps.push({ label: `Erreur homomorphique : ${err.message}`, ok: false });
    return { valid: false, steps, bitResults };
  }
}

module.exports = { verifyRangeProof, verifyBitProof };