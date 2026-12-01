import "./FoodScanningIllustration.css";

const BARCODE_BARS = [
  { x: 102, w: 3 },
  { x: 108, w: 1.5 },
  { x: 113, w: 4 },
  { x: 120, w: 2 },
  { x: 125, w: 3.5 },
  { x: 132, w: 1.5 },
  { x: 137, w: 2.5 },
  { x: 143, w: 4 },
  { x: 150, w: 1.5 },
  { x: 155, w: 3 },
  { x: 162, w: 2 },
  { x: 167, w: 3.5 },
  { x: 174, w: 1.5 },
  { x: 179, w: 3 },
  { x: 185, w: 2 },
  { x: 191, w: 3.5 },
  { x: 197, w: 1.5 }
];

export default function FoodScanningIllustration() {
  return (
    <div className="fsi-wrap" aria-hidden="true">
      <div className="fsi-glow" />
      <svg
        className="fsi-svg"
        viewBox="0 0 300 200"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <linearGradient id="fsiLeafPrimary" x1="0%" y1="100%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="var(--fsi-leaf-secondary)" stopOpacity="0.88" />
            <stop offset="100%" stopColor="var(--fsi-leaf-primary)" stopOpacity="0.92" />
          </linearGradient>
          <linearGradient id="fsiLeafSoft" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="var(--fsi-leaf-primary)" stopOpacity="0.65" />
            <stop offset="100%" stopColor="var(--fsi-leaf-secondary)" stopOpacity="0.78" />
          </linearGradient>
          <linearGradient id="fsiBeamGrad" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="var(--fsi-beam)" stopOpacity="0" />
            <stop offset="20%" stopColor="var(--fsi-beam)" stopOpacity="0.95" />
            <stop offset="50%" stopColor="var(--fsi-beam-core)" stopOpacity="1" />
            <stop offset="80%" stopColor="var(--fsi-beam)" stopOpacity="0.95" />
            <stop offset="100%" stopColor="var(--fsi-beam)" stopOpacity="0" />
          </linearGradient>
          <filter id="fsiSoftShadow" x="-18%" y="-18%" width="136%" height="136%">
            <feDropShadow dx="0" dy="6" stdDeviation="6" floodColor="var(--fsi-shadow)" floodOpacity="0.32" />
          </filter>
        </defs>

        {/* Botanical Leaf 1 (Top-Left, angled upward) */}
        <g className="fsi-leaf fsi-leaf-1" filter="url(#fsiSoftShadow)">
          <path
            d="M44 102 C38 62, 68 30, 102 28 C100 66, 78 94, 44 102 Z"
            fill="url(#fsiLeafPrimary)"
            stroke="var(--fsi-leaf-outline)"
            strokeWidth="1.2"
          />
          <path d="M44 102 C62 76, 80 54, 102 28" stroke="var(--fsi-leaf-vein)" strokeWidth="1" strokeLinecap="round" />
        </g>

        {/* Botanical Leaf 2 (Bottom-Left, smaller accent leaf) */}
        <g className="fsi-leaf fsi-leaf-2" filter="url(#fsiSoftShadow)">
          <path
            d="M34 152 C26 128, 42 106, 68 110 C68 134, 54 148, 34 152 Z"
            fill="url(#fsiLeafSoft)"
            stroke="var(--fsi-leaf-outline)"
            strokeWidth="1.1"
          />
          <path d="M34 152 C46 138, 56 124, 68 110" stroke="var(--fsi-leaf-vein)" strokeWidth="0.9" strokeLinecap="round" />
        </g>

        {/* Botanical Leaf 3 (Top-Right, graceful arc) */}
        <g className="fsi-leaf fsi-leaf-3" filter="url(#fsiSoftShadow)">
          <path
            d="M256 96 C262 56, 232 28, 198 30 C200 68, 222 92, 256 96 Z"
            fill="url(#fsiLeafSoft)"
            stroke="var(--fsi-leaf-outline)"
            strokeWidth="1.2"
          />
          <path d="M256 96 C238 72, 220 52, 198 30" stroke="var(--fsi-leaf-vein)" strokeWidth="1" strokeLinecap="round" />
        </g>

        {/* Botanical Leaf 4 (Bottom-Right, larger grounding leaf) */}
        <g className="fsi-leaf fsi-leaf-4" filter="url(#fsiSoftShadow)">
          <path
            d="M262 158 C270 124, 248 98, 214 104 C216 136, 236 154, 262 158 Z"
            fill="url(#fsiLeafPrimary)"
            stroke="var(--fsi-leaf-outline)"
            strokeWidth="1.2"
          />
          <path d="M262 158 C246 140, 232 122, 214 104" stroke="var(--fsi-leaf-vein)" strokeWidth="1" strokeLinecap="round" />
        </g>

        {/* Central Barcode Scanning Frame */}
        <g className="fsi-scanner-frame">
          {/* Corner brackets */}
          <path
            d="M84 74 V56 H102 M198 56 H216 V74 M84 126 V144 H102 M198 144 H216 V126"
            stroke="var(--fsi-bracket)"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Minimal Barcode */}
          <g className="fsi-barcode">
            {BARCODE_BARS.map((bar) => (
              <rect
                key={bar.x}
                x={bar.x}
                y="68"
                width={bar.w}
                height="64"
                rx="1"
                fill="var(--fsi-barcode)"
              />
            ))}
          </g>

          {/* Animated Scanning Beam */}
          <g className="fsi-scan-beam">
            <rect x="86" y="64" width="128" height="10" rx="5" fill="url(#fsiBeamGrad)" opacity="0.28" />
            <rect x="88" y="67.5" width="124" height="3" rx="1.5" fill="url(#fsiBeamGrad)" />
          </g>
        </g>

        {/* Subtle scanning particles */}
        <g className="fsi-particles">
          <circle cx="92" cy="48" r="2.2" className="fsi-particle fsi-p1" />
          <circle cx="212" cy="50" r="1.8" className="fsi-particle fsi-p2" />
          <circle cx="76" cy="100" r="1.6" className="fsi-particle fsi-p3" />
          <circle cx="226" cy="112" r="2.1" className="fsi-particle fsi-p4" />
        </g>
      </svg>
    </div>
  );
}
