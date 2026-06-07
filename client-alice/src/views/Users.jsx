import React, { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import {
  getUsers,
  addUser,
  removeUser,
  getUserStats,
  AVATARS,
  COLORS,
} from "../wallet.js";

/**
 * views/Users.jsx
 * Gestion complète des utilisateurs du wallet ZeroCoin.
 *
 * Fonctionnalités :
 *  - Affichage de tous les utilisateurs (cartes)
 *  - Sélection de l'utilisateur actif (avec redirection vers Mint)
 *  - Création d'un nouvel utilisateur (nom, avatar, couleur)
 *  - Suppression d'un utilisateur (avec ses pièces)
 *  - Visualisation du rôle de chaque utilisateur dans l'anonymity set
 *
 * Props :
 *  activeUser   : objet utilisateur actif (ou null)
 *  users        : liste des utilisateurs (état App)
 *  onUserChange : fonction(user) → change l'utilisateur actif dans App
 *  onRefresh    : fonction() → rafraîchit la liste dans App
 */
export default function Users({ activeUser, users, onUserChange, onRefresh }) {
  const navigate = useNavigate();

  const [localUsers,   setLocalUsers]   = useState(users);
  const [stats,        setStats]        = useState({});       // userId → stats
  const [showForm,     setShowForm]     = useState(false);
  const [formName,     setFormName]     = useState("");
  const [formAvatar,   setFormAvatar]   = useState(AVATARS[0]);
  const [formColor,    setFormColor]    = useState(COLORS[0]);
  const [formError,    setFormError]    = useState("");
  const [formLoading,  setFormLoading]  = useState(false);
  const [deleteConf,   setDeleteConf]   = useState(null);     // userId en attente de confirmation

  // Synchroniser avec les props si App les met à jour
  useEffect(() => {
    setLocalUsers(users);
    loadStats(users);
  }, [users]);

  async function loadStats(userList) {
    const results = {};
    for (const u of userList) {
      try {
        results[u.id] = await getUserStats(u.id);
      } catch {
        results[u.id] = { totalCoins: 0, unspentCoins: 0, spentCoins: 0, totalBalance: 0 };
      }
    }
    setStats(results);
  }

  // ── Sélection d'un utilisateur ───────────────────────────────────────────
  function handleSelect(user) {
    onUserChange(user);
    navigate("/mint");
  }

  // ── Création d'un utilisateur ────────────────────────────────────────────
  async function handleCreate(e) {
    e.preventDefault();
    if (!formName.trim()) {
      setFormError("Le nom est obligatoire");
      return;
    }
    setFormLoading(true);
    setFormError("");
    try {
      await addUser(formName.trim(), formAvatar, formColor);
      setFormName("");
      setFormAvatar(AVATARS[0]);
      setFormColor(COLORS[0]);
      setShowForm(false);
      await onRefresh();
    } catch (err) {
      setFormError(err.message);
    } finally {
      setFormLoading(false);
    }
  }

  // ── Suppression d'un utilisateur ─────────────────────────────────────────
  async function handleDelete(userId) {
    await removeUser(userId);
    setDeleteConf(null);
    await onRefresh();
  }

  // ── Calcul de l'anonymity set local ──────────────────────────────────────
  const totalUnspent = Object.values(stats).reduce((sum, s) => sum + (s?.unspentCoins || 0), 0);

  // ── Rendu ─────────────────────────────────────────────────────────────────
  return (
    <div className="page-users">

      {/* ── En-tête ── */}
      <div className="users-header">
        <div>
          <h2>👥 Gestion des utilisateurs</h2>
          <p className="page-desc">
            Chaque utilisateur possède ses propres secrets (s, r) stockés dans IndexedDB.
            Plus il y a d'utilisateurs qui montent des pièces, plus l'anonymity set est grand
            et plus il devient difficile pour Eve d'attribuer une dépense.
          </p>
        </div>
        <button
          className="btn-add-user"
          onClick={() => { setShowForm(true); setFormError(""); }}
        >
          + Ajouter un utilisateur
        </button>
      </div>

      {/* ── Indicateur anonymity set ── */}
      <div className="anon-indicator">
        <div className="ai-bar">
          <div
            className="ai-fill"
            style={{
              width: `${Math.min(100, (localUsers.length / 10) * 100)}%`,
              background: localUsers.length < 3
                ? "#ff4444"
                : localUsers.length < 6
                ? "#ffaa00"
                : "#00cc66",
            }}
          />
        </div>
        <div className="ai-info">
          <div className="ai-label">
            Anonymity set potentiel : <strong>{totalUnspent}</strong> pièce{totalUnspent > 1 ? "s" : ""} non dépensée{totalUnspent > 1 ? "s" : ""}
            sur <strong>{localUsers.length}</strong> utilisateur{localUsers.length > 1 ? "s" : ""}
          </div>
          <div className={`ai-level ${localUsers.length < 3 ? "low" : localUsers.length < 6 ? "medium" : "high"}`}>
            {localUsers.length < 2
              ? "⚠️ Anonymat nul — Eve identifie avec certitude"
              : localUsers.length < 4
              ? "🟡 Anonymat faible — augmentez le nombre d'utilisateurs"
              : localUsers.length < 8
              ? "🟠 Anonymat modéré"
              : "🟢 Anonymat élevé"}
          </div>
        </div>
      </div>

      {/* ── Formulaire d'ajout ── */}
      {showForm && (
        <div className="user-form-overlay" onClick={(e) => { if (e.target === e.currentTarget) setShowForm(false); }}>
          <div className="user-form-modal">
            <div className="ufm-header">
              <h3>Créer un nouvel utilisateur</h3>
              <button className="ufm-close" onClick={() => setShowForm(false)}>✕</button>
            </div>

            <form onSubmit={handleCreate} className="ufm-body">
              {/* Nom */}
              <div className="form-group">
                <label>Nom de l'utilisateur *</label>
                <input
                  type="text"
                  className="input-field"
                  value={formName}
                  onChange={e => setFormName(e.target.value)}
                  placeholder="Ex: Bob, Carol, David…"
                  autoFocus
                  maxLength={32}
                />
                <span className="input-hint">Unique, 1 à 32 caractères</span>
              </div>

              {/* Avatar */}
              <div className="form-group">
                <label>Avatar</label>
                <div className="avatar-grid">
                  {AVATARS.map(av => (
                    <button
                      key={av}
                      type="button"
                      className={`avatar-btn ${formAvatar === av ? "selected" : ""}`}
                      onClick={() => setFormAvatar(av)}
                    >
                      {av}
                    </button>
                  ))}
                </div>
              </div>

              {/* Couleur */}
              <div className="form-group">
                <label>Couleur</label>
                <div className="color-grid">
                  {COLORS.map(col => (
                    <button
                      key={col}
                      type="button"
                      className={`color-btn ${formColor === col ? "selected" : ""}`}
                      style={{ background: col }}
                      onClick={() => setFormColor(col)}
                    />
                  ))}
                </div>
              </div>

              {/* Prévisualisation */}
              <div className="user-preview" style={{ borderColor: formColor + "88" }}>
                <span className="up-avatar">{formAvatar}</span>
                <div>
                  <div className="up-name" style={{ color: formColor }}>
                    {formName || "Nom de l'utilisateur"}
                  </div>
                  <div className="up-sub">Wallet vide — prêt à minter</div>
                </div>
              </div>

              {formError && (
                <div className="form-error">⚠️ {formError}</div>
              )}

              <div className="ufm-actions">
                <button type="button" className="btn-secondary" onClick={() => setShowForm(false)}>
                  Annuler
                </button>
                <button
                  type="submit"
                  className="btn-primary"
                  style={{ background: formColor }}
                  disabled={formLoading || !formName.trim()}
                >
                  {formLoading ? "Création…" : `${formAvatar} Créer ${formName || "l'utilisateur"}`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── Liste des utilisateurs ── */}
      {localUsers.length === 0 ? (
        <div className="users-empty">
          <p>Aucun utilisateur. Créez-en un pour commencer.</p>
        </div>
      ) : (
        <div className="users-grid">
          {localUsers.map(user => {
            const s        = stats[user.id] || {};
            const isActive = activeUser?.id === user.id;

            return (
              <div
                key={user.id}
                className={`user-card ${isActive ? "active" : ""}`}
                style={{ borderColor: isActive ? user.color : undefined }}
              >
                {/* Badge actif */}
                {isActive && (
                  <div className="uc-active-badge" style={{ background: user.color }}>
                    ● Actif
                  </div>
                )}

                {/* Avatar + Nom */}
                <div className="uc-identity">
                  <div className="uc-avatar" style={{ background: user.color + "22", borderColor: user.color + "55" }}>
                    {user.avatar}
                  </div>
                  <div className="uc-name" style={{ color: user.color }}>
                    {user.name}
                  </div>
                  <div className="uc-since">
                    Créé le {new Date(user.createdAt).toLocaleDateString("fr-FR")}
                  </div>
                </div>

                {/* Statistiques */}
                <div className="uc-stats">
                  <div className="ucs-row">
                    <span>Pièces totales</span>
                    <strong>{s.totalCoins ?? "—"}</strong>
                  </div>
                  <div className="ucs-row">
                    <span>Non dépensées</span>
                    <strong className="ucs-green">{s.unspentCoins ?? "—"}</strong>
                  </div>
                  <div className="ucs-row">
                    <span>Dépensées</span>
                    <strong className="ucs-red">{s.spentCoins ?? "—"}</strong>
                  </div>
                  <div className="ucs-row">
                    <span>Solde</span>
                    <strong>{s.totalBalance ?? 0} FCFA</strong>
                  </div>
                </div>

                {/* Note anonymat */}
                <div className="uc-anon-note">
                  {s.unspentCoins > 0
                    ? `✅ Contribue à l'anonymity set (${s.unspentCoins} pièce${s.unspentCoins > 1 ? "s" : ""})`
                    : "⚪ Aucune pièce non dépensée"}
                </div>

                {/* Actions */}
                <div className="uc-actions">
                  {!isActive ? (
                    <button
                      className="btn-select-user"
                      style={{ borderColor: user.color, color: user.color }}
                      onClick={() => handleSelect(user)}
                    >
                      {user.avatar} Sélectionner
                    </button>
                  ) : (
                    <div className="uc-current-label" style={{ color: user.color }}>
                      ● Utilisateur actif
                    </div>
                  )}

                  {/* Suppression — pas sur l'utilisateur actif si c'est le seul */}
                  {(!isActive || localUsers.length > 1) && (
                    deleteConf === user.id ? (
                      <div className="uc-delete-confirm">
                        <span>Supprimer avec ses pièces ?</span>
                        <button
                          className="btn-danger-sm"
                          onClick={() => handleDelete(user.id)}
                        >
                          Oui, supprimer
                        </button>
                        <button
                          className="btn-cancel-sm"
                          onClick={() => setDeleteConf(null)}
                        >
                          Annuler
                        </button>
                      </div>
                    ) : (
                      <button
                        className="btn-delete-user"
                        onClick={() => setDeleteConf(user.id)}
                        title="Supprimer cet utilisateur et ses pièces"
                      >
                        🗑
                      </button>
                    )
                  )}
                </div>
              </div>
            );
          })}

          {/* Carte d'ajout rapide */}
          <div
            className="user-card user-card-add"
            onClick={() => { setShowForm(true); setFormError(""); }}
          >
            <div className="uca-icon">+</div>
            <div className="uca-label">Ajouter un utilisateur</div>
            <div className="uca-hint">
              Chaque utilisateur supplémentaire augmente l'anonymity set et rend
              l'identification par Eve plus difficile.
            </div>
          </div>
        </div>
      )}

      {/* ── Explication pédagogique ── */}
      <div className="users-explain">
        <h3>💡 Pourquoi plusieurs utilisateurs ?</h3>
        <div className="ue-grid">
          <div className="ue-card">
            <h4>🔴 1 seul utilisateur</h4>
            <p>
              Alice est seule dans le système. Eve voit 1 pièce mintée,
              1 pièce dépensée. Probabilité d'attribution : <strong>100%</strong>.
              L'anonymat est nul.
            </p>
            <div className="ue-formula">P = 1/1 = 100%</div>
          </div>
          <div className="ue-card">
            <h4>🟡 Quelques utilisateurs</h4>
            <p>
              Avec 5 utilisateurs qui montent tous des pièces, Eve voit 5 pièces
              disponibles. Probabilité d'attribution : <strong>20%</strong>.
              L'anonymat commence à fonctionner.
            </p>
            <div className="ue-formula">P = 1/5 = 20%</div>
          </div>
          <div className="ue-card">
            <h4>🟢 Nombreux utilisateurs</h4>
            <p>
              Avec 20 utilisateurs, Eve a 1 chance sur 20. C'est le principe
              fondamental de ZeroCoin, Zcash et Monero : l'anonymat vient du
              nombre.
            </p>
            <div className="ue-formula">P = 1/20 = 5%</div>
          </div>
        </div>
      </div>

      {/* Styles propres à cette page */}
      <style>{`
        .page-users { }

        .users-header {
          display: flex;
          justify-content: space-between;
          align-items: flex-start;
          gap: 16px;
          margin-bottom: 20px;
          flex-wrap: wrap;
        }

        .btn-add-user {
          background: var(--accent);
          color: #000;
          border: none;
          border-radius: var(--radius);
          padding: 10px 20px;
          font-size: 14px;
          font-weight: 700;
          cursor: pointer;
          white-space: nowrap;
          transition: opacity 0.2s;
          flex-shrink: 0;
        }
        .btn-add-user:hover { opacity: 0.88; }

        /* ── Indicateur anonymity set ── */
        .anon-indicator {
          background: var(--bg2);
          border: 1px solid var(--border);
          border-radius: var(--radius);
          padding: 14px 16px;
          margin-bottom: 20px;
        }
        .ai-bar {
          background: var(--border);
          border-radius: 4px;
          height: 6px;
          margin-bottom: 10px;
          overflow: hidden;
        }
        .ai-fill {
          height: 100%;
          border-radius: 4px;
          transition: width 0.6s ease, background 0.4s ease;
        }
        .ai-info { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px; }
        .ai-label { font-size: 13px; color: var(--text2); }
        .ai-label strong { color: var(--text); }
        .ai-level { font-size: 12px; font-weight: 600; }
        .ai-level.low    { color: #ff4444; }
        .ai-level.medium { color: #ffaa00; }
        .ai-level.high   { color: #00cc66; }

        /* ── Formulaire modal ── */
        .user-form-overlay {
          position: fixed;
          inset: 0;
          background: rgba(0,0,0,0.75);
          display: flex;
          align-items: center;
          justify-content: center;
          z-index: 1000;
          padding: 20px;
        }
        .user-form-modal {
          background: var(--bg2);
          border: 1px solid var(--border2);
          border-radius: 12px;
          width: 100%;
          max-width: 480px;
          max-height: 90vh;
          overflow-y: auto;
        }
        .ufm-header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          padding: 16px 20px;
          border-bottom: 1px solid var(--border);
        }
        .ufm-header h3 { font-size: 15px; }
        .ufm-close {
          background: none;
          border: 1px solid var(--border);
          color: var(--text2);
          border-radius: 6px;
          width: 28px;
          height: 28px;
          cursor: pointer;
          font-size: 13px;
        }
        .ufm-close:hover { border-color: var(--red); color: var(--red); }
        .ufm-body { padding: 20px; display: flex; flex-direction: column; gap: 16px; }
        .ufm-actions { display: flex; gap: 10px; justify-content: flex-end; }

        .avatar-grid {
          display: grid;
          grid-template-columns: repeat(auto-fill, 40px);
          gap: 6px;
          margin-top: 6px;
        }
        .avatar-btn {
          width: 40px;
          height: 40px;
          border: 2px solid var(--border);
          border-radius: 8px;
          background: var(--bg3);
          font-size: 20px;
          cursor: pointer;
          transition: border-color 0.15s;
          display: flex;
          align-items: center;
          justify-content: center;
        }
        .avatar-btn:hover   { border-color: var(--border2); }
        .avatar-btn.selected { border-color: var(--accent); background: var(--accent)22; }

        .color-grid {
          display: flex;
          gap: 8px;
          flex-wrap: wrap;
          margin-top: 6px;
        }
        .color-btn {
          width: 28px;
          height: 28px;
          border-radius: 50%;
          border: 3px solid transparent;
          cursor: pointer;
          transition: border-color 0.15s, transform 0.1s;
        }
        .color-btn:hover   { transform: scale(1.15); }
        .color-btn.selected { border-color: #fff; transform: scale(1.15); }

        .user-preview {
          display: flex;
          align-items: center;
          gap: 12px;
          background: var(--bg3);
          border: 1px solid;
          border-radius: var(--radius);
          padding: 12px 16px;
        }
        .up-avatar { font-size: 28px; }
        .up-name   { font-size: 15px; font-weight: 700; margin-bottom: 2px; }
        .up-sub    { font-size: 11px; color: var(--text2); }

        .form-error {
          background: #2a0808;
          border: 1px solid var(--red);
          color: var(--red);
          border-radius: var(--radius);
          padding: 8px 12px;
          font-size: 13px;
        }

        /* ── Grille des utilisateurs ── */
        .users-grid {
          display: grid;
          grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
          gap: 14px;
          margin-bottom: 24px;
        }

        .user-card {
          background: var(--bg2);
          border: 2px solid var(--border);
          border-radius: 10px;
          padding: 16px;
          position: relative;
          transition: border-color 0.2s;
        }
        .user-card:hover:not(.user-card-add) { border-color: var(--border2); }
        .user-card.active { box-shadow: 0 0 0 1px currentColor; }

        .uc-active-badge {
          position: absolute;
          top: 10px;
          right: 10px;
          font-size: 10px;
          font-weight: 700;
          color: #000;
          border-radius: 20px;
          padding: 2px 8px;
        }

        .uc-identity {
          display: flex;
          flex-direction: column;
          align-items: center;
          text-align: center;
          gap: 6px;
          margin-bottom: 14px;
          padding-bottom: 14px;
          border-bottom: 1px solid var(--border);
        }
        .uc-avatar {
          width: 56px;
          height: 56px;
          border-radius: 50%;
          border: 2px solid;
          display: flex;
          align-items: center;
          justify-content: center;
          font-size: 26px;
        }
        .uc-name  { font-size: 16px; font-weight: 700; }
        .uc-since { font-size: 11px; color: var(--text2); }

        .uc-stats { margin-bottom: 10px; }
        .ucs-row {
          display: flex;
          justify-content: space-between;
          padding: 4px 0;
          font-size: 12px;
          border-bottom: 1px solid var(--border);
        }
        .ucs-row:last-child { border-bottom: none; }
        .ucs-row span  { color: var(--text2); }
        .ucs-green     { color: var(--green); }
        .ucs-red       { color: var(--red); }

        .uc-anon-note {
          font-size: 11px;
          color: var(--text2);
          margin-bottom: 12px;
          padding: 6px 8px;
          background: var(--bg3);
          border-radius: 4px;
        }

        .uc-actions {
          display: flex;
          align-items: center;
          gap: 8px;
          flex-wrap: wrap;
        }
        .btn-select-user {
          flex: 1;
          background: transparent;
          border: 1px solid;
          border-radius: var(--radius);
          padding: 8px 12px;
          font-size: 13px;
          font-weight: 600;
          cursor: pointer;
          transition: opacity 0.2s;
          white-space: nowrap;
        }
        .btn-select-user:hover { opacity: 0.8; }
        .uc-current-label {
          flex: 1;
          font-size: 12px;
          font-weight: 700;
          text-align: center;
        }
        .btn-delete-user {
          background: none;
          border: 1px solid var(--border);
          color: var(--text2);
          border-radius: 6px;
          width: 32px;
          height: 32px;
          cursor: pointer;
          font-size: 14px;
          transition: border-color 0.2s, color 0.2s;
          flex-shrink: 0;
        }
        .btn-delete-user:hover { border-color: var(--red); color: var(--red); }

        .uc-delete-confirm {
          display: flex;
          align-items: center;
          gap: 6px;
          flex-wrap: wrap;
          font-size: 12px;
          color: var(--red);
        }
        .btn-danger-sm {
          background: var(--red);
          color: #fff;
          border: none;
          border-radius: 4px;
          padding: 3px 8px;
          font-size: 11px;
          cursor: pointer;
        }
        .btn-cancel-sm {
          background: var(--bg3);
          color: var(--text2);
          border: 1px solid var(--border);
          border-radius: 4px;
          padding: 3px 8px;
          font-size: 11px;
          cursor: pointer;
        }

        /* ── Carte d'ajout ── */
        .user-card-add {
          border-style: dashed;
          border-color: var(--border2);
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          text-align: center;
          gap: 10px;
          cursor: pointer;
          min-height: 180px;
          transition: border-color 0.2s, background 0.2s;
        }
        .user-card-add:hover {
          border-color: var(--accent);
          background: var(--accent)08;
        }
        .uca-icon  { font-size: 32px; color: var(--accent); font-weight: 300; }
        .uca-label { font-size: 14px; font-weight: 600; color: var(--accent); }
        .uca-hint  { font-size: 11px; color: var(--text2); line-height: 1.5; max-width: 200px; }

        /* ── Explication pédagogique ── */
        .users-explain {
          background: var(--bg2);
          border: 1px solid var(--border);
          border-radius: var(--radius);
          padding: 16px;
        }
        .users-explain h3 { margin-bottom: 12px; font-size: 14px; }
        .ue-grid {
          display: grid;
          grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
          gap: 12px;
        }
        .ue-card {
          background: var(--bg3);
          border: 1px solid var(--border);
          border-radius: var(--radius);
          padding: 12px;
        }
        .ue-card h4 { font-size: 13px; margin-bottom: 6px; }
        .ue-card p  { font-size: 12px; color: var(--text2); line-height: 1.6; margin-bottom: 8px; }
        .ue-formula {
          font-family: var(--font-mono, monospace);
          font-size: 13px;
          color: var(--accent);
          background: var(--bg2);
          padding: 4px 8px;
          border-radius: 4px;
          text-align: center;
        }

        /* ── Responsive ── */
        @media (max-width: 600px) {
          .users-header { flex-direction: column; }
          .users-grid { grid-template-columns: 1fr; }
          .ue-grid { grid-template-columns: 1fr; }
        }
      `}</style>
    </div>
  );
}