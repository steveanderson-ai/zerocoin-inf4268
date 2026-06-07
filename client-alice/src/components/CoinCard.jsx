import React from "react";

/**
 * CoinCard.jsx — Carte d'une pièce
 *
 * Props :
 *  coin       : objet pièce
 *  selected   : boolean — sélection normale (dépense)
 *  selectedDs : boolean — sélection double dépense (cadre rouge)
 *  onClick    : handler
 */
export default function CoinCard({ coin, selected, selectedDs, onClick }) {
  let cardClass = "coin-card";
  if (selected)   cardClass += " selected";
  if (selectedDs) cardClass += " selected-ds";
  if (coin.spent && !selected && !selectedDs) cardClass += " spent";

  return (
    <div className={cardClass} onClick={onClick}>
      <div className="coin-card-top">
        <span className="coin-amount">{coin.montant} FCFA</span>
        <span className={`coin-status ${coin.spent ? "spent" : "available"}`}>
          {coin.spent ? "✓ Dépensée" : "● Disponible"}
        </span>
      </div>

      {coin.label && (
        <div className="coin-card-label">{coin.label}</div>
      )}

      <div className="coin-card-chex">
        <span>C = </span>
        <code>{coin.Chex.slice(0, 20)}…</code>
      </div>

      <div className="coin-card-date">
        Mintée le {new Date(coin.createdAt).toLocaleTimeString()}
      </div>

      {coin.spent && coin.spentAt && (
        <div className="coin-card-date" style={{ color: "var(--red)", marginTop: 2 }}>
          Dépensée le {new Date(coin.spentAt).toLocaleTimeString()}
        </div>
      )}

      {/* Badge sélection normale */}
      {selected && !coin.spent && (
        <div className="coin-selected-badge">✓ Sélectionnée pour dépense</div>
      )}

      {/* Badge sélection double dépense */}
      {selectedDs && (
        <div className="coin-selected-badge-ds">⚠️ Sélectionnée — double dépense</div>
      )}
    </div>
  );
}