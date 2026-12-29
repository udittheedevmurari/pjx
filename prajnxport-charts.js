/**
 * PRAJNXPORT — Visual SVG Charts & Analytics Layer
 * Zero-dependency, light/dark-theme aware charts driven directly from
 * live UN Comtrade tables, FOB/CIF quote inputs, and buyer safety checks.
 */

(function () {
  "use strict";

  const PALETTE = ["#0071e3", "#34c759", "#5856d6", "#ff9500", "#30b0c7", "#ff2d55", "#af52de", "#0a84ff"];

  function esc(str) {
    return String(str ?? "").replace(/[&<>"']/g, (ch) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    }[ch]));
  }

  function injectStyles() {
    if (document.getElementById("px-charts-style")) return;
    const style = document.createElement("style");
    style.id = "px-charts-style";
    style.textContent = `
      .px-charts-grid {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 1rem;
        margin: 1rem 0 1.25rem;
      }
      .px-chart-card {
        background: var(--p-surface);
        -webkit-backdrop-filter: saturate(180%) blur(20px);
        backdrop-filter: saturate(180%) blur(20px);
        border: 1px solid var(--p-border);
        border-radius: 18px;
        padding: 1.25rem 1.35rem;
        box-shadow: var(--p-shadow);
      }
      .px-chart-kicker {
        font-family: var(--font-mono, "JetBrains Mono", monospace);
        font-size: 0.69rem;
        letter-spacing: 0.1em;
        text-transform: uppercase;
        color: var(--p-accent-text);
        display: block;
        margin-bottom: 0.2rem;
      }
      .px-chart-title {
        margin: 0 0 0.85rem;
        font-size: 1rem;
        font-weight: 600;
        color: var(--p-text);
      }
      .px-donut-wrap {
        display: flex;
        align-items: center;
        gap: 1.2rem;
        flex-wrap: wrap;
      }
      .px-legend {
        display: flex;
        flex-direction: column;
        gap: 0.42rem;
        flex: 1;
        min-width: 170px;
      }
      .px-leg-row {
        display: flex;
        justify-content: space-between;
        align-items: center;
        font-size: 0.82rem;
        color: var(--p-text);
        gap: 0.5rem;
      }
      .px-leg-left {
        display: inline-flex;
        align-items: center;
        gap: 0.42rem;
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .px-leg-dot {
        width: 9px;
        height: 9px;
        border-radius: 3px;
        flex-shrink: 0;
      }
      .px-leg-val {
        font-family: var(--font-mono, "JetBrains Mono", monospace);
        font-size: 0.74rem;
        color: var(--p-text-secondary);
        white-space: nowrap;
      }
      .px-bar-list {
        display: flex;
        flex-direction: column;
        gap: 0.65rem;
      }
      .px-bar-meta {
        display: flex;
        justify-content: space-between;
        align-items: baseline;
        font-size: 0.81rem;
        margin-bottom: 0.22rem;
        gap: 0.5rem;
      }
      .px-bar-name {
        font-weight: 500;
        color: var(--p-text);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .px-bar-num {
        font-family: var(--font-mono, "JetBrains Mono", monospace);
        font-size: 0.74rem;
        color: var(--p-text-secondary);
        white-space: nowrap;
      }
      .px-bar-track {
        height: 10px;
        background: var(--p-bar-bg);
        border-radius: 999px;
        overflow: hidden;
        display: flex;
      }
      @keyframes pxBarReveal {
        from { transform: scaleX(0); }
        to { transform: scaleX(1); }
      }
      @keyframes pxDonutFade {
        from { opacity: 0; transform: scale(0.92) rotate(-14deg); }
        to { opacity: 1; transform: scale(1) rotate(0deg); }
      }
      .px-bar-seg,
      .px-stack-seg {
        height: 100%;
        transform-origin: left center;
        animation: pxBarReveal 0.65s cubic-bezier(0.22, 1, 0.36, 1) both;
        transition: width 0.35s cubic-bezier(0.22, 1, 0.36, 1), filter 0.2s ease;
      }
      .px-bar-seg:hover,
      .px-stack-seg:hover {
        filter: brightness(1.12);
      }
      .px-donut-svg {
        transform-origin: center;
        animation: pxDonutFade 0.6s cubic-bezier(0.22, 1, 0.36, 1) both;
        overflow: visible;
      }
      .px-donut-slice {
        transition: stroke-width 0.2s ease, opacity 0.2s ease;
        cursor: pointer;
      }
      .px-donut-slice:hover {
        stroke-width: 24px;
      }
      .px-stack-bar {
        display: flex;
        height: 18px;
        border-radius: 6px;
        overflow: hidden;
        background: var(--p-bar-bg);
        margin-bottom: 0.85rem;
      }
      .px-mini-legend {
        display: flex;
        flex-wrap: wrap;
        gap: 0.55rem 0.9rem;
        font-size: 0.76rem;
        color: var(--p-text-secondary);
        margin-top: 0.45rem;
      }
      .px-empty-chart {
        font-size: 0.84rem;
        color: var(--p-text-muted);
        padding: 1rem 0;
        margin: 0;
      }
      .px-safety-banner {
        display: flex;
        align-items: center;
        gap: 1rem;
        background: var(--p-surface);
        border: 1px solid var(--p-border);
        border-radius: 10px;
        padding: 0.85rem 1.1rem;
        margin: 0.75rem 0 1.1rem;
        box-shadow: var(--p-shadow);
      }
      @media (max-width: 860px) {
        .px-charts-grid {
          grid-template-columns: 1fr;
        }
      }
    `;
    document.head.appendChild(style);
  }

  function ensureMounts() {
    // Step 1 mount: right before .portal-grid-2 inside #mod-market
    const marketPanel = document.getElementById("mod-market");
    if (marketPanel && !document.getElementById("px-charts-demand")) {
      const grid2 = marketPanel.querySelector(".portal-grid-2");
      if (grid2) {
        const wrap = document.createElement("div");
        wrap.id = "px-charts-demand";
        wrap.className = "px-charts-grid";
        wrap.innerHTML = `
          <article class="px-chart-card">
            <span class="px-chart-kicker">EXPORT SHARE BREAKDOWN</span>
            <h3 class="px-chart-title">Top Buying Countries (Share %)</h3>
            <div id="px-donut-exports"><p class="px-empty-chart">Loading export share chart…</p></div>
          </article>
          <article class="px-chart-card">
            <span class="px-chart-kicker">MARKET GAP VISUALIZATION</span>
            <h3 class="px-chart-title">India Current Share vs. Untapped Room</h3>
            <div id="px-bars-gap"><p class="px-empty-chart">Loading global import gap chart…</p></div>
          </article>
        `;
        marketPanel.insertBefore(wrap, grid2);
      }
    }

    // Step 3 mount: right before #proforma-sheet inside #mod-pricing
    const pricingPanel = document.getElementById("mod-pricing");
    if (pricingPanel && !document.getElementById("px-charts-pricing")) {
      const anchor = document.getElementById("proforma-sheet") || pricingPanel.querySelector(".step-footer-nav");
      if (anchor) {
        const wrap = document.createElement("div");
        wrap.id = "px-charts-pricing";
        wrap.className = "px-charts-grid";
        wrap.innerHTML = `
          <article class="px-chart-card">
            <span class="px-chart-kicker">LANDED COST COMPOSITION</span>
            <h3 class="px-chart-title">CIF Total Cost Breakdown</h3>
            <div id="px-stack-cif"></div>
          </article>
          <article class="px-chart-card">
            <span class="px-chart-kicker">PRICE ESCALATION</span>
            <h3 class="px-chart-title">Unit Price: Ex-Works → FOB → CIF</h3>
            <div id="px-bars-unit"></div>
          </article>
        `;
        pricingPanel.insertBefore(wrap, anchor);
      }
    }

    // Step 2 safety gauge mount
    const buyersPanel = document.getElementById("mod-buyers");
    if (buyersPanel && !document.getElementById("px-safety-gauge-card")) {
      const banner = buyersPanel.querySelector(".step-guide-banner");
      if (banner && banner.nextSibling) {
        const card = document.createElement("div");
        card.id = "px-safety-gauge-card";
        card.className = "px-safety-banner";
        card.innerHTML = `
          <div id="px-safety-ring" style="width:56px;height:56px;flex-shrink:0;"></div>
          <div>
            <span class="px-chart-kicker" style="margin:0;">BUYER DUE-DILIGENCE SCORE</span>
            <strong id="px-safety-text" style="font-size:0.94rem;color:var(--p-text);">0% verified — check off items below before signing</strong>
          </div>
        `;
        buyersPanel.insertBefore(card, banner.nextSibling);
      }
    }
  }

  function parseNumeric(text) {
    const clean = String(text || "").replace(/[^\d.]/g, "");
    const val = parseFloat(clean);
    return Number.isFinite(val) ? val : 0;
  }

  function parseMoneyMagnitude(text) {
    const t = String(text || "").trim();
    const num = parseNumeric(t);
    if (!num) return 0;
    if (/\bB\b|bn/i.test(t)) return num * 1e9;
    if (/\bM\b|mn/i.test(t)) return num * 1e6;
    if (/\bCr\b/i.test(t)) return num * 1e7;
    if (/\bL\b|lakh/i.test(t)) return num * 1e5;
    if (/\bK\b/i.test(t)) return num * 1e3;
    return num;
  }

  function ringSvg(pct, size = 56, stroke = 6, color = "#0a7b52") {
    const safe = Math.max(0, Math.min(100, Math.round(pct)));
    const r = (size - stroke) / 2;
    const c = 2 * Math.PI * r;
    const off = c * (1 - safe / 100);
    return `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
      <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="var(--p-bar-bg)" stroke-width="${stroke}" />
      <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${color}" stroke-width="${stroke}"
        stroke-linecap="round" stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${off.toFixed(1)}"
        transform="rotate(-90 ${size / 2} ${size / 2})" style="transition:stroke-dashoffset 0.3s ease;" />
      <text x="50%" y="50%" dominant-baseline="central" text-anchor="middle" fill="var(--p-text)"
        font-size="12" font-weight="600" font-family="JetBrains Mono, monospace">${safe}%</text>
    </svg>`;
  }

  function renderExportsDonut() {
    const mount = document.getElementById("px-donut-exports");
    const tableWrap = document.getElementById("exports-table-wrap");
    if (!mount || !tableWrap) return;
    const trs = Array.from(tableWrap.querySelectorAll("tbody tr"));
    if (!trs.length) {
      mount.innerHTML = `<p class="px-empty-chart">Search any product above to plot top Indian export destinations.</p>`;
      return;
    }

    const parsed = trs.slice(0, 6).map((tr) => {
      const tds = tr.querySelectorAll("td");
      const name = (tds[0]?.textContent || "").replace(/Corridor\s*↗/g, "").trim();
      const valLabel = (tds[1]?.textContent || "").trim();
      const pct = parseNumeric(tds[2]?.textContent || "0");
      return { name, valLabel, pct };
    }).filter((x) => x.name && x.pct > 0);

    if (!parsed.length) return;
    const topSum = parsed.reduce((acc, x) => acc + x.pct, 0);
    const slices = [...parsed];
    if (topSum < 98) {
      slices.push({ name: "Other Markets", valLabel: "", pct: Number((100 - topSum).toFixed(1)) });
    }
    const totalPct = slices.reduce((acc, x) => acc + x.pct, 0) || 100;
    const size = 128;
    const stroke = 20;
    const r = (size - stroke) / 2;
    const circ = 2 * Math.PI * r;
    let offset = 0;
    const arcs = slices.map((s, i) => {
      const frac = s.pct / totalPct;
      const dash = frac * circ;
      const color = PALETTE[i % PALETTE.length];
      const svg = `<circle class="px-donut-slice" cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${color}" stroke-width="${stroke}" stroke-dasharray="${dash.toFixed(2)} ${circ.toFixed(2)}" stroke-dashoffset="${(-offset).toFixed(2)}" transform="rotate(-90 ${size / 2} ${size / 2})"><title>${esc(s.name)}: ${s.pct.toFixed(1)}%</title></circle>`;
      offset += dash;
      return { ...s, color, svg };
    });

    mount.innerHTML = `
      <div class="px-donut-wrap">
        <svg class="px-donut-svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" role="img" aria-label="India export destinations share">
          <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="var(--p-bar-bg)" stroke-width="${stroke}" />
          ${arcs.map((a) => a.svg).join("")}
          <text x="50%" y="50%" dominant-baseline="central" text-anchor="middle" fill="var(--p-text)" font-size="16" font-weight="600" font-family="JetBrains Mono, monospace">${Math.round(Math.min(100, topSum))}%</text>
        </svg>
        <div class="px-legend">
          ${arcs.map((a) => `
            <div class="px-leg-row">
              <span class="px-leg-left"><span class="px-leg-dot" style="background:${a.color};"></span>${esc(a.name)}</span>
              <span class="px-leg-val">${a.pct.toFixed(1)}%${a.valLabel ? ` · ${esc(a.valLabel)}` : ""}</span>
            </div>`).join("")}
        </div>
      </div>`;
  }

  function renderGapBars() {
    const mount = document.getElementById("px-bars-gap");
    const tableWrap = document.getElementById("gap-table-wrap");
    if (!mount || !tableWrap) return;
    const trs = Array.from(tableWrap.querySelectorAll("tbody tr"));
    if (!trs.length) {
      mount.innerHTML = `<p class="px-empty-chart">Global import gap comparison will appear once trade flows load.</p>`;
      return;
    }

    const rows = trs.slice(0, 6).map((tr) => {
      const tds = tr.querySelectorAll("td");
      const name = (tds[0]?.textContent || "").replace(/Corridor\s*↗/g, "").trim();
      const totalTxt = (tds[1]?.textContent || "").trim();
      const indiaPct = Math.max(0, Math.min(100, parseNumeric(tds[2]?.textContent || "0")));
      const gapTxt = (tds[3]?.textContent || "").trim();
      const totalMag = parseMoneyMagnitude(totalTxt);
      return { name, totalTxt, indiaPct, gapTxt, totalMag };
    }).filter((x) => x.name && x.totalMag > 0);

    if (!rows.length) return;
    const maxMag = Math.max(...rows.map((r) => r.totalMag), 1);

    mount.innerHTML = `<div class="px-bar-list">
      ${rows.map((r) => {
        const barW = Math.max(8, (r.totalMag / maxMag) * 100);
        const indiaW = (barW * r.indiaPct) / 100;
        const gapW = Math.max(0, barW - indiaW);
        return `
          <div>
            <div class="px-bar-meta">
              <span class="px-bar-name">${esc(r.name)}</span>
              <span class="px-bar-num">${esc(r.indiaPct.toFixed(1))}% India · ${esc(r.gapTxt)} open</span>
            </div>
            <div class="px-bar-track">
              <div class="px-bar-seg" style="width:${indiaW.toFixed(1)}%;background:#0a7b52;" title="India current share"></div>
              <div class="px-bar-seg" style="width:${gapW.toFixed(1)}%;background:#0b5ed7;opacity:0.65;" title="Untapped room"></div>
            </div>
          </div>`;
      }).join("")}
      <div class="px-mini-legend">
        <span class="px-leg-left"><span class="px-leg-dot" style="background:#0a7b52;"></span>India Share</span>
        <span class="px-leg-left"><span class="px-leg-dot" style="background:#0b5ed7;opacity:0.7;"></span>Untapped Global Demand</span>
      </div>
    </div>`;
  }

  function readCalcNum(id, fallback = 0) {
    const el = document.getElementById(id);
    if (!el) return fallback;
    const v = parseFloat(el.value);
    return Number.isFinite(v) ? Math.max(0, v) : fallback;
  }

  function renderPricingCharts() {
    const stackMount = document.getElementById("px-stack-cif");
    const unitMount = document.getElementById("px-bars-unit");
    if (!stackMount || !unitMount) return;

    const exwInr = readCalcNum("calc-exworks", 0);
    const qty = readCalcNum("calc-qty", 1);
    const marginPct = readCalcNum("calc-margin", 0);
    const truckingInr = readCalcNum("calc-inland", 0);
    const chaInr = readCalcNum("calc-cha", 0);
    const freightUsd = readCalcNum("calc-freight", 0);
    const fx = readCalcNum("calc-fx", 85) || 85;
    const insPct = readCalcNum("calc-insurance", 0);

    const exwTotalUsd = (exwInr * qty) / fx;
    const profitUsd = exwTotalUsd * (marginPct / 100);
    const inlandUsd = (truckingInr + chaInr) / fx;
    const fobTotalUsd = exwTotalUsd + profitUsd + inlandUsd;
    const insUsd = (fobTotalUsd + freightUsd) * (insPct / 100);
    const cifTotalUsd = fobTotalUsd + freightUsd + insUsd;

    if (cifTotalUsd <= 0) {
      stackMount.innerHTML = `<p class="px-empty-chart">Enter shipment costs above to view cost breakdown.</p>`;
      unitMount.innerHTML = `<p class="px-empty-chart">Enter unit cost and quantity above.</p>`;
      return;
    }

    const segments = [
      { label: "Ex-Works", val: exwTotalUsd, color: "#0c1829" },
      { label: "Margin", val: profitUsd, color: "#0a7b52" },
      { label: "Trucking & CHA", val: inlandUsd, color: "#6366f1" },
      { label: "Freight", val: freightUsd, color: "#0b5ed7" },
      { label: "Insurance", val: insUsd, color: "#d97706" }
    ].filter((s) => s.val > 0);

    const fmtUsd = (n) => `$${Math.round(n).toLocaleString("en-US")}`;
    const fmtUnit = (n) => `$${n.toFixed(2)}`;

    stackMount.innerHTML = `
      <div class="px-stack-bar" role="img" aria-label="CIF cost stacked bar">
        ${segments.map((s) => `<div class="px-stack-seg" style="width:${((s.val / cifTotalUsd) * 100).toFixed(2)}%;background:${s.color};" title="${esc(s.label)}: ${fmtUsd(s.val)}"></div>`).join("")}
      </div>
      <div class="px-legend">
        ${segments.map((s) => `
          <div class="px-leg-row">
            <span class="px-leg-left"><span class="px-leg-dot" style="background:${s.color};"></span>${esc(s.label)}</span>
            <span class="px-leg-val">${fmtUsd(s.val)} (${((s.val / cifTotalUsd) * 100).toFixed(1)}%)</span>
          </div>`).join("")}
      </div>`;

    const exwUnit = exwTotalUsd / Math.max(qty, 1);
    const fobUnit = fobTotalUsd / Math.max(qty, 1);
    const cifUnit = cifTotalUsd / Math.max(qty, 1);
    const maxU = Math.max(cifUnit, 0.01);

    unitMount.innerHTML = `<div class="px-bar-list">
      <div>
        <div class="px-bar-meta"><span class="px-bar-name">Ex-Works Factory</span><span class="px-bar-num">${fmtUnit(exwUnit)} / unit</span></div>
        <div class="px-bar-track"><div class="px-bar-seg" style="width:${((exwUnit / maxU) * 100).toFixed(1)}%;background:#64748b;"></div></div>
      </div>
      <div>
        <div class="px-bar-meta"><span class="px-bar-name">FOB Indian Port</span><span class="px-bar-num">${fmtUnit(fobUnit)} / unit</span></div>
        <div class="px-bar-track"><div class="px-bar-seg" style="width:${((fobUnit / maxU) * 100).toFixed(1)}%;background:#0a7b52;"></div></div>
      </div>
      <div>
        <div class="px-bar-meta"><span class="px-bar-name">CIF Buyer Port</span><span class="px-bar-num">${fmtUnit(cifUnit)} / unit</span></div>
        <div class="px-bar-track"><div class="px-bar-seg" style="width:100%;background:#0b5ed7;"></div></div>
      </div>
      <div class="px-mini-legend">
        <span>Total FOB: <strong>${fmtUsd(fobTotalUsd)}</strong></span>
        <span>Total CIF: <strong>${fmtUsd(cifTotalUsd)}</strong></span>
      </div>
    </div>`;
  }

  let lastSafetyKey = "";

  function renderSafetyGauge() {
    const ringEl = document.getElementById("px-safety-ring");
    const txtEl = document.getElementById("px-safety-text");
    const buyersPanel = document.getElementById("mod-buyers");
    if (!ringEl || !txtEl || !buyersPanel) return;

    const checks = Array.from(buyersPanel.querySelectorAll('input[type="checkbox"]'));
    if (!checks.length) return;
    const done = checks.filter((c) => c.checked).length;
    const key = `${done}/${checks.length}`;
    if (key === lastSafetyKey) return;
    lastSafetyKey = key;

    const pct = Math.round((done / checks.length) * 100);
    ringEl.innerHTML = ringSvg(pct, 56, 6, pct === 100 ? "#0a7b52" : "#0b5ed7");
    txtEl.textContent = `${done} of ${checks.length} safety checks complete (${pct}%)${pct === 100 ? " — Ready to issue Proforma Invoice" : ""}`;
  }

  function init() {
    injectStyles();
    ensureMounts();
    renderExportsDonut();
    renderGapBars();
    renderPricingCharts();
    renderSafetyGauge();

    // Observe Step 1 live UN Comtrade table updates
    ["exports-table-wrap", "gap-table-wrap"].forEach((id) => {
      const el = document.getElementById(id);
      if (!el) return;
      const obs = new MutationObserver(() => {
        if (id === "exports-table-wrap") renderExportsDonut();
        else renderGapBars();
      });
      obs.observe(el, { childList: true, subtree: true });
    });

    // Observe Step 3 quote calculator inputs
    const pricingPanel = document.getElementById("mod-pricing");
    if (pricingPanel) {
      pricingPanel.addEventListener("input", renderPricingCharts);
      pricingPanel.addEventListener("change", renderPricingCharts);
    }

    // Observe Step 2 buyer safety checklist (ignore self-mutations inside gauge card)
    const buyersPanel = document.getElementById("mod-buyers");
    if (buyersPanel) {
      buyersPanel.addEventListener("change", (e) => {
        if (e.target && e.target.matches('input[type="checkbox"]')) {
          renderSafetyGauge();
        }
      });
      const gaugeCard = document.getElementById("px-safety-gauge-card");
      let rafPending = false;
      const bObs = new MutationObserver((mutations) => {
        const external = mutations.some((m) => !gaugeCard || !gaugeCard.contains(m.target));
        if (!external || rafPending) return;
        rafPending = true;
        requestAnimationFrame(() => {
          rafPending = false;
          renderSafetyGauge();
        });
      });
      bObs.observe(buyersPanel, { childList: true, subtree: true });
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
