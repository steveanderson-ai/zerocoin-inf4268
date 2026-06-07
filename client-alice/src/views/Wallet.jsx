import React, { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import {
  getCoins,
  getCoinsByOwner,
  clearWalletForOwner,
  clearWallet,
  getWalletStats,
  getUserStats,
} from "../wallet.js";

/**
 * views/Wallet.jsx — VERSION MULTI-UTILISATEURS
 *
 * Affiche :
 *  - Un onglet "Tous les wallets" avec vue globale
 *  - Un onglet par utilisateur avec ses pièces et secrets
 *  - Boutons pour vider le wallet d'un utilisateur ou de tous
 *
 * Props :
 *  activeUser : utilisateur actif (peut être null)
 *  users      : liste complète des utilisateurs
 */
export default function Wallet({ activeUser, users }) {
  const navigate   = useNavigate();
  const [coins,    setCoins]   = useState([]);
  const [stats,    setStats]   = useState(null);
  const [userStats, setUserStats] = useState({});
  const [tab,      setTab]     = useState("all"); // "all" | userId
  const [reveal,   setReveal]  = useState({});    // coinId → boolean

  useEffect(() => {
    loadAll();
  }, [users, tab]);

  async function loadAll() {
    const global = await getWalletStats();
    setStats(global);

    // Stats par utilisateur
    const us = {};
    for (const u of users) {
      us[u.id] = await getUserStats(u.id);
    }
    setUserStats(us);

    // Pièces selon l'onglet
    if (tab === "all") {
      setCoins(await getCoins());
    } else {
      setCoins(await getCoinsByOwner(tab));
    }
  }

  async function handleClearTab() {
    if (tab === "all") {
      if (!confirm("Supprimer TOUTES les pièces de TOUS les utilisateurs ? Bob conserve son registre.")) return;
      await clearWallet();
    } else {
      const user = users.find(u => u.id === tab);
      if (!confirm(`Supprimer toutes les pièces de ${user?.name || tab} ? Bob conserve son registre.`)) return;
      await clearWalletForOwner(tab);
    }
    loadAll();
  }

  function toggleReveal(id) {
    setReveal(prev => ({ ...prev, [id]: !prev[id] }));
  }

  // Trouver le nom de l'utilisateur propriétaire d'une pièce
  function ownerName(ownerId) {
    const u = users.find(u => u.id === ownerId);
    return u ? `${u.avatar} ${u.name}` : ownerId;
  }
  function ownerColor(ownerId) {
    return users.find(u => u.id === ownerId)?.color || "var(--accent)";
  }

  const currentUser = tab !== "all" ? users.find(u => u.id === tab) : null;

  return (
    <div className="page-wallet">
      <div className="wallet-header">
        <div>
          <h2>💼 Wallets — IndexedDB</h2>
          <p className="page-desc">
            Les secrets (s, r, serial) sont stockés uniquement dans IndexedDB, jamais
            transmis à Bob. Chaque utilisateur possède ses propres secrets isolés.
          </p>
        </div>
        <div className="wallet-actions">
          <button className="btn-secondary btn-sm" onClick={loadAll}>↻ Actualiser</button>
          <button className="btn-danger btn-sm" onClick={handleClearTab}>
            🗑 {tab === "all" ? "Vider tous" : `Vider ${currentUser?.name || tab}`}
          </button>
        </div>
      </div>

      {/* Stats globales */}
      {stats && (
        <div className="wallet-stats">
          <div className="wstat"><span>Total (tous)</span><strong>{stats.totalCoins}</strong></div>
          <div className="wstat"><span>Non dépensées</span><strong className="green">{stats.unspentCoins}</strong></div>
          <div className="wstat"><span>Dépensées</span><strong className="red">{stats.spentCoins}</strong></div>
          <div className="wstat"><span>Solde global</span><strong>{stats.totalBalance} FCFA</strong></div>
          <div className="wstat"><span>Utilisateurs</span><strong>{users.length}</strong></div>
        </div>
      )}

      {/* Onglets par utilisateur */}
      <div className="wallet-tabs">
        <button
          className={`wallet-tab ${tab === "all" ? "active" : ""}`}
          onClick={() => setTab("all")}
        >
          🌐 Tous ({stats?.totalCoins ?? 0})
        </button>
        {users.map(u => (
          <button
            key={u.id}
            className={`wallet-tab ${tab === u.id ? "active" : ""}`}
            style={tab === u.id ? { borderBottomColor: u.color, color: u.color } : {}}
            onClick={() => setTab(u.id)}
          >
            {u.avatar} {u.name}
            <span className="wt-badge">
              {userStats[u.id]?.unspentCoins ?? 0}
            </span>
            {activeUser?.id === u.id && (
              <span className="wt-active-dot" style={{ background: u.color }} />
            )}
          </button>
        ))}
      </div>

      {/* Note IndexedDB */}
      <div className="indexeddb-info">
        <h3>🗄 Stockage : IndexedDB (navigateur)</h3>
        {tab === "all" ? (
          <p>
            Vue globale de tous les wallets. Chaque pièce est liée à son propriétaire
            via le champ <code>owner</code>. Les secrets ne quittent jamais ce navigateur.
          </p>
        ) : (
          <p style={{ color: currentUser?.color }}>
            Wallet de <strong>{currentUser?.avatar} {currentUser?.name}</strong> —
            secrets stockés sous l'identifiant <code>{tab}</code>.
            <br />
            <span style={{ color: "var(--text2)", fontSize: 12 }}>
              Ouvrez DevTools → Application → IndexedDB → zerocoin-multiuser-wallet → coins
            </span>
          </p>
        )}
        <p className="note-zkp" style={{ marginTop: 6 }}>
          Lors d'une dépense, s et r sont utilisés localement pour calculer z₁ et z₂ —
          ils n'apparaissent dans aucune requête réseau. Vérifiable dans DevTools → Réseau.
        </p>
      </div>

      {/* Liste des pièces */}
      {coins.length === 0 ? (
        <div className="empty-state">
          {tab === "all"
            ? "Aucune pièce dans aucun wallet. Mintez d'abord des pièces."
            : `Aucune pièce pour ${currentUser?.name || tab}. Mintez une pièce dans l'onglet ⚙️ Minter.`}
          {activeUser && (
            <button
              className="btn-secondary"
              style={{ display: "block", margin: "12px auto" }}
              onClick={() => navigate("/mint")}
            >
              ⚙️ Aller minter
            </button>
          )}
        </div>
      ) : (
        <div className="coins-list">
          {coins.map(coin => {
            const color = ownerColor(coin.owner);
            return (
              <div key={coin.id} className={`wallet-coin ${coin.spent ? "spent" : "unspent"}`}
                style={{ borderLeftColor: color, borderLeftWidth: 3, borderLeftStyle: "solid" }}
              >
                <div className="coin-top">
                  <div className="coin-info">
                    <span className="coin-badge">{coin.spent ? "✓ Dépensée" : "● Disponible"}</span>
                    <span className="coin-amount">{coin.montant} FCFA</span>
                    {coin.label && <span className="coin-label">{coin.label}</span>}
                    {/* Afficher le propriétaire dans la vue "tous" */}
                    {tab === "all" && (
                      <span className="coin-owner" style={{ color }}>
                        {ownerName(coin.owner)}
                      </span>
                    )}
                  </div>
                  <button
                    className="btn-reveal"
                    onClick={() => toggleReveal(coin.id)}
                  >
                    {reveal[coin.id] ? "🙈 Masquer" : "👁 Révéler secrets"}
                  </button>
                </div>

                <div className="coin-public">
                  <div className="data-row">
                    <span className="data-key">Engagement C (public)</span>
                    <code className="data-val">{coin.Chex.slice(0, 32)}…</code>
                  </div>
                  <div className="data-row">
                    <span className="data-key">Serial (nullifier)</span>
                    <code className="data-val">{coin.serial.slice(0, 32)}…</code>
                  </div>
                  <div className="data-row">
                    <span className="data-key">Propriétaire (local)</span>
                    <span style={{ color }}>{ownerName(coin.owner)}</span>
                  </div>
                  <div className="data-row">
                    <span className="data-key">Créée le</span>
                    <span>{new Date(coin.createdAt).toLocaleString("fr-FR")}</span>
                  </div>
                  {coin.spent && coin.spentAt && (
                    <div className="data-row">
                      <span className="data-key">Dépensée le</span>
                      <span>{new Date(coin.spentAt).toLocaleString("fr-FR")}</span>
                    </div>
                  )}
                  <div className="data-row">
                    <span className="data-key">Propriétaire connu de Bob</span>
                    <span className="no">❌ Non — Bob ne connaît que C</span>
                  </div>
                </div>

                {reveal[coin.id] && (
                  <div className="coin-secrets">
                    <div className="secrets-warning">
                      ⚠️ Données secrètes — visibles ici pour démonstration uniquement.
                    </div>
                    <div className="data-row secret">
                      <span className="data-key">s (montant)</span>
                      <code className="data-val secret-val">
                        {coin.s?.toString(16).padStart(64, "0").slice(0, 32)}… = {coin.montant} FCFA
                      </code>
                    </div>
                    <div className="data-row secret">
                      <span className="data-key">r (blinding factor)</span>
                      <code className="data-val secret-val">
                        {coin.r?.toString(16).padStart(64, "0").slice(0, 32)}…
                      </code>
                    </div>
                    <div className="data-row secret">
                      <span className="data-key">serial = SHA256(s)</span>
                      <code className="data-val secret-val">{coin.serial}</code>
                    </div>
                    <div className="data-row secret">
                      <span className="data-key">owner (local seulement)</span>
                      <code className="data-val secret-val">{coin.owner}</code>
                    </div>
                    <div className="secrets-confirm">
                      ✅ Ces données existent dans IndexedDB mais ne figurent dans
                      AUCUNE requête réseau vers Bob. Le champ <code>owner</code> n'est
                      jamais envoyé — Bob ne sait pas qui est {ownerName(coin.owner)}.
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Styles propres */}
      <style>{`
        .wallet-tabs {
          display: flex;
          gap: 2px;
          overflow-x: auto;
          border-bottom: 1px solid var(--border);
          margin-bottom: 16px;
          padding-bottom: 0;
        }
        .wallet-tab {
          background: none;
          border: none;
          border-bottom: 2px solid transparent;
          color: var(--text2);
          padding: 8px 14px;
          font-size: 13px;
          cursor: pointer;
          white-space: nowrap;
          display: flex;
          align-items: center;
          gap: 6px;
          transition: color 0.15s;
          position: relative;
        }
        .wallet-tab:hover { color: var(--text); }
        .wallet-tab.active {
          color: var(--accent);
          border-bottom-color: var(--accent);
        }
        .wt-badge {
          background: var(--bg3);
          border-radius: 10px;
          padding: 1px 6px;
          font-size: 11px;
          color: var(--text2);
        }
        .wt-active-dot {
          width: 6px;
          height: 6px;
          border-radius: 50%;
          flex-shrink: 0;
        }
        .coin-owner {
          font-size: 12px;
          font-weight: 600;
          padding: 1px 6px;
          background: currentColor;
          border-radius: 3px;
          background-clip: unset;
          background: transparent;
          border: 1px solid currentColor;
          border-radius: 20px;
        }
      `}</style>
    </div>
  );
}