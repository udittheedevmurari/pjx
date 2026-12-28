/**
 * PRAJNXPORT — Container Load & Packing Planner (Step 3 Practical Workbench)
 *
 * Solves weight-out vs cube-out quoting mistakes for Indian exporters:
 * calculates exact cartons/bags per 20ft / 40ft / 40ft HC container,
 * CBM volume utilization, payload limit checks, and 1-click packing specs.
 */

(function () {
  "use strict";

  const CONTAINERS = {
    "20fcl": { name: "20ft Standard FCL", cbm: 33.2, maxMt: 28.0, effFactor: 0.86 },
    "40fcl": { name: "40ft Standard FCL", cbm: 67.7, maxMt: 26.7, effFactor: 0.86 },
    "40hc":  { name: "40ft High Cube (HC)", cbm: 76.4, maxMt: 26.5, effFactor: 0.87 },
    "lcl":   { name: "LCL Shared Container", cbm: 15.0, maxMt: 12.0, effFactor: 0.95 }
  };

  function esc(str) {
    return String(str ?? "").replace(/[&<>"']/g, (c) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    }[c]));
  }

  function injectStyles() {
    if (document.getElementById("px-cnt-style")) return;
    const style = document.createElement("style");
    style.id = "px-cnt-style";
    style.textContent = `
      .px-cnt-card {
        background: var(--p-surface, #ffffff);
        border: 1px solid var(--p-border, #d7e0ec);
        border-radius: 12px;
        padding: 1.35rem;
        margin: 1.25rem 0;
        box-shadow: var(--p-shadow, 0 2px 12px rgba(0,0,0,0.04));
      }
      .px-cnt-head {
        display: flex;
        flex-wrap: wrap;
        justify-content: space-between;
        align-items: flex-end;
        gap: 0.75rem;
        margin-bottom: 1rem;
      }
      .px-cnt-grid {
        display: grid;
        grid-template-columns: minmax(0, 1.05fr) minmax(0, 0.95fr);
        gap: 1.25rem;
        align-items: start;
      }
      .px-cnt-fields {
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: 0.7rem;
      }
      .px-cnt-span2 {
        grid-column: span 2;
      }
      .px-cnt-span3 {
        grid-column: 1 / -1;
      }
      .px-cnt-field label {
        display: block;
        font-size: 0.76rem;
        font-weight: 500;
        color: var(--p-text-secondary, #3f5068);
        margin-bottom: 0.25rem;
      }
      .px-cnt-field input,
      .px-cnt-field select {
        width: 100%;
        padding: 0.55rem 0.7rem;
        border: 1px solid var(--p-border-strong, #b9c9de);
        border-radius: 7px;
        background: var(--p-surface, #fff);
        color: var(--p-text, #0c1829);
        font-size: 0.9rem;
        font-family: inherit;
      }
      .px-cnt-status {
        display: inline-flex;
        align-items: center;
        padding: 0.28rem 0.65rem;
        border-radius: 999px;
        font-family: "JetBrains Mono", monospace;
        font-size: 0.72rem;
        font-weight: 600;
        letter-spacing: 0.04em;
      }
      .px-cnt-status--ok {
        background: #e7f6ef;
        color: #0a7b52;
        border: 1px solid #b6e3ce;
      }
      .px-cnt-status--warn {
        background: #fff6e5;
        color: #945d00;
        border: 1px solid #f3d293;
      }
      .px-cnt-status--over {
        background: #fef2f2;
        color: #b91c1c;
        border: 1px solid #fecaca;
      }
      .px-cnt-kpis {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 0.7rem;
        margin-bottom: 1rem;
      }
      .px-cnt-kpi {
        background: var(--p-surface-subtle, #f8fafd);
        border: 1px solid var(--p-border, #d7e0ec);
        border-radius: 8px;
        padding: 0.7rem 0.85rem;
      }
      .px-cnt-kpi strong {
        display: block;
        font-size: 1.2rem;
        color: var(--p-text, #0c1829);
        font-variant-numeric: tabular-nums;
      }
      .px-cnt-kpi span {
        font-size: 0.75rem;
        color: var(--p-text-muted, #52657f);
      }
      .px-cnt-bar-row {
        margin-bottom: 0.75rem;
      }
      .px-cnt-bar-meta {
        display: flex;
        justify-content: space-between;
        font-size: 0.8rem;
        margin-bottom: 0.25rem;
        color: var(--p-text, #0c1829);
      }
      .px-cnt-bar-track {
        height: 12px;
        background: var(--p-bar-bg, #e2e8f0);
        border-radius: 999px;
        overflow: hidden;
      }
      .px-cnt-bar-fill {
        height: 100%;
        border-radius: 999px;
        transition: width 0.25s ease;
      }
      .px-cnt-actions {
        display: flex;
        flex-wrap: wrap;
        gap: 0.55rem;
        margin-top: 0.9rem;
      }
      @media (max-width: 860px) {
        .px-cnt-grid {
          grid-template-columns: 1fr;
        }
        .px-cnt-fields {
          grid-template-columns: repeat(2, minmax(0, 1fr));
        }
        .px-cnt-span3 {
          grid-column: 1 / -1;
        }
        .px-cnt-field input,
        .px-cnt-field select {
          font-size: 16px;
        }
      }
      @media (max-width: 480px) {
        .px-cnt-fields,
        .px-cnt-kpis {
          grid-template-columns: 1fr;
        }
        .px-cnt-span2 {
          grid-column: span 1;
        }
        .px-cnt-actions button {
          width: 100%;
          min-height: 44px;
        }
      }
    `;
    document.head.appendChild(style);
  }

  function mount() {
    if (document.getElementById("px-container-planner")) return;
    const pricingPanel = document.getElementById("mod-pricing");
    if (!pricingPanel) return;

    const anchor = document.getElementById("niche-workbench-mount") || pricingPanel.querySelector(".step-footer-nav");
    if (!anchor) return;

    const card = document.createElement("section");
    card.id = "px-container-planner";
    card.className = "px-cnt-card";
    card.setAttribute("aria-label", "Container Load & Packing List Planner");
    card.innerHTML = `
      <div class="px-cnt-head">
        <div>
          <span class="card-kicker" style="color:var(--p-accent-text);">PRACTICAL PACKING &amp; LOAD PLANNER</span>
          <h3 class="card-title" style="margin:0.15rem 0 0.25rem;">Container Load &amp; CBM Calculator</h3>
          <p class="card-note" style="margin:0;">Check whether your shipment is <strong>Weight-Out</strong> (e.g. rice, tiles) or <strong>Cube-Out</strong> (e.g. apparel, boxes) before quoting buyers.</p>
        </div>
        <span class="px-cnt-status px-cnt-status--ok" id="px-cnt-badge">OPTIMAL FIT</span>
      </div>

      <div class="px-cnt-grid">
        <div class="px-cnt-fields">
          <div class="px-cnt-field px-cnt-span3">
            <label for="cnt-type">Container Type</label>
            <select id="cnt-type">
              <option value="20fcl">20ft Standard FCL (33.2 CBM · 28.0 MT max)</option>
              <option value="40fcl">40ft Standard FCL (67.7 CBM · 26.7 MT max)</option>
              <option value="40hc">40ft High Cube HC (76.4 CBM · 26.5 MT max)</option>
              <option value="lcl">LCL Shared Load (target 15 CBM)</option>
            </select>
          </div>
          <div class="px-cnt-field">
            <label for="cnt-l">Length (cm)</label>
            <input id="cnt-l" type="number" min="1" step="1" value="60" />
          </div>
          <div class="px-cnt-field">
            <label for="cnt-w">Width (cm)</label>
            <input id="cnt-w" type="number" min="1" step="1" value="40" />
          </div>
          <div class="px-cnt-field">
            <label for="cnt-h">Height (cm)</label>
            <input id="cnt-h" type="number" min="1" step="1" value="30" />
          </div>
          <div class="px-cnt-field">
            <label for="cnt-kg">Gross Wt / Carton (kg)</label>
            <input id="cnt-kg" type="number" min="0.1" step="0.1" value="25" />
          </div>
          <div class="px-cnt-field">
            <label for="cnt-qty">Total Cartons / Bags</label>
            <input id="cnt-qty" type="number" min="1" step="1" value="420" />
          </div>
          <div class="px-cnt-field">
            <label for="cnt-freight">Freight Total (USD)</label>
            <input id="cnt-freight" type="number" min="0" step="50" value="1650" />
          </div>
        </div>

        <div>
          <div class="px-cnt-kpis" id="px-cnt-kpis"></div>
          <div id="px-cnt-bars"></div>
          <div class="px-cnt-actions">
            <button type="button" class="btn-quote-primary" id="cnt-copy-btn">Copy Packing Spec (WhatsApp / Email)</button>
            <button type="button" class="btn-quote-secondary" id="cnt-sync-btn">Sync Freight from Calc</button>
          </div>
        </div>
      </div>
    `;

    pricingPanel.insertBefore(card, anchor);
  }

  function num(id, fallback = 0) {
    const v = parseFloat(document.getElementById(id)?.value);
    return Number.isFinite(v) ? Math.max(0, v) : fallback;
  }

  function getActiveHsLabel() {
    return (document.getElementById("active-hs-badge")?.textContent || "HS Code").trim();
  }

  function render() {
    const typeKey = document.getElementById("cnt-type")?.value || "20fcl";
    const c = CONTAINERS[typeKey] || CONTAINERS["20fcl"];
    const l = num("cnt-l", 60);
    const w = num("cnt-w", 40);
    const h = num("cnt-h", 30);
    const kg = Math.max(0.01, num("cnt-kg", 25));
    const qty = Math.max(1, Math.round(num("cnt-qty", 420)));
    const freightUsd = num("cnt-freight", 1650);

    const cbmPerCarton = (l * w * h) / 1_000_000;
    const totalCbm = cbmPerCarton * qty;
    const totalMt = (kg * qty) / 1000;
    const usableCbm = c.cbm * c.effFactor;

    const maxByVol = cbmPerCarton > 0 ? Math.floor(usableCbm / cbmPerCarton) : 0;
    const maxByWt = Math.floor((c.maxMt * 1000) / kg);
    const maxFit = Math.max(0, Math.min(maxByVol, maxByWt));

    const volPct = usableCbm > 0 ? (totalCbm / usableCbm) * 100 : 0;
    const wtPct = c.maxMt > 0 ? (totalMt / c.maxMt) * 100 : 0;
    const freightPerCarton = qty > 0 ? freightUsd / qty : 0;

    const badge = document.getElementById("px-cnt-badge");
    if (badge) {
      if (volPct > 100 || wtPct > 100) {
        badge.className = "px-cnt-status px-cnt-status--over";
        badge.textContent = wtPct > 100 ? "OVERWEIGHT — REDUCE QTY" : "OVER VOLUME — NEEDS 40ft / 2× FCL";
      } else if (wtPct > volPct + 12) {
        badge.className = "px-cnt-status px-cnt-status--warn";
        badge.textContent = "WEIGHT-OUT CARGO";
      } else if (volPct > wtPct + 12) {
        badge.className = "px-cnt-status px-cnt-status--warn";
        badge.textContent = "CUBE-OUT CARGO";
      } else {
        badge.className = "px-cnt-status px-cnt-status--ok";
        badge.textContent = "OPTIMAL BALANCE";
      }
    }

    const kpis = document.getElementById("px-cnt-kpis");
    if (kpis) {
      kpis.innerHTML = `
        <div class="px-cnt-kpi"><strong>${maxFit.toLocaleString("en-US")}</strong><span>Max Cartons Fit (${maxByVol < maxByWt ? "vol limit" : "wt limit"})</span></div>
        <div class="px-cnt-kpi"><strong>$${freightPerCarton.toFixed(2)}</strong><span>Freight Cost / Carton</span></div>
        <div class="px-cnt-kpi"><strong>${totalCbm.toFixed(2)} CBM</strong><span>Total Volume (usable ${usableCbm.toFixed(1)})</span></div>
        <div class="px-cnt-kpi"><strong>${totalMt.toFixed(2)} MT</strong><span>Total Gross Wt (max ${c.maxMt.toFixed(1)})</span></div>
      `;
    }

    const bars = document.getElementById("px-cnt-bars");
    if (bars) {
      const volColor = volPct > 100 ? "#dc2626" : volPct > 88 ? "#0a7b52" : "#0b5ed7";
      const wtColor = wtPct > 100 ? "#dc2626" : wtPct > 88 ? "#0a7b52" : "#6366f1";
      bars.innerHTML = `
        <div class="px-cnt-bar-row">
          <div class="px-cnt-bar-meta"><span>Volume Utilization (CBM)</span><strong>${volPct.toFixed(1)}%</strong></div>
          <div class="px-cnt-bar-track"><div class="px-cnt-bar-fill" style="width:${Math.min(100, volPct).toFixed(1)}%;background:${volColor};"></div></div>
        </div>
        <div class="px-cnt-bar-row">
          <div class="px-cnt-bar-meta"><span>Payload Weight Utilization (MT)</span><strong>${wtPct.toFixed(1)}%</strong></div>
          <div class="px-cnt-bar-track"><div class="px-cnt-bar-fill" style="width:${Math.min(100, wtPct).toFixed(1)}%;background:${wtColor};"></div></div>
        </div>
      `;
    }
  }

  function init() {
    injectStyles();
    mount();
    if (!document.getElementById("px-container-planner")) return;
    render();

    document.getElementById("px-container-planner").addEventListener("input", render);
    document.getElementById("px-container-planner").addEventListener("change", render);

    document.getElementById("cnt-sync-btn")?.addEventListener("click", () => {
      const f = document.getElementById("calc-freight")?.value;
      if (f) document.getElementById("cnt-freight").value = f;
      render();
    });

    document.getElementById("cnt-copy-btn")?.addEventListener("click", async () => {
      const typeKey = document.getElementById("cnt-type")?.value || "20fcl";
      const c = CONTAINERS[typeKey] || CONTAINERS["20fcl"];
      const l = num("cnt-l", 60), w = num("cnt-w", 40), h = num("cnt-h", 30);
      const kg = num("cnt-kg", 25), qty = Math.round(num("cnt-qty", 420));
      const cbm = ((l * w * h) / 1_000_000) * qty;
      const mt = (kg * qty) / 1000;
      const freight = num("cnt-freight", 1650);
      const msg = [
        `Packing & Container Load Spec (${getActiveHsLabel()})`,
        `• Container: ${c.name}`,
        `• Carton/Bag: ${l}×${w}×${h} cm · ${kg} kg gross`,
        `• Quantity: ${qty} cartons/bags`,
        `• Total Volume: ${cbm.toFixed(2)} CBM`,
        `• Total Gross Weight: ${mt.toFixed(2)} MT`,
        `• Est. Freight / Carton: $${(freight / Math.max(qty, 1)).toFixed(2)}`,
        `— Generated on PrajnXport (https://prajnx.com/prajnxport)`
      ].join("\n");
      try {
        await navigator.clipboard.writeText(msg);
        alert("Packing spec copied for WhatsApp / Email!");
      } catch {
        prompt("Copy packing spec:", msg);
      }
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
