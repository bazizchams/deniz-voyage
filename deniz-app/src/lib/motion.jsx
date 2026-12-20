import gsap from 'gsap';
import { useLayoutEffect, useEffect, useRef } from 'react';

// Préférence « réduire les animations » de Windows, suivie en direct.
const mq = typeof window !== 'undefined' ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
let reduced = !!mq?.matches;
mq?.addEventListener?.('change', (e) => { reduced = e.matches; });
export const reducedMotion = () => reduced;

// Entrée d'un écran : courte, car l'outil sert toute la journée. Elle ne joue qu'à l'ouverture de l'écran,
// jamais quand les données se rafraîchissent toutes les 4 secondes.
export function useEnter(deps = []) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    if (!ref.current || reduced) return;
    const ctx = gsap.context(() => {
      const items = [...ref.current.querySelectorAll('[data-enter]')].slice(0, 8);
      gsap.from(items, { opacity: 0, y: 8, duration: 0.26, ease: 'power2.out', stagger: 0.035, clearProps: 'transform,opacity' });
      const rows = [...ref.current.querySelectorAll('[data-row]')].slice(0, 12);
      if (rows.length) gsap.from(rows, { opacity: 0, duration: 0.18, ease: 'power1.out', stagger: 0.015, delay: 0.08, clearProps: 'opacity' });
      const bars = ref.current.querySelectorAll('[data-grow]');
      if (bars.length) gsap.from(bars, { scaleY: 0, transformOrigin: '50% 100%', duration: 0.5, ease: 'expo.out', stagger: 0.04, delay: 0.1, clearProps: 'transform' });
      const hbars = ref.current.querySelectorAll('[data-grow-x]');
      if (hbars.length) gsap.from(hbars, { scaleX: 0, transformOrigin: '0% 50%', duration: 0.5, ease: 'expo.out', stagger: 0.04, delay: 0.12, clearProps: 'transform' });
    }, ref);
    return () => ctx.revert();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return ref;
}

// Chiffre qui défile de sa valeur précédente à la nouvelle (écrit directement dans la page, sans rendu React).
export function CountUp({ value, format }) {
  const el = useRef(null);
  const prev = useRef(null);
  const fmt = (v) => (format ? format(Math.round(v)) : String(Math.round(v)));
  useEffect(() => {
    const node = el.current;
    if (!node) return;
    const from = prev.current == null ? value * 0.9 : prev.current;
    prev.current = value;
    if (reduced || from === value) { node.textContent = fmt(value); return; }
    const gap = Math.abs(value - from) / Math.max(1, Math.abs(value));
    const obj = { v: from };
    const tw = gsap.to(obj, { v: value, duration: Math.min(0.45, 0.2 + gap * 0.5), ease: 'power2.out', onUpdate: () => { node.textContent = fmt(obj.v); } });
    return () => { tw.kill(); node.textContent = fmt(value); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  return <span ref={el}>{fmt(value)}</span>;
}

// Tampon « SOLDÉ » qui se pose sur la carte d'embarquement, avec une petite secousse du billet.
export function stamp(el) {
  if (!el || reduced) return;
  gsap.fromTo(el, { scale: 2.2, opacity: 0, rotate: -24 }, { scale: 1, opacity: 1, rotate: -12, duration: 0.5, ease: 'back.out(2.2)' });
  const pass = el.closest('.pass');
  if (pass) gsap.fromTo(pass, { y: 0 }, { y: 2, duration: 0.08, delay: 0.36, yoyo: true, repeat: 1, ease: 'power1.inOut', clearProps: 'transform' });
}

// Petit « pop » quand un élément change d'état (statut, case cochée, fournisseur payé).
export function pop(el) {
  if (!el || reduced) return;
  gsap.fromTo(el, { scale: 0.94 }, { scale: 1, duration: 0.2, ease: 'back.out(2)', clearProps: 'transform' });
}

// Les lignes qui viennent de changer (versement ajouté, statut modifié par un collègue…) s'allument un instant.
export function useChangeFlash() {
  useEffect(() => {
    const on = (e) => {
      for (const id of e.detail || []) {
        document.querySelectorAll(`[data-id="${CSS.escape(id)}"]`).forEach((node) => {
          node.classList.remove('flash');
          void node.offsetWidth;
          node.classList.add('flash');
          node.addEventListener('animationend', () => node.classList.remove('flash'), { once: true });
        });
      }
    };
    window.addEventListener('deniz:changed', on);
    return () => window.removeEventListener('deniz:changed', on);
  }, []);
}

export { gsap };
