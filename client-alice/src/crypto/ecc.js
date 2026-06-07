/**
 * client-alice/src/crypto/ecc.js
 * Arithmétique secp256k1 côté navigateur
 * Utilise SubtleCrypto pour SHA-256 (async)
 */

// ── Paramètres secp256k1 ──────────────────────────────────────────────────

export const CURVE = {
  p: 0xFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFEFFFFFC2Fn,
  a: 0n,
  b: 7n,
  n: 0xFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFEBAAEDCE6AF48A03BBFD25E8CD0364141n,
  Gx: 0x79BE667EF9DCBBAC55A06295CE870B07029BFCDB2DCE28D959F2815B16F81798n,
  Gy: 0x483ADA7726A3C4655DA4FBFC0E1108A8FD17B448A68554199C47D08FFB10D4B8n,
};

export function mod(a, m = CURVE.p) {
  return ((a % m) + m) % m;
}

export function modpow(base, exp, m = CURVE.p) {
  base = mod(base, m);
  let result = 1n;
  while (exp > 0n) {
    if (exp & 1n) result = (result * base) % m;
    base = (base * base) % m;
    exp >>= 1n;
  }
  return result;
}

export function modinv(a, m = CURVE.p) {
  if (mod(a, m) === 0n) throw new Error("Division par zéro modulaire");
  return modpow(mod(a, m), m - 2n, m);
}

// ── Classe Point ──────────────────────────────────────────────────────────

export class Point {
  constructor(x, y) {
    this.x = x;
    this.y = y;
  }

  isInfinity() {
    return this.x === null && this.y === null;
  }

  equals(other) {
    if (this.isInfinity() && other.isInfinity()) return true;
    if (this.isInfinity() || other.isInfinity()) return false;
    return this.x === other.x && this.y === other.y;
  }

  add(other) {
    const p = CURVE.p;
    if (this.isInfinity()) return other;
    if (other.isInfinity()) return this;
    if (this.x === other.x) {
      if (this.y !== other.y) return new Point(null, null);
      const lam = mod(3n * this.x * this.x * modinv(2n * this.y, p), p);
      const x3  = mod(lam * lam - 2n * this.x, p);
      const y3  = mod(lam * (this.x - x3) - this.y, p);
      return new Point(x3, y3);
    }
    const lam = mod((other.y - this.y) * modinv(other.x - this.x, p), p);
    const x3  = mod(lam * lam - this.x - other.x, p);
    const y3  = mod(lam * (this.x - x3) - this.y, p);
    return new Point(x3, y3);
  }

  mul(k) {
    k = mod(k, CURVE.n);
    if (k === 0n) return new Point(null, null);
    let result = new Point(null, null);
    let addend = new Point(this.x, this.y);
    while (k > 0n) {
      if (k & 1n) result = result.add(addend);
      addend = addend.add(addend);
      k >>= 1n;
    }
    return result;
  }

  toHex() {
    if (this.isInfinity()) return "infinity";
    return (
      this.x.toString(16).padStart(64, "0") +
      this.y.toString(16).padStart(64, "0")
    );
  }

  toShortHex(chars = 8) {
    if (this.isInfinity()) return "∞";
    const h = this.toHex();
    return "0x" + h.slice(0, chars) + "…";
  }

  static fromHex(hex) {
    if (hex === "infinity") return new Point(null, null);
    if (hex.length !== 128)
      throw new Error(`Point hex invalide : longueur ${hex.length} ≠ 128`);
    return new Point(
      BigInt("0x" + hex.slice(0, 64)),
      BigInt("0x" + hex.slice(64, 128))
    );
  }
}

// ── Points de base ────────────────────────────────────────────────────────

export const G = new Point(CURVE.Gx, CURVE.Gy);
const H_SCALAR = 0x79BE667EF9DCBBAC55A06295CE870B07029BFCDB2DCE28D959F2815B16F81799n;
export const H = G.mul(H_SCALAR);

// ── Utilitaires crypto ────────────────────────────────────────────────────

/**
 * SHA-256 asynchrone via SubtleCrypto
 * Retourne un scalaire BigInt modulo n
 */
export async function sha256ToScalar(data) {
  const encoded = new TextEncoder().encode(data);
  const hashBuf = await crypto.subtle.digest("SHA-256", encoded);
  const hex = Array.from(new Uint8Array(hashBuf))
    .map(b => b.toString(16).padStart(2, "0"))
    .join("");
  return mod(BigInt("0x" + hex), CURVE.n);
}

/**
 * SHA-256 retournant un hex string (pour le serial)
 */
export async function sha256Hex(data) {
  const encoded = new TextEncoder().encode(data);
  const hashBuf = await crypto.subtle.digest("SHA-256", encoded);
  return Array.from(new Uint8Array(hashBuf))
    .map(b => b.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * Génère un scalaire aléatoire dans [1, n-1]
 */
export function randomScalar() {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes).map(b => b.toString(16).padStart(2, "0")).join("");
  return mod(BigInt("0x" + hex), CURVE.n - 1n) + 1n;
}

export function formatHex(bigint, chars = 10) {
  const h = bigint.toString(16).padStart(64, "0");
  return "0x" + h.slice(0, chars) + "…";
}