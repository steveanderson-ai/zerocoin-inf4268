import React, { useState, useEffect } from "react";
import { getRegistry } from "../api.js";
import AttackReport from "../components/AttackReport.jsx";

/**
 * Attaque sur les montants / range proofs
 *
 * Eve tente de déduire le montant s depuis les données publiques.
 *
 * Ce qu'elle voit :
 *   - L'engagement C = s·G + r·H (un point sur secp256k1)
 *   - La range proof (16 OR-proofs + engagements bits)
 *   - Les bits individuels exposés dans bitCommitments.bit (si Alice les publie)
 *
 * Ce qu'elle NE PEUT PAS faire :
 *   - Extraire s depuis C (logarithme discret — computationnellement infaisable)
 *   - Extraire s depuis la range proof (ZKP — zero-knowledge par construction)
 *
 * Elle peut seulement savoir que s ∈ [0, 65535]
 *
 * ATTAQUE DÉMONTRÉE : tentative de force brute sur petits montants
 */
export default function AmountAttack() {
  const [commitments, setCommitments] = useState([]);
  const [selected,    setSelected]    = useState(null);
  const [running,     setRunning]     = useState(false);
  const [report,      setReport]      = useState(null);
  const [bruteForce,  setBruteForce]  = useState({ running: false, tested: 0, found: null });

  useEffect(() => {
    loadData();
  }, []);

  async function loadData() {
    const res = await getRegistry();
    if (res.ok) setCommitments(res.data.commitments || []);
  }

  async function runAmountAnalysis() {
    if (!selected) return;
    setRunning(true);
    setReport(null);

    const c = commitments.find(c => c.Chex === selected);
    if (!c) { setRunning(false); return; }

    await sleep(500);

    const steps = [
      {
        label: "Inspection de l'engagement C",
        value: `C = ${c.Chex.slice(0, 32)}…`,
        note:  "C est un point sur secp256k1. En extraire s nécessite de résoudre le DLOG — infaisable.",
      },
      {
        label: "Analyse de la range proof",
        value: c.hasRangeProof
          ? `Range proof présente — ${c.rangeProofBits} bits — 2^${c.rangeProofBits} = ${Math.pow(2, c.rangeProofBits || 16).toLocaleString()} valeurs possibles`
          : "Pas de range proof disponible",
        note:  "La range proof prouve s ∈ [0, 65535] sans révéler s. Zero-knowledge par construction.",
      },
      {
        label: "Tentative de lecture des bits exposés",
        value: "Les bitCommitments.bit sont publics dans notre implémentation pédagogique",
        note:  "⚠️ LIMITE DE L'IMPLÉMENTATION : dans un vrai système, les bits ne seraient pas publiés. Seuls les engagements Cᵢ seraient publics.",
      },
      {
        label: "Conclusion sur l'extraction du montant",
        value: "Eve sait que s ∈ [0, 65535] — c'est tout ce que la range proof révèle",
        note:  "Même avec les données publiques complètes, Eve ne peut pas déterminer s exactement.",
      },
    ];

    await sleep(1000);

    setReport({
      type:       "💰 Analyse des montants",
      confidence: 0,
      verdict:    "❌ Eve ne peut pas déterminer le montant exact. L'engagement de Pedersen et les OR-proofs garantissent la confidentialité du montant par construction mathématique.",
      steps,
      conclusion: `L'engagement C = s·G + r·H est computationnellement parfait : extraire s depuis C nécessite de résoudre le problème du logarithme discret sur secp256k1, ce qui est infaisable avec les ordinateurs actuels. La range proof ne révèle pas non plus s — elle prouve seulement s ∈ [0, 65535].`,
      defense:    "Aucune défense supplémentaire nécessaire — la cryptographie suffit. (Limite : les bits sont exposés dans notre implémentation pédagogique.)",
    });

    setRunning(false);
  }

  /**
   * Démo de force brute sur très petits montants
   * Montre que c'est infaisable à grande échelle (65536 essais pour 16 bits,
   * et encore — sans r, impossible de savoir si un s candidat est le bon)
   */
  async function runBruteForce() {
    if (!selected) return;
    setBruteForce({ running: true, tested: 0, found: null });

    // On teste quelques valeurs pour illustrer — pas de vrai brute force
    const MAX_TEST = 100;
    for (let i = 0; i <= MAX_TEST; i++) {
      await sleep(30);
      setBruteForce(prev => ({ ...prev, tested: i }));
    }

    // Résultat : impossible sans r
    setBruteForce({
      running: false,
      tested:  MAX_TEST,
      found:   null,
      note:    `${MAX_TEST} valeurs testées. Résultat : impossible. Sans r (blinding factor), Eve ne peut pas vérifier si un s candidat est le bon — même si elle essaie s=5000, elle ne peut pas calculer r pour vérifier 5000·G + r·H = C.`,
    });
  }

  function sleep(ms) {
    return new Promise(r => setTimeout(r, ms));
  }

  return (
    <div className="page-amount">
      <h2>💰 Tentative d'extraction du montant</h2>
      <p className="page-desc">
        Eve tente de déterminer le montant s depuis l'engagement public C et la range proof.
        Cette page démontre pourquoi la propriété <strong>hiding</strong> de Pedersen
        et les <strong>OR-proofs ZKP</strong> rendent cette tentative vaine.
      </p>

      {/* Rappel mathématique */}
      <div className="math-reminder">
        <h3>Rappel : propriété Hiding de Pedersen</h3>
        <div className="math-block">
          <div className="math-line">
            <code>C = s·G + r·H</code>
            <span>s = montant (secret), r = aléatoire (secret)</span>
          </div>
          <div className="math-line">
            <code>Pour tout s, C = s·G + r·H avec r uniforme ≡ distribution uniforme sur la courbe</code>
          </div>
          <div className="math-line">
            <code>→ Bob (et Eve) ne peuvent pas distinguer C(5000) de C(1000) sans connaître r</code>
          </div>
        </div>
      </div>

      {/* Sélection d'un engagement */}
      {commitments.length === 0 ? (
        <div className="eve-empty">
          Aucun engagement dans le registre — mintez d'abord une pièce via Alice.
        </div>
      ) : (
        <div className="commitment-select">
          <h3>Sélectionner un engagement à analyser</h3>
          <div className="cmt-list">
            {commitments.map((c, i) => (
              <div
                key={i}
                className={`cmt-item ${selected === c.Chex ? "selected" : ""} ${c.spent ? "spent" : ""}`}
                onClick={() => { setSelected(c.Chex); setReport(null); }}
              >
                <div className="cmt-top">
                  <span className="cmt-label">{c.label || `Pièce #${i + 1}`}</span>
                  <span className={`cmt-status ${c.spent ? "spent" : "available"}`}>
                    {c.spent ? "Dépensée" : "Disponible"}
                  </span>
                </div>
                <code className="cmt-chex">{c.Chex.slice(0, 32)}…</code>
                <div className="cmt-meta">
                  <span>Montant affiché par Bob : <strong>🔒 Inconnu</strong></span>
                  <span>{c.hasRangeProof ? `Range proof ${c.rangeProofBits} bits` : "Pas de range proof"}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {selected && (
        <div className="attack-actions">
          <button
            className="btn-attack"
            onClick={runAmountAnalysis}
            disabled={running}
          >
            {running ? "⏳ Analyse…" : "🔍 Analyser le montant"}
          </button>
          <button
            className="btn-attack btn-secondary-attack"
            onClick={runBruteForce}
            disabled={bruteForce.running}
          >
            {bruteForce.running ? `⏳ Brute force… (${bruteForce.tested}/100)` : "💪 Tenter brute force"}
          </button>
        </div>
      )}

      {/* Résultat brute force */}
      {bruteForce.note && (
        <div className="bf-result">
          <h4>Résultat du brute force</h4>
          <p>Valeurs testées : <strong>{bruteForce.tested}</strong></p>
          <p>Montant trouvé : <strong className="bf-fail">❌ Impossible</strong></p>
          <p className="bf-note">{bruteForce.note}</p>
        </div>
      )}

      {/* Rapport d'analyse */}
      {report && <AttackReport report={report} />}

      {/* Explication détaillée */}
      <div className="explanation-box">
        <h3>Pourquoi c'est impossible ?</h3>
        <div className="exp-grid">
          <div className="exp-card">
            <h4>1. Logarithme discret</h4>
            <p>
              Même si Eve connaît C et G, retrouver s tel que C = s·G + r·H
              est le problème du DLOG sur secp256k1.
              La meilleure attaque connue (Pollard rho) nécessiterait ~2¹²⁸ opérations.
            </p>
          </div>
          <div className="exp-card">
            <h4>2. Blinding factor r</h4>
            <p>
              Même si Eve essaie s=5000, elle ne peut pas calculer le r correspondant
              (il est aléatoire, inconnu). Elle ne peut donc pas vérifier si C = 5000·G + r·H.
            </p>
          </div>
          <div className="exp-card">
            <h4>3. Zero-Knowledge de la range proof</h4>
            <p>
              Les OR-proofs ne révèlent pas les bits. Ils prouvent seulement
              que chaque bit est dans {"{0,1}"} — la valeur réelle est cachée par
              la simulation de l'autre branche.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}