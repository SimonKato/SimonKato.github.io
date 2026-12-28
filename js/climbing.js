/* Climbing clips play silently while on screen; clicking one pauses or resumes it. */
(function () {
  'use strict';
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const play = v => v.play().catch(() => {});
  const seen = new IntersectionObserver(entries => entries.forEach(({ target: v, isIntersecting }) => {
    if (!isIntersecting) v.pause();
    else if (!still && !v.dataset.paused) play(v);
  }), { threshold: 0.25 });
  document.querySelectorAll('.clip').forEach(button => {
    const v = button.querySelector('video');
    v.muted = true;
    seen.observe(v);
    button.addEventListener('click', () => {
      if (v.paused) { delete v.dataset.paused; play(v); }
      else { v.dataset.paused = '1'; v.pause(); }
    });
  });
})();
