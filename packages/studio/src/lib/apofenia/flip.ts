// ═══════════════════════════════════════════════════════════════════════════
// packages/studio/src/lib/apofenia/flip.ts
//
// Motor FLIP leve (First · Last · Invert · Play) para transições suaves de
// layout e foco no Cockpit do Maquinário (v2.2 · Design Engineering).
//   - Acelerado por GPU via `transform` (zero layout thrashing contínuo).
//   - Respeita automaticamente `prefers-reduced-motion: reduce`.
// ═══════════════════════════════════════════════════════════════════════════

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Captura os retângulos atuais dos elementos que casam com `selector`,
 * executa `mutate()` e anima cada elemento da posição antiga para a nova.
 */
export function runFlipTransition(
  selector: string,
  mutate: () => void,
  durationMs = 280
): void {
  if (typeof document === 'undefined' || prefersReducedMotion()) {
    mutate();
    return;
  }

  const els = Array.from(document.querySelectorAll<HTMLElement>(selector));
  const first = new Map<HTMLElement, DOMRect>();
  for (const el of els) {
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) first.set(el, r);
  }

  mutate();

  if (first.size === 0) return;

  requestAnimationFrame(() => {
    const animated: HTMLElement[] = [];
    for (const [el, a] of first.entries()) {
      if (!el.isConnected) continue;
      const b = el.getBoundingClientRect();
      if (b.width <= 0 || b.height <= 0) continue;
      const dx = a.left - b.left;
      const dy = a.top - b.top;
      const sx = a.width / b.width;
      const sy = a.height / b.height;
      if (
        Math.abs(dx) < 1 &&
        Math.abs(dy) < 1 &&
        Math.abs(sx - 1) < 0.01 &&
        Math.abs(sy - 1) < 0.01
      ) {
        continue;
      }
      el.style.transition = 'none';
      el.style.transformOrigin = 'top left';
      el.style.transform = `translate3d(${dx}px, ${dy}px, 0) scale(${sx}, ${sy})`;
      animated.push(el);
    }

    if (animated.length === 0) return;

    // Force single layout flush before playing transform back to identity
    void document.body.offsetWidth;

    requestAnimationFrame(() => {
      for (const el of animated) {
        el.style.transition = `transform ${durationMs}ms cubic-bezier(0.2, 0.85, 0.25, 1)`;
        el.style.transform = '';
      }
      window.setTimeout(() => {
        for (const el of animated) {
          if (el.isConnected) {
            el.style.transition = '';
            el.style.transformOrigin = '';
          }
        }
      }, durationMs + 40);
    });
  });
}
