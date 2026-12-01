import { useEffect, useState, type RefObject } from 'react';

/**
 * Observes sibling floating `TimeHintBanner` overlays mounted by the host showcase shell
 * so room chrome bars shift smoothly below them instead of colliding.
 */
export function useTopBannerClearancePx(rootRef: RefObject<HTMLElement | null>): number {
  const [topPx, setTopPx] = useState<number>(8);

  useEffect(() => {
    const rootEl = rootRef.current;
    if (!rootEl || typeof window === 'undefined') return;
    const hostMain = rootEl.closest('main');
    if (!hostMain) return;

    const measure = () => {
      const rootRect = rootEl.getBoundingClientRect();
      // Host banners / toasts live directly inside `main` with `.z-50` and `.pointer-events-none`
      let clearance = 8;
      const children = hostMain.children;
      for (let i = 0; i < children.length; i++) {
        const ch = children[i] as HTMLElement;
        if (ch.contains(rootEl)) continue;
        if (!ch.classList.contains('z-50')) continue;
        const rect = ch.getBoundingClientRect();
        if (rect.height > 12 && rect.bottom > rootRect.top) {
          clearance = Math.max(clearance, Math.round(rect.bottom - rootRect.top + 6));
        }
      }
      setTopPx((prev) => (prev === clearance ? prev : clearance));
    };

    measure();
    const mo = new MutationObserver(measure);
    mo.observe(hostMain, { childList: true, subtree: true });
    const ro = new ResizeObserver(measure);
    ro.observe(hostMain);

    return () => {
      mo.disconnect();
      ro.disconnect();
    };
  }, [rootRef]);

  return topPx;
}
