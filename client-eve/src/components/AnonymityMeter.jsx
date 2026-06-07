import React from "react";

/**
 * Jauge d'anonymat — affiche la taille de l'anonymity set
 * et l'impact sur la probabilité d'attribution
 *
 * Anonymity set = nombre de pièces non dépensées dans le registre.
 * Plus il est grand, plus il est difficile d'attribuer une dépense
 * à un minter spécifique.
 */
export default function AnonymityMeter({ setSize = 0, maxDisplay = 20 }) {
  const capped   = Math.min(setSize, maxDisplay);
  const pct      = setSize === 0 ? 100 : Math.max(0, 100 - (100 / setSize));
  const level    = setSize === 0 ? "none"
                 : setSize < 3  ? "low"
                 : setSize < 10 ? "medium"
                 : "high";
  const prob1over = setSize > 0 ? (100 / setSize).toFixed(1) : 100;

  const levelLabel = {
    none:   "⚠️ Aucun anonymat",
    low:    "🟡 Faible",
    medium: "🟠 Modéré",
    high:   "🟢 Élevé",
  }[level];

  const levelColor = {
    none:   "#ff4444",
    low:    "#ff8800",
    medium: "#ffcc00",
    high:   "#00cc66",
  }[level];

  return (
    <div className="anonymity-meter">
      <div className="meter-header">
        <span className="meter-title">Anonymity Set</span>
        <span className="meter-size" style={{ color: levelColor }}>
          {setSize} {setSize <= 1 ? "pièce" : "pièces"}
        </span>
      </div>

      {/* Barre de progression */}
      <div className="meter-bar-wrap">
        <div
          className="meter-bar-fill"
          style={{
            width:      `${Math.min(100, (capped / maxDisplay) * 100)}%`,
            background: levelColor,
          }}
        />
      </div>

      <div className="meter-row">
        <span className="meter-label">Niveau</span>
        <span style={{ color: levelColor }}>{levelLabel}</span>
      </div>

      <div className="meter-row">
        <span className="meter-label">Probabilité d'attribution</span>
        <span style={{ color: levelColor }}>
          {setSize === 0 ? "100%" : `1/${setSize} ≈ ${prob1over}%`}
        </span>
      </div>

      <div className="meter-row">
        <span className="meter-label">Interprétation</span>
        <span className="meter-interp">
          {setSize === 0 && "Aucune pièce — Eve ne peut rien analyser"}
          {setSize === 1 && "Une seule pièce — Eve identifie avec certitude"}
          {setSize > 1 && setSize < 5  && "Set très petit — forte probabilité d'attribution"}
          {setSize >= 5 && setSize < 15 && "Set moyen — Eve peut faire des corrélations temporelles"}
          {setSize >= 15 && "Set grand — anonymat renforcé, corrélations difficiles"}
        </span>
      </div>

      <div className="meter-formula">
        <code>P(attribution) = 1 / |anonymity_set| = 1/{setSize || "∞"}</code>
      </div>
    </div>
  );
}