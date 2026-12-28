/**
 * PRAJNXPORT — Enterprise Trade Command Center (US-SaaS Visual Polish)
 *
 * Powered by open-source vasturiano/globe.gl (WebGL Three.js 3D Earth),
 * apache/echarts (Interactive Trade Flow Sankey), Magic UI border-beam polish,
 * and Open-Meteo live maritime telemetry (/api/port-status):
 *
 * 1. Step 1 — 3D Spinning WebGL Globe + 2D Map toggle, pulsing port rings,
 *    animated shipping arcs, camera fly-to, live Open-Meteo swell/weather,
 *    rolling KPIs, ETD -> ETA schedule simulator, & Sea vs Air GLEC CO2e.
 * 2. Step 1 — Interactive Apache ECharts Sankey Diagram:
 *    India Port -> Active HS Product -> Top Live UN Comtrade Buyer Countries.
 * 3. Step 3 — Interactive Incoterms 2020 Cost & Risk Transfer Explorer.
 */

(function () {
  "use strict";

  const MAP_W = 900;
  const MAP_H = 380;

  const LAND_POLYGONS = [
    [[-168, 65], [-140, 70], [-95, 72], [-75, 62], [-54, 48], [-74, 40], [-81, 25], [-96, 18], [-84, 9], [-78, 8], [-105, 20], [-124, 40], [-135, 58], [-164, 55]],
    [[-78, 9], [-62, 11], [-35, -6], [-40, -22], [-58, -38], [-68, -54], [-74, -46], [-71, -18], [-81, -5]],
    [[-9, 37], [-9, 43], [-4, 48], [2, 51], [8, 55], [5, 61], [20, 70], [42, 68], [50, 50], [38, 45], [28, 41], [16, 38], [6, 43], [-5, 36]],
    [[-6, 50], [2, 51], [1, 58], [-6, 58]],
    [[-17, 15], [-6, 36], [10, 37], [32, 31], [43, 12], [51, 12], [40, -5], [35, -26], [18, -35], [12, -16], [9, 4], [-8, 5]],
    [[35, 42], [60, 55], [105, 72], [170, 66], [142, 52], [128, 40], [122, 31], [109, 20], [103, 2], [96, 16], [89, 22], [80, 10], [77, 8], [72, 20], [67, 25], [56, 26], [48, 30], [35, 31]],
    [[130, 31], [140, 36], [145, 44], [139, 42], [135, 35]],
    [[114, -22], [130, -12], [143, -11], [153, -28], [148, -38], [130, -32], [115, -34]]
  ];

  const DEST_HUBS = [
    { iso: "AE", label: "Dubai (AEJEA)", lat: 25.01, lon: 55.06 },
    { iso: "SA", label: "Jeddah (SAJED)", lat: 21.48, lon: 39.15 },
    { iso: "EU", label: "Rotterdam (NLRTM)", lat: 51.95, lon: 4.14 },
    { iso: "UK", label: "Felixstowe (GBFXT)", lat: 51.95, lon: 1.31 },
    { iso: "CH", label: "Zurich (CHZRH)", lat: 47.45, lon: 8.56 },
    { iso: "US", label: "Newark (USNYC)", lat: 40.68, lon: -74.14 },
    { iso: "CA", label: "Montreal (CAMTR)", lat: 45.51, lon: -73.54 },
    { iso: "SG", label: "Singapore (SGSIN)", lat: 1.26, lon: 103.84 },
    { iso: "JP", label: "Tokyo (JPTYO)", lat: 35.44, lon: 139.65 },
    { iso: "AU", label: "Sydney (AUSYD)", lat: -33.97, lon: 151.22 },
    { iso: "NG", label: "Lagos (NGLOS)", lat: 6.44, lon: 3.36 }
  ];

  const ORIGIN_COORDS = {
    INNSA: { label: "Nhava Sheva", lat: 18.95, lon: 72.95 },
    INMUN: { label: "Mundra", lat: 22.74, lon: 69.72 },
    INMAA: { label: "Chennai", lat: 13.08, lon: 80.29 },
    INCCU: { label: "Kolkata", lat: 22.55, lon: 88.31 },
    INKOC: { label: "Cochin", lat: 9.96, lon: 76.26 },
    INDEL: { label: "Delhi IGI", lat: 28.56, lon: 77.10 }
  };

  const COMTRADE_LABELS = {
    "784": "UAE", "842": "United States", "682": "Saudi Arabia", "368": "Iraq",
    "364": "Iran", "826": "United Kingdom", "276": "Germany", "528": "Netherlands",
    "250": "France", "380": "Italy", "724": "Spain", "56": "Belgium",
    "36": "Australia", "124": "Canada", "702": "Singapore", "756": "Switzerland",
    "392": "Japan", "566": "Nigeria", "156": "China", "458": "Malaysia",
    "704": "Vietnam", "360": "Indonesia", "410": "South Korea", "76": "Brazil",
    "50": "Bangladesh", "524": "Nepal", "144": "Sri Lanka", "887": "Yemen",
    "512": "Oman", "634": "Qatar", "414": "Kuwait", "404": "Kenya", "710": "South Africa"
  };

  const COMTRADE_TO_CORRIDOR = {
    "784": "AE", "842": "US", "826": "UK", "276": "EU", "528": "EU", "250": "EU",
    "380": "EU", "724": "EU", "56": "EU", "36": "AU", "682": "SA", "124": "CA",
    "702": "SG", "756": "CH", "392": "JP", "566": "NG"
  };

  const INCOTERMS = {
    EXW: {
      name: "EXW — Ex Works (Factory Gate)",
      riskStage: 0,
      sellerPayStages: 1,
      note: "Buyer bears almost all cost & risk from your factory door. Rare for Indian first-time exports because buyer must handle Indian export customs.",
      quoteText: "EXW Factory India · 50% Advance TT, 50% Before Dispatch"
    },
    FCA: {
      name: "FCA — Free Carrier (ICD / Freight Forwarder)",
      riskStage: 3,
      sellerPayStages: 4,
      note: "Ideal for LCL & Air Freight: Indian exporter clears customs & hands cargo to buyer's forwarder at ICD/CFS.",
      quoteText: "FCA Indian Port/CFS · 30% Advance, 70% Against FCR/AWB"
    },
    FOB: {
      name: "FOB — Free On Board (Loaded on Vessel)",
      riskStage: 4,
      sellerPayStages: 5,
      note: "Most popular Indian export term: you cover factory, trucking, export CHA & loading on ship. Buyer pays ocean freight & risk transfers once on board.",
      quoteText: "FOB Indian Port · 30% Advance, 70% Against Bill of Lading"
    },
    CFR: {
      name: "CFR — Cost & Freight (To Buyer Port)",
      riskStage: 4,
      sellerPayStages: 6,
      note: "You book and pay ocean freight to buyer port, though transit risk transfers at Indian loading port.",
      quoteText: "CFR Buyer Port · 30% Advance, 70% Irrevocable L/C at Sight"
    },
    CIF: {
      name: "CIF — Cost, Insurance & Freight",
      riskStage: 4,
      sellerPayStages: 7,
      note: "Full doorstep-to-port quote preferred under L/C deals: you pay ocean freight AND marine transit insurance to buyer port.",
      quoteText: "CIF Buyer Port · Irrevocable L/C at Sight"
    },
    DDP: {
      name: "DDP — Delivered Duty Paid (Buyer Door)",
      riskStage: 8,
      sellerPayStages: 9,
      note: "Maximum seller responsibility (foreign import customs & local VAT/duty). Only quote DDP via an experienced IOR / customs broker partner.",
      quoteText: "DDP Consignee Warehouse · 50% Advance, 50% Prior to Customs"
    }
  };

  const INCO_STAGES = [
    "Pack", "Factory Load", "Inland Truck", "Export CHA", "Port / Vessel", "Main Freight", "Marine Ins.", "Import Customs", "Door Delivery"
  ];

  let modeFreight = "sea"; // "sea" | "air"
  let mapView = "3d";      // "3d" | "2d"
  let activeIncoterm = "FOB";
  let lastStatus = null;
  let globeInstance = null;
  let globeScriptPromise = null;
  let echartsScriptPromise = null;
  let sankeyChart = null;
  const tradeCache = new Map();

  function esc(str) {
    return String(str ?? "").replace(/[&<>"']/g, (c) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    }[c]));
  }

  function loadScriptOnce(src, globalCheck) {
    if (globalCheck()) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const existing = document.querySelector(`script[src="${src}"]`);
      if (existing) {
        existing.addEventListener("load", () => resolve());
        existing.addEventListener("error", reject);
        return;
      }
      const s = document.createElement("script");
      s.src = src;
      s.async = true;
      s.onload = () => resolve();
      s.onerror = () => reject(new Error(`Failed to load ${src}`));
      document.head.appendChild(s);
    });
  }

  function ensureGlobeLib() {
    if (!globeScriptPromise) {
      globeScriptPromise = loadScriptOnce(
        "https://cdn.jsdelivr.net/npm/globe.gl@2.39.0/dist/globe.gl.min.js",
        () => typeof window.Globe === "function"
      );
    }
    return globeScriptPromise;
  }

  function ensureEchartsLib() {
    if (!echartsScriptPromise) {
      echartsScriptPromise = loadScriptOnce(
        "https://cdn.jsdelivr.net/npm/echarts@5.6.0/dist/echarts.min.js",
        () => Boolean(window.echarts)
      );
    }
    return echartsScriptPromise;
  }

  function animateValue(el, endVal, suffix = "", duration = 520) {
    if (!el || !Number.isFinite(endVal)) return;
    const startVal = Number(el.dataset.numVal || 0);
    el.dataset.numVal = String(endVal);
    if (startVal === endVal) {
      el.textContent = `${Math.round(endVal).toLocaleString()} ${suffix}`.trim();
      return;
    }
    const t0 = performance.now();
    const step = (now) => {
      const p = Math.min(1, (now - t0) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      const cur = Math.round(startVal + (endVal - startVal) * eased);
      el.textContent = `${cur.toLocaleString()} ${suffix}`.trim();
      if (p < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  function projX(lon) { return ((lon + 180) / 360) * MAP_W; }
  function projY(lat) { return ((82 - lat) / 145) * MAP_H; }

  function addDays(isoDate, days) {
    const d = new Date(`${isoDate}T00:00:00`);
    if (Number.isNaN(d.getTime())) return isoDate;
    d.setDate(d.getDate() + Math.round(days));
    return d.toLocaleDateString("en-IN", { day: "2-digit", month: "short" });
  }

  function injectStyles() {
    if (document.getElementById("px-cmd-style")) return;
    const style = document.createElement("style");
    style.id = "px-cmd-style";
    style.textContent = `
      @property --px-beam-angle {
        syntax: "<angle>";
        initial-value: 0deg;
        inherits: false;
      }
      @keyframes pxBeamRotate {
        to { --px-beam-angle: 360deg; }
      }
      .px-route-card {
        position: relative;
        background: linear-gradient(155deg, #050d1a 0%, #0a182d 55%, #071325 100%);
        color: #f1f5f9;
        border: 1px solid rgba(56, 189, 248, 0.25);
        border-radius: 18px;
        padding: 1.35rem;
        margin: 1rem 0 1.35rem;
        box-shadow: 0 22px 50px rgba(3, 10, 22, 0.34), inset 0 1px 0 rgba(255, 255, 255, 0.08);
        overflow: hidden;
      }
      .px-route-card::before {
        content: "";
        position: absolute;
        inset: -1px;
        border-radius: 18px;
        padding: 1.5px;
        background: conic-gradient(from var(--px-beam-angle), transparent 72%, rgba(56, 189, 248, 0.75) 86%, rgba(52, 211, 153, 0.85) 94%, transparent 100%);
        -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0);
        -webkit-mask-composite: xor;
        mask-composite: exclude;
        animation: pxBeamRotate 7s linear infinite;
        pointer-events: none;
      }
      .px-route-head {
        display: flex;
        flex-wrap: wrap;
        justify-content: space-between;
        align-items: center;
        gap: 0.75rem;
        margin-bottom: 0.85rem;
        position: relative;
        z-index: 2;
      }
      .px-route-controls {
        display: flex;
        flex-wrap: wrap;
        gap: 0.45rem;
        align-items: center;
      }
      .px-route-pills {
        display: inline-flex;
        gap: 0.25rem;
        background: rgba(255,255,255,0.06);
        padding: 0.22rem;
        border-radius: 9px;
        border: 1px solid rgba(255,255,255,0.12);
      }
      .px-route-pill {
        border: none;
        background: transparent;
        color: #94a3b8;
        font-size: 0.74rem;
        font-weight: 600;
        padding: 0.3rem 0.65rem;
        border-radius: 6px;
        cursor: pointer;
        transition: all 0.16s ease;
      }
      .px-route-pill.is-active {
        background: linear-gradient(135deg, #38bdf8, #10b981);
        color: #041221;
      }
      .px-route-stage {
        position: relative;
        border: 1px solid rgba(148, 163, 184, 0.18);
        border-radius: 12px;
        background: radial-gradient(circle at 50% 45%, rgba(14, 165, 233, 0.12), rgba(3, 8, 18, 0.98));
        overflow: hidden;
        min-height: 360px;
      }
      #px-route-3d-globe {
        width: 100%;
        height: 375px;
        cursor: grab;
      }
      #px-route-3d-globe:active { cursor: grabbing; }
      #px-route-2d-wrap {
        width: 100%;
      }
      .px-route-svg {
        display: block;
        width: 100%;
        height: auto;
      }
      .px-globe-overlay-chips {
        position: absolute;
        bottom: 10px;
        left: 10px;
        right: 10px;
        display: flex;
        flex-wrap: wrap;
        gap: 0.35rem;
        justify-content: center;
        pointer-events: none;
        z-index: 3;
      }
      .px-globe-chip {
        pointer-events: auto;
        background: rgba(6, 16, 30, 0.78);
        border: 1px solid rgba(148, 163, 184, 0.28);
        color: #cbd5e1;
        font-family: "JetBrains Mono", monospace;
        font-size: 0.68rem;
        padding: 0.2rem 0.52rem;
        border-radius: 999px;
        cursor: pointer;
        backdrop-filter: blur(8px);
        transition: all 0.15s ease;
      }
      .px-globe-chip:hover,
      .px-globe-chip.is-active {
        background: rgba(16, 185, 129, 0.25);
        border-color: #34d399;
        color: #ecfdf5;
      }
      .px-hub-node { cursor: pointer; }
      .px-hub-node:hover circle { r: 7; }
      .px-route-grid {
        display: grid;
        grid-template-columns: repeat(4, minmax(0, 1fr));
        gap: 0.65rem;
        margin-top: 0.85rem;
      }
      .px-route-kpi {
        background: rgba(255, 255, 255, 0.045);
        border: 1px solid rgba(148, 163, 184, 0.16);
        border-radius: 10px;
        padding: 0.7rem 0.85rem;
        transition: border-color 0.2s ease, transform 0.2s ease;
      }
      .px-route-kpi:hover {
        border-color: rgba(56, 189, 248, 0.45);
        transform: translateY(-1px);
      }
      .px-route-kpi strong {
        display: block;
        font-size: 1.02rem;
        color: #ffffff;
        font-variant-numeric: tabular-nums;
      }
      .px-route-kpi span {
        display: block;
        font-size: 0.72rem;
        color: #94a3b8;
        margin-top: 0.15rem;
      }
      .px-route-eta-bar {
        display: flex;
        flex-wrap: wrap;
        justify-content: space-between;
        align-items: center;
        gap: 0.75rem;
        margin-top: 0.85rem;
        padding-top: 0.75rem;
        border-top: 1px solid rgba(148, 163, 184, 0.15);
        font-size: 0.8rem;
        color: #cbd5e1;
      }
      .px-route-eta-bar input[type="date"] {
        background: rgba(255,255,255,0.08);
        border: 1px solid rgba(148,163,184,0.28);
        color: #fff;
        padding: 0.28rem 0.55rem;
        border-radius: 6px;
        font-family: "JetBrains Mono", monospace;
        font-size: 0.78rem;
      }

      /* ECharts Sankey Card */
      .px-sankey-card {
        background: var(--p-surface, #ffffff);
        border: 1px solid var(--p-border, #d7e0ec);
        border-radius: 16px;
        padding: 1.25rem 1.35rem;
        margin: 0 0 1.35rem;
        box-shadow: var(--p-shadow, 0 4px 16px rgba(0,0,0,0.04));
      }
      #px-sankey-canvas {
        width: 100%;
        height: 290px;
      }

      /* Incoterms Explorer */
      .px-inco-card {
        background: var(--p-surface, #ffffff);
        border: 1px solid var(--p-border, #d7e0ec);
        border-radius: 14px;
        padding: 1.35rem;
        margin: 1.25rem 0;
        box-shadow: var(--p-shadow, 0 2px 12px rgba(0,0,0,0.04));
      }
      .px-inco-tabs {
        display: flex;
        flex-wrap: wrap;
        gap: 0.45rem;
        margin: 0.75rem 0 1rem;
      }
      .px-inco-tab {
        padding: 0.42rem 0.85rem;
        border-radius: 7px;
        border: 1px solid var(--p-border-strong, #b9c9de);
        background: var(--p-surface-subtle, #f8fafd);
        color: var(--p-text, #0c1829);
        font-family: "JetBrains Mono", monospace;
        font-size: 0.8rem;
        font-weight: 700;
        cursor: pointer;
        transition: all 0.15s ease;
      }
      .px-inco-tab.is-active {
        background: #0b5ed7;
        border-color: #0b5ed7;
        color: #fff;
      }
      .px-inco-lane {
        display: grid;
        grid-template-columns: repeat(9, minmax(0, 1fr));
        gap: 0.35rem;
        margin: 0.9rem 0;
      }
      .px-inco-cell {
        padding: 0.55rem 0.3rem;
        border-radius: 7px;
        text-align: center;
        font-size: 0.7rem;
        font-weight: 600;
        border: 1px solid transparent;
        transition: transform 0.18s ease;
      }
      .px-inco-cell.is-seller {
        background: rgba(11, 94, 215, 0.12);
        border-color: rgba(11, 94, 215, 0.32);
        color: var(--p-accent-text, #0b5ed7);
      }
      .px-inco-cell.is-buyer {
        background: var(--p-surface-subtle, #f1f5f9);
        border-color: var(--p-border, #cbd5e1);
        color: var(--p-text-muted, #64748b);
      }
      .px-inco-cell.is-risk-edge {
        box-shadow: 0 0 0 2px #f59e0b;
        transform: translateY(-2px);
      }
      .px-inco-risk-tag {
        display: block;
        margin-top: 0.2rem;
        font-family: "JetBrains Mono", monospace;
        font-size: 0.58rem;
        color: #b45309;
      }
      @media (max-width: 820px) {
        .px-route-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
        .px-inco-lane { grid-template-columns: repeat(3, minmax(0, 1fr)); }
        #px-route-3d-globe { height: 310px; }
      }
      @media (max-width: 480px) {
        .px-route-grid { grid-template-columns: 1fr; }
        #px-route-3d-globe { height: 270px; }
        #px-sankey-canvas { height: 250px; }
      }
    `;
    document.head.appendChild(style);
  }

  function mountRouteAndSankey() {
    if (document.getElementById("px-route-cmd")) return;
    const marketPanel = document.getElementById("mod-market");
    const grid2 = marketPanel?.querySelector(".portal-grid-2");
    if (!marketPanel || !grid2) return;

    const today = new Date().toISOString().slice(0, 10);
    const wrap = document.createElement("section");
    wrap.id = "px-route-cmd";
    wrap.className = "px-route-card";
    wrap.setAttribute("aria-label", "3D Global Trade Globe and Maritime Telemetry");
    wrap.innerHTML = `
      <div class="px-route-head">
        <div>
          <span style="font-family:'JetBrains Mono',monospace;font-size:0.68rem;letter-spacing:0.12em;color:#38bdf8;">GLOBAL LOGISTICS COMMAND · 3D WEBGL GLOBE + LIVE MARINE</span>
          <h3 style="margin:0.15rem 0 0;font-size:1.14rem;color:#fff;" id="px-route-title">Nhava Sheva → Dubai Trade Corridor</h3>
        </div>
        <div class="px-route-controls">
          <div class="px-route-pills" role="group" aria-label="View dimension">
            <button type="button" class="px-route-pill is-active" data-map-view="3d">3D Globe</button>
            <button type="button" class="px-route-pill" data-map-view="2d">2D Map</button>
          </div>
          <div class="px-route-pills" role="group" aria-label="Freight mode">
            <button type="button" class="px-route-pill is-active" data-freight-mode="sea">🚢 Sea</button>
            <button type="button" class="px-route-pill" data-freight-mode="air">✈ Air</button>
          </div>
        </div>
      </div>

      <div class="px-route-stage">
        <div id="px-route-3d-globe"></div>
        <div id="px-route-2d-wrap" hidden></div>
        <div class="px-globe-overlay-chips" id="px-globe-chips"></div>
      </div>

      <div class="px-route-grid" id="px-route-kpis"></div>

      <div class="px-route-eta-bar">
        <div style="display:flex;align-items:center;gap:0.55rem;flex-wrap:wrap;">
          <label for="px-etd-date">Planned Dispatch Date:</label>
          <input id="px-etd-date" type="date" value="${today}" />
        </div>
        <div id="px-eta-timeline">Calculating schedule…</div>
      </div>
    `;

    const sankey = document.createElement("section");
    sankey.id = "px-sankey-card";
    sankey.className = "px-sankey-card";
    sankey.setAttribute("aria-label", "Interactive Trade Export Flow Sankey");
    sankey.innerHTML = `
      <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-end;gap:0.75rem;margin-bottom:0.5rem;">
        <div>
          <span class="card-kicker" style="color:var(--p-accent-text);">APACHE ECHARTS SANKEY · UN COMTRADE FLOW</span>
          <h3 class="card-title" style="margin:0.12rem 0 0;" id="px-sankey-title">Export Value Flow: India Port → Product → Top Importing Nations</h3>
        </div>
        <span class="source-tag">Click any buyer node to switch corridor</span>
      </div>
      <div id="px-sankey-canvas"></div>
    `;

    marketPanel.insertBefore(wrap, grid2);
    marketPanel.insertBefore(sankey, grid2);

    wrap.querySelectorAll("[data-freight-mode]").forEach((btn) => {
      btn.addEventListener("click", () => {
        modeFreight = btn.getAttribute("data-freight-mode") === "air" ? "air" : "sea";
        wrap.querySelectorAll("[data-freight-mode]").forEach((b) =>
          b.classList.toggle("is-active", b.getAttribute("data-freight-mode") === modeFreight)
        );
        drawMapAndTelemetry();
      });
    });

    wrap.querySelectorAll("[data-map-view]").forEach((btn) => {
      btn.addEventListener("click", () => {
        mapView = btn.getAttribute("data-map-view") === "2d" ? "2d" : "3d";
        wrap.querySelectorAll("[data-map-view]").forEach((b) =>
          b.classList.toggle("is-active", b.getAttribute("data-map-view") === mapView)
        );
        const gEl = document.getElementById("px-route-3d-globe");
        const svgEl = document.getElementById("px-route-2d-wrap");
        if (gEl) gEl.hidden = mapView !== "3d";
        if (svgEl) svgEl.hidden = mapView !== "2d";
        drawMapAndTelemetry();
      });
    });

    document.getElementById("px-etd-date")?.addEventListener("change", renderEtaStrip);
  }

  function renderQuickHubChips(destIso) {
    const chipsEl = document.getElementById("px-globe-chips");
    if (!chipsEl) return;
    chipsEl.innerHTML = DEST_HUBS.map(
      (h) => `<button type="button" class="px-globe-chip ${h.iso === destIso ? "is-active" : ""}" data-chip-dest="${esc(h.iso)}">${esc(h.iso)} · ${esc(h.label.split(" ")[0])}</button>`
    ).join("");
    chipsEl.querySelectorAll("[data-chip-dest]").forEach((btn) => {
      btn.addEventListener("click", () => switchCorridor(btn.getAttribute("data-chip-dest")));
    });
  }

  function switchCorridor(iso) {
    const sel = document.getElementById("dest-country");
    if (sel && iso) {
      sel.value = iso;
      sel.dispatchEvent(new Event("change", { bubbles: true }));
    }
  }

  async function render3dGlobe(originCode, destIso) {
    const host = document.getElementById("px-route-3d-globe");
    const svgFallback = document.getElementById("px-route-2d-wrap");
    if (!host || mapView !== "3d") return;

    const orig = ORIGIN_COORDS[originCode] || ORIGIN_COORDS.INNSA;
    const activeDest = DEST_HUBS.find((d) => d.iso === destIso) || DEST_HUBS[0];

    try {
      await ensureGlobeLib();
    } catch {
      mapView = "2d";
      host.hidden = true;
      if (svgFallback) svgFallback.hidden = false;
      render2dSvg(originCode, destIso);
      return;
    }

    const arcs = DEST_HUBS.map((d) => {
      const isActive = d.iso === activeDest.iso;
      return {
        startLat: orig.lat,
        startLng: orig.lon,
        endLat: d.lat,
        endLng: d.lon,
        iso: d.iso,
        label: `${orig.label} → ${d.label}`,
        isActive,
        color: isActive
          ? (modeFreight === "air" ? ["#c084fc", "#34d399"] : ["#38bdf8", "#34d399"])
          : ["rgba(99,102,241,0.35)", "rgba(56,189,248,0.18)"]
      };
    });

    const points = [
      { lat: orig.lat, lng: orig.lon, size: 0.65, color: "#38bdf8", label: `Origin: ${orig.label} (${originCode})`, iso: "" },
      ...DEST_HUBS.map((d) => ({
        lat: d.lat,
        lng: d.lon,
        size: d.iso === activeDest.iso ? 0.62 : 0.32,
        color: d.iso === activeDest.iso ? "#10b981" : "#64748b",
        label: d.label,
        iso: d.iso
      }))
    ];

    const rings = [
      { lat: orig.lat, lng: orig.lon, maxR: 5.5, propagationSpeed: 2.2, repeatPeriod: 1200, color: () => "#38bdf8" },
      { lat: activeDest.lat, lng: activeDest.lon, maxR: 7, propagationSpeed: 2.8, repeatPeriod: 950, color: () => "#10b981" }
    ];

    if (!globeInstance) {
      const w = host.clientWidth || 760;
      const h = host.clientHeight || 375;
      globeInstance = window.Globe()(host)
        .width(w)
        .height(h)
        .backgroundColor("rgba(0,0,0,0)")
        .globeImageUrl("https://cdn.jsdelivr.net/npm/three-globe@2.41.0/example/img/earth-night.jpg")
        .atmosphereColor("#38bdf8")
        .atmosphereAltitude(0.18)
        .arcColor("color")
        .arcAltitude((d) => (d.isActive ? (modeFreight === "air" ? 0.34 : 0.22) : 0.14))
        .arcStroke((d) => (d.isActive ? 1.15 : 0.42))
        .arcDashLength((d) => (d.isActive ? 0.55 : 0.35))
        .arcDashGap((d) => (d.isActive ? 0.25 : 0.8))
        .arcDashAnimateTime((d) => (d.isActive ? (modeFreight === "air" ? 1300 : 2200) : 4500))
        .arcLabel("label")
        .pointColor("color")
        .pointAltitude(0.015)
        .pointRadius("size")
        .pointLabel("label")
        .onPointClick((pt) => {
          if (pt?.iso) switchCorridor(pt.iso);
        })
        .ringsData(rings)
        .ringColor("color")
        .ringMaxRadius("maxR")
        .ringPropagationSpeed("propagationSpeed")
        .ringRepeatPeriod("repeatPeriod");

      const ctrl = globeInstance.controls();
      if (ctrl) {
        ctrl.autoRotate = true;
        ctrl.autoRotateSpeed = 0.45;
        ctrl.enableZoom = true;
      }

      if (typeof ResizeObserver !== "undefined") {
        new ResizeObserver(() => {
          if (globeInstance && !host.hidden) {
            globeInstance.width(host.clientWidth || 760).height(host.clientHeight || 375);
          }
        }).observe(host);
      }
    }

    globeInstance.arcsData(arcs).pointsData(points).ringsData(rings);

    // Fly camera gently toward midpoint between India and active destination
    const midLat = (orig.lat + activeDest.lat) * 0.45;
    const midLon = (orig.lon + activeDest.lon) / 2;
    globeInstance.pointOfView({ lat: midLat, lng: midLon, altitude: 2.05 }, 1100);
  }

  function render2dSvg(originCode, destIso) {
    const mount = document.getElementById("px-route-2d-wrap");
    if (!mount) return;
    const orig = ORIGIN_COORDS[originCode] || ORIGIN_COORDS.INNSA;
    const dest = DEST_HUBS.find((d) => d.iso === destIso) || DEST_HUBS[0];

    const ox = projX(orig.lon);
    const oy = projY(orig.lat);
    const dx = projX(dest.lon);
    const dy = projY(dest.lat);
    const cx = (ox + dx) / 2;
    const arcLift = Math.min(115, Math.max(28, Math.hypot(dx - ox, dy - oy) * 0.25));
    const cy = Math.max(16, Math.min(oy, dy) - arcLift);
    const pathD = `M ${ox.toFixed(1)} ${oy.toFixed(1)} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${dx.toFixed(1)} ${dy.toFixed(1)}`;

    const landSvg = LAND_POLYGONS.map((poly) => {
      const pts = poly.map(([lon, lat]) => `${projX(lon).toFixed(1)},${projY(lat).toFixed(1)}`).join(" ");
      return `<polygon points="${pts}" fill="rgba(51, 65, 85, 0.48)" stroke="rgba(100, 116, 139, 0.35)" stroke-width="1"/>`;
    }).join("");

    const hubsSvg = DEST_HUBS.map((h) => {
      const x = projX(h.lon);
      const y = projY(h.lat);
      const active = h.iso === dest.iso;
      return `<g class="px-hub-node" data-map-dest="${esc(h.iso)}">
        <title>Switch corridor to ${esc(h.label)}</title>
        ${active ? `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="12" fill="rgba(16,185,129,0.22)"><animate attributeName="r" values="7;15;7" dur="2.2s" repeatCount="indefinite"/></circle>` : ""}
        <circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${active ? 5.5 : 3.8}" fill="${active ? "#10b981" : "#64748b"}" stroke="#06101d" stroke-width="1.5"/>
        <text x="${(x + 8).toFixed(1)}" y="${(y + 3).toFixed(1)}" fill="${active ? "#ecfdf5" : "#94a3b8"}" font-size="${active ? "11" : "9.5"}" font-family="JetBrains Mono, monospace" font-weight="${active ? "700" : "400"}">${esc(h.iso)}</text>
      </g>`;
    }).join("");

    const color = modeFreight === "air" ? "#c084fc" : "#38bdf8";

    mount.innerHTML = `
      <svg viewBox="0 0 ${MAP_W} ${MAP_H}" class="px-route-svg" role="img" aria-label="2D shipping route">
        <defs>
          <linearGradient id="pxRouteGrad" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stop-color="#38bdf8"/><stop offset="100%" stop-color="#10b981"/>
          </linearGradient>
        </defs>
        ${landSvg}
        <path d="${pathD}" fill="none" stroke="url(#pxRouteGrad)" stroke-width="2.6" stroke-dasharray="${modeFreight === "air" ? "6 5" : "none"}" opacity="0.9"/>
        <circle r="4.5" fill="${color}" stroke="#fff" stroke-width="1.4">
          <animateMotion dur="${modeFreight === "air" ? "2.4s" : "4.2s"}" repeatCount="indefinite" path="${pathD}"/>
        </circle>
        <circle cx="${ox.toFixed(1)}" cy="${oy.toFixed(1)}" r="5.5" fill="#38bdf8" stroke="#06101d" stroke-width="1.5"/>
        <text x="${(ox + 8).toFixed(1)}" y="${(oy + 12).toFixed(1)}" fill="#e0f2fe" font-size="10.5" font-family="JetBrains Mono, monospace" font-weight="700">${esc(originCode)}</text>
        ${hubsSvg}
      </svg>
    `;

    mount.querySelectorAll("[data-map-dest]").forEach((node) => {
      node.addEventListener("click", () => switchCorridor(node.getAttribute("data-map-dest")));
    });
  }

  function renderEtaStrip() {
    const out = document.getElementById("px-eta-timeline");
    const etdVal = document.getElementById("px-etd-date")?.value || new Date().toISOString().slice(0, 10);
    if (!out || !lastStatus) return;
    const transitDays = modeFreight === "air" ? Math.max(2, Math.ceil((lastStatus.airHrs || 8) / 24) + 1) : (lastStatus.seaDays || 14);
    const gateIn = addDays(etdVal, 2);
    const sail = addDays(etdVal, 3);
    const portEta = addDays(etdVal, 3 + transitDays);
    const doorEta = addDays(etdVal, 6 + transitDays);
    out.innerHTML = `Gate-In <strong>${esc(gateIn)}</strong> → ETD <strong>${esc(sail)}</strong> → Port ETA <strong style="color:#34d399;">${esc(portEta)}</strong> → Delivery <strong>${esc(doorEta)}</strong>`;
  }

  async function drawMapAndTelemetry() {
    const originCode = (document.getElementById("origin-port")?.value || "INNSA").toUpperCase();
    const destIso = (document.getElementById("dest-country")?.value || "AE").toUpperCase();
    const orig = ORIGIN_COORDS[originCode] || ORIGIN_COORDS.INNSA;
    const dest = DEST_HUBS.find((d) => d.iso === destIso) || DEST_HUBS[0];

    const titleEl = document.getElementById("px-route-title");
    if (titleEl) titleEl.textContent = `${orig.label} (${originCode}) → ${dest.label} (${modeFreight === "air" ? "Air" : "Ocean"} Lane)`;

    renderQuickHubChips(destIso);
    if (mapView === "3d") render3dGlobe(originCode, destIso);
    else render2dSvg(originCode, destIso);

    const kpis = document.getElementById("px-route-kpis");
    if (kpis && !lastStatus) {
      kpis.innerHTML = `<div class="px-route-kpi" style="grid-column:1/-1;"><span>Syncing live port marine &amp; weather telemetry…</span></div>`;
    }

    try {
      const res = await fetch(`/api/port-status?origin=${encodeURIComponent(originCode)}&dest=${encodeURIComponent(destIso)}`);
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || `HTTP ${res.status}`);
      lastStatus = d;
      const ow = d.origin?.weather || {};
      const dw = d.dest?.weather || {};
      const co2 = modeFreight === "air" ? d.carbonPerMtKg?.air : d.carbonPerMtKg?.sea;

      if (kpis) {
        kpis.innerHTML = `
          <div class="px-route-kpi">
            <strong id="kpi-nm">0 NM</strong>
            <span>Via ${esc((d.waypoints || []).join(" → ") || "Direct Lane")}</span>
          </div>
          <div class="px-route-kpi">
            <strong id="kpi-transit" style="color:#34d399;">0</strong>
            <span>Est. Port-to-Port Transit</span>
          </div>
          <div class="px-route-kpi">
            <strong>${ow.waveM != null ? `${ow.waveM}m swell` : `${ow.windKmh ?? "—"} km/h`} · ${dw.waveM != null ? `${dw.waveM}m` : `${dw.windKmh ?? "—"} km/h`}</strong>
            <span>${esc(ow.seaState || "Live")} (${esc(originCode)} → ${esc(destIso)})</span>
          </div>
          <div class="px-route-kpi">
            <strong id="kpi-co2">0 kg CO₂/MT</strong>
            <span>${modeFreight === "air" ? "Air Footprint (~37× Sea)" : "Ocean Footprint (GLEC EU CBAM Ref)"}</span>
          </div>
        `;
        animateValue(document.getElementById("kpi-nm"), Number(d.nauticalMiles || 0), "NM");
        animateValue(
          document.getElementById("kpi-transit"),
          modeFreight === "air" ? Number(d.airHrs || 8) : Number(d.seaDays || 14),
          modeFreight === "air" ? "hrs flight" : "days sea"
        );
        if (co2) animateValue(document.getElementById("kpi-co2"), Number(co2), "kg CO₂/MT");
      }
      renderEtaStrip();
    } catch (err) {
      if (kpis) {
        kpis.innerHTML = `<div class="px-route-kpi" style="grid-column:1/-1;"><span style="color:#fca5a5;">Port telemetry temporarily unavailable: ${esc(err.message)}</span></div>`;
      }
    }
  }

  function getActiveHsInfo() {
    const badge = document.getElementById("active-hs-badge")?.textContent || "";
    const m = badge.match(/\bHS\s+(\d{4})/i);
    const title = (document.getElementById("active-hs-title")?.textContent || "Export Goods").trim();
    return { hs4: m ? m[1] : "1006", title };
  }

  async function renderSankey() {
    const host = document.getElementById("px-sankey-canvas");
    if (!host) return;
    const { hs4, title } = getActiveHsInfo();
    const originCode = (document.getElementById("origin-port")?.value || "INNSA").toUpperCase();
    const origLabel = `${(ORIGIN_COORDS[originCode]?.label || "Indian Port")} (${originCode})`;
    const productNode = `HS ${hs4} · ${title.slice(0, 22)}`;

    const titleEl = document.getElementById("px-sankey-title");
    if (titleEl) titleEl.textContent = `Export Value Flow: ${origLabel} → ${productNode} → Top Buyers`;

    let tradeData = tradeCache.get(hs4);
    if (!tradeData) {
      try {
        const res = await fetch(`/api/trade?hs=${encodeURIComponent(hs4)}`);
        if (res.ok) {
          tradeData = await res.json();
          tradeCache.set(hs4, tradeData);
        }
      } catch {
        // non-fatal
      }
    }

    const partners = Array.isArray(tradeData?.partners) ? tradeData.partners.filter((p) => Number(p.usd) > 0).slice(0, 7) : [];
    if (!partners.length) {
      host.innerHTML = `<p class="card-note" style="padding:2rem;text-align:center;">Waiting for live UN Comtrade flow data for HS ${esc(hs4)}…</p>`;
      return;
    }

    try {
      await ensureEchartsLib();
    } catch {
      host.innerHTML = `<p class="card-note" style="padding:1rem;">Interactive flow chart unavailable offline.</p>`;
      return;
    }

    const totalShown = partners.reduce((s, p) => s + Number(p.usd || 0), 0);
    const colors = ["#0071e3", "#10b981", "#6366f1", "#f59e0b", "#06b6d4", "#ec4899", "#8b5cf6"];
    const nodes = [
      { name: origLabel, itemStyle: { color: "#0ea5e9", borderColor: "#0284c7" } },
      { name: productNode, itemStyle: { color: "#10b981", borderColor: "#059669" } },
      ...partners.map((p, idx) => ({
        name: COMTRADE_LABELS[String(p.code)] || `Market ${p.code}`,
        corridorIso: COMTRADE_TO_CORRIDOR[String(p.code)] || "",
        itemStyle: { color: colors[idx % colors.length] }
      }))
    ];

    const links = [
      { source: origLabel, target: productNode, value: totalShown },
      ...partners.map((p) => ({
        source: productNode,
        target: COMTRADE_LABELS[String(p.code)] || `Market ${p.code}`,
        value: Math.max(1, Number(p.usd || 0))
      }))
    ];

    if (!sankeyChart) {
      sankeyChart = window.echarts.init(host);
      sankeyChart.on("click", (params) => {
        const iso = params?.data?.corridorIso;
        if (iso) switchCorridor(iso);
      });
      if (typeof ResizeObserver !== "undefined") {
        new ResizeObserver(() => sankeyChart?.resize()).observe(host);
      }
    }

    const isDark = document.documentElement.getAttribute("data-theme") === "dark";
    sankeyChart.setOption({
      tooltip: {
        trigger: "item",
        triggerOn: "mousemove",
        formatter: (p) => {
          const valM = (Number(p.value || 0) / 1e6).toFixed(1);
          return p.dataType === "edge"
            ? `<strong>${p.data.source} → ${p.data.target}</strong><br>$${valM}M USD`
            : `<strong>${p.name}</strong><br>$${valM}M USD`;
        }
      },
      series: [
        {
          type: "sankey",
          layoutIterations: 32,
          left: "1%",
          right: "16%",
          top: "6%",
          bottom: "6%",
          emphasis: { focus: "adjacency" },
          nodeGap: 14,
          label: {
            color: isDark ? "#e2e8f0" : "#0f172a",
            fontSize: 12,
            fontFamily: "Inter, sans-serif",
            fontWeight: 600
          },
          lineStyle: {
            color: "gradient",
            curveness: 0.5,
            opacity: 0.38
          },
          data: nodes,
          links
        }
      ]
    });
  }

  function mountIncoterms() {
    if (document.getElementById("px-inco-cmd")) return;
    const pricingPanel = document.getElementById("mod-pricing");
    const proforma = document.getElementById("proforma-sheet");
    if (!pricingPanel || !proforma) return;

    const card = document.createElement("section");
    card.id = "px-inco-cmd";
    card.className = "px-inco-card";
    card.setAttribute("aria-label", "Interactive Incoterms 2020 Cost and Risk Explorer");
    card.innerHTML = `
      <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-end;gap:0.75rem;">
        <div>
          <span class="card-kicker" style="color:var(--p-accent-text);">INCOTERMS 2020 SIMULATOR</span>
          <h3 class="card-title" style="margin:0.12rem 0 0.25rem;">Interactive Cost &amp; Risk Handover Explorer</h3>
          <p class="card-note" style="margin:0;">Click any Incoterm to see where Seller costs end, where legal transit risk transfers, and sync it to your Proforma.</p>
        </div>
        <button type="button" class="btn-quote-secondary" id="px-inco-sync-btn">Use in Proforma →</button>
      </div>
      <div class="px-inco-tabs" role="tablist">
        ${Object.keys(INCOTERMS)
          .map(
            (k) => `<button type="button" class="px-inco-tab ${k === activeIncoterm ? "is-active" : ""}" data-inco="${k}">${k}</button>`
          )
          .join("")}
      </div>
      <div id="px-inco-body"></div>
    `;
    pricingPanel.insertBefore(card, proforma);

    card.querySelectorAll("[data-inco]").forEach((btn) => {
      btn.addEventListener("click", () => {
        activeIncoterm = btn.getAttribute("data-inco") || "FOB";
        card.querySelectorAll("[data-inco]").forEach((b) =>
          b.classList.toggle("is-active", b.getAttribute("data-inco") === activeIncoterm)
        );
        renderIncotermBody();
      });
    });

    document.getElementById("px-inco-sync-btn")?.addEventListener("click", () => {
      const sel = document.getElementById("quote-terms");
      const meta = INCOTERMS[activeIncoterm];
      if (sel && meta) {
        let opt = Array.from(sel.options).find((o) => o.value === meta.quoteText);
        if (!opt) {
          opt = new Option(meta.quoteText, meta.quoteText);
          sel.add(opt);
        }
        sel.value = meta.quoteText;
        sel.dispatchEvent(new Event("change", { bubbles: true }));
        document.getElementById("proforma-sheet")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }
    });

    renderIncotermBody();
  }

  function renderIncotermBody() {
    const body = document.getElementById("px-inco-body");
    const meta = INCOTERMS[activeIncoterm] || INCOTERMS.FOB;
    if (!body) return;

    const cells = INCO_STAGES.map((stage, i) => {
      const isSeller = i < meta.sellerPayStages;
      const isRisk = i === meta.riskStage;
      return `<div class="px-inco-cell ${isSeller ? "is-seller" : "is-buyer"} ${isRisk ? "is-risk-edge" : ""}">
        <div>${esc(stage)}</div>
        <div style="font-size:0.62rem;opacity:0.8;margin-top:0.12rem;">${isSeller ? "Seller Pays" : "Buyer Pays"}</div>
        ${isRisk ? `<span class="px-inco-risk-tag">⚡ RISK FLIPS</span>` : ""}
      </div>`;
    }).join("");

    body.innerHTML = `
      <div style="font-weight:700;font-size:0.95rem;color:var(--p-text);margin-bottom:0.2rem;">${esc(meta.name)}</div>
      <div class="px-inco-lane">${cells}</div>
      <p class="card-note" style="margin:0;">${esc(meta.note)}</p>
    `;
  }

  function init() {
    injectStyles();
    mountRouteAndSankey();
    mountIncoterms();
    drawMapAndTelemetry();
    renderSankey();

    document.getElementById("origin-port")?.addEventListener("change", () => {
      drawMapAndTelemetry();
      renderSankey();
    });
    document.getElementById("dest-country")?.addEventListener("change", drawMapAndTelemetry);
    document.addEventListener("prajnx:corridor-change", drawMapAndTelemetry);
    document.getElementById("theme-toggle")?.addEventListener("click", () => {
      setTimeout(renderSankey, 60);
    });

    const hsBadge = document.getElementById("active-hs-badge");
    if (hsBadge && typeof MutationObserver !== "undefined") {
      let lastHs = getActiveHsInfo().hs4;
      const obs = new MutationObserver(() => {
        const nextHs = getActiveHsInfo().hs4;
        if (nextHs !== lastHs) {
          lastHs = nextHs;
          renderSankey();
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
