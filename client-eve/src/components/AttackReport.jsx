import React from "react";

/**
 * Rapport d'attaque — résumé d'une analyse effectuée par Eve
 * Affiche les résultats d'une attaque (timing, amount, corrélation)
 * avec niveau de confiance et explications pédagogiques
 */
export default function AttackReport({ report }) {
  if (!report) return null;

  const confColor = report.confidence >= 80 ? "#ff4444"
                  : report.confidence >= 50 ? "#ffaa00"
                  : "#00cc66";

  return (
    <div className="attack-report">
      <div className="report-header">
        <span className="report-type">{report.type}</span>
        <span className="report-confidence" style={{ color: confColor }}>
          Confiance : {report.confidence}%
        </span>
      </div>

      {report.verdict && (
        <div className="report-verdict" style={{ borderColor: confColor }}>
          {report.verdict}
        </div>
      )}

      {report.steps && report.steps.length > 0 && (
        <div className="report-steps">
          <h4>Raisonnement d'Eve</h4>
          {report.steps.map((step, i) => (
            <div key={i} className="report-step">
              <span className="rstep-num">{i + 1}</span>
              <div className="rstep-body">
                <div className="rstep-label">{step.label}</div>
                {step.value !== undefined && (
                  <div className="rstep-value">{step.value}</div>
                )}
                {step.note && (
                  <div className="rstep-note">{step.note}</div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {report.conclusion && (
        <div className="report-conclusion">
          <strong>Conclusion :</strong> {report.conclusion}
        </div>
      )}

      {report.defense && (
        <div className="report-defense">
          <strong>🛡 Défense :</strong> {report.defense}
        </div>
      )}
    </div>
  );
}