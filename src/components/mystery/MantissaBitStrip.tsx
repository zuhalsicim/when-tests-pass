// Copyright 2026 Zuhal Karadavut
// SPDX-License-Identifier: Apache-2.0

export function MantissaBitStrip({
  survivingBits,
}: {
  readonly survivingBits: number;
}) {
  const whole = Math.round(Math.max(0, Math.min(24, survivingBits)));
  const cells = Array.from({ length: 24 }, (_, idx) => idx < whole);
  return (
    <div className="bit-strip-wrap">
      <div className="bit-strip-caption">
        <span>IEEE-754 binary32 precision budget (24 significand bits)</span>
        <span>
          {whole} surviving / {24 - whole} rounded off
        </span>
      </div>
      <div
        className="bit-strip"
        role="img"
        aria-label={`${String(whole)} of 24 binary32 significand bits surviving`}
      >
        {cells.map((alive, idx) => (
          <span
            key={idx}
            className={`bit-cell ${alive ? "alive" : ""}`}
          />
        ))}
      </div>
    </div>
  );
}
