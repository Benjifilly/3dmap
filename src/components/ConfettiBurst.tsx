import { useEffect, useMemo, useState } from 'react';

interface Particle {
  id: number;
  xPct: number;
  yPct: number;
  tx: number;
  ty: number;
  rot: number;
  color: string;
  w: number;
  h: number;
}

const COLORS = ['#10b981', '#34d399', '#38bdf8', '#fbbf24', '#f4f4f5'];

function seededUnit(seed: number): number {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

interface ConfettiBurstProps {
  triggerKey: number;
}

export function ConfettiBurst({ triggerKey }: ConfettiBurstProps) {
  const [expiredKey, setExpiredKey] = useState(0);

  useEffect(() => {
    if (triggerKey <= 0) return;
    const timer = window.setTimeout(() => setExpiredKey(triggerKey), 1250);
    return () => window.clearTimeout(timer);
  }, [triggerKey]);

  const particles = useMemo<Particle[]>(() => {
    if (triggerKey <= 0 || expiredKey >= triggerKey) return [];

    return Array.from({ length: 28 }, (_, idx) => {
      const r1 = seededUnit(triggerKey * 31 + idx * 3 + 1);
      const r2 = seededUnit(triggerKey * 31 + idx * 3 + 2);
      const r3 = seededUnit(triggerKey * 31 + idx * 3 + 3);
      const angle = (Math.PI * 2 * idx) / 28 + (r1 - 0.5) * 0.35;
      const velocity = 75 + r2 * 145;
      return {
        id: triggerKey * 100 + idx,
        xPct: 62 + (r1 - 0.5) * 3,
        yPct: 45 + (r3 - 0.5) * 3,
        tx: Math.cos(angle) * velocity,
        ty: Math.sin(angle) * velocity - 35 + r3 * 75,
        rot: (r2 - 0.5) * 520,
        color: COLORS[idx % COLORS.length],
        w: 5 + r1 * 4,
        h: 3 + r3 * 3,
      };
    });
  }, [triggerKey, expiredKey]);

  if (particles.length === 0) return null;

  return (
    <div className="pointer-events-none fixed inset-0 z-50 overflow-hidden" aria-hidden="true">
      {particles.map((p) => (
        <span
          key={p.id}
          className="confetti-piece rounded-[1px]"
          style={
            {
              left: `${p.xPct}%`,
              top: `${p.yPct}%`,
              width: `${p.w}px`,
              height: `${p.h}px`,
              backgroundColor: p.color,
              '--tx': `${p.tx}px`,
              '--ty': `${p.ty}px`,
              '--rot': `${p.rot}deg`,
            } as React.CSSProperties
          }
        />
      ))}
    </div>
  );
}
