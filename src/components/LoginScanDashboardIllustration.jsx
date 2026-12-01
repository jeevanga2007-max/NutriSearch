import "./LoginScanDashboardIllustration.css";

const MINI_BARS = [10, 15, 19, 24, 28, 33, 37, 42, 46, 51, 55, 60];

export default function LoginScanDashboardIllustration() {
  return (
    <div className="lsd-wrap" aria-hidden="true">
      <div className="lsd-glow" />

      <div className="lsd-stage">
        {/* 1. Food Scanning Module */}
        <div className="lsd-scanner-card">
          <svg className="lsd-barcode-svg" viewBox="0 0 72 56" fill="none">
            <path
              d="M6 14 V6 H14 M58 6 H66 V14 M6 42 V50 H14 M58 50 H66 V42"
              stroke="var(--lsd-accent)"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            {MINI_BARS.map((x, idx) => (
              <rect
                key={x}
                x={x}
                y="12"
                width={idx % 3 === 0 ? 2.6 : idx % 2 === 0 ? 1.8 : 1.1}
                height="32"
                rx="0.8"
                fill="var(--lsd-barcode)"
              />
            ))}
            <rect
              x="7"
              y="12"
              width="58"
              height="2.5"
              rx="1.2"
              fill="var(--lsd-beam)"
              className="lsd-scan-beam"
            />
          </svg>
          <span className="lsd-scan-label">Scanning label</span>
        </div>

        {/* Subtle connector arrow */}
        <div className="lsd-connector">
          <span className="lsd-conn-dot" />
          <span className="lsd-conn-line" />
        </div>

        {/* 2. Nutrition Score Dashboard Preview */}
        <div className="lsd-dash-card">
          <div className="lsd-dash-top">
            <div className="lsd-dash-title-group">
              <span className="lsd-live-dot" />
              <span className="lsd-dash-title">Nutrition Score</span>
            </div>
            <span className="lsd-grade-pill">Grade A</span>
          </div>

          <div className="lsd-metrics">
            <div className="lsd-metric">
              <div className="lsd-metric-row">
                <span>Sugar</span>
                <strong>Low · 2.4g</strong>
              </div>
              <div className="lsd-track">
                <span className="lsd-fill lsd-fill-good" style={{ width: "26%" }} />
              </div>
            </div>

            <div className="lsd-metric">
              <div className="lsd-metric-row">
                <span>Protein</span>
                <strong>High · 14g</strong>
              </div>
              <div className="lsd-track">
                <span className="lsd-fill lsd-fill-good" style={{ width: "78%" }} />
              </div>
            </div>

            <div className="lsd-metric">
              <div className="lsd-metric-row">
                <span>Sodium</span>
                <strong>Mod · 0.4g</strong>
              </div>
              <div className="lsd-track">
                <span className="lsd-fill lsd-fill-warn" style={{ width: "44%" }} />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
