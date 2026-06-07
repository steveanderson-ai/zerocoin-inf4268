import React, { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { Point } from "../crypto/ecc.js";
import { proveKnowledge } from "../crypto/schnorr.js";
import { getCoinsByOwner, markCoinSpent } from "../wallet.js";
import { spendCoin } from "../api.js";
import StepByStep from "../components/StepByStep.jsx";
import CoinCard from "../components/CoinCard.jsx";

/**
 * views/Spend.jsx — VERSION MULTI-UTILISATEURS
 *
 * N'affiche que les pièces de l'utilisateur actif.
 * La logique ZKP est identique — seul le filtrage change.
 *
 * Props :
 *  activeUser : objet utilisateur actif (ou null)
 */

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

export default function Spend({ activeUser }) {
  const navigate = useNavigate();

  const [unspentCoins,  setUnspentCoins]  = useState([]);
  const [spentCoins,    setSpentCoins]    = useState([]);
  const [selectedId,    setSelectedId]    = useState(null);
  const [isDoubleSpend, setIsDoubleSpend] = useState(false);
  const [stage,         setStage]         = useState("idle");
  const [steps,         setSteps]         = useState([]);
  const [result,        setResult]        = useState(null);
  const [error,         setError]         = useState(null);

  // Rechargement quand l'utilisateur change
  useEffect(() => {
    loadCoins();
    setSelectedId(null);
    setIsDoubleSpend(false);
    setSteps([]);
    setResult(null);
    setError(null);
    setStage("idle");
  }, [activeUser]);

  async function loadCoins() {
    if (!activeUser) {
      setUnspentCoins([]);
      setSpentCoins([]);
      return;
    }
    const all = await getCoinsByOwner(activeUser.id);
    setUnspentCoins(all.filter(c => !c.spent));
    setSpentCoins(all.filter(c => c.spent));
  }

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

  function selectUnspent(id) {
    setSelectedId(id);
    setIsDoubleSpend(false);
    setResult(null);
    setError(null);
    setSteps([]);
    setStage("idle");
  }

  function selectSpent(id) {
    setSelectedId(id);
    setIsDoubleSpend(true);
    setResult(null);
    setError(null);
    setSteps([]);
    setStage("idle");
  }

  async function handleSpend() {
    const allCoins = [...unspentCoins, ...spentCoins];
    const coin = allCoins.find(c => c.id === selectedId);
    if (!coin) return;

    setSteps([]);
    setResult(null);
    setError(null);
    setStage("running");

    try {
      // ── Étape 1 : Lecture des secrets ──────────────────────────────────
      addStep({
        title:  "Lecture des secrets depuis IndexedDB",
        icon:   "🔓",
        detail: `Secrets de ${activeUser.avatar} ${activeUser.name} récupérés localement`,
        status: "running",
      });
      await sleep(800);
      updateLastStep({
        status: "done",
        values: {
          "Propriétaire":  `${activeUser.avatar} ${activeUser.name}`,
          "s (montant)":   `${coin.montant} FCFA — 0x${coin.s.toString(16).slice(0, 16)}… (LOCAL)`,
          "r (blinding)":  `0x${coin.r.toString(16).slice(0, 16)}… (LOCAL)`,
          "C":             `0x${coin.Chex.slice(0, 20)}…`,
          "Source":        "IndexedDB — jamais sorti du navigateur",
        },
      });
      await sleep(400);

      // ── Étape 2 : Avertissement double dépense ─────────────────────────
      if (isDoubleSpend) {
        addStep({
          title:  "⚠️ Mode double dépense activé",
          icon:   "⚠️",
          detail: "Pièce déjà dépensée — serial dans le nullifier set de Bob",
          note:   "Bob consultera le nullifier set AVANT de vérifier la preuve ZKP",
          status: "done",
          values: {
            "Pièce":   `${coin.montant} FCFA — ${activeUser.name}`,
            "Statut":  "DÉJÀ DÉPENSÉE",
            "Attendu": "Bob → 409 DOUBLE_SPEND",
          },
        });
        await sleep(600);
      }

      // ── Étape 3 : Contexte ─────────────────────────────────────────────
      const ctx = `spend:${coin.serial}:${coin.montant}`;
      addStep({
        title:  "Préparation du contexte",
        icon:   "📋",
        detail: "ctx lie la preuve à cette pièce unique — non rejouable",
        status: "done",
        values: { "ctx": ctx },
      });
      await sleep(400);

      // ── Étape 4 : Nonces ───────────────────────────────────────────────
      addStep({
        title:  "Génération des nonces k₁, k₂",
        icon:   "🎲",
        detail: "k₁, k₂ ∈ [1, n-1] aléatoires via CSPRNG — détruits après usage",
        status: "running",
      });
      await sleep(900);
      updateLastStep({
        status: "done",
        values: {
          "k₁": "(256 bits aléatoires — LOCAL, jamais stockés)",
          "k₂": "(256 bits aléatoires — LOCAL, jamais stockés)",
          "A = k₁·G + k₂·H": "calculé sur secp256k1",
        },
      });
      await sleep(400);

      // ── Étape 5 : Challenge Fiat-Shamir ───────────────────────────────
      addStep({
        title:  "Challenge e = SHA256(C ∥ A ∥ ctx)",
        icon:   "🔑",
        detail: "Transformation Fiat-Shamir — protocole non-interactif",
        status: "running",
      });
      await sleep(700);

      // Génération réelle de la preuve Schnorr
      const C = Point.fromHex(coin.Chex);
      const proof = await proveKnowledge(C, coin.s, coin.r, ctx);

      updateLastStep({
        status: "done",
        values: {
          "e": proof.e.slice(0, 24) + "…",
          "A (commit nonce)": proof.Ahex.slice(0, 20) + "…",
        },
      });
      await sleep(400);

      // ── Étape 6 : Réponses z₁, z₂ ────────────────────────────────────
      addStep({
        title:  "Calcul z₁ = k₁ + e·s,  z₂ = k₂ + e·r",
        icon:   "✍️",
        detail: "s et r utilisés ici mais EXCLUS de la preuve finale",
        status: "running",
      });
      await sleep(800);
      updateLastStep({
        status: "done",
        values: {
          "z₁": proof.z1.slice(0, 24) + "…",
          "z₂": proof.z2.slice(0, 24) + "…",
          "s dans la preuve": "❌ ABSENT",
          "r dans la preuve": "❌ ABSENT",
        },
      });
      await sleep(400);

      // ── Étape 7 : Paquet envoyé ───────────────────────────────────────
      addStep({
        title:  "Constitution du paquet réseau",
        icon:   "📦",
        detail: "{ Chex, Ahex, e, z1, z2, serial, ctx } — s, r, owner EXCLUS",
        status: "done",
        values: {
          "Chex":   coin.Chex.slice(0, 20) + "…",
          "Ahex":   proof.Ahex.slice(0, 20) + "…",
          "serial": coin.serial.slice(0, 20) + "…",
          "s":      "❌ Non inclus",
          "r":      "❌ Non inclus",
          "owner":  `❌ Non inclus — Bob ne sait pas que c'est ${activeUser.name}`,
        },
      });
      await sleep(500);

      // ── Étape 8 : Envoi à Bob ─────────────────────────────────────────
      addStep({
        title:  "POST /api/spend → Bob :3000",
        icon:   "📤",
        detail: isDoubleSpend
          ? `⚠️ Serial déjà nullifié — Bob va détecter la tentative de ${activeUser.name}`
          : `Transmission de la preuve ZKP de ${activeUser.name}`,
        status: "running",
      });
      await sleep(600);

      const response = await spendCoin({
        Chex:   coin.Chex,
        Ahex:   proof.Ahex,
        e:      proof.e,
        z1:     proof.z1,
        z2:     proof.z2,
        serial: coin.serial,
        ctx,
      });

      updateLastStep({ status: "done" });
      await sleep(300);

      // ── CAS DOUBLE DÉPENSE ────────────────────────────────────────────
      if (response.status === 409) {
        addStep({
          title:  "Bob consulte le nullifier set SQLite",
          icon:   "🗂",
          detail: "Recherche du serial dans la table nullifiers (pré-ZKP)",
          status: "running",
        });
        await sleep(1100);
        updateLastStep({
          status: "error",
          values: {
            "Serial cherché":  coin.serial.slice(0, 24) + "…",
            "Présent en DB":   "✅ OUI — déjà nullifié",
            "Action Bob":      "Rejet IMMÉDIAT 409 — ZKP non vérifiée",
          },
        });
        await sleep(400);

        addStep({
          title:  "🚨 Bob répond 409 DOUBLE_SPEND",
          icon:   "🚨",
          detail: response.data?.message || "Serial déjà dans le nullifier set",
          status: "error",
          values: {
            "Code HTTP":         "409 Conflict",
            "Raison":            "DOUBLE_SPEND",
            "Preuve ZKP valide": "✅ Oui (mathématiquement)",
            "Accepté":           "❌ Non — serial bloqué définitivement",
          },
        });

        setStage("double_spend");
        setError(response.data?.message || "Double dépense — serial déjà nullifié");
        return;
      }

      // ── CAS ERREUR ────────────────────────────────────────────────────
      if (!response.ok) {
        throw new Error(response.data?.message || `Erreur serveur : ${response.status}`);
      }

      // ── CAS SUCCÈS ────────────────────────────────────────────────────
      addStep({
        title:  "Bob vérifie z₁·G + z₂·H = A + e·C",
        icon:   "🔍",
        detail: "Équation Schnorr vérifiée côté serveur — ZKP valide",
        status: "running",
      });
      await sleep(1000);
      updateLastStep({
        status: "done",
        values: {
          "LHS (z₁·G + z₂·H)": (response.data.schnorr?.lhsHex || "").slice(0, 20) + "…",
          "RHS (A + e·C)":      (response.data.schnorr?.rhsHex || "").slice(0, 20) + "…",
          "Équation":           "✅ LHS = RHS",
          "s révélé à Bob":     "❌ Non",
          "r révélé à Bob":     "❌ Non",
          "Identité de l'auteur": `❌ Bob ne sait pas que c'est ${activeUser.name}`,
        },
      });
      await sleep(400);

      addStep({
        title:  "Serial ajouté au nullifier set SQLite",
        icon:   "🗂",
        detail: "Enregistrement permanent — toute tentative future sera rejetée",
        status: "running",
      });
      await sleep(700);
      updateLastStep({
        status: "done",
        values: {
          "Serial":          coin.serial.slice(0, 24) + "…",
          "Double dépense":  "❌ Maintenant impossible",
        },
      });
      await sleep(400);

      addStep({
        title:  `✅ Bob répond 200 ACCEPTÉ`,
        icon:   "🎉",
        detail: `Pièce de ${coin.montant} FCFA de ${activeUser.name} dépensée`,
        status: "done",
        values: {
          "Proof ID":           response.data.proofId?.slice(0, 20) + "…",
          "Statut":             "ACCEPTÉ",
          "Identité connue Bob": `❌ Non — ${activeUser.name} est local uniquement`,
        },
      });

      // Marquer dans IndexedDB
      await markCoinSpent(coin.id);
      await loadCoins();

      setStage("done");
      setResult({
        accepted: true,
        proofId:  response.data.proofId,
        serial:   coin.serial,
        Chex:     coin.Chex,
        montant:  coin.montant,
      });

    } catch (err) {
      setStage("error");
      setError(err.message);
      addStep({ title: "❌ Erreur inattendue", icon: "🚨", detail: err.message, status: "error" });
    }
  }

  function reset() {
    setStage("idle");
    setSteps([]);
    setResult(null);
    setError(null);
    setSelectedId(null);
    setIsDoubleSpend(false);
    loadCoins();
  }

  const running = !["idle", "done", "error", "double_spend"].includes(stage);

  // ── Garde : pas d'utilisateur actif ──────────────────────────────────────
  if (!activeUser) {
    return (
      <div className="page-spend">
        <div className="no-user-warning">
          <div className="nuw-icon">⚠️</div>
          <h3>Aucun utilisateur actif</h3>
          <p>Sélectionnez un utilisateur pour voir ses pièces.</p>
          <button className="btn-primary" onClick={() => navigate("/users")}>
            👥 Gérer les utilisateurs
          </button>
        </div>
        <style>{`
          .no-user-warning {
            text-align: center; padding: 40px 20px;
            background: var(--bg2); border: 1px solid var(--border2);
            border-radius: var(--radius);
          }
          .nuw-icon { font-size: 48px; margin-bottom: 12px; }
          .no-user-warning h3 { margin-bottom: 8px; }
          .no-user-warning p  { color: var(--text2); margin-bottom: 20px; }
        `}</style>
      </div>
    );
  }

  return (
    <div className="page-spend">
      <h2>💸 Dépenser une pièce</h2>

      {/* Bandeau utilisateur actif */}
      <div
        className="spend-user-banner"
        style={{ borderColor: activeUser.color + "88", background: activeUser.color + "0d" }}
      >
        <span style={{ fontSize: 20 }}>{activeUser.avatar}</span>
        <strong style={{ color: activeUser.color }}>{activeUser.name}</strong>
        <span className="sub-text"> — Pièces de ce wallet uniquement</span>
        <button className="mub-change" onClick={() => navigate("/users")}>Changer →</button>
      </div>

      <p className="page-desc">
        {activeUser.name} génère une preuve Schnorr localement et l'envoie à Bob.
        Bob vérifie sans jamais voir s, r, ni l'identité de {activeUser.name}.
      </p>

      {/* Formulaire de sélection */}
      {stage === "idle" && (
        <div className="spend-form">

          {/* Pièces disponibles */}
          <div className="spend-section">
            <h3 style={{ color: activeUser.color }}>
              {activeUser.avatar} Pièces disponibles de {activeUser.name}
            </h3>
            {unspentCoins.length === 0 ? (
              <div className="empty-wallet">
                <p>Aucune pièce disponible pour {activeUser.name}.</p>
                <button
                  className="btn-primary"
                  style={{ background: activeUser.color }}
                  onClick={() => navigate("/mint")}
                >
                  ⚙️ Minter une pièce
                </button>
              </div>
            ) : (
              <div className="coins-grid">
                {unspentCoins.map(coin => (
                  <CoinCard
                    key={coin.id}
                    coin={coin}
                    selected={coin.id === selectedId && !isDoubleSpend}
                    onClick={() => selectUnspent(coin.id)}
                  />
                ))}
              </div>
            )}
          </div>

          {/* Pièces dépensées — double dépense */}
          <div className="spend-section spend-section-ds">
            <h3>🔴 Pièces dépensées de {activeUser.name} — Double dépense</h3>
            <p className="ds-explanation">
              Ces pièces ont un serial dans le nullifier set de Bob.
              Générer une nouvelle preuve valide sera rejeté avec <code>409 DOUBLE_SPEND</code>.
            </p>
            {spentCoins.length === 0 ? (
              <div className="empty-wallet">
                <p>Aucune pièce dépensée pour l'instant.</p>
              </div>
            ) : (
              <div className="coins-grid">
                {spentCoins.map(coin => (
                  <CoinCard
                    key={coin.id}
                    coin={coin}
                    selected={false}
                    selectedDs={coin.id === selectedId && isDoubleSpend}
                    onClick={() => selectSpent(coin.id)}
                  />
                ))}
              </div>
            )}
          </div>

          {/* Bouton d'action */}
          {selectedId && (
            <div className="spend-action">
              {isDoubleSpend ? (
                <div className="ds-warning-box">
                  <h4>⚠️ Mode double dépense activé</h4>
                  <p>
                    Une preuve ZKP valide sera générée pour {activeUser.name} — mais
                    Bob consulte d'abord son nullifier set et répondra{" "}
                    <code>409 DOUBLE_SPEND</code>.
                  </p>
                  <div className="ds-flow">
                    <span>{activeUser.name} génère preuve valide</span>
                    <span className="ds-arrow">→</span>
                    <span>POST /api/spend</span>
                    <span className="ds-arrow">→</span>
                    <span>Bob: serial dans nullifier?</span>
                    <span className="ds-arrow">→</span>
                    <span className="ds-reject">OUI → 409 REFUSÉ</span>
                  </div>
                  <button className="btn-danger btn-large" onClick={handleSpend}>
                    🚨 Tenter la double dépense
                  </button>
                </div>
              ) : (
                <>
                  <div className="spend-note">
                    <strong>Envoyé à Bob :</strong>{" "}
                    <code>{"{ Chex, Ahex, e, z1, z2, serial, ctx }"}</code>
                    <span className="red-note">s, r, owner : ABSENTS</span>
                  </div>
                  <button
                    className="btn-primary btn-large"
                    style={{ background: activeUser.color }}
                    onClick={handleSpend}
                  >
                    {activeUser.avatar} 💸 Générer preuve et dépenser
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      )}

      {/* Étapes du protocole */}
      {steps.length > 0 && (
        <StepByStep steps={steps} running={running} />
      )}

      {/* Résultat ACCEPTÉ */}
      {stage === "done" && result?.accepted && (
        <div className="result-card result-accepted">
          <div className="result-verdict result-verdict-ok">
            <span className="result-verdict-icon">✅</span>
            <div>
              <div className="result-verdict-title">ACCEPTÉ</div>
              <div className="result-verdict-sub">
                {activeUser.avatar} {activeUser.name} — {result.montant} FCFA dépensé
              </div>
            </div>
          </div>
          <div className="result-grid">
            <div className="result-row"><span>Proof ID</span><code>{result.proofId?.slice(0, 16)}…</code></div>
            <div className="result-row"><span>Montant</span><strong style={{ color: "var(--green)" }}>{result.montant} FCFA</strong></div>
            <div className="result-row"><span>Preuve ZKP</span><span className="yes">✅ Validée par Bob</span></div>
            <div className="result-row"><span>s révélé</span><span className="no">❌ Non</span></div>
            <div className="result-row"><span>r révélé</span><span className="no">❌ Non</span></div>
            <div className="result-row"><span>Identité connue de Bob</span><span className="no">❌ Non — {activeUser.name} est local</span></div>
            <div className="result-row"><span>Double dépense future</span><span className="no">❌ Impossible</span></div>
          </div>
          <p className="result-hint">
            💡 Tentez de dépenser à nouveau cette pièce pour voir le 409 DOUBLE_SPEND.
          </p>
          <button className="btn-secondary" onClick={reset}>↩ Retour</button>
        </div>
      )}

      {/* Résultat DOUBLE DÉPENSE */}
      {stage === "double_spend" && (
        <div className="result-card result-rejected">
          <div className="result-verdict result-verdict-reject">
            <span className="result-verdict-icon">🚨</span>
            <div>
              <div className="result-verdict-title">REFUSÉ</div>
              <div className="result-verdict-sub">
                409 Conflict — Double dépense détectée pour {activeUser.name}
              </div>
            </div>
          </div>
          <div className="result-grid">
            <div className="result-row"><span>Code HTTP</span><code style={{ color: "var(--red)" }}>409 Conflict</code></div>
            <div className="result-row"><span>Raison</span><strong style={{ color: "var(--red)" }}>DOUBLE_SPEND</strong></div>
            <div className="result-row"><span>Détection</span><span>Nullifier set SQLite (avant ZKP)</span></div>
            <div className="result-row"><span>Preuve ZKP valide ?</span><span className="yes">✅ Oui (mathématiquement)</span></div>
            <div className="result-row"><span>Accepté</span><span className="no">❌ Non — serial bloqué</span></div>
          </div>
          <div className="ds-explain-box">
            <h4>🔑 Pourquoi la fraude est détectée</h4>
            <ol>
              <li>Bob reçoit la preuve <code>{"{ Chex, Ahex, e, z1, z2, serial }"}</code></li>
              <li>Bob cherche le serial dans <code>nullifiers</code> (SQLite)</li>
              <li>Serial trouvé → rejet 409 immédiat</li>
              <li>La preuve ZKP <strong>n'est même pas vérifiée</strong></li>
            </ol>
          </div>
          <button className="btn-secondary" onClick={reset}>↩ Retour</button>
        </div>
      )}

      {/* Erreur générale */}
      {stage === "error" && (
        <div className="result-card error">
          <h3>❌ Erreur inattendue</h3>
          <p style={{ color: "var(--red)", marginBottom: 16 }}>{error}</p>
          <button className="btn-secondary" onClick={reset}>↩ Retour</button>
        </div>
      )}

      <style>{`
        .spend-user-banner {
          display: flex;
          align-items: center;
          gap: 10px;
          border: 1px solid;
          border-radius: var(--radius);
          padding: 8px 14px;
          margin-bottom: 14px;
          font-size: 13px;
        }
        .sub-text { color: var(--text2); }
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
        .no-user-warning {
          text-align: center; padding: 40px 20px;
          background: var(--bg2); border: 1px solid var(--border2);
          border-radius: var(--radius);
        }
        .nuw-icon { font-size: 48px; margin-bottom: 12px; }
        .no-user-warning h3 { margin-bottom: 8px; }
        .no-user-warning p  { color: var(--text2); margin-bottom: 20px; }
      `}</style>
    </div>
  );
}