"use strict";
/**
 * server/crypto/pedersen.js
 * Engagement de Pedersen côté serveur
 * C = s·G + r·H
 */

const { G, H } = require("./ecc");

/**
 * Vérifie qu'un point C est bien s·G + r·H
 * Utilisé uniquement si on connaît s et r (pas le cas de Bob normalement)
 */
function verifyCommitment(C, s, r) {
  const expected = G.mul(s).add(H.mul(r));
  return C.equals(expected);
}

/**
 * Reconstruit C depuis son hex et vérifie qu'il est sur la courbe
 */
function validateCommitmentHex(Chex) {
  try {
    const { Point } = require("./ecc");
    const C = Point.fromHex(Chex);
    if (C.isInfinity()) return { valid: false, reason: "Point à l'infini" };
    return { valid: true, point: C };
  } catch (err) {
    return { valid: false, reason: err.message };
  }
}

module.exports = { verifyCommitment, validateCommitmentHex };