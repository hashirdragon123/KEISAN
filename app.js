/* ================================================================
   KEISAN 計算 — Application JavaScript
   Features: Stone canvas, calculator logic, chart, animations
   ================================================================ */

'use strict';

/* ── Stone Texture Canvas ───────────────────────────────────────── */
(function initStoneCanvas() {
  const canvas = document.getElementById('stoneCanvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');

  function resize() {
    canvas.width  = window.innerWidth;
    canvas.height = window.innerHeight;
    draw();
  }

  function draw() {
    const w = canvas.width;
    const h = canvas.height;

    // Base warm off-white
    ctx.fillStyle = '#F0EDE8';
    ctx.fillRect(0, 0, w, h);

    // Subtle noise grain
    const imgData = ctx.getImageData(0, 0, w, h);
    const data    = imgData.data;
    const rng     = mulberry32(12345); // seeded RNG for repeatability

    for (let i = 0; i < data.length; i += 4) {
      const n    = (rng() - 0.5) * 14;
      data[i]     = clamp(data[i]     + n);
      data[i + 1] = clamp(data[i + 1] + n * 0.95);
      data[i + 2] = clamp(data[i + 2] + n * 0.88);
    }
    ctx.putImageData(imgData, 0, 0);

    // Subtle vignette
    const vignette = ctx.createRadialGradient(w/2, h/2, h*0.25, w/2, h/2, h*0.9);
    vignette.addColorStop(0, 'rgba(0,0,0,0)');
    vignette.addColorStop(1, 'rgba(28,28,28,0.08)');
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, w, h);

    // Very faint stone veins
    ctx.save();
    ctx.globalAlpha = 0.018;
    ctx.strokeStyle = '#8A8078';
    ctx.lineWidth   = 1;
    for (let i = 0; i < 8; i++) {
      const x0 = rng() * w;
      const y0 = rng() * h;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      let cx = x0, cy = y0;
      for (let j = 0; j < 5; j++) {
        cx += (rng() - 0.35) * 120;
        cy += (rng() - 0.35) * 120;
        ctx.lineTo(cx, cy);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  function clamp(v) { return Math.max(0, Math.min(255, v | 0)); }

  function mulberry32(seed) {
    return function() {
      seed |= 0; seed = seed + 0x6D2B79F5 | 0;
      let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  resize();
  let resizeTimer;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(resize, 150);
  });
})();

/* ── Scroll-triggered Nav ───────────────────────────────────────── */
(function initNav() {
  const header = document.getElementById('nav-header');
  if (!header) return;

  const onScroll = () => {
    if (window.scrollY > 20) {
      header.classList.add('scrolled');
    } else {
      header.classList.remove('scrolled');
    }
  };

  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();
})();

/* ── Mobile Menu ────────────────────────────────────────────────── */
(function initMobileMenu() {
  const toggle = document.getElementById('mobile-toggle');
  const menu   = document.getElementById('mobile-menu');
  if (!toggle || !menu) return;

  let open = false;

  toggle.addEventListener('click', () => {
    open = !open;
    toggle.classList.toggle('open', open);
    menu.classList.toggle('open', open);
    toggle.setAttribute('aria-expanded', open.toString());
    document.body.style.overflow = open ? 'hidden' : '';
  });

  // Close on outside click
  document.addEventListener('click', (e) => {
    if (open && !menu.contains(e.target) && !toggle.contains(e.target)) {
      open = false;
      toggle.classList.remove('open');
      menu.classList.remove('open');
      document.body.style.overflow = '';
    }
  });
})();

/* ── Calculator Logic ───────────────────────────────────────────── */
(function initCalculator() {

  const modes = {
    loan:     { label: 'Monthly Payment',        sub: 'Loan amortization' },
    compound: { label: 'Future Value',            sub: 'Compound interest' },
    roi:      { label: 'Return on Investment',    sub: 'ROI analysis' }
  };

  let currentMode = 'loan';

  // Elements
  const tabs        = document.querySelectorAll('.calc-tab');
  const displayVal  = document.getElementById('display-value');
  const displayLbl  = document.getElementById('display-label');
  const displaySub  = document.getElementById('display-sub');
  const calcBtn     = document.getElementById('calc-btn');
  const slider      = document.getElementById('rate-slider');
  const rateInput   = document.getElementById('interest-rate');
  const bdTotal     = document.getElementById('bd-total');
  const bdInterest  = document.getElementById('bd-interest');
  const bdRatio     = document.getElementById('bd-ratio');
  const chartCanvas = document.getElementById('chartCanvas');

  // Tab switching
  tabs.forEach(tab => {
    tab.addEventListener('click', () => {
      tabs.forEach(t => {
        t.classList.remove('calc-tab--active');
        t.setAttribute('aria-selected', 'false');
      });
      tab.classList.add('calc-tab--active');
      tab.setAttribute('aria-selected', 'true');
      currentMode = tab.dataset.mode;
      updateDisplay(null, currentMode);
    });
  });

  // Slider ↔ rate input sync
  if (slider && rateInput) {
    slider.addEventListener('input', () => {
      const val = parseFloat(slider.value);
      rateInput.value = val.toFixed(1);
      updateSliderFill(val);
    });

    rateInput.addEventListener('input', () => {
      const val = parseFloat(rateInput.value) || 0;
      const clamped = Math.max(0.1, Math.min(15, val));
      slider.value = clamped;
      updateSliderFill(clamped);
    });
  }

  function updateSliderFill(val) {
    if (!slider) return;
    const pct = ((val - 0.1) / (15 - 0.1)) * 100;
    slider.style.background =
      `linear-gradient(90deg, var(--charcoal) ${pct}%, rgba(28,28,28,0.15) ${pct}%)`;
  }

  // Format currency (Japanese Yen style but flexible)
  function fmt(num, decimals = 2) {
    if (!isFinite(num)) return '—';
    return '¥ ' + num.toLocaleString('en-US', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals
    });
  }

  function fmtPct(num) {
    if (!isFinite(num)) return '—';
    return num.toFixed(1) + '%';
  }

  // Update display label/sub
  function updateDisplay(value, mode) {
    const m = modes[mode] || modes.loan;
    displayLbl.textContent = m.label;
    displaySub.textContent = value !== null ? m.sub : 'Enter values below';
    if (value !== null) {
      animateValue(displayVal, value);
    } else {
      displayVal.textContent = '¥ 0.00';
    }
  }

  // Animated counter
  function animateValue(el, target) {
    el.classList.add('updating');
    setTimeout(() => {
      el.textContent = target;
      el.classList.remove('updating');
    }, 180);
  }

  // Loan calculation
  function calcLoan() {
    const P = parseFloat(document.getElementById('loan-amount')?.value) || 0;
    const r = (parseFloat(document.getElementById('interest-rate')?.value) || 0) / 100 / 12;
    const n = (parseFloat(document.getElementById('loan-term')?.value) || 0) * 12;

    if (P <= 0 || n <= 0) return null;

    let monthly;
    if (r === 0) {
      monthly = P / n;
    } else {
      monthly = P * (r * Math.pow(1 + r, n)) / (Math.pow(1 + r, n) - 1);
    }

    const total    = monthly * n;
    const interest = total - P;
    const ratio    = (P / total) * 100;

    return { monthly, total, interest, ratio };
  }

  // Compound interest calculation
  function calcCompound() {
    const P = parseFloat(document.getElementById('loan-amount')?.value) || 0;
    const r = (parseFloat(document.getElementById('interest-rate')?.value) || 0) / 100;
    const t = parseFloat(document.getElementById('loan-term')?.value) || 0;
    const n = 12; // monthly compounding

    if (P <= 0 || t <= 0) return null;

    const future   = P * Math.pow(1 + r / n, n * t);
    const interest = future - P;
    const ratio    = (P / future) * 100;

    return { monthly: future, total: future, interest, ratio };
  }

  // ROI calculation
  function calcROI() {
    const P = parseFloat(document.getElementById('loan-amount')?.value) || 0;
    const r = parseFloat(document.getElementById('interest-rate')?.value) || 0;
    const t = parseFloat(document.getElementById('loan-term')?.value) || 0;

    if (P <= 0) return null;

    const gain     = P * (r / 100) * t;
    const total    = P + gain;
    const roi      = (gain / P) * 100;
    const ratio    = roi;

    return { monthly: roi, total, interest: gain, ratio };
  }

  // Calculate button
  if (calcBtn) {
    calcBtn.addEventListener('click', () => {
      calcBtn.style.transform = 'scale(0.98)';
      setTimeout(() => { calcBtn.style.transform = ''; }, 120);

      let result = null;
      switch (currentMode) {
        case 'loan':     result = calcLoan();     break;
        case 'compound': result = calcCompound(); break;
        case 'roi':      result = calcROI();      break;
      }

      if (!result) {
        displayVal.textContent = '¥ 0.00';
        displaySub.textContent = 'Please enter valid values';
        return;
      }

      let displayStr;
      if (currentMode === 'roi') {
        displayStr = result.monthly.toFixed(2) + '%';
      } else {
        displayStr = fmt(result.monthly);
      }

      updateDisplay(displayStr, currentMode);

      // Breakdown
      if (bdTotal)    bdTotal.textContent    = fmt(result.total);
      if (bdInterest) bdInterest.textContent = currentMode === 'roi'
        ? fmt(result.interest) : fmt(result.interest);
      if (bdRatio)    bdRatio.textContent    = fmtPct(result.ratio);

      // Draw chart
      drawChart(result.total, result.interest, currentMode);
    });
  }

  // Mini amortization chart
  function drawChart(total, interest, mode) {
    if (!chartCanvas) return;
    const ctx    = chartCanvas.getContext('2d');
    const dpr    = window.devicePixelRatio || 1;
    const rect   = chartCanvas.getBoundingClientRect();
    chartCanvas.width  = rect.width  * dpr;
    chartCanvas.height = rect.height * dpr;
    ctx.scale(dpr, dpr);

    const w = rect.width;
    const h = rect.height;

    ctx.clearRect(0, 0, w, h);

    if (!total || total <= 0) return;

    const principal = total - interest;
    const pPct      = Math.max(0, Math.min(1, principal / total));
    const breakX    = w * pPct;

    // Principal fill
    const gradP = ctx.createLinearGradient(0, 0, breakX, 0);
    gradP.addColorStop(0, 'rgba(28,28,28,0.90)');
    gradP.addColorStop(1, 'rgba(28,28,28,0.60)');

    // Interest fill
    const gradI = ctx.createLinearGradient(breakX, 0, w, 0);
    gradI.addColorStop(0, 'rgba(192,57,43,0.70)');
    gradI.addColorStop(1, 'rgba(192,57,43,0.40)');

    const barH = 6;
    const barY = (h - barH) / 2;

    // Track background
    ctx.fillStyle = 'rgba(28,28,28,0.08)';
    roundRect(ctx, 0, barY, w, barH, 3);
    ctx.fill();

    // Principal
    if (breakX > 2) {
      ctx.fillStyle = gradP;
      roundRect(ctx, 0, barY, breakX, barH, 3);
      ctx.fill();
    }

    // Interest
    if (w - breakX > 2) {
      ctx.fillStyle = gradI;
      roundRect(ctx, breakX, barY, w - breakX, barH, 3);
      ctx.fill();
    }

    // Labels
    ctx.font = '500 9px Inter, sans-serif';
    ctx.fillStyle = 'rgba(28,28,28,0.45)';
    ctx.letterSpacing = '0.06em';

    ctx.textAlign = 'left';
    ctx.fillText('PRINCIPAL', 0, barY - 6);

    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(192,57,43,0.7)';
    ctx.fillText('INTEREST', w, barY - 6);
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  // Draw initial empty chart
  drawChart(0, 0, 'loan');

  // Live update on input change
  const allInputs = document.querySelectorAll('.calc-input, .calc-slider');
  allInputs.forEach(inp => {
    inp.addEventListener('input', () => {
      // Soft live preview
      let result = null;
      switch (currentMode) {
        case 'loan':     result = calcLoan();     break;
        case 'compound': result = calcCompound(); break;
        case 'roi':      result = calcROI();      break;
      }
      if (result) {
        let str = currentMode === 'roi'
          ? result.monthly.toFixed(2) + '%'
          : fmt(result.monthly);
        animateValue(displayVal, str);
        displaySub.textContent = modes[currentMode]?.sub || '';
        if (bdTotal)    bdTotal.textContent    = fmt(result.total);
        if (bdInterest) bdInterest.textContent = fmt(result.interest);
        if (bdRatio)    bdRatio.textContent    = fmtPct(result.ratio);
        drawChart(result.total, result.interest, currentMode);
      }
    });
  });

})();

/* ── Scroll Reveal ──────────────────────────────────────────────── */
(function initScrollReveal() {
  const targets = document.querySelectorAll(
    '.feature-card, .hiw-step, .section-header, .philosophy-quote'
  );

  targets.forEach((el, i) => {
    el.classList.add('reveal');
    if (i % 3 === 1) el.classList.add('reveal-delay-1');
    if (i % 3 === 2) el.classList.add('reveal-delay-2');
  });

  const observer = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        entry.target.classList.add('visible');
        observer.unobserve(entry.target);
      }
    });
  }, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });

  targets.forEach(el => observer.observe(el));
})();

/* ── Smooth scroll for anchor links ────────────────────────────── */
document.querySelectorAll('a[href^="#"]').forEach(anchor => {
  anchor.addEventListener('click', function(e) {
    const targetId = this.getAttribute('href').slice(1);
    const target = document.getElementById(targetId);
    if (target) {
      e.preventDefault();
      const navH = parseInt(getComputedStyle(document.documentElement)
        .getPropertyValue('--nav-h')) || 72;
      const top  = target.getBoundingClientRect().top + window.scrollY - navH - 24;
      window.scrollTo({ top, behavior: 'smooth' });
    }
  });
});

/* ── Cursor micro-interaction on calculator ─────────────────────── */
(function initCalcHover() {
  const shell = document.querySelector('.calc-shell');
  if (!shell) return;

  shell.addEventListener('mousemove', (e) => {
    const rect = shell.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width  - 0.5) * 8;
    const y = ((e.clientY - rect.top)  / rect.height - 0.5) * 8;
    shell.style.transform = `perspective(900px) rotateX(${-y}deg) rotateY(${x}deg)`;
  });

  shell.addEventListener('mouseleave', () => {
    shell.style.transform = '';
    shell.style.transition = 'transform 0.5s cubic-bezier(0.16,1,0.3,1), box-shadow 0.5s';
    setTimeout(() => { shell.style.transition = ''; }, 500);
  });
})();

console.log('%cKEISAN 計算', 'font-size:18px;font-weight:300;letter-spacing:0.2em;color:#1C1C1C;');
console.log('%cPrecision Financial Calculator | v1.0.0', 'font-size:10px;color:#6B6B6B;letter-spacing:0.05em;');
