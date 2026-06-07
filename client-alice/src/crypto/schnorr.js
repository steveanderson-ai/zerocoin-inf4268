/**
 * client-alice/src/crypto/schnorr.js
 * Génération de la preuve Schnorr (Σ-protocole) côté Alice
 *
 * Alice prouve qu'elle connaît (s, r) tel que C = s·G + r·H
 * SANS révéler s ni r.
 *
 * Protocole :
 *   1. Alice choisit k1, k2 aléatoires
 *   2. Alice calcule A = k1·G + k2·H (commit de nonce)
 *   3. Challenge Fiat-Shamir : e = SHA256(C ∥ A ∥ ctx)
 *   4. Réponse : z1 = k1 + e·s (mod n), z2 = k2 + e·r (mod n)
 *   5. Alice envoie (A, e, z1, z2) — jamais (s, r, k1, k2)
 *
 * Bob vérifie : z1·G + z2·H = A + e·C
 */

import { G, H, mod, CURVE, sha256ToScalar, randomScalar, Point } from "./ecc.js";

/**
 * Génère une preuve Schnorr complète
 *
 * @param {Point}  C   - Engagement public C = s·G + r·H
 * @param {BigInt} s   - Secret (montant) — NE QUITTE PAS le navigateur
 * @param {BigInt} r   - Blinding factor — NE QUITTE PAS le navigateur
 * @param {string} ctx - Contexte (ex: "spend:serial:montant")
 *
 * @returns {Promise<{Ahex, e, z1, z2, steps}>}
 */
export async function proveKnowledge(C, s, r, ctx = "") {
  const steps = [];
  const Chex  = C.toHex();

  // ── Étape 1 : Nonces aléatoires ───────────────────────────────────────
  const k1 = randomScalar();
  const k2 = randomScalar();

  steps.push({
    label: "Génération des nonces aléatoires",
    detail: "k1, k2 ← aléatoire dans [1, n-1]",
    values: {
      k1: "0x" + k1.toString(16).slice(0, 16) + "… (secret local — jamais transmis)",
      k2: "0x" + k2.toString(16).slice(0, 16) + "… (secret local — jamais transmis)",
    },
  });

  // ── Étape 2 : Commit de nonce A = k1·G + k2·H ────────────────────────
  const k1G = G.mul(k1);
  const k2H = H.mul(k2);
  const A   = k1G.add(k2H);
  const Ahex = A.toHex();

  steps.push({
    label: "Calcul du commit de nonce",
    detail: "A = k1·G + k2·H",
    values: {
      "k1·G": k1G.toShortHex(),
      "k2·H": k2H.toShortHex(),
      "A":    A.toShortHex(),
    },
  });

  // ── Étape 3 : Challenge Fiat-Shamir ───────────────────────────────────
  const e = await sha256ToScalar(Chex + Ahex + ctx);

  steps.push({
    label: "Challenge Fiat-Shamir",
    detail: "e = SHA256(C ∥ A ∥ ctx)",
    values: {
      "C ∥ A ∥ ctx": `${Chex.slice(0, 16)}… ∥ ${Ahex.slice(0, 16)}… ∥ "${ctx}"`,
      "e":            "0x" + e.toString(16).slice(0, 16) + "…",
    },
  });

  // ── Étape 4 : Réponses z1 = k1 + e·s, z2 = k2 + e·r ─────────────────
  const z1 = mod(k1 + e * s, CURVE.n);
  const z2 = mod(k2 + e * r, CURVE.n);

  steps.push({
    label: "Calcul des réponses",
    detail: "z1 = k1 + e·s (mod n),  z2 = k2 + e·r (mod n)",
    values: {
      "z1": "0x" + z1.toString(16).slice(0, 16) + "…",
      "z2": "0x" + z2.toString(16).slice(0, 16) + "…",
      "note": "s et r sont utilisés ici mais ne figurent PAS dans la preuve finale",
    },
  });

  // ── Étape 5 : Vérification locale (optionnelle mais pédagogique) ──────
  const lhs = G.mul(z1).add(H.mul(z2));
  const rhs = A.add(C.mul(e));
  const selfCheck = lhs.equals(rhs);

  steps.push({
    label: "Auto-vérification locale",
    detail: "z1·G + z2·H = A + e·C ?",
    values: {
      "LHS": lhs.toShortHex(),
      "RHS": rhs.toShortHex(),
      "Égal": selfCheck ? "✅ OUI — preuve valide" : "❌ NON — erreur de génération",
    },
  });

  if (!selfCheck) {
    throw new Error("Erreur de génération Schnorr — auto-vérification échouée");
  }

  return {
    Ahex,
    e:    e.toString(),
    z1:   z1.toString(),
    z2:   z2.toString(),
    ctx,
    steps,
    // Confirmation que les secrets sont absents de la preuve
    secretsInProof: { s: false, r: false, k1: false, k2: false },
  };
}