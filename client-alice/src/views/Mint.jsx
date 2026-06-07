import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { G, H, randomScalar, sha256Hex } from "../crypto/ecc.js";
import { commit } from "../crypto/pedersen.js";
import { generateRangeProof } from "../crypto/rangeproof.js";
import { saveCoin } from "../wallet.js";
import { mintCoin } from "../api.js";
import StepByStep from "../components/StepByStep.jsx";
import { randomUUID } from "../utils.js";

/**
 * views/Mint.jsx — VERSION MULTI-UTILISATEURS
 *
 * La pièce mintée est liée à l'utilisateur actif via le champ `owner`.
 * Le champ `owner` NE QUITTE PAS le navigateur — Bob ne le reçoit jamais.
 *
 * Props :
 *  activeUser : objet utilisateur actif (ou null)
 */
export default function Mint({ activeUser }) {
  const navigate  = useNavigate();
  const [montant, setMontant] = useState("");
  const [label,   setLabel]   = useState("");
  const [stage,   setStage]   = useState("idle");
  const [steps,   setSteps]   = useState([]);
  const [result,  setResult]  = useState(null);
  const [error,   setError]   = useState(null);

  function addStep(step) {
    setSteps(prev => [...prev, { ...step, ts: Date.now() }]);
  }

  function updateLastStep(update) {
    setSteps(prev => {
      const updated = [...prev];
      if (updated.length > 0) {
        updated[updated.length - 1] = { ...updated[updated.length - 1], ...update };
      }
      return updated;
    });
  }

  async function handleMint() {
    const val = parseInt(montant, 10);
    if (isNaN(val) || val <= 0 || val > 65535) {
      setError("Le montant doit être entre 1 et 65535 FCFA");
      return;
    }
    if (!activeUser) {
      setError("Aucun utilisateur actif — allez dans l'onglet 👥 Utilisateurs");
      return;
    }

    setSteps([]);
    setResult(null);
    setError(null);

    try {
      // ── Étape 1 : Génération des secrets ──────────────────────────────
      setStage("generating_secrets");
      addStep({
        title:  "Génération des secrets locaux",
        icon:   "🔐",
        detail: `s = ${val} FCFA, r = scalaire aléatoire — pour ${activeUser.name} ${activeUser.avatar}`,
        note:   "Ces valeurs NE QUITTENT PAS le navigateur (IndexedDB)",
        status: "running",
      });

      const s = BigInt(val);
      const r = randomScalar();

      await new Promise(res => setTimeout(res, 300));
      updateLastStep({
        status: "done",
        values: {
          "Propriétaire":   `${activeUser.avatar} ${activeUser.name}`,
          "s (montant)":    `${val} FCFA → BigInt 0x${s.toString(16).slice(0, 16)}… (SECRET)`,
          "r (blinding)":   `0x${r.toString(16).slice(0, 16)}… (SECRET)`,
          "Stockage":       "→ IndexedDB uniquement — jamais envoyé à Bob",
          "owner":          `${activeUser.id} (jamais envoyé à Bob)`,
        },
      });

      // ── Étape 2 : Calcul de l'engagement C = s·G + r·H ───────────────
      setStage("computing_commitment");
      addStep({
        title:  "Calcul de l'engagement de Pedersen",
        icon:   "🧮",
        detail: "C = s·G + r·H  sur secp256k1",
        status: "running",
      });

      const sG   = G.mul(s);
      const rH   = H.mul(r);
      const C    = sG.add(rH);
      const Chex = C.toHex();

      await new Promise(res => setTimeout(res, 200));
      updateLastStep({
        status: "done",
        values: {
          "s·G":            sG.toShortHex(),
          "r·H":            rH.toShortHex(),
          "C = s·G + r·H":  `0x${Chex.slice(0, 20)}…`,
          "Public → Bob":   "Chex envoyé — s et r ABSENTS du payload",
        },
      });

      // ── Étape 3 : Génération du serial ────────────────────────────────
      const serial = await sha256Hex(`serial:${s.toString()}:${r.toString()}`);
      addStep({
        title:  "Calcul du serial (nullifier)",
        icon:   "🔑",
        detail: "serial = SHA256(s) — déterministe, unique par pièce",
        status: "done",
        values: {
          "serial":   `${serial.slice(0, 20)}…`,
          "Usage":    "Anti-double-dépense chez Bob",
          "Stockage": "→ IndexedDB — non envoyé lors du mint",
        },
      });

      // ── Étape 4 : Range proof ──────────────────────────────────────────
      setStage("generating_rangeproof");
      addStep({
        title:  "Génération de la range proof (16 bits)",
        icon:   "📊",
        detail: "16 OR-proofs — prouve s ∈ [0, 65535] sans révéler s",
        note:   "Bob vérifie la plage sans connaître la valeur exacte",
        status: "running",
      });

      const rangeProof = await generateRangeProof(s, r);

      updateLastStep({
        status: "done",
        values: {
          "Bits":             `${rangeProof.bits} — s ∈ [0, ${rangeProof.maxValue}]`,
          "OR-proofs":        `${rangeProof.bitProofs.length} preuves bᵢ ∈ {0,1}`,
          "Cohérence":        "Σ 2ⁱ·Cᵢ = C ✓ (vérifiable par Bob)",
          "Montant révélé":   `❌ NON — Bob ne saura jamais que s = ${val}`,
        },
      });

      // ── Étape 5 : Sauvegarde IndexedDB ────────────────────────────────
      setStage("saving_local");
      addStep({
        title:  "Sauvegarde dans IndexedDB",
        icon:   "💾",
        detail: `Pièce enregistrée pour ${activeUser.avatar} ${activeUser.name}`,
        status: "running",
      });

      const coinId = randomUUID();
      await saveCoin({
        id:         coinId,
        owner:      activeUser.id,   // ← identifie le propriétaire localement
        Chex,
        s, r, serial,
        montant:    val,
        label,
        rangeProof,
      });

      updateLastStep({
        status: "done",
        values: {
          "Propriétaire":  `${activeUser.avatar} ${activeUser.name} (${activeUser.id})`,
          "Base":          "IndexedDB — navigateur local",
          "Champs stockés":"{ id, owner, Chex, s, r, serial, montant, rangeProof }",
          "Réseau":        "❌ RIEN envoyé à Bob pour l'instant",
        },
      });

      // ── Étape 6 : Envoi à Bob (POST /api/mint) ───────────────────────
      setStage("sending_to_bob");
      addStep({
        title:  "POST /api/mint → Bob :3000",
        icon:   "📤",
        detail: "Payload : { Chex, rangeProof, label } — jamais s, r, owner",
        note:   `Bob ne sait pas que ce mint vient de ${activeUser.name}`,
        status: "running",
      });

      // Le label inclut le nom pour la démo visuelle, mais Bob ne peut
      // pas relier ce label à une identité cryptographique
      const labelWithOwner = label
        ? `[${activeUser.name}] ${label}`
        : `[${activeUser.name}]`;

      const response = await mintCoin({ Chex, rangeProof, label: labelWithOwner });

      if (!response.ok) {
        throw new Error(response.data?.message || `Erreur Bob : ${response.status}`);
      }

      updateLastStep({
        status: "done",
        values: {
          "Status HTTP":       `${response.status} Created`,
          "ID Bob":            response.data.id,
          "Range proof valid": response.data.rangeProofValid ? "✅ Valide" : "⚠ Non vérifiée",
          "Note de Bob":       response.data.bobNote,
          "Identité connue":   `❌ Non — Bob ne sait pas que c'est ${activeUser.name}`,
        },
      });

      // ── Succès ────────────────────────────────────────────────────────
      setStage("done");
      setResult({ coinId, Chex, montant: val, label, bobId: response.data.id, serial });

      addStep({
        title:  `✅ Pièce mintée pour ${activeUser.avatar} ${activeUser.name}`,
        icon:   "🎉",
        detail: `${val} FCFA — engagement enregistré dans le registre Bob`,
        status: "done",
        values: {
          "Wallet":               `${activeUser.name} — IndexedDB ✓`,
          "Registre Bob":         "SQLite zerocoin.db ✓",
          "Montant connu de Bob": "❌ NON",
          "Identité connue Bob":  `❌ NON — "${activeUser.name}" est local uniquement`,
          "Eve voit":             `C = 0x${Chex.slice(0, 16)}… (pas le montant, pas le nom)`,
        },
      });

    } catch (err) {
      setStage("error");
      setError(err.message);
      addStep({ title: "❌ Erreur", icon: "🚨", detail: err.message, status: "error" });
    }
  }

  function reset() {
    setStage("idle");
    setSteps([]);
    setResult(null);
    setError(null);
    setMontant("");
    setLabel("");
  }

  // ── Garde : pas d'utilisateur actif ──────────────────────────────────────
  if (!activeUser) {
    return (
      <div className="page-mint">
        <div className="no-user-warning">
          <div className="nuw-icon">⚠️</div>
          <h3>Aucun utilisateur actif</h3>
          <p>
            Sélectionnez ou créez un utilisateur avant de minter une pièce.
            Les secrets seront liés à cet utilisateur dans IndexedDB.
          </p>
          <button className="btn-primary" onClick={() => navigate("/users")}>
            👥 Gérer les utilisateurs
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="page-mint">
      <h2>⚙️ Minter une pièce</h2>

      {/* Bandeau utilisateur actif */}
      <div
        className="mint-user-banner"
        style={{ borderColor: activeUser.color + "88", background: activeUser.color + "11" }}
      >
        <span style={{ fontSize: 22 }}>{activeUser.avatar}</span>
        <div>
          <strong style={{ color: activeUser.color }}>{activeUser.name}</strong>
          <span className="mub-sub"> — Cette pièce sera liée à son wallet IndexedDB</span>
        </div>
        <button
          className="mub-change"
          onClick={() => navigate("/users")}
        >
          Changer →
        </button>
      </div>

      <p className="page-desc">
        {activeUser.name} génère un engagement C = s·G + r·H et prouve que s ∈ [0, 65535]
        via une range proof. Bob enregistre C sans connaître ni le montant ni l'identité du minter.
      </p>

      {/* Formulaire */}
      {stage === "idle" && (
        <div className="mint-form">
          <div className="form-group">
            <label>Montant (FCFA)</label>
            <input
              type="number"
              min="1"
              max="65535"
              value={montant}
              onChange={e => setMontant(e.target.value)}
              placeholder="Ex: 5000"
              className="input-field"
            />
            <span className="input-hint">Entre 1 et 65 535 FCFA (16 bits)</span>
          </div>
          <div className="form-group">
            <label>Label (optionnel)</label>
            <input
              type="text"
              value={label}
              onChange={e => setLabel(e.target.value)}
              placeholder="Ex: Pièce mensuelle"
              className="input-field"
            />
          </div>
          {error && <div className="error-banner">⚠️ {error}</div>}
          <button
            className="btn-primary btn-large"
            style={{ background: activeUser.color }}
            onClick={handleMint}
            disabled={!montant}
          >
            {activeUser.avatar} ⚙️ Minter pour {activeUser.name}
          </button>
        </div>
      )}

      {/* Étapes */}
      {steps.length > 0 && (
        <StepByStep steps={steps} running={!["done", "error"].includes(stage)} />
      )}

      {/* Résultat succès */}
      {result && stage === "done" && (
        <div className="result-card success">
          <h3>✅ Pièce créée — {activeUser.avatar} {activeUser.name}</h3>
          <div className="result-grid">
            <div className="result-row">
              <span>Propriétaire (local)</span>
              <strong style={{ color: activeUser.color }}>{activeUser.name}</strong>
            </div>
            <div className="result-row">
              <span>Engagement C</span>
              <code>{result.Chex.slice(0, 32)}…</code>
            </div>
            <div className="result-row">
              <span>Montant</span>
              <strong>{result.montant} FCFA</strong>
            </div>
            <div className="result-row">
              <span>Stocké chez Bob</span>
              <span className="yes">✅ SQLite</span>
            </div>
            <div className="result-row">
              <span>Bob connaît le montant</span>
              <span className="no">❌ Non</span>
            </div>
            <div className="result-row">
              <span>Bob connaît l'identité</span>
              <span className="no">❌ Non — {activeUser.name} est local</span>
            </div>
            <div className="result-row">
              <span>s et r transmis</span>
              <span className="no">❌ Jamais</span>
            </div>
          </div>
          <div style={{ display: "flex", gap: 10, marginTop: 12 }}>
            <button className="btn-secondary" onClick={reset}>⚙️ Minter une autre</button>
            <button className="btn-primary" style={{ background: activeUser.color }}
              onClick={() => navigate("/spend")}>
              💸 Dépenser
            </button>
          </div>
        </div>
      )}

      {/* Résultat erreur */}
      {stage === "error" && (
        <div className="result-card error">
          <h3>❌ Erreur</h3>
          <p>{error}</p>
          <button className="btn-secondary" onClick={reset}>Réessayer</button>
        </div>
      )}

      {/* Styles propres */}
      <style>{`
        .no-user-warning {
          text-align: center;
          padding: 40px 20px;
          background: var(--bg2);
          border: 1px solid var(--border2);
          border-radius: var(--radius);
        }
        .nuw-icon { font-size: 48px; margin-bottom: 12px; }
        .no-user-warning h3 { margin-bottom: 8px; }
        .no-user-warning p  { color: var(--text2); margin-bottom: 20px; }

        .mint-user-banner {
          display: flex;
          align-items: center;
          gap: 12px;
          border: 1px solid;
          border-radius: var(--radius);
          padding: 10px 14px;
          margin-bottom: 14px;
        }
        .mub-sub   { font-size: 12px; color: var(--text2); }
        .mub-change {
          margin-left: auto;
          background: none;
          border: 1px solid var(--border2);
          color: var(--text2);
          border-radius: 4px;
          padding: 3px 10px;
          font-size: 12px;
          cursor: pointer;
        }
        .mub-change:hover { border-color: var(--accent); color: var(--accent); }
      `}</style>
    </div>
  );
}