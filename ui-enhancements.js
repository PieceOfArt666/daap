/* Photo-first swipe deck and lightweight scroll motion layered onto the existing app. */
(function () {
  'use strict';
  const reduce = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  let drag = null;

  function addSwipePeek(portrait) {
    const host = portrait.parentElement;
    if (!host || host.querySelector('.swipe-peek')) return;
    const next = typeof deck === 'function' ? deck()[1] : null;
    const stage = document.createElement('div');
    stage.className = 'swipe-stage';
    const peek = document.createElement('div');
    peek.className = 'swipe-peek';
    if (next && typeof displayImg === 'function') {
      peek.innerHTML = `<img src="${displayImg(next.photo)}" alt="Next profile preview"><span>Next · ${esc(next.name)}</span>`;
    } else {
      peek.innerHTML = '<span>Your next little connection</span>';
    }
    host.insertBefore(stage, portrait);
    stage.append(peek, portrait);
    portrait.classList.add('swipe-photo-card');
    const progress = portrait.querySelector('.progress');
    if (progress) {
      progress.setAttribute('aria-label', 'Photo discovery progress');
      progress.querySelector('span')?.classList.add('is-current');
    }
    const hint = document.createElement('div');
    hint.className = 'swipe-hint';
    hint.innerHTML = '<span>← Pass</span><span>Drag the photo</span><span>Like →</span>';
    portrait.append(hint);
  }

  function addPointerSwipe(portrait) {
    if (portrait.dataset.dragReady) return;
    portrait.dataset.dragReady = 'true';
    portrait.addEventListener('pointerdown', event => {
      if (event.pointerType === 'touch' || reduce()) return;
      drag = { portrait, x: event.clientX, pointerId: event.pointerId };
      portrait.setPointerCapture?.(event.pointerId);
      portrait.classList.add('is-dragging');
    });
    portrait.addEventListener('pointermove', event => {
      if (!drag || drag.portrait !== portrait) return;
      const dx = event.clientX - drag.x;
      portrait.style.setProperty('--drag-x', `${dx}px`);
      portrait.style.setProperty('--drag-rotate', `${dx / 18}deg`);
    });
    portrait.addEventListener('pointerup', finish);
    portrait.addEventListener('pointercancel', finish);
    function finish(event) {
      if (!drag || drag.portrait !== portrait) return;
      const dx = event.clientX - drag.x;
      portrait.classList.remove('is-dragging');
      portrait.style.removeProperty('--drag-x');
      portrait.style.removeProperty('--drag-rotate');
      drag = null;
      if (Math.abs(dx) > 90 && typeof swipe === 'function') swipe(dx > 0 ? 'like' : 'pass');
    }
  }

  function enhanceDiscover() {
    const portrait = document.querySelector('#portrait');
    if (portrait) { addSwipePeek(portrait); addPointerSwipe(portrait); }
    if (typeof page !== 'undefined' && page === 'discover' && typeof dropFlowMode !== 'undefined' && dropFlowMode === 'swipe' && !document.querySelector('.drop-home-entry')) {
      const hero = document.querySelector('.content .hero');
      const action = hero?.querySelector('.btn');
      if (hero && action) {
        const dropHome = action.cloneNode(true);
        dropHome.className = 'btn ghost drop-home-entry';
        dropHome.textContent = 'Drop Home';
        dropHome.setAttribute('aria-label', 'Open Drop Home');
        dropHome.onclick = () => { dropFlowMode = 'home'; render(); };
        action.parentElement?.append(dropHome);
      }
    }
    document.querySelectorAll('.content .card, .content .drop-flow-step, .content .hosted-place').forEach((element, index) => {
      if (element.dataset.motionReady) return;
      element.dataset.motionReady = 'true';
      element.classList.add('lk-scroll-reveal');
      element.style.setProperty('--reveal-delay', `${Math.min(index * 35, 240)}ms`);
    });
    if (reduce()) document.querySelectorAll('.lk-scroll-reveal').forEach(el => el.classList.add('lk-scroll-visible'));
    else if ('IntersectionObserver' in window) {
      const observer = new IntersectionObserver(entries => entries.forEach(entry => { if (entry.isIntersecting) { entry.target.classList.add('lk-scroll-visible'); observer.unobserve(entry.target); } }), { threshold: .08, rootMargin: '0px 0px -8% 0px' });
      document.querySelectorAll('.lk-scroll-reveal:not(.lk-scroll-visible)').forEach(el => observer.observe(el));
    }
  }

  if (typeof render === 'function') {
    const originalRender = render;
    render = function () { const result = originalRender.apply(this, arguments); requestAnimationFrame(enhanceDiscover); return result; };
  }
  window.addEventListener('load', () => setTimeout(enhanceDiscover, 40), { once: true });
  document.addEventListener('keydown', event => {
    if (reduce() || typeof swipe !== 'function' || typeof page === 'undefined' || page !== 'discover' || typeof modalOpen !== 'undefined' && modalOpen) return;
    if (event.key === 'ArrowLeft') swipe('pass');
    if (event.key === 'ArrowRight') swipe('like');
  });
})();
