"use strict";
/**
 * shared/crypto/rangeproof.js
 * Vérification des OR-proofs de range — logique partagée côté serveur
 *
 * PRINCIPE :
 *   Alice décompose s en 16 bits : s = Σ bᵢ · 2ⁱ,  bᵢ ∈ {0,1}
 *   Pour chaque bit i, elle produit :
 *     Cᵢ = bᵢ·G + rᵢ·H     (engagement du bit)
 *     OR-proof : prouve que bᵢ ∈ {0,1} sans révéler lequel
 *
 *   Propriété homomorphique :
 *     Σ 2ⁱ·Cᵢ = Σ 2ⁱ·(bᵢ·G + rᵢ·H)
 *              = (Σ 2ⁱ·bᵢ)·G + (Σ 2ⁱ·rᵢ)·H
 *              = s·G + r·H = C   ✓
 *
 * Bob vérifie les OR-proofs + la cohérence homomorphique
 * sans jamais connaître s ni les bᵢ réels.
 */

const { G, H, mod, CURVE, sha256ToScalar, Point } = require("./ecc");

const BITS = 16; // s ∈ [0, 65535]

/**
 * Vérifie un OR-proof pour un bit unique
 *
 * Équations :
 *   Branche b=0 : z0·H = A0 + c0·Cᵢ
 *   Branche b=1 : z1·H = A1 + c1·(Cᵢ - G)
 *   Contrainte  : c0 + c1 = e (mod n)
 *
 * L'une des deux branches est réelle, l'autre simulée.
 * Bob ne peut pas distinguer laquelle.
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

    // Contrainte : c0 + c1 ≡ e (mod n)
    const challengeOk = mod(c0 + c1, n) === mod(e, n);
    steps.push({ label: `Bit ${index} — c0 + c1 = e`, ok: challengeOk });

    // Branche b=0 : z0·H = A0 + c0·Cᵢ
    const lhs0 = H.mul(z0);
    const rhs0 = A0.add(Ci.mul(c0));
    const branch0Ok = lhs0.equals(rhs0);
    steps.push({ label: `Bit ${index} — z0·H = A0 + c0·Cᵢ`, ok: branch0Ok });

    // Branche b=1 : z1·H = A1 + c1·(Cᵢ - G)
    const CiMinusG = Ci.add(G.mul(mod(n - 1n, n)));
    const lhs1 = H.mul(z1);
    const rhs1 = A1.add(CiMinusG.mul(c1));
    const branch1Ok = lhs1.equals(rhs1);
    steps.push({ label: `Bit ${index} — z1·H = A1 + c1·(Cᵢ-G)`, ok: branch1Ok });

    // Valide si : contrainte ok ET (branche 0 OR branche 1)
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
 * @param {string} Chex       - Engagement global C
 * @param {object} rangeProof - Données publiques de la range proof
 * @returns {{ valid: boolean, steps: Array, bitResults: Array }}
 */
function verifyRangeProof(Chex, rangeProof) {
  const steps = [];

  if (!rangeProof?.bitProofs || !rangeProof?.bitCommitments) {
    return {
      valid: false,
      steps: [{ label: "Structure invalide — bitProofs ou bitCommitments manquants", ok: false }],
    };
  }

  if (rangeProof.bitProofs.length !== BITS) {
    return {
      valid: false,
      steps: [{
        label: `Nombre de preuves : ${rangeProof.bitProofs.length} ≠ ${BITS}`,
        ok: false,
      }],
    };
  }

  steps.push({
    label:  `Vérification range proof — ${BITS} bits`,
    detail: `s ∈ [0, ${rangeProof.maxValue || 65535}]`,
    ok:     true,
  });

  // Vérification de chaque OR-proof
  let allBitProofsValid = true;
  const bitResults = [];

  for (let i = 0; i < BITS; i++) {
    const res = verifyBitProof(rangeProof.bitProofs[i], i);
    bitResults.push(res);
    if (!res.valid) allBitProofsValid = false;
  }

  steps.push({
    label:  `${BITS} OR-proofs bᵢ ∈ {0,1}`,
    detail: allBitProofsValid ? "Tous valides" : "Certains invalides",
    ok:     allBitProofsValid,
  });

  // Vérification homomorphique : Σ 2ⁱ·Cᵢ = C
  let Csum = null;
  try {
    for (let i = 0; i < rangeProof.bitCommitments.length; i++) {
      const bc     = rangeProof.bitCommitments[i];
      const Ci     = Point.fromHex(bc.Chex);
      const weight = BigInt(bc.weight);
      const w      = Ci.mul(weight);
      Csum = Csum ? Csum.add(w) : w;
    }

    const C = Point.fromHex(Chex);
    const homomorphicOk = Csum?.equals(C) ?? false;

    steps.push({
      label:    "Σ 2ⁱ·Cᵢ = C (cohérence homomorphique)",
      computed: Csum ? Csum.toHex().slice(0, 16) + "…" : "erreur",
      expected: Chex.slice(0, 16) + "…",
      ok:       homomorphicOk,
    });

    const valid = allBitProofsValid && homomorphicOk;

    steps.push({
      label:  valid ? "✅ Range proof VALIDE" : "❌ Range proof INVALIDE",
      detail: valid
        ? "s ∈ [0, 65535] prouvé — montant non révélé à Bob"
        : "Vérification échouée",
      ok: valid,
    });

    return { valid, steps, bitResults };

  } catch (err) {
    steps.push({ label: `Erreur homomorphique : ${err.message}`, ok: false });
    return { valid: false, steps, bitResults };
  }
}

module.exports = { verifyRangeProof, verifyBitProof, BITS };