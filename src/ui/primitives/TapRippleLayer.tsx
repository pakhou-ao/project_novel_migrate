import { useEffect, useRef, useState, type ReactElement } from 'react';

interface RippleItem {
  id: number;
  x: number;
  y: number;
  accent: boolean;
}

/**
 * Global non-blocking Bright-Glass tap ripple VFX & disabled-button micro-shake feedback (`原 #8`).
 */
export function TapRippleLayer(): ReactElement {
  const [ripples, setRipples] = useState<RippleItem[]>([]);
  const nextIdRef = useRef(1);

  useEffect(() => {
    const onPointerDown = (ev: PointerEvent) => {
      const target = ev.target as HTMLElement | null;
      if (target) {
        const disabledBtn = target.closest('button:disabled, [aria-disabled="true"]') as HTMLElement | null;
        if (disabledBtn) {
          disabledBtn.classList.remove('nagi-disabled-shake');
          void disabledBtn.offsetWidth;
          disabledBtn.classList.add('nagi-disabled-shake');
          window.setTimeout(() => disabledBtn.classList.remove('nagi-disabled-shake'), 300);
        }
      }

      const id = nextIdRef.current++;
      const accent = Boolean(target?.closest('button, [role="button"], a'));
      setRipples((prev) => [...prev.slice(-7), { id, x: ev.clientX, y: ev.clientY, accent }]);
      window.setTimeout(() => {
        setRipples((prev) => prev.filter((item) => item.id !== id));
      }, 500);
    };

    window.addEventListener('pointerdown', onPointerDown, { passive: true, capture: true });
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, { capture: true });
    };
  }, []);

  return (
    <div className="fixed inset-0 pointer-events-none z-[9998] overflow-hidden" aria-hidden="true">
      {ripples.map((r) => (
        <span
          key={r.id}
          className="nagi-tap-ripple absolute w-9 h-9 rounded-full border-2"
          style={{
            left: r.x,
            top: r.y,
            borderColor: r.accent ? 'rgba(74, 147, 121, 0.58)' : 'rgba(255, 255, 255, 0.72)',
            backgroundColor: r.accent ? 'rgba(90, 188, 180, 0.14)' : 'rgba(255, 255, 255, 0.18)',
            boxShadow: '0 0 12px rgba(74, 147, 121, 0.22)',
          }}
        />
      ))}
    </div>
  );
}
