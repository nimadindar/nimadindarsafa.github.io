// A local presentation effect; the biography remains static HTML without JS.
(() => {
  const about = document.querySelector('[data-about-stream]');
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  if (!about || motion.matches) return;

  const originals = [...about.querySelectorAll('p')].map(paragraph => ({
    paragraph,
    nodes: [...paragraph.childNodes],
  }));
  const tokens = [];
  let frame;
  let current;
  let revealed = 0;
  let started;
  let finished = false;

  function finish() {
    if (finished) return;
    finished = true;
    cancelAnimationFrame(frame);
    for (const { paragraph, nodes } of originals) paragraph.replaceChildren(...nodes);
    delete about.dataset.streaming;
    motion.removeEventListener('change', onMotionChange);
    window.removeEventListener('beforeprint', finish);
    window.removeEventListener('pagehide', finish);
    document.removeEventListener('visibilitychange', onVisibilityChange);
  }

  function onMotionChange(event) {
    if (event.matches) finish();
  }

  function onVisibilityChange() {
    if (document.hidden) finish();
  }

  try {
    for (const { paragraph } of originals) {
      const text = paragraph.textContent;
      // Assistive technology gets one complete paragraph, without live updates.
      const accessible = document.createElement('span');
      accessible.className = 'sr-only';
      accessible.textContent = text;
      const visual = document.createElement('span');
      visual.setAttribute('aria-hidden', 'true');
      for (const word of text.match(/\s*\S+\s*/gu) ?? []) {
        const token = document.createElement('span');
        token.className = 'about-token';
        token.textContent = word;
        visual.append(token);
        tokens.push(token);
      }
      paragraph.replaceChildren(accessible, visual);
    }
    about.dataset.streaming = 'true';
    motion.addEventListener('change', onMotionChange);
    window.addEventListener('beforeprint', finish);
    window.addEventListener('pagehide', finish);
    document.addEventListener('visibilitychange', onVisibilityChange);

    // Word-sized chunks at a steady inference-like pace; finish within 7.5 seconds.
    const interval = Math.min(28, 7500 / Math.max(tokens.length, 1));
    function reveal(now) {
      started ??= now;
      const target = Math.min(tokens.length, 1 + Math.floor((now - started) / interval));
      current?.classList.remove('is-current');
      while (revealed < target) tokens[revealed++].classList.add('is-visible');
      current = tokens[revealed - 1];
      if (revealed === tokens.length) return finish();
      current?.classList.add('is-current');
      frame = requestAnimationFrame(reveal);
    }
    if (document.hidden) finish();
    else frame = requestAnimationFrame(reveal);
  } catch {
    // A failed enhancement must never leave the biography partially hidden.
    finish();
  }
})();
