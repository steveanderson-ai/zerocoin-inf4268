import React, { useState, useEffect } from "react";
import { getRegistry, getTxLog, getLogs } from "../api.js";
import AttackReport from "../components/AttackReport.jsx";
import AnonymityMeter from "../components/AnonymityMeter.jsx";

/**
 * Attaque par corrélation temporelle
 *
 * PRINCIPE :
 *   Si Alice minte une pièce à T1 et la dépense à T2,
 *   et qu'il n'y a que N pièces dans le registre à T2,
 *   Eve peut attribuer la dépense à Alice avec probabilité 1/N.
 *
 *   Si N est petit (ex: 1), l'attribution est certaine.
 *   Si N est grand, l'anonymat est préservé.
 *
 * DONNÉES UTILISÉES : vraies données SQLite de Bob (GET /api/registry + /api/txlog)
 */
export default function TimingAttack() {
  const [commitments, setCommitments] = useState([]);
  const [txlog,       setTxlog]       = useState([]);
  const [httpLogs,    setHttpLogs]    = useState([]);
  const [running,     setRunning]     = useState(false);
  const [report,      setReport]      = useState(null);
  const [step,        setStep]        = useState(0);

  useEffect(() => {
    loadData();
  }, []);

  async function loadData() {
    const [r, t, l] = await Promise.allSettled([
      getRegistry(),
      getTxLog(),
      getLogs(),
    ]);
    if (r.value?.ok) setCommitments(r.value.data.commitments || []);
    if (t.value?.ok) setTxlog(t.value.data.txlog || []);
    if (l.value?.ok) setHttpLogs(l.value.data.logs || []);
  }

  async function runAttack() {
    setRunning(true);
    setReport(null);
    setStep(0);

    await loadData();

    // Simulation des étapes d'analyse avec délais visuels
    await sleep(600); setStep(1);

    // Étape 1 : Récupérer les paires (mint, spend) depuis le txlog
    const mints  = txlog.filter(e => e.type === "MINT");
    const spends = txlog.filter(e => e.type === "SPEND_ACCEPTED");

    await sleep(800); setStep(2);

    // Étape 2 : Pour chaque spend, trouver le mint correspondant (même Chex)
    const pairs = [];
    for (const spend of spends) {
      const mint = mints.find(m => m.Chex === spend.Chex);
      if (mint) {
        const deltaMs = spend.ts - mint.ts;
        // Calculer combien de pièces non dépensées existaient au moment du spend
        const setAtSpend = commitments.filter(c =>
          c.timestamp <= spend.ts && (!c.spent_at || c.spent_at >= spend.ts)
        ).length;

        pairs.push({
          Chex:       spend.Chex,
          mintTs:     mint.ts,
          spendTs:    spend.ts,
          deltaMs,
          deltaSec:   (deltaMs / 1000).toFixed(1),
          setAtSpend: Math.max(1, setAtSpend),
          probability: Math.round(100 / Math.max(1, setAtSpend)),
        });
      }
    }

    await sleep(700); setStep(3);

    // Étape 3 : Analyse des délais
    const avgDelta = pairs.length > 0
      ? (pairs.reduce((s, p) => s + p.deltaMs, 0) / pairs.length / 1000).toFixed(1)
      : 0;

    const maxProb = pairs.length > 0
      ? Math.max(...pairs.map(p => p.probability))
      : 0;

    const minSetSize = pairs.length > 0
      ? Math.min(...pairs.map(p => p.setAtSpend))
      : 0;

    await sleep(600); setStep(4);

    // Étape 4 : Construire le rapport
    const steps = [
      {
        label: "Récupération des données depuis Bob",
        value: `${mints.length} mints, ${spends.length} dépenses dans le registre`,
        note:  "GET /api/registry + GET /api/txlog (endpoints publics)",
      },
      {
        label: "Corrélation mint ↔ spend par engagement C",
        value: `${pairs.length} paire(s) identifiée(s)`,
        note:  "Même Chex dans MINT et SPEND_ACCEPTED → même pièce",
      },
      {
        label: "Analyse des délais temporels",
        value: pairs.length > 0
          ? `Délai moyen : ${avgDelta}s | Min : ${(Math.min(...pairs.map(p=>p.deltaMs))/1000).toFixed(1)}s | Max : ${(Math.max(...pairs.map(p=>p.deltaMs))/1000).toFixed(1)}s`
          : "Aucune paire à analyser",
      },
      {
        label: "Calcul de l'anonymity set au moment de chaque dépense",
        value: pairs.length > 0
          ? `Set minimum observé : ${minSetSize} pièce(s) → probabilité max : ${maxProb}%`
          : "Aucune donnée",
      },
    ];

    if (pairs.length > 0) {
      steps.push({
        label: "Paires analysées",
        value: pairs.map(p =>
          `C:${p.Chex.slice(0,12)}… | Δ=${p.deltaSec}s | set=${p.setAtSpend} | P≈${p.probability}%`
        ).join("\n"),
      });
    }

    const confidence = pairs.length === 0 ? 0 : maxProb;

    const verdict = confidence >= 90
      ? `🚨 Attribution quasi-certaine (${confidence}%) — L'anonymity set était de ${minSetSize} pièce(s) au moment de la dépense. Eve identifie le minter avec une probabilité élevée.`
      : confidence >= 50
      ? `⚠️ Attribution probable (${confidence}%) — Set de taille réduite. Eve peut faire des suppositions fondées.`
      : confidence > 0
      ? `ℹ️ Attribution incertaine (${confidence}%) — Set suffisamment grand pour protéger Alice.`
      : "ℹ️ Aucune paire à analyser. Mintez et dépensez des pièces pour observer l'attaque.";

    setReport({
      type:       "⏱ Attaque par corrélation temporelle",
      confidence,
      verdict,
      steps,
      conclusion: pairs.length > 0
        ? `Eve a analysé ${pairs.length} transaction(s). La corrélation temporelle est possible car les timestamps sont publics dans le registre Bob.`
        : "Aucune transaction à analyser.",
      defense:    "Augmenter l'anonymity set (plus d'utilisateurs, plus de pièces) et introduire des délais aléatoires entre mint et spend.",
    });

    setRunning(false);
    setStep(5);
  }

  function sleep(ms) {
    return new Promise(r => setTimeout(r, ms));
  }

  const stepLabels = [
    "En attente…",
    "Récupération des données…",
    "Corrélation mint ↔ spend…",
    "Analyse des délais…",
    "Calcul des probabilités…",
    "Analyse terminée",
  ];

  return (
    <div className="page-timing">
      <h2>⏱ Attaque par corrélation temporelle</h2>
      <p className="page-desc">
        Eve exploite les <strong>timestamps publics</strong> dans le registre Bob pour
        corréler un mint avec une dépense. Si l'anonymity set est petit,
        elle peut attribuer la transaction avec une haute probabilité.
      </p>

      {/* Principe de l'attaque */}
      <div className="attack-principle">
        <h3>Principe</h3>
        <div className="principle-grid">
          <div className="principle-step">
            <span className="ps-num">1</span>
            <div>
              <strong>Eve observe</strong>
              <p>Alice minte C à T₁ — visible dans le registre public</p>
            </div>
          </div>
          <div className="ps-arrow">→</div>
          <div className="principle-step">
            <span className="ps-num">2</span>
            <div>
              <strong>Eve mesure</strong>
              <p>Alice dépense C à T₂ — visible dans le nullifier set</p>
            </div>
          </div>
          <div className="ps-arrow">→</div>
          <div className="principle-step">
            <span className="ps-num">3</span>
            <div>
              <strong>Eve calcule</strong>
              <p>P = 1/N où N = taille anonymity set au moment T₂</p>
            </div>
          </div>
        </div>
        <div className="principle-formula">
          <code>P(Alice est le minter) = 1 / |anonymity_set_à_T₂|</code>
        </div>
      </div>

      {/* Données disponibles */}
      <div className="attack-data">
        <h3>Données publiques disponibles (depuis Bob)</h3>
        <div className="data-summary">
          <span>{commitments.length} engagement(s) dans le registre</span>
          <span>{txlog.filter(e => e.type === "SPEND_ACCEPTED").length} dépense(s) effectuée(s)</span>
          <span>{txlog.filter(e => e.type === "MINT").length} mint(s) enregistré(s)</span>
          <button className="btn-refresh" onClick={loadData}>↻ Actualiser</button>
        </div>
      </div>

      {/* Anonymity set actuel */}
      <AnonymityMeter
        setSize={commitments.filter(c => !c.spent).length}
      />

      {/* Lancement de l'attaque */}
      <div className="attack-launch">
        <button
          className="btn-attack"
          onClick={runAttack}
          disabled={running}
        >
          {running ? "⏳ Analyse en cours…" : "🚀 Lancer l'attaque par timing"}
        </button>

        {running && (
          <div className="attack-progress">
            {stepLabels.map((label, i) => (
              <div key={i} className={`ap-step ${i < step ? "done" : i === step ? "current" : "waiting"}`}>
                <span className="ap-dot" />
                <span>{label}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Rapport */}
      {report && <AttackReport report={report} />}

      {/* Limites */}
      <div className="attack-limits">
        <h3>Limites de cette attaque</h3>
        <ul>
          <li>Si plusieurs utilisateurs mintent simultanément, l'attribution devient ambiguë</li>
          <li>Un délai aléatoire long entre mint et spend réduit la corrélation</li>
          <li>Dans un vrai système ZeroCoin, les timestamps peuvent être supprimés du registre public</li>
          <li>Cette attaque est <strong>passive</strong> — Eve ne casse pas la cryptographie</li>
          <li>Elle exploite les <strong>métadonnées</strong>, pas le contenu chiffré</li>
        </ul>
      </div>
    </div>
  );
}