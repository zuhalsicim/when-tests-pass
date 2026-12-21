// Copyright 2026 Zuhal Karadavut
// SPDX-License-Identifier: Apache-2.0

export function Rk4LogLogSvg({ activeK }: { readonly activeK: number }) {
  const ks = [0, 1, 2, 3, 4];
  const mapX = (k: number) => 42 + k * 82;
  const mapYSlope3 = (k: number) => 24 + k * 22;
  const mapYSlope4 = (k: number) => 24 + k * 31;

  const poly3 = ks
    .map((k) => `${String(mapX(k))},${String(mapYSlope3(k))}`)
    .join(" ");
  const poly4 = ks
    .map((k) => `${String(mapX(k))},${String(mapYSlope4(k))}`)
    .join(" ");

  return (
    <svg
      className="plot-svg"
      viewBox="0 0 420 165"
      role="img"
      aria-label="Log-log step-halving convergence comparison illustrating a slope of 3.00 diverging from the expected RK4 slope of 4.00"
    >
      <line x1="36" y1="148" x2="392" y2="148" stroke="#304156" strokeWidth="1" />
      <line x1="36" y1="16" x2="36" y2="148" stroke="#304156" strokeWidth="1" />
      <polyline
        fill="none"
        stroke="#33b873"
        strokeWidth="2"
        strokeDasharray="5 4"
        points={poly4}
      />
      <polyline
        fill="none"
        stroke="#e06055"
        strokeWidth="2.5"
        points={poly3}
      />
      <circle
        cx={mapX(activeK)}
        cy={mapYSlope3(activeK)}
        r="5"
        fill="#e06055"
      />
      <circle
        cx={mapX(activeK)}
        cy={mapYSlope4(activeK)}
        r="4"
        fill="#33b873"
      />
      <text x="240" y="72" fill="#f49b94" fontSize="11" fontFamily="monospace">
        Stage-4 rhs2: slope 3.00
      </text>
      <text x="195" y="140" fill="#82e3af" fontSize="11" fontFamily="monospace">
        True RK4 rhs3: slope 4.00
      </text>
    </svg>
  );
}
