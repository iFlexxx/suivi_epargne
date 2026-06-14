/* ========================================================================
   chart.js — Tiny Canvas-based donut & bar chart, no dependencies
   ======================================================================== */

const ChartLib = (() => {

  function setupCanvas(canvas, w, h) {
    const dpr = window.devicePixelRatio || 1;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    canvas.style.width = w + 'px';
    canvas.style.height = h + 'px';
    const ctx = canvas.getContext('2d');
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, w, h);
    return ctx;
  }

  /**
   * Donut chart.
   * data: [{ label, value, color }]
   * options: { size, thickness, centerText, centerSub }
   */
  function donut(canvas, data, options = {}) {
    const size = options.size || 280;
    const thickness = options.thickness || 38;
    const ctx = setupCanvas(canvas, size, size);
    const cx = size / 2;
    const cy = size / 2;
    const radius = size / 2 - thickness / 2 - 4;

    const total = data.reduce((s, d) => s + d.value, 0);

    if (total === 0) {
      // Empty donut
      ctx.lineWidth = thickness;
      ctx.strokeStyle = 'rgba(255,255,255,0.08)';
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.stroke();
      // Center text
      drawCenter(ctx, cx, cy, options.centerText || '—', options.centerSub || 'aucune donnée');
      return;
    }

    // Track ring (subtle background)
    ctx.lineWidth = thickness;
    ctx.strokeStyle = 'rgba(255,255,255,0.04)';
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.stroke();

    // Slices with small gap
    const gap = 0.012; // radians
    let start = -Math.PI / 2;
    data.forEach((d) => {
      const slice = (d.value / total) * Math.PI * 2;
      if (slice <= gap * 2) return;
      const realSlice = slice - gap;
      ctx.beginPath();
      ctx.strokeStyle = d.color;
      ctx.lineWidth = thickness;
      ctx.lineCap = 'butt';
      ctx.arc(cx, cy, radius, start + gap / 2, start + gap / 2 + realSlice);
      ctx.stroke();
      start += slice;
    });

    drawCenter(ctx, cx, cy, options.centerText, options.centerSub);
  }

  function drawCenter(ctx, cx, cy, text, sub) {
    const isDark = isDarkMode();
    const textColor = isDark ? '#ffffff' : '#1a0f2e';
    const mutedColor = isDark ? 'rgba(255,255,255,0.6)' : 'rgba(26,15,46,0.6)';
    if (text) {
      ctx.fillStyle = textColor;
      ctx.font = '600 22px -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, cx, cy - (sub ? 10 : 0));
    }
    if (sub) {
      ctx.fillStyle = mutedColor;
      ctx.font = '500 11px -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(sub.toUpperCase(), cx, cy + 14);
    }
  }

  /**
   * Vertical bar chart.
   * data: [{ label, value }]
   * options: { width, height, color }
   */
  function bars(canvas, data, options = {}) {
    const w = options.width || 320;
    const h = options.height || 180;
    const ctx = setupCanvas(canvas, w, h);
    const isDark = isDarkMode();
    const labelColor = isDark ? 'rgba(255,255,255,0.6)' : 'rgba(26,15,46,0.6)';
    const valueColor = isDark ? 'rgba(255,255,255,0.85)' : 'rgba(26,15,46,0.85)';

    const padding = { top: 20, bottom: 28, left: 8, right: 8 };
    const chartW = w - padding.left - padding.right;
    const chartH = h - padding.top - padding.bottom;
    const max = Math.max(1, ...data.map(d => d.value));
    const barCount = data.length;
    const barWidth = Math.min(36, (chartW / barCount) * 0.55);
    const slot = chartW / barCount;

    data.forEach((d, i) => {
      const x = padding.left + slot * i + (slot - barWidth) / 2;
      const barH = (d.value / max) * chartH;
      const y = padding.top + (chartH - barH);

      // Gradient
      const grad = ctx.createLinearGradient(0, y, 0, y + barH);
      grad.addColorStop(0, options.colorTop || '#ff7eb9');
      grad.addColorStop(1, options.colorBottom || '#b389ff');
      ctx.fillStyle = grad;
      roundRect(ctx, x, y, barWidth, Math.max(2, barH), 6);
      ctx.fill();

      // Value above
      if (d.value > 0) {
        ctx.fillStyle = valueColor;
        ctx.font = '600 10px -apple-system, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(formatCompact(d.value), x + barWidth / 2, y - 6);
      }

      // Label below
      ctx.fillStyle = labelColor;
      ctx.font = '500 11px -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(d.label, x + barWidth / 2, h - 10);
    });
  }

  function roundRect(ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function formatCompact(n) {
    if (n >= 1000) return (Math.round(n / 100) / 10).toLocaleString('fr-FR') + 'k';
    return Math.round(n).toString();
  }

  function isDarkMode() {
    return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  }

  return { donut, bars };
})();
