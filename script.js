(() => {
  // ===== CONFIG =====
  const LEAD_ENDPOINT = 'https://lead-relay.leestygpt.workers.dev/lead/AJZ3SKZ29B';

  // Add the label of the published link, never raw visitor parameters.
  function withChecklistSource(lead) {
    if (typeof URLSearchParams !== 'function') return lead;
    const params = new URLSearchParams(location.search);
    const one = key => params.getAll(key).length === 1 ? params.get(key) : '';
    if (one('utm_campaign') !== 'start27') return lead;
    const labels = new Map([
      ["max_1/channel", "MAX · ЦЕННАЯ ПРОСТО ТАК · Психология самоценности"],
      ["max_2/channel", "MAX · Будет лучше. Психология и саморазвитие"],
      ["max_3/channel", "MAX · Психология без сладкой глазури"],
      ["max_4/channel", "MAX · Смыслы жизни / Психология между строк"],
      ["qr/offline", "QR-код"],
      ["vk/post", "ВКонтакте"],
      ["partner/referral", "Партнёр"],
      ["maps/profile", "Карты"],
      ["message/reply", "Личное сообщение"],
      ["checklist/referral", "Памятка без метки площадки"]
    ]);
    const channel = labels.get(one('utm_source') + '/' + one('utm_medium'));
    return channel ? { ...lead, 'Метка источника': channel } : lead;
  }

  document.documentElement.classList.add('js');
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const yearEl = document.getElementById('year');
  if (yearEl) yearEl.textContent = new Date().getFullYear();

  // Sticky header
  const header = document.getElementById('header');
  const onScroll = () => header?.classList.toggle('scrolled', window.scrollY > 8);
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  // Burger
  const burger = document.getElementById('burger');
  const nav = document.getElementById('nav');
  burger?.addEventListener('click', () => {
    const open = burger.classList.toggle('is-open');
    nav.classList.toggle('is-open');
    burger.setAttribute('aria-expanded', String(open));
  });
  nav?.querySelectorAll('a').forEach(a => a.addEventListener('click', () => {
    burger.classList.remove('is-open');
    nav.classList.remove('is-open');
    burger.setAttribute('aria-expanded', 'false');
  }));

  // ===== DUO: two circles, the gap between them =====
  const setGap = (svg, d) => {
    const cx = 170 + d;
    svg.querySelectorAll('.duo__b, .duo__lens').forEach(c => {
      c.setAttribute('cx', cx);
      c.style.cx = cx + 'px';
    });
  };
  document.querySelectorAll('[data-duo]').forEach(svg => {
    const d = Number(svg.dataset.gap);
    if (reduce || !svg.classList.contains('duo--test')) {
      // the hero pair slides together once on load
      if (!reduce && !svg.classList.contains('duo--test')) {
        setGap(svg, 300);
        requestAnimationFrame(() => requestAnimationFrame(() => setGap(svg, d)));
      } else setGap(svg, d);
    } else setGap(svg, d);
  });

  // ===== FORM SUBMIT → CLOUDFLARE WORKER → TELEGRAM =====
  const form = document.getElementById('leadForm');
  let leadPending = false;
  const leadFeedback = document.getElementById('leadFormStatus');
  function showLeadStatus(message, field, fallback) {
    if (!leadFeedback) return;
    leadFeedback.hidden = !message;
    leadFeedback.textContent = message;
    if (fallback) {
      const link = document.createElement('a');
      link.href = fallback.href;
      link.textContent = fallback.label;
      link.style.cssText = 'display:inline-block;padding:8px 0;color:inherit;text-decoration:underline;text-underline-offset:3px';
      if (link.protocol === 'https:') {
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
      }
      leadFeedback.append(document.createElement('br'), link);
    }
    if (field) {
      field.setAttribute('aria-invalid', 'true');
      field.focus();
    }
  }
  form?.addEventListener('input', e => {
    e.target.removeAttribute('aria-invalid');
    if (!leadPending) showLeadStatus('');
  });
  form?.addEventListener('submit', async e => {
    e.preventDefault();
    if (leadPending) return;
    const btn = form.querySelector('button[type="submit"]');
    const label = btn;
    const orig = label.textContent;
    const payload = Object.fromEntries(new FormData(form));
    if (payload._gotcha) return;
    const fields = form.elements;
    const contact = (payload.contact || '').trim();
    const digits = contact.replace(/\D/g, '');
    const validPhone = /^[+\d][\d ()-]*$/.test(contact) && digits.length >= 10 && digits.length <= 15;
    payload.name = (payload.name || '').trim();
    if (!payload.name) return showLeadStatus('Укажите, как к вам обращаться.', fields.namedItem('name'));
    const username = contact.replace(/^(?:(?:https?:\/\/)?t\.me\/|@)/i, '').replace(/\/$/, '');
    const telegram = /^[a-z][a-z0-9_]{2,31}$/i.test(username);
    if (!validPhone && !telegram) {
      return showLeadStatus('Укажите полный номер телефона или имя пользователя Telegram, например @primer.', fields.namedItem('contact'));
    }
    payload.contact = contact;
    if (!fields.namedItem('consent_pd').checked) {
      return showLeadStatus('Для отправки заявки отметьте согласие на обработку персональных данных.', fields.namedItem('consent_pd'));
    }

    leadPending = true;
    btn.disabled = true;
    label.textContent = 'Отправляем…';
    showLeadStatus('');
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 20000);
    try {

      const response = await fetch(LEAD_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify(withChecklistSource(payload)),
      });
      if (!response.ok) throw new Error('HTTP ' + response.status);
      const receipt = await response.json();
      if (!receipt || receipt.ok !== true) throw new Error('No delivery confirmation');
    } catch (error) {
      const message = error.name === 'AbortError'
        ? 'Сервер не подтвердил получение заявки. Введённые данные остались в форме.'
        : 'Не удалось подтвердить отправку. Данные остались в форме. Попробуйте ещё раз.';
      showLeadStatus(message, null, { href: 'https://t.me/m/1aRt1kjPNzMy', label: 'Написать в Telegram' });
      return;
    } finally {
      clearTimeout(timeout);
      leadPending = false;
      label.textContent = orig;
      btn.disabled = false;
    }
    form.reset();

    showLeadStatus('Заявка отправлена.');
  });

  // Smooth scroll with header offset
  document.querySelectorAll('a[href^="#"]').forEach(a => {
    a.addEventListener('click', e => {
      const href = a.getAttribute('href');
      if (href.length <= 1) return;
      const target = document.querySelector(href);
      if (!target) return;
      e.preventDefault();
      const top = target.getBoundingClientRect().top + window.scrollY - 72;
      window.scrollTo({ top, behavior: reduce ? 'auto' : 'smooth' });
    });
  });

  // ===== REVEAL: parts of each section enter one after another =====
  const groups = [
    '.hero h1, .hero .lead, .hero__actions, .hero__art',
    '.asks h2, .asks__list li',
    '.method .pic, .method__body > *, .found > div',
    '.lens__text > *, .lens__fig > *',
    '.test__main > *, .test__paths > div',
    '.prices__head > *, .tracks > div, .plist li, .plist__note, .diag',
    '.formats__title, .fmt, .group article',
    '.process h2, .steps li',
    '.faq h2, .faq__item',
    '.contact__text > *, .form'
  ];
  const show = el => {
    if (!reduce && el.animate) {
      el.style.willChange = 'transform, opacity';
      const a = el.animate(
        [{ opacity: 0, transform: 'translateY(26px)' }, { opacity: 1, transform: 'none' }],
        { duration: 720, delay: parseInt(el.dataset.d || '0', 10), easing: 'cubic-bezier(.2,.7,.2,1)', fill: 'backwards' }
      );
      a.onfinish = () => { el.style.willChange = ''; };
    }
    el.classList.add('is-visible');
  };
  const io = new IntersectionObserver(entries => {
    entries.forEach(en => { if (en.isIntersecting) { show(en.target); io.unobserve(en.target); } });
  }, { threshold: 0.08, rootMargin: '0px 0px -30px 0px' });
  groups.forEach(sel => {
    document.querySelectorAll(sel).forEach((el, i) => {
      if (el.classList.contains('reveal')) return;
      el.classList.add('reveal');
      el.dataset.d = Math.min(i, 5) * 70;
      io.observe(el);
    });
  });

  // slow drift of the dance picture while scrolling
  const drift = null;
  if (drift && !reduce) {
    const tick = () => {
      const r = drift.parentElement.getBoundingClientRect();
      const p = Math.max(-1, Math.min(1, (r.top + r.height / 2 - innerHeight / 2) / innerHeight));
      drift.style.transform = 'scale(1.12) translateY(' + (p * -28).toFixed(1) + 'px)';
    };
    window.addEventListener('scroll', tick, { passive: true });
    tick();
  }
})();
