(() => {
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const finePointer = matchMedia('(pointer: fine)').matches;

  /* ---------- Year ---------- */
  document.getElementById('year').textContent = new Date().getFullYear();

  /* ---------- Nav state + scroll progress + timeline fill ---------- */
  const nav = document.querySelector('.nav');
  const bar = document.querySelector('.progress span');
  const timeline = document.querySelector('.timeline');
  const rail = document.querySelector('.timeline-rail span');
  const navLinks = [...document.querySelectorAll('.nav nav a')];
  const sections = navLinks
    .map(a => document.querySelector(a.getAttribute('href')))
    .filter(Boolean);

  function onScroll() {
    const y = scrollY;
    const max = document.documentElement.scrollHeight - innerHeight;
    nav.classList.toggle('scrolled', y > 20);
    bar.style.transform = `scaleX(${max > 0 ? y / max : 0})`;

    const r = timeline.getBoundingClientRect();
    const fill = Math.min(1, Math.max(0, (innerHeight * 0.6 - r.top) / r.height));
    rail.style.setProperty('--fill', fill.toFixed(3));

    let current = null;
    for (const s of sections) {
      if (s.getBoundingClientRect().top < innerHeight * 0.4) current = s;
    }
    navLinks.forEach(a => a.classList.toggle('active', current && a.getAttribute('href') === '#' + current.id));
  }
  addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  /* ---------- Text scramble ---------- */
  const glyphs = '!<>-_\\/[]{}—=+*^?#01';
  function scramble(el) {
    const final = el.dataset.text || (el.dataset.text = el.textContent);
    if (reduceMotion) return;
    let frame = 0;
    const total = 28;
    const tick = () => {
      frame++;
      const done = Math.floor((frame / total) * final.length);
      let out = '';
      for (let i = 0; i < final.length; i++) {
        if (i < done || final[i] === ' ') out += final[i];
        else out += glyphs[(Math.random() * glyphs.length) | 0];
      }
      el.textContent = out;
      if (frame < total) requestAnimationFrame(tick);
      else el.textContent = final;
    };
    tick();
  }

  /* ---------- Reveal on scroll ---------- */
  const io = new IntersectionObserver(entries => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      e.target.classList.add('in');
      e.target.querySelectorAll('[data-scramble]').forEach(scramble);
      io.unobserve(e.target);
    }
  }, { threshold: 0.15, rootMargin: '0px 0px -40px 0px' });
  document.querySelectorAll('[data-reveal]').forEach(el => io.observe(el));

  /* ---------- Card spotlight ---------- */
  document.querySelectorAll('.card').forEach(card => {
    card.addEventListener('pointermove', e => {
      const r = card.getBoundingClientRect();
      card.style.setProperty('--mx', `${e.clientX - r.left}px`);
      card.style.setProperty('--my', `${e.clientY - r.top}px`);
    });
  });

  /* ---------- Magnetic buttons ---------- */
  if (finePointer && !reduceMotion) {
    document.querySelectorAll('.magnetic').forEach(el => {
      el.addEventListener('pointermove', e => {
        const r = el.getBoundingClientRect();
        const x = (e.clientX - r.left - r.width / 2) * 0.25;
        const y = (e.clientY - r.top - r.height / 2) * 0.35;
        el.style.transform = `translate(${x}px, ${y}px)`;
      });
      el.addEventListener('pointerleave', () => { el.style.transform = ''; });
    });
  }

  /* ---------- Copy email ---------- */
  const emailBtn = document.getElementById('copy-email');
  emailBtn.addEventListener('click', async () => {
    const hint = emailBtn.querySelector('.email-hint');
    try {
      await navigator.clipboard.writeText(emailBtn.dataset.email);
      hint.textContent = 'copied ✓';
      emailBtn.classList.add('copied');
    } catch {
      location.href = 'mailto:' + emailBtn.dataset.email;
      return;
    }
    setTimeout(() => { hint.textContent = 'click to copy'; emailBtn.classList.remove('copied'); }, 1800);
  });

  /* ---------- Event bus log (fed by scene.js) ---------- */
  const log = document.getElementById('bus-log');
  const rateEl = document.getElementById('rate');
  const MAX_LINES = 7;
  let lastLog = 0;
  let count = 0;

  function stamp() {
    const d = new Date();
    const p = (n, l = 2) => String(n).padStart(l, '0');
    return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}.${p(d.getMilliseconds(), 3)}`.slice(3);
  }

  window.busLog = ({ event, from, to, ms }) => {
    count++;
    const now = performance.now();
    if (now - lastLog < 420) return; // keep the log readable
    lastLog = now;
    const li = document.createElement('li');
    li.innerHTML =
      `<span class="t">${stamp()}</span>` +
      `<span class="e"><b>${event}</b> <span class="r">${from} → ${to}</span></span>` +
      `<span class="ok">✓ ${ms}ms</span>`;
    log.appendChild(li);
    while (log.children.length > MAX_LINES) log.firstElementChild.remove();
  };

  setInterval(() => { rateEl.textContent = count; count = 0; }, 1000);

  // If the 3D module never starts (CDN blocked, old browser), switch to the fallback.
  setTimeout(() => { if (!window.__sceneReady) document.body.classList.add('no-webgl'); }, 5000);

  // Fallback when WebGL is not available: still show a living log.
  const fallbackEvents = [
    ['payment.authorized', 'pos', 'rabbitmq'],
    ['risk.checked', 'rabbitmq', 'risk'],
    ['eligibility.evaluated', 'rabbitmq', 'eligibility'],
    ['ledger.posted', 'rabbitmq', 'ledger'],
    ['merchant.notified', 'rabbitmq', 'notify'],
    ['terminal.linked', 'gateway', 'rabbitmq'],
  ];
  setInterval(() => {
    if (!document.body.classList.contains('no-webgl')) return;
    const [event, from, to] = fallbackEvents[(Math.random() * fallbackEvents.length) | 0];
    for (let i = 0; i < 6; i++) window.busLog({ event, from, to, ms: 2 + ((Math.random() * 9) | 0) });
  }, 900);
})();
