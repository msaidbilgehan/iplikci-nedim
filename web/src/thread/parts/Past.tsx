// The last payments side by side as bars of strands, the one that is meant dark; under each its month where it helps.

interface Payment {
  key: string;
  amount: number; // in kuruş
  label?: string;
  isNow?: boolean;
}

interface PastProps {
  payments: readonly Payment[]; // the oldest first
  said: string; // what the picture shows, for those who do not see it
}

const TALL = 44;
const LEAST = 3;
const LINES = [2, 5, 8, 11, 14]; // the dark one's, two pixels wide; a thin one runs through the middle of a pixel
const BAR = { bare: 22, named: 29 }; // the width a bar and the room beside it take
const UNDER = { bare: 4, named: 22 };

export function Past({ payments, said }: PastProps) {
  const kind = payments.some((payment) => payment.label) ? "named" : "bare";
  const most = Math.max(1, ...payments.map((payment) => Math.abs(payment.amount)));
  const width = payments.length * BAR[kind];
  const height = TALL + UNDER[kind];
  const foot = TALL + 3;
  return (
    <svg className="past" viewBox={`0 0 ${width} ${height}`} width={width} height={height} role="img" aria-label={said}>
      {payments.map((payment, i) => {
        const x = i * BAR[kind];
        const thin = payment.isNow ? 0 : 0.5;
        const top = foot - Math.max(LEAST, (Math.abs(payment.amount) / most) * TALL);
        return (
          <g key={payment.key}>
            <path
              className={payment.isNow ? "now" : ""}
              d={LINES.map((line) => `M${x + line + thin} ${foot}V${top}`).join("")}
            />
            {payment.label ? (
              <text x={x} y={height - 3}>
                {payment.label}
              </text>
            ) : null}
          </g>
        );
      })}
    </svg>
  );
}
