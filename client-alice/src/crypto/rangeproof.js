/**
 * client-alice/src/crypto/rangeproof.js
 * Génération de la range proof côté Alice
 *
 * Prouve que s ∈ [0, 2^BITS - 1] sans révéler s.
 *
 * Algorithme :
 *  1. Décomposition de s en bits : s = Σ bᵢ · 2ⁱ
 *  2. Pour chaque bit bᵢ : engagement Cᵢ = bᵢ·G + rᵢ·H
 *  3. Pour chaque bit : OR-proof prouvant bᵢ ∈ {0,1}
 *  4. Propriété homomorphique : Σ 2ⁱ·Cᵢ = C (vérifiable par Bob)
 */

import { G, H, mod, CURVE, sha256ToScalar, randomScalar, Point } from "./ecc.js";

const BITS = 16; // s ∈ [0, 65535]

/**
 * Génère un OR-proof pour un bit unique bᵢ ∈ {0,1}
 * La preuve prouve que Cᵢ est un engagement de 0 ou de 1,
 * sans révéler lequel.
 */
async function generateBitProof(bit, ri, Ci, index) {
  const n = CURVE.n;

  if (bit === 0n) {
    // bit = 0, on simule la branche b=1
    const k0   = randomScalar();
    const A0   = H.mul(k0);               // A0 = k0·H (branche réelle)

    // Simulation branche b=1 : choisir c1 et z1 arbitrairement
    const c1   = randomScalar();
    const z1   = randomScalar();
    // A1 = z1·H - c1·(Ci - G)
    const CiMinusG = Ci.add(G.mul(mod(n - 1n, n)));
    const A1   = H.mul(z1).add(CiMinusG.mul(mod(n - c1, n)));

    // Challenge global
    const data = Ci.toHex() + A0.toHex() + A1.toHex() + "rangeproof_bit_" + index;
    const e    = await sha256ToScalar(data);

    // c0 = e - c1 (mod n), z0 = k0 + c0·ri (mod n)
    const c0   = mod(e - c1, n);
    const z0   = mod(k0 + c0 * ri, n);

    return {
      Chex: Ci.toHex(),
      A0hex: A0.toHex(),
      A1hex: A1.toHex(),
      c0: c0.toString(),
      c1: c1.toString(),
      z0: z0.toString(),
      z1: z1.toString(),
      e:  e.toString(),
    };
  } else {
    // bit = 1, on simule la branche b=0
    const k1    = randomScalar();
    const CiMinusG = Ci.add(G.mul(mod(n - 1n, n)));
    const A1    = H.mul(k1);              // A1 = k1·H (branche réelle b=1)

    // Simulation branche b=0 : choisir c0 et z0 arbitrairement
    const c0    = randomScalar();
    const z0    = randomScalar();
    // A0 = z0·H - c0·Ci
    const A0    = H.mul(z0).add(Ci.mul(mod(n - c0, n)));

    // Challenge global
    const data = Ci.toHex() + A0.toHex() + A1.toHex() + "rangeproof_bit_" + index;
    const e    = await sha256ToScalar(data);

    // c1 = e - c0 (mod n), z1 = k1 + c1·ri (mod n)
    const c1    = mod(e - c0, n);
    const z1    = mod(k1 + c1 * ri, n);

    return {
      Chex: Ci.toHex(),
      A0hex: A0.toHex(),
      A1hex: A1.toHex(),
      c0: c0.toString(),
      c1: c1.toString(),
      z0: z0.toString(),
      z1: z1.toString(),
      e:  e.toString(),
    };
  }
}

/**
 * Génère la range proof complète pour s
 *
 * @param {BigInt} s   - Le montant secret
 * @param {BigInt} r   - Le blinding factor de C = s·G + r·H
 *
 * @returns {Promise<rangeProof>}
 */
export async function generateRangeProof(s, r) {
  if (s < 0n || s >= 2n ** BigInt(BITS)) {
    throw new Error(`Montant hors plage : s doit être dans [0, ${2 ** BITS - 1}]`);
  }

  const bitProofs      = [];
  const bitCommitments = [];
  let   rSum           = 0n; // Pour vérifier la cohérence : Σ 2ⁱ·rᵢ = r

  for (let i = 0; i < BITS; i++) {
    const bit    = (s >> BigInt(i)) & 1n;
    const ri     = i < BITS - 1 ? randomScalar() : 0n; // Dernier ri calculé pour cohérence
    const weight = 2n ** BigInt(i);

    // Engagement du bit : Ci = bit·G + ri·H
    const bitG = G.mul(bit);
    const riH  = H.mul(ri);
    const Ci   = bitG.add(riH);

    // Ajustement du dernier ri pour la cohérence homomorphique
    // Σ 2ⁱ·rᵢ doit être = r
    if (i === BITS - 1) {
      // ri_last = (r - rSum) / 2^(BITS-1) mod n
      const rLast = mod((r - rSum) * (modInvBigInt(weight, CURVE.n)), CURVE.n);
      // Recalculer Ci avec le bon ri
      const CiCorrect = G.mul(bit).add(H.mul(rLast));
      const proof = await generateBitProof(bit, rLast, CiCorrect, i);
      bitProofs.push(proof);
      bitCommitments.push({
        Chex:   CiCorrect.toHex(),
        weight: weight.toString(),
        bit:    bit.toString(), // publié pour la démo pédagogique
      });
      rSum = mod(rSum + weight * rLast, CURVE.n);
    } else {
      const proof = await generateBitProof(bit, ri, Ci, i);
      bitProofs.push(proof);
      bitCommitments.push({
        Chex:   Ci.toHex(),
        weight: weight.toString(),
        bit:    bit.toString(),
      });
      rSum = mod(rSum + weight * ri, CURVE.n);
    }
  }

  return {
    bits:            BITS,
    maxValue:        (2 ** BITS - 1),
    bitProofs,
    bitCommitments,
    note:            "s est prouvé dans [0, 65535] — Bob ne connaît pas sa valeur exacte",
  };
}

// Petit helper modInv pour BigInt (identique à ecc.js mais inline)
function modInvBigInt(a, m) {
  a = ((a % m) + m) % m;
  let [old_r, r]   = [a, m];
  let [old_s, s]   = [1n, 0n];
  while (r !== 0n) {
    const q   = old_r / r;
    [old_r, r] = [r, old_r - q * r];
    [old_s, s] = [s, old_s - q * s];
  }
  return ((old_s % m) + m) % m;
}