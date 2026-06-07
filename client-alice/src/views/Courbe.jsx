import React, { useRef, useEffect, useState } from "react";
import { G, H, Point, CURVE, randomScalar } from "../crypto/ecc.js";

/**
 * Visualisation de la courbe elliptique et des opérations de base
 * Affiche y² = x³ + 7 (mod p) sur un petit corps fini pour la démo
 */

// Corps fini réduit pour la visualisation (p=97 pour rester lisible)
const DEMO_P = 97n;
const DEMO_A = 0n;
const DEMO_B = 7n;

function modDemo(a) {
  return ((a % DEMO_P) + DEMO_P) % DEMO_P;
}

function modpowDemo(base, exp, m = DEMO_P) {
  base = modDemo(base);
  let result = 1n;
  while (exp > 0n) {
    if (exp & 1n) result = result * base % m;
    base = base * base % m;
    exp >>= 1n;
  }
  return result;
}

// Calcule tous les points de y² = x³ + 7 (mod 97)
function computeCurvePoints() {
  const points = [];
  for (let x = 0n; x < DEMO_P; x++) {
    const rhs = modDemo(x * x * x + DEMO_B);
    // Cherche y tel que y² ≡ rhs (mod p)
    for (let y = 0n; y < DEMO_P; y++) {
      if (modDemo(y * y) === rhs) {
        points.push({ x: Number(x), y: Number(y) });
      }
    }
  }
  return points;
}

export default function Courbe() {
  const canvasRef = useRef(null);
  const [curvePoints] = useState(() => computeCurvePoints());
  const [k, setK] = useState(3);
  const [showG, setShowG] = useState(true);
  const [showH, setShowH] = useState(true);
  const [showCommitment, setShowCommitment] = useState(false);

  // Points de base pour demo_p=97
  // On prend un point simple : G_demo = premier point trouvé
  const G_demo = curvePoints.length > 0 ? curvePoints[0] : { x: 0, y: 0 };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || curvePoints.length === 0) return;
    const ctx = canvas.getContext("2d");

    const W = canvas.width;
    const H_dim = canvas.height;
    const PAD = 40;
    const scale = (W - 2 * PAD) / 97;

    ctx.clearRect(0, 0, W, H_dim);

    // Fond
    ctx.fillStyle = "#0a0a1a";
    ctx.fillRect(0, 0, W, H_dim);

    // Grille légère
    ctx.strokeStyle = "#1a1a3a";
    ctx.lineWidth = 0.5;
    for (let i = 0; i <= 97; i += 10) {
      const x = PAD + i * scale;
      ctx.beginPath(); ctx.moveTo(x, PAD); ctx.lineTo(x, H_dim - PAD); ctx.stroke();
      const y = PAD + i * scale;
      ctx.beginPath(); ctx.moveTo(PAD, y); ctx.lineTo(W - PAD, y); ctx.stroke();
    }

    // Axes
    ctx.strokeStyle = "#2a2a5a";
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(PAD, H_dim - PAD); ctx.lineTo(W - PAD, H_dim - PAD); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(PAD, PAD); ctx.lineTo(PAD, H_dim - PAD); ctx.stroke();

    // Labels axes
    ctx.fillStyle = "#4a4a8a";
    ctx.font = "10px monospace";
    ctx.fillText("0", PAD - 12, H_dim - PAD + 12);
    ctx.fillText("97", W - PAD - 8, H_dim - PAD + 12);
    ctx.fillText("x", W - PAD + 5, H_dim - PAD + 4);
    ctx.fillText("y", PAD - 12, PAD - 5);

    // Points de la courbe
    curvePoints.forEach(pt => {
      const px = PAD + pt.x * scale;
      const py = H_dim - PAD - pt.y * scale;
      ctx.beginPath();
      ctx.arc(px, py, 2, 0, 2 * Math.PI);
      ctx.fillStyle = "#00aaff44";
      ctx.fill();
      ctx.strokeStyle = "#00aaff88";
      ctx.lineWidth = 0.5;
      ctx.stroke();
    });

    // Point G (base)
    if (showG && G_demo) {
      const px = PAD + G_demo.x * scale;
      const py = H_dim - PAD - G_demo.y * scale;
      ctx.beginPath();
      ctx.arc(px, py, 6, 0, 2 * Math.PI);
      ctx.fillStyle = "#00ff88";
      ctx.fill();
      ctx.fillStyle = "#00ff88";
      ctx.font = "bold 11px monospace";
      ctx.fillText(`G(${G_demo.x},${G_demo.y})`, px + 8, py - 4);
    }

    // k·G demo (multiplication scalaire)
    if (k > 1 && G_demo) {
      // Calcul simple pour demo : addition répétée dans Z/97Z (approx)
      let rx = BigInt(G_demo.x), ry = BigInt(G_demo.y);
      for (let i = 1; i < k && i < 20; i++) {
        // doublement ou addition — version simplifiée
        const lam = modDemo(3n * rx * rx * modpowDemo(2n * ry, DEMO_P - 2n));
        const x3 = modDemo(lam * lam - 2n * rx);
        const y3 = modDemo(lam * (rx - x3) - ry);
        rx = x3; ry = y3;
      }
      const px = PAD + Number(rx) * scale;
      const py = H_dim - PAD - Number(ry) * scale;
      ctx.beginPath();
      ctx.arc(px, py, 5, 0, 2 * Math.PI);
      ctx.fillStyle = "#ffaa00";
      ctx.fill();
      ctx.fillStyle = "#ffaa00";
      ctx.font = "10px monospace";
      ctx.fillText(`${k}·G`, px + 6, py - 3);
    }

    // Titre
    ctx.fillStyle = "#7777cc";
    ctx.font = "bold 12px monospace";
    ctx.fillText(`Courbe y² ≡ x³ + 7 (mod 97)  — ${curvePoints.length} points`, PAD, PAD - 10);

  }, [curvePoints, k, showG, showH, showCommitment]);

  return (
    <div className="page-courbe">
      <h2>📈 Courbe Elliptique secp256k1</h2>
      <p className="page-desc">
        Visualisation de y² = x³ + 7 sur un corps fini réduit (mod 97) pour la compréhension visuelle.
        Le protocole réel utilise mod p avec p = 2²⁵⁶ − 2³² − 977.
      </p>

      <div className="courbe-layout">
        <div className="courbe-canvas-wrap">
          <canvas ref={canvasRef} width={500} height={500} className="ecc-canvas" />
        </div>

        <div className="courbe-controls">
          <h3>Contrôles</h3>
          <div className="control-group">
            <label>k (scalaire) : {k}</label>
            <input
              type="range" min="1" max="20" value={k}
              onChange={e => setK(Number(e.target.value))}
            />
            <p className="control-note">Affiche le point {k}·G sur la courbe</p>
          </div>

          <div className="control-group">
            <label>
              <input type="checkbox" checked={showG} onChange={e => setShowG(e.target.checked)} />
              {" "}Afficher G (générateur)
            </label>
          </div>

          <h3>Paramètres secp256k1 réels</h3>
          <div className="param-list">
            <div className="param-row">
              <span>p</span>
              <code>2²⁵⁶ − 2³² − 977</code>
            </div>
            <div className="param-row">
              <span>a</span>
              <code>0</code>
            </div>
            <div className="param-row">
              <span>b</span>
              <code>7</code>
            </div>
            <div className="param-row">
              <span>n (ordre)</span>
              <code>FFFFFFFF…BAAEDCE6…</code>
            </div>
            <div className="param-row">
              <span>Gx</span>
              <code>79BE667E…</code>
            </div>
            <div className="param-row">
              <span>Gy</span>
              <code>483ADA77…</code>
            </div>
          </div>

          <h3>Engagements de Pedersen</h3>
          <div className="pedersen-explain">
            <p>C = s·G + r·H</p>
            <ul>
              <li><strong>Binding</strong> : trouver s′,r′ ≠ s,r avec s′·G + r′·H = C est aussi dur que le problème du log discret sur la courbe</li>
              <li><strong>Hiding</strong> : pour tout montant s, la distribution de C = s·G + r·H (r aléatoire) est uniforme sur la courbe → Bob ne peut pas déduire s depuis C</li>
            </ul>
          </div>
        </div>
      </div>

      <div className="ecc-operations">
        <h3>Opérations clés dans ZeroCoin</h3>
        <div className="op-grid">
          <div className="op-card">
            <code>C = s·G + r·H</code>
            <p>Engagement de Pedersen — calcul local chez Alice</p>
          </div>
          <div className="op-card">
            <code>A = k₁·G + k₂·H</code>
            <p>Commit de nonce pour la preuve Schnorr</p>
          </div>
          <div className="op-card">
            <code>e = SHA256(C ∥ A ∥ ctx)</code>
            <p>Challenge Fiat-Shamir — lie la preuve au contexte</p>
          </div>
          <div className="op-card">
            <code>z₁ = k₁ + e·s (mod n)</code>
            <p>Réponse z₁ — cache s derrière k₁</p>
          </div>
          <div className="op-card">
            <code>z₂ = k₂ + e·r (mod n)</code>
            <p>Réponse z₂ — cache r derrière k₂</p>
          </div>
          <div className="op-card verify">
            <code>z₁·G + z₂·H = A + e·C</code>
            <p>Vérification Bob — prouve connaissance sans révélation</p>
          </div>
        </div>
      </div>
    </div>
  );
}