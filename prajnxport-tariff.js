/**
 * PRAJNXPORT — Live Tariff, FTA Duty Edge & RoDTEP Comparison (Step 3 / Corridor Edge)
 *
 * Queries /api/tariff (UK Trade Tariff API gov.uk live + India RoDTEP/DBK & FTA corridor benchmarks)
 * whenever the selected HS code or Destination Corridor changes.
 */

(function () {
  "use strict";

  const cache = new Map();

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
    if (document.getElementById("px-trf-style")) return;
    const style = document.createElement("style");
    style.id = "px-trf-style";
    style.textContent = `
      .px-trf-card {
        background: var(--p-surface, #ffffff);
        border: 1px solid var(--p-border, #d7e0ec);
        border-radius: 12px;
        padding: 1.35rem;
        margin: 1.25rem 0;
        box-shadow: var(--p-shadow, 0 2px 12px rgba(0,0,0,0.04));
      }
      .px-trf-head {
        display: flex;
        flex-wrap: wrap;
        justify-content: space-between;
        align-items: flex-end;
        gap: 0.75rem;
        margin-bottom: 1rem;
      }
      .px-trf-kpis {
        display: grid;
        grid-template-columns: repeat(4, minmax(0, 1fr));
        gap: 0.7rem;
        margin-bottom: 1rem;
      }
      .px-trf-kpi {
        background: var(--p-surface-subtle, #f8fafd);
        border: 1px solid var(--p-border, #d7e0ec);
        border-radius: 8px;
        padding: 0.7rem 0.85rem;
      }
      .px-trf-kpi strong {
        display: block;
        font-size: 1rem;
        color: var(--p-text, #0c1829);
        line-height: 1.3;
      }
      .px-trf-kpi span {
        display: block;
        font-size: 0.74rem;
        color: var(--p-text-muted, #52657f);
        margin-top: 0.15rem;
      }
      .px-trf-controls {
        display: flex;
        flex-wrap: wrap;
        gap: 0.4rem;
        margin-bottom: 0.85rem;
      }
      .px-trf-ctrl-pill {
        font-size: 0.74rem;
        padding: 0.22rem 0.6rem;
        border-radius: 999px;
        background: #fffbeb;
        color: #92400e;
        border: 1px solid #fde68a;
      }
      .px-trf-table-wrap {
        overflow-x: auto;
        border: 1px solid var(--p-border, #d7e0ec);
        border-radius: 9px;
      }
      .px-trf-table {
        width: 100%;
        border-collapse: collapse;
        font-size: 0.84rem;
        text-align: left;
      }
      .px-trf-table th {
        background: var(--p-surface-subtle, #f8fafd);
        padding: 0.6rem 0.75rem;
        font-size: 0.72rem;
        text-transform: uppercase;
        letter-spacing: 0.05em;
        color: var(--p-text-muted, #52657f);
        border-bottom: 1px solid var(--p-border, #d7e0ec);
      }
      .px-trf-table td {
        padding: 0.65rem 0.75rem;
        border-bottom: 1px solid var(--p-border, #d7e0ec);
        color: var(--p-text, #0c1829);
      }
      .px-trf-table tr:last-child td {
        border-bottom: none;
      }
      .px-trf-table tr.is-active-dest td {
        background: rgba(11, 94, 215, 0.06);
      }
      .px-trf-badge {
        font-family: "JetBrains Mono", monospace;
        font-size: 0.68rem;
        padding: 0.16rem 0.45rem;
        border-radius: 4px;
        background: #e7f6ef;
        color: #0a7b52;
        border: 1px solid #b6e3ce;
        white-space: nowrap;
      }
      .px-trf-foot {
        display: flex;
        flex-wrap: wrap;
        justify-content: space-between;
        align-items: center;
        gap: 0.6rem;
        margin-top: 0.8rem;
        font-size: 0.76rem;
        color: var(--p-text-muted, #52657f);
      }
      @media (max-width: 820px) {
        .px-trf-kpis {
          grid-template-columns: repeat(2, minmax(0, 1fr));
        }
      }
      @media (max-width: 480px) {
        .px-trf-kpis {
          grid-template-columns: 1fr;
        }
      }
    `;
    document.head.appendChild(style);
  }

  function getActiveHs4() {
    const badge = document.getElementById("active-hs-badge")?.textContent || "";
    const m = badge.match(/\bHS\s+(\d{4})/i);
    return m ? m[1] : "1006";
  }

  function getDestIso() {
    return (document.getElementById("dest-country")?.value || "AE").toUpperCase();
  }

  function mount() {
    if (document.getElementById("px-tariff-panel")) return;
    const pricingPanel = document.getElementById("mod-pricing");
    if (!pricingPanel) return;

    const anchor =
      document.getElementById("px-container-planner") ||
      document.getElementById("niche-workbench-mount") ||
      pricingPanel.querySelector(".step-footer-nav");
    if (!anchor) return;

    const card = document.createElement("section");
    card.id = "px-tariff-panel";
    card.className = "px-trf-card";
    card.setAttribute("aria-label", "Destination Import Duty, FTA Edge and India RoDTEP");
    card.innerHTML = `
      <div class="px-trf-head">
        <div>
          <span class="card-kicker" style="color:var(--p-accent-text);">TARIFF &amp; INCENTIVE ENGINE</span>
          <h3 class="card-title" style="margin:0.15rem 0 0.25rem;">Destination Duty, FTA Edge &amp; RoDTEP Calculator</h3>
          <p class="card-note" style="margin:0;">Live UK Govt Trade Tariff lookup + India FTA preferential duty comparison (UAE CEPA, Australia ECTA, UK DCTS, US Sec-301 China gap) and export rebates.</p>
        </div>
        <span class="source-tag" id="px-trf-hs-tag">HS 1006</span>
      </div>
      <div id="px-trf-body">
        <p class="card-note" style="margin:0;">Fetching live tariff schedule…</p>
      </div>
    `;
    pricingPanel.insertBefore(card, anchor);
  }

  function renderTariffData(data, dest) {
    const body = document.getElementById("px-trf-body");
    const tag = document.getElementById("px-trf-hs-tag");
    if (!body) return;
    if (tag) tag.textContent = `HS ${data.hs} · ${data.sector}`;

    const uk = data.ukLive || {};
    const lpi = data.worldBankLpi;
    const controlsHtml = Array.isArray(uk.controls) && uk.controls.length
      ? `<div class="px-trf-controls">${uk.controls
          .map((c) => `<span class="px-trf-ctrl-pill">⚠ ${esc(c)}</span>`)
          .join("")}</div>`
      : "";

    const rowsHtml = (data.corridors || [])
      .map((c) => {
        const isCurrent = c.iso === dest;
        return `<tr class="${isCurrent ? "is-active-dest" : ""}">
          <td><strong>${esc(c.market)}</strong>${isCurrent ? ' <span class="px-trf-badge">Selected</span>' : ""}</td>
          <td><strong>${esc(c.duty)}</strong></td>
          <td>${esc(c.mfnBaseline)}</td>
          <td><span class="px-trf-badge">${esc(c.tag)}</span></td>
        </tr>`;
      })
      .join("");

    body.innerHTML = `
      <div class="px-trf-kpis">
        <div class="px-trf-kpi">
          <strong style="color:var(--p-emerald,#0a7b52);">${esc(data.rodtepRate)}</strong>
          <span>India Export Rebate (RoDTEP/RoSCTL)</span>
        </div>
        <div class="px-trf-kpi">
          <strong>${esc(uk.mfnDuty || "—")} → ${esc(uk.indiaPreferentialDuty || "—")}</strong>
          <span>UK MFN → India DCTS (HS ${esc(uk.commodityCode || data.hs)})</span>
        </div>
        <div class="px-trf-kpi">
          <strong>${lpi && lpi.score ? `${lpi.score.toFixed(2)} / 5.0` : esc(data.dbkRate)}</strong>
          <span>${lpi && lpi.score ? `World Bank LPI (${esc(lpi.country)}, ${esc(lpi.year)})` : "All-Industry Duty Drawback"}</span>
        </div>
        <div class="px-trf-kpi">
          <strong>${esc(data.dbkRate)}</strong>
          <span>All-Industry Duty Drawback</span>
        </div>
      </div>
      ${controlsHtml}
      <div class="px-trf-table-wrap">
        <table class="px-trf-table">
          <thead>
            <tr>
              <th>Corridor / FTA</th>
              <th>India Import Duty</th>
              <th>MFN / Competitive Benchmark</th>
              <th>Regime</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
      <div class="px-trf-foot">
        <span>${esc(data.note)}</span>
        <span style="display:flex;gap:0.5rem;align-items:center;flex-wrap:wrap;">
          ${Number(data.rodtepPctNum) > 0 ? `<button type="button" class="btn-quote-secondary" id="px-trf-apply-rodtep" style="padding:0.28rem 0.65rem;font-size:0.76rem;">Factor +${Number(data.rodtepPctNum).toFixed(1)}% RoDTEP Edge</button>` : ""}
          ${uk.url ? `<a href="${esc(uk.url)}" target="_blank" rel="noopener noreferrer" style="color:var(--p-accent-text,#0b5ed7);font-weight:500;">Official UK Schedule ↗</a>` : ""}
        </span>
      </div>
    `;

    const applyBtn = document.getElementById("px-trf-apply-rodtep");
    applyBtn?.addEventListener("click", () => {
      const marginInput = document.getElementById("calc-margin");
      if (!marginInput) return;
      const cur = Number(marginInput.value) || 0;
      const next = Math.max(2, Number((cur - Number(data.rodtepPctNum || 0)).toFixed(1)));
      marginInput.value = String(next);
      marginInput.dispatchEvent(new Event("input", { bubbles: true }));
      applyBtn.textContent = `Margin adjusted to ${next}% ✓`;
    });
  }

  let activeReq = 0;
  async function loadTariff() {
    const hs4 = getActiveHs4();
    const dest = getDestIso();
    const key = `${hs4}:${dest}`;
    if (cache.has(key)) {
      renderTariffData(cache.get(key), dest);
      return;
    }

    const body = document.getElementById("px-trf-body");
    if (body) {
      body.innerHTML = `<p class="card-note" style="margin:0;">Checking live UK Trade Tariff &amp; FTA schedules for HS ${esc(hs4)}…</p>`;
    }

    const reqId = ++activeReq;
    try {
      const res = await fetch(`/api/tariff?hs=${encodeURIComponent(hs4)}&dest=${encodeURIComponent(dest)}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      if (reqId !== activeReq) return;
      cache.set(key, data);
      renderTariffData(data, dest);
    } catch (err) {
      if (reqId !== activeReq || !body) return;
      body.innerHTML = `<p class="card-note" style="margin:0;color:#b91c1c;">Unable to load live tariff schedule: ${esc(err.message)}</p>`;
    }
  }

  function init() {
    injectStyles();
    mount();
    if (!document.getElementById("px-tariff-panel")) return;
    loadTariff();

    document.getElementById("dest-country")?.addEventListener("change", loadTariff);

    const hsBadge = document.getElementById("active-hs-badge");
    if (hsBadge && typeof MutationObserver !== "undefined") {
      let lastHs = getActiveHs4();
      const obs = new MutationObserver(() => {
        const nextHs = getActiveHs4();
        if (nextHs !== lastHs) {
          lastHs = nextHs;
          loadTariff();
        }
      });
      obs.observe(hsBadge, { childList: true, characterData: true, subtree: true });
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
