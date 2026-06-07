import React, { useEffect, useRef } from "react";

/**
 * StepByStep.jsx — Affichage animé des étapes du protocole
 *
 * Chaque étape s'affiche avec un délai visuel pour simuler
 * un vrai traitement cryptographique.
 */
export default function StepByStep({ steps, running }) {
  const bottomRef = useRef(null);

  // Auto-scroll vers la dernière étape
  useEffect(() => {
    if (bottomRef.current) {
      bottomRef.current.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }, [steps.length]);

  return (
    <div className="stepbystep">
      <div className="step-header">
        <h3>🔬 Étapes du protocole</h3>
        {running && (
          <span className="running-badge">
            <span className="spin">⏳</span> En cours…
          </span>
        )}
      </div>

      <div className="steps-list">
        {steps.map((step, i) => (
          <div
            key={i}
            className={`step-item step-${step.status} step-appear`}
            style={{ animationDelay: `0ms` }}
          >
            {/* Ligne verticale de connexion */}
            <div className="step-icon-wrap">
              <span className="step-icon">
                {step.status === "running" ? (
                  <span className="spin">⏳</span>
                ) : step.status === "done" ? (
                  step.icon || "✅"
                ) : step.status === "error" ? (
                  "❌"
                ) : (
                  step.icon || "●"
                )}
              </span>
              {i < steps.length - 1 && (
                <div
                  className={`step-line ${step.status === "done" ? "step-line-done" : ""}`}
                />
              )}
            </div>

            {/* Contenu de l'étape */}
            <div className="step-content">
              <div className="step-title">
                <span>{step.title}</span>
                <span className={`step-badge step-badge-${step.status}`}>
                  {step.status === "running"
                    ? "En cours"
                    : step.status === "done"
                    ? "✅ OK"
                    : step.status === "error"
                    ? "❌ Rejeté"
                    : ""}
                </span>
              </div>

              {step.detail && (
                <div className="step-detail">{step.detail}</div>
              )}

              {step.note && (
                <div className="step-note">ℹ {step.note}</div>
              )}

              {/* Valeurs détaillées */}
              {step.values && Object.keys(step.values).length > 0 && (
                <div className="step-values">
                  {Object.entries(step.values).map(([k, v]) => (
                    <div key={k} className="step-value-row">
                      <span className="step-value-key">{k}</span>
                      <code className="step-value-val">{v}</code>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        ))}

        {/* Indicateur "en cours" à la fin */}
        {running && (
          <div className="step-item step-running">
            <div className="step-icon-wrap">
              <span className="step-icon spin">⚙️</span>
            </div>
            <div className="step-content">
              <div className="step-title" style={{ color: "var(--orange)" }}>
                Traitement cryptographique en cours…
              </div>
            </div>
          </div>
        )}

        <div ref={bottomRef} />
      </div>
    </div>
  );
}