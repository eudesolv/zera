/**
 * Controla a cápsula deslizante (efeito vidro líquido) da navegação inferior mobile:
 * posiciona a lente no item ativo, anima a transição entre abas e permite arrastar
 * o dedo pela barra para alternar de tela.
 */

const DRAG_THRESHOLD_PX = 8;

export function setupBottomNav(nav) {
  const pill = nav?.querySelector('.bottom-nav__pill');
  if (!nav || !pill) return { sync: () => {} };

  const links = () => [...nav.querySelectorAll('.bottom-nav__link')];
  let slideTimer = null;
  let lastActiveRoute = null;
  let suppressClick = false;
  let drag = null;

  function placePill(left, width) {
    pill.style.width = `${width}px`;
    pill.style.transform = `translate3d(${left - 5}px, 0, 0)`;
  }

  function clearHover() {
    links().forEach((el) => el.classList.remove('is-hovered'));
  }

  function triggerSlidePulse() {
    clearTimeout(slideTimer);
    nav.classList.add('is-sliding');
    slideTimer = setTimeout(() => nav.classList.remove('is-sliding'), 340);
  }

  function sync({ animate = true } = {}) {
    const active = nav.querySelector('.bottom-nav__link.is-active');
    const visible = nav.getBoundingClientRect().width > 0;
    if (!active || !visible) {
      nav.classList.remove('has-active', 'is-sliding');
      lastActiveRoute = active?.dataset.route ?? null;
      return;
    }

    const nextRoute = active.dataset.route;
    if (animate && lastActiveRoute && lastActiveRoute !== nextRoute) {
      triggerSlidePulse();
    }
    lastActiveRoute = nextRoute;

    nav.classList.add('has-active');
    placePill(active.offsetLeft, active.offsetWidth);
  }

  function nearestLinkAt(clientX) {
    let best = null;
    let bestDist = Infinity;
    for (const link of links()) {
      const rect = link.getBoundingClientRect();
      const center = rect.left + rect.width / 2;
      const dist = Math.abs(clientX - center);
      if (dist < bestDist) {
        bestDist = dist;
        best = link;
      }
    }
    return best;
  }

  nav.addEventListener('pointerdown', (e) => {
    if (e.button && e.button !== 0) return;
    if (e.target.closest('.bottom-nav__fab')) return;
    const active = nav.querySelector('.bottom-nav__link.is-active') ?? links()[0];
    if (!active) return;

    drag = {
      pointerId: e.pointerId,
      startX: e.clientX,
      activeDrag: false,
      pillWidth: active.offsetWidth,
      hovered: null,
    };
  });

  nav.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.pointerId) return;
    const dx = Math.abs(e.clientX - drag.startX);

    if (!drag.activeDrag) {
      if (dx < DRAG_THRESHOLD_PX) return;
      drag.activeDrag = true;
      nav.classList.add('is-dragging', 'has-active');
      nav.setPointerCapture?.(e.pointerId);
    }

    const navRect = nav.getBoundingClientRect();
    const minLeft = 5;
    const maxLeft = Math.max(minLeft, navRect.width - drag.pillWidth - 5);
    const rawLeft = e.clientX - navRect.left - drag.pillWidth / 2;
    const clampedLeft = Math.min(maxLeft, Math.max(minLeft, rawLeft));

    placePill(clampedLeft, drag.pillWidth);

    const target = nearestLinkAt(e.clientX);
    if (target !== drag.hovered) {
      clearHover();
      target?.classList.add('is-hovered');
      drag.hovered = target;
    }
  });

  function finishDrag(e, commit) {
    if (!drag || e.pointerId !== drag.pointerId) return;
    const { activeDrag, hovered } = drag;
    drag = null;
    if (!activeDrag) return;

    nav.classList.remove('is-dragging');
    clearHover();
    suppressClick = true;
    setTimeout(() => { suppressClick = false; }, 80);

    if (commit && hovered) {
      const href = hovered.getAttribute('href');
      if (href && window.location.hash !== href) {
        triggerSlidePulse();
        window.location.hash = href;
        return;
      }
    }
    sync({ animate: true });
  }

  nav.addEventListener('pointerup', (e) => finishDrag(e, true));
  nav.addEventListener('pointercancel', (e) => finishDrag(e, false));

  nav.addEventListener('click', (e) => {
    if (suppressClick) {
      e.preventDefault();
      e.stopPropagation();
    }
  }, true);

  if (typeof ResizeObserver === 'function') {
    new ResizeObserver(() => sync({ animate: false })).observe(nav);
  }
  window.addEventListener('resize', () => sync({ animate: false }));

  return { sync };
}
