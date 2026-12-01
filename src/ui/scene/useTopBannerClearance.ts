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
      let clearance = 8;
      // 1. Direct `.z-50` banner overlays mounted on `main`
      const children = hostMain.children;
      for (let i = 0; i < children.length; i++) {
        const ch = children[i] as HTMLElement;
        if (ch.contains(rootEl)) continue;
        if (!ch.classList.contains('z-50')) continue;
        const rect = ch.getBoundingClientRect();
        if (rect.height > 12 && rect.bottom > rootRect.top) {
          clearance = Math.max(clearance, Math.round(rect.bottom - rootRect.top + 8));
        }
      }
      // 2. Protruding top-HUD sub-capsules marked with `data-top-banner-clearance="true"`
      const clearanceEls = hostMain.querySelectorAll('[data-top-banner-clearance="true"]');
      for (let i = 0; i < clearanceEls.length; i++) {
        const el = clearanceEls[i] as HTMLElement;
        if (rootEl.contains(el)) continue;
        const rect = el.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 8 && rect.bottom > rootRect.top) {
          clearance = Math.max(clearance, Math.round(rect.bottom - rootRect.top + 8));
        }
      }
      setTopPx((prev) => (prev === clearance ? prev : clearance));
    };

    measure();
    const mo = new MutationObserver(measure);
    mo.observe(hostMain, { attributes: true, childList: true, subtree: true });
    const ro = new ResizeObserver(measure);
    ro.observe(hostMain);

    return () => {
      mo.disconnect();
      ro.disconnect();
    };
  }, [rootRef]);

  return topPx;
}
