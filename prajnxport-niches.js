/**
 * PRAJNXPORT — Sector-Specific Export Niche Toolkits (6 Niches)
 *
 * Covers:
 *  1. Duty Remission Add-On (RoDTEP / RoSCTL / Drawback %) in Step 3
 *  2. D2C & Courier Exports (CSB-V ₹10L limit, Marketplace Fees, DNK / DHL / FedEx)
 *  3. Apparel, Textiles & Packaging (Carton CBM Packer, 20ft/40ft/HC Fill & RoSCTL)
 *  4. Agro, Dairy & Cold-Chain (Temp Presets, Spoilage Buffer, DGFT / MRL Alerts)
 *  5. Engineering, Auto Parts & Metals (Weight-Cap Warning & EU CBAM Carbon Check)
 *  6. Pharma, Ayurveda & Nutra (Regulator Dossier, Zone IVb Stability & Timeline)
 *  7. Cross-Niche India FTAs (CEPA/ECTA/TEPA/ASEAN) & Services/SaaS SAC Calculator
 */

(() => {
  const addonsMount = document.getElementById("niche-calc-addons");
  const workbenchMount = document.getElementById("niche-workbench-mount");
  if (!addonsMount && !workbenchMount) return;

  const esc = (s) =>
    String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");

  const fmtInr = (val) => {
    const n = Number(val) || 0;
    if (n >= 1e7) return `₹${(n / 1e7).toFixed(2)} Cr`;
    if (n >= 1e5) return `₹${(n / 1e5).toFixed(2)} L`;
    return `₹${Math.round(n).toLocaleString("en-IN")}`;
  };

  // Recommended govt remission % by 2-digit HS Chapter (illustrative planning guide; verify exact HSN rate on ICEGATE)
  function getRemissionMeta(ch) {
    const c = Number.parseInt(ch, 10);
    if (c >= 61 && c <= 62) return { scheme: "RoSCTL + DBK", pct: 3.1, note: "Apparel & garments (verify HSN rate on ICEGATE)" };
    if (c === 63) return { scheme: "RoSCTL", pct: 2.7, note: "Home textiles & made-ups" };
    if (c >= 50 && c <= 60) return { scheme: "RoDTEP", pct: 1.6, note: "Yarn & woven fabrics" };
    if (c === 42 || c === 64) return { scheme: "RoDTEP + DBK", pct: 1.4, note: "Leather goods & footwear" };
    if (c === 30 || c === 29) return { scheme: "RoDTEP", pct: 0.9, note: "Pharmaceutical formulations & APIs" };
    if (c >= 72 && c <= 87) return { scheme: "RoDTEP", pct: 1.0, note: "Engineering, auto parts & metals" };
    if (c >= 1 && c <= 24) return { scheme: "RoDTEP", pct: 0.5, note: "Processed food, dairy, rice & spices" };
    return { scheme: "RoDTEP", pct: 0.8, note: "Standard merchandise remission estimate" };
  }

  function detectNicheForChapter(ch) {
    const c = Number.parseInt(ch, 10);
    if (c >= 50 && c <= 64 || c === 42) return "apparel";
    if (c >= 1 && c <= 24) return "agro";
    if (c >= 68 && c <= 87) return "engineering";
    if (c === 30 || c === 29 || c === 33 || c === 12 || c === 13) return "pharma";
    if (c === 44 || c === 46 || c === 71 || c === 94 || c === 95 || c === 96 || c === 97) return "d2c";
    return "d2c";
  }

  function readActiveHsContext() {
    const badge = document.getElementById("active-hs-badge")?.textContent || "HS 1006 · CHAPTER 10";
    const title = document.getElementById("active-hs-title")?.textContent?.trim() || "Rice";
    const hsMatch = badge.match(/HS\s+(\d{4,6})/i);
    const chMatch = badge.match(/CHAPTER\s+(\d{1,2})/i);
    const hs = hsMatch ? hsMatch[1] : "1006";
    const ch = chMatch ? chMatch[1].padStart(2, "0") : hs.slice(0, 2);
    return { hs, ch, title };
  }

  function readStep3Numbers() {
    const num = (id, fb) => {
      const v = Number(document.getElementById(id)?.value);
      return Number.isFinite(v) ? v : fb;
    };
    const exw = Math.max(0, num("calc-exworks", 72));
    const qty = Math.max(1, num("calc-qty", 20000));
    const wt = Math.max(0.001, num("calc-weight", 1));
    const marginPct = Math.max(0, num("calc-margin", 14));
    const inland = Math.max(0, num("calc-inland", 38000));
    const cha = Math.max(0, num("calc-cha", 26000));
    const freightUsd = Math.max(0, num("calc-freight", 1650));
    const fx = Math.max(1, num("calc-fx", 85));
    const insPct = Math.max(0, num("calc-insurance", 0.35));

    const costBaseInr = exw * qty + inland + cha;
    const marginInr = costBaseInr * (marginPct / 100);
    const fobTotalInr = costBaseInr + marginInr;
    const fobTotalUsd = fobTotalInr / fx;
    const cfrUsd = fobTotalUsd + freightUsd;
    const insRate = Math.min(0.15, insPct / 100);
    const cifTotalUsd = cfrUsd / Math.max(0.01, 1 - insRate);

    return {
      exw, qty, wt, marginPct, inland, cha, freightUsd, fx, insPct,
      costBaseInr, marginInr, fobTotalInr, fobTotalUsd, cifTotalUsd,
      totalKg: qty * wt
    };
  }

  const state = {
    activeTab: "d2c",
    userPickedTab: false,
    lastCh: "",
    remissionCustom: null,
    // Niche parameters
    d2cChannel: "amazon",
    d2cFeePct: 15,
    d2cAdsPct: 10,
    packL: 45,
    packW: 35,
    packH: 30,
    packPcs: 24,
    packTare: 0.6,
    coldTemp: "chilled",
    coldDays: 14,
    spoilagePct: 3.5,
    pharmaReg: "nafdac",
    sacCode: "998314",
    saasUsd: 5000,
    bankSpreadPct: 1.8,
    fintechFeePct: 0.35
  };

  // --------------------------------------------------------------------------
  // 1. Step 3 Live Duty Remission Add-on (#niche-calc-addons)
  // --------------------------------------------------------------------------
  function initCalcAddons() {
    if (!addonsMount) return;
    addonsMount.innerHTML = `
      <div class="niche-addon-box">
        <div class="niche-addon-head">
          <div>
            <span class="card-kicker">GOVT DUTY REMISSION, FINANCING &amp; NET PROFIT</span>
            <p class="niche-addon-sub" id="niche-rem-note">RoDTEP / RoSCTL credit &amp; EPC/PCFC working capital interest along your trade corridor.</p>
            <span class="niche-corridor-tag" id="niche-corridor-tag">INNSA → AE</span>
          </div>
          <div class="niche-rem-input-wrap">
            <label for="niche-rem-pct" id="niche-rem-label">RoDTEP %</label>
            <input id="niche-rem-pct" type="number" min="0" max="15" step="0.1" value="0.5" />
          </div>
        </div>
        <div class="niche-addon-metrics niche-addon-metrics--3">
          <div>
            <span>Est. Govt Incentive Credit</span>
            <strong id="out-rem-credit">—</strong>
          </div>
          <div>
            <span>EPC / PCFC Credit Cost</span>
            <strong id="out-fin-cost">—</strong>
          </div>
          <div>
            <span>True Net Profit (Incentive − Fin.)</span>
            <strong id="out-net-profit">—</strong>
          </div>
        </div>
      </div>`;

    document.getElementById("niche-rem-pct")?.addEventListener("input", (e) => {
      const val = Number(e.target.value);
      state.remissionCustom = Number.isFinite(val) ? Math.max(0, val) : 0;
      updateCalcAddons();
    });
  }

  function updateCalcAddons() {
    if (!addonsMount) return;
    const { ch } = readActiveHsContext();
    const meta = getRemissionMeta(ch);
    const pctInput = document.getElementById("niche-rem-pct");
    if (ch !== state.lastCh && state.remissionCustom === null && pctInput) {
      pctInput.value = String(meta.pct);
    }
    const labelEl = document.getElementById("niche-rem-label");
    const noteEl = document.getElementById("niche-rem-note");
    if (labelEl) labelEl.textContent = `${meta.scheme} %`;
    if (noteEl) noteEl.textContent = `HS Ch ${ch}: ${meta.note}`;

    const pct = state.remissionCustom !== null ? state.remissionCustom : Number(pctInput?.value ?? meta.pct);
    const calc = readStep3Numbers();
    const creditInr = calc.fobTotalInr * (pct / 100);
    const fin = window.PrajnXEco?.getFinancingSummary?.() || {
      creditDays: 20,
      annualRatePct: 8.75,
      interestInr: calc.costBaseInr * 0.0875 * (20 / 365)
    };
    const netProfitInr = calc.marginInr + creditInr - fin.interestInr;
    const corr = window.PrajnXEco?.getActiveCorridor?.();
    const port = document.getElementById("origin-port")?.value || "INNSA";

    const tagEl = document.getElementById("niche-corridor-tag");
    const cEl = document.getElementById("out-rem-credit");
    const fEl = document.getElementById("out-fin-cost");
    const nEl = document.getElementById("out-net-profit");
    if (tagEl && corr) tagEl.textContent = `${port} → ${corr.iso} (${corr.seaDays}d Sea / ${corr.airDays}d Air)`;
    if (cEl) cEl.textContent = `+${fmtInr(creditInr)} (+$${Math.round(creditInr / calc.fx).toLocaleString()})`;
    if (fEl) fEl.textContent = `-${fmtInr(fin.interestInr)} (${fin.creditDays}d @ ${fin.annualRatePct}%)`;
    if (nEl) nEl.textContent = `${fmtInr(netProfitInr)} ($${Math.round(netProfitInr / calc.fx).toLocaleString()})`;
  }

  // --------------------------------------------------------------------------
  // 2. Main 6-Niche Workbench Shell (#niche-workbench-mount)
  // --------------------------------------------------------------------------
  const NICHE_TABS = [
    { id: "d2c", label: "D2C & Courier", tag: "CSB-V" },
    { id: "apparel", label: "Apparel & Carton Packer", tag: "CBM / RoSCTL" },
    { id: "agro", label: "Agro & Cold-Chain", tag: "DGFT / MRL" },
    { id: "engineering", label: "Engineering & Metals", tag: "CBAM / 24MT" },
    { id: "pharma", label: "Pharma & Ayurveda", tag: "Zone IVb" },
    { id: "fta", label: "FTAs & SaaS / IT", tag: "CEPA / SAC" }
  ];

  function renderWorkbenchShell() {
    if (!workbenchMount) return;
    workbenchMount.innerHTML = `
      <div class="niche-header">
        <div>
          <span class="card-kicker">SECTOR-SPECIFIC EXPORT TOOLKITS</span>
          <h3 class="niche-title">Niche Calculators &amp; Compliance Playbooks</h3>
          <p class="niche-subtitle">Auto-syncs with your selected HS product and Step 3 numbers—or pick any export niche below.</p>
        </div>
        <span class="niche-active-hs-pill" id="niche-hs-sync">HS 1006 · Rice</span>
      </div>

      <div class="niche-tabs" role="tablist" aria-label="Export niche toolkits">
        ${NICHE_TABS.map(
          (t) => `
          <button type="button" class="niche-tab${state.activeTab === t.id ? " is-active" : ""}" role="tab" aria-selected="${state.activeTab === t.id}" data-niche-tab="${t.id}">
            <span>${esc(t.label)}</span>
            <span class="niche-tab-badge">${esc(t.tag)}</span>
          </button>`
        ).join("")}
      </div>

      <div class="niche-body" id="niche-panel-body"></div>`;

    workbenchMount.querySelectorAll("[data-niche-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.activeTab = btn.dataset.nicheTab;
        state.userPickedTab = true;
        workbenchMount.querySelectorAll("[data-niche-tab]").forEach((b) => {
          const on = b.dataset.nicheTab === state.activeTab;
          b.classList.toggle("is-active", on);
          b.setAttribute("aria-selected", String(on));
        });
        renderActiveNicheBody();
      });
    });
  }

  function renderActiveNicheBody() {
    const body = document.getElementById("niche-panel-body");
    if (!body) return;
    const hsCtx = readActiveHsContext();
    const syncEl = document.getElementById("niche-hs-sync");
    if (syncEl) syncEl.textContent = `HS ${hsCtx.hs} · ${hsCtx.title.split(/[;,]/)[0].slice(0, 34)}`;

    if (state.activeTab === "d2c") renderD2cPanel(body, hsCtx);
    else if (state.activeTab === "apparel") renderApparelPanel(body, hsCtx);
    else if (state.activeTab === "agro") renderAgroPanel(body, hsCtx);
    else if (state.activeTab === "engineering") renderEngineeringPanel(body, hsCtx);
    else if (state.activeTab === "pharma") renderPharmaPanel(body, hsCtx);
    else renderFtaSaasPanel(body, hsCtx);
  }

  // --- NICHE 1: D2C / COURIER (CSB-V) ---
  function renderD2cPanel(container, hsCtx) {
    container.innerHTML = `
      <div class="niche-grid">
        <div class="niche-card">
          <h4>D2C &amp; Courier Export Margin (CSB-V)</h4>
          <p class="niche-help">Ideal for parcels (0.5–50 kg) shipped via Dak Ghar Niryat Kendra (India Post), DHL, or FedEx under CSB-V.</p>
          <div class="niche-form">
            <div class="field">
              <label for="d2c-channel">Selling Channel</label>
              <select id="d2c-channel" class="context-select">
                <option value="amazon" ${state.d2cChannel === "amazon" ? "selected" : ""}>Amazon Global (15% referral + FBA)</option>
                <option value="etsy" ${state.d2cChannel === "etsy" ? "selected" : ""}>Etsy / Faire Handmade (~10% fee)</option>
                <option value="d2c" ${state.d2cChannel === "d2c" ? "selected" : ""}>Own Shopify / Website (~3.5% gateway)</option>
              </select>
            </div>
            <div class="field">
              <label for="d2c-fee">Marketplace / Gateway Fee (%)</label>
              <input id="d2c-fee" type="number" min="0" max="50" step="0.5" value="${state.d2cFeePct}" />
            </div>
            <div class="field">
              <label for="d2c-ads">Ad Spend &amp; Returns Buffer (%)</label>
              <input id="d2c-ads" type="number" min="0" max="50" step="0.5" value="${state.d2cAdsPct}" />
            </div>
          </div>
          <div class="niche-kpis" id="d2c-kpis"></div>
        </div>

        <div class="niche-card">
          <h4>CSB-V Dispatch &amp; Limit Status</h4>
          <div id="d2c-csbv-status"></div>
          <ul class="niche-checklist">
            <li><strong>1. IEC &amp; AD Code:</strong> Register bank AD code at the courier terminal / DNK customs center once before first dispatch.</li>
            <li><strong>2. GST Zero-Rating (LUT):</strong> File annual GST LUT (Form RFD-11) to avoid blocking 5%–18% IGST cash on small orders.</li>
            <li><strong>3. e-BRC / BRC Proof:</strong> Keep courier Shipping Bill + foreign payment settlement trail for DGFT export closure.</li>
            <li><strong>4. HS ${esc(hsCtx.hs)} Labeling:</strong> Include MRP-exempt export sticker, Country of Origin ("Made in India"), and ingredient/care tag.</li>
          </ul>
        </div>
      </div>`;

    const bind = (id, key, isFloat = true) => {
      document.getElementById(id)?.addEventListener("input", (e) => {
        state[key] = isFloat ? Math.max(0, Number(e.target.value) || 0) : e.target.value;
        updateD2cOutputs();
      });
    };
    document.getElementById("d2c-channel")?.addEventListener("change", (e) => {
      state.d2cChannel = e.target.value;
      const feeMap = { amazon: 15, etsy: 10, d2c: 3.5 };
      state.d2cFeePct = feeMap[state.d2cChannel] ?? 15;
      const feeInput = document.getElementById("d2c-fee");
      if (feeInput) feeInput.value = String(state.d2cFeePct);
      updateD2cOutputs();
    });
    bind("d2c-fee", "d2cFeePct");
    bind("d2c-ads", "d2cAdsPct");
    updateD2cOutputs();
  }

  function updateD2cOutputs() {
    const kpiEl = document.getElementById("d2c-kpis");
    const statusEl = document.getElementById("d2c-csbv-status");
    if (!kpiEl || !statusEl) return;

    const c = readStep3Numbers();
    const landedPerUnitUsd = c.cifTotalUsd / c.qty;
    const feeRate = Math.min(0.75, (state.d2cFeePct + state.d2cAdsPct) / 100);
    const retailTargetUsd = landedPerUnitUsd / Math.max(0.15, 1 - feeRate);
    const estTakeHomeInr = c.marginInr;
    const underLimit = c.fobTotalInr <= 1000000;

    kpiEl.innerHTML = `
      <div class="nk-box">
        <span>Suggested Online Retail Price</span>
        <strong>$${retailTargetUsd.toFixed(2)} / unit</strong>
        <small>Covers CIF ($${landedPerUnitUsd.toFixed(2)}) + ${state.d2cFeePct + state.d2cAdsPct}% channel/ads</small>
      </div>
      <div class="nk-box">
        <span>Estimated Net Profit</span>
        <strong>${fmtInr(estTakeHomeInr)}</strong>
        <small>Across ${c.qty.toLocaleString("en-IN")} units (${c.totalKg.toFixed(1)} kg)</small>
      </div>`;

    statusEl.innerHTML = `
      <div class="niche-status-banner ${underLimit ? "is-ok" : "is-warn"}">
        <strong>${underLimit ? "Eligible for CSB-V Simplified Courier Filing ✓" : "Exceeds ₹10 Lakh CSB-V Courier Cap"}</strong>
        <span>Current FOB Value: ${fmtInr(c.fobTotalInr)} (${underLimit ? "within ₹10,00,000 per consignment courier rule" : "split consignment under ₹10L or file a regular Commercial Shipping Bill (CSB-IV)"}).</span>
      </div>`;
  }

  // --- NICHE 2: APPAREL, TEXTILES & CARTON CBM PACKER ---
  function renderApparelPanel(container, hsCtx) {
    const rem = getRemissionMeta(hsCtx.ch);
    container.innerHTML = `
      <div class="niche-grid">
        <div class="niche-card">
          <h4>Carton &amp; Container Load Packer</h4>
          <p class="niche-help">Uses your Step 3 Quantity (${readStep3Numbers().qty.toLocaleString("en-IN")} pcs) to calculate CBM space, air volumetric weight, and container fit.</p>
          <div class="niche-form niche-form--4">
            <div class="field">
              <label for="pack-l">Carton L (cm)</label>
              <input id="pack-l" type="number" min="5" step="1" value="${state.packL}" />
            </div>
            <div class="field">
              <label for="pack-w">Carton W (cm)</label>
              <input id="pack-w" type="number" min="5" step="1" value="${state.packW}" />
            </div>
            <div class="field">
              <label for="pack-h">Carton H (cm)</label>
              <input id="pack-h" type="number" min="5" step="1" value="${state.packH}" />
            </div>
            <div class="field">
              <label for="pack-pcs">Pcs / Carton</label>
              <input id="pack-pcs" type="number" min="1" step="1" value="${state.packPcs}" />
            </div>
          </div>
          <div class="niche-kpis" id="pack-kpis"></div>
        </div>

        <div class="niche-card">
          <h4>Container Fit &amp; ${esc(rem.scheme)} Filing Rules</h4>
          <div id="pack-containers"></div>
          <ul class="niche-checklist">
            <li><strong>${esc(rem.scheme)} Electronic Scrip:</strong> Always tick the RoSCTL / RoDTEP claim flag on the Shipping Bill before Let Export Order (LEO).</li>
            <li><strong>OEKO-TEX / Reach AZO-Free:</strong> EU and UK apparel/home textile buyers require AZO-free dye compliance declarations.</li>
            <li><strong>Volumetric vs Actual Air Weight:</strong> Airlines bill whichever is higher—keep polybag compression tight on garments.</li>
          </ul>
        </div>
      </div>`;

    const bindPack = (id, key, min = 1) => {
      document.getElementById(id)?.addEventListener("input", (e) => {
        state[key] = Math.max(min, Number(e.target.value) || min);
        updateApparelOutputs();
      });
    };
    bindPack("pack-l", "packL", 5);
    bindPack("pack-w", "packW", 5);
    bindPack("pack-h", "packH", 5);
    bindPack("pack-pcs", "packPcs", 1);
    updateApparelOutputs();
  }

  function updateApparelOutputs() {
    const kpiEl = document.getElementById("pack-kpis");
    const contEl = document.getElementById("pack-containers");
    if (!kpiEl || !contEl) return;

    const c = readStep3Numbers();
    const cartons = Math.ceil(c.qty / Math.max(1, state.packPcs));
    const cbmPerCarton = (state.packL * state.packW * state.packH) / 1e6;
    const totalCbm = cartons * cbmPerCarton;
    const volAirKg = cartons * ((state.packL * state.packW * state.packH) / 5000);
    const grossKg = c.totalKg + cartons * state.packTare;
    const chargeableAirKg = Math.max(grossKg, volAirKg);

    const fit20Cbm = (totalCbm / 28) * 100;
    const fit20Wt = (grossKg / 24000) * 100;
    const fit40Cbm = (totalCbm / 58) * 100;
    const fit40HcCbm = (totalCbm / 68) * 100;
    const limiting = fit20Wt > fit20Cbm && fit20Wt >= 80 ? "Weights out before volume fills" : "Volume (CBM) governs container space";

    kpiEl.innerHTML = `
      <div class="nk-box">
        <span>Total Cartons &amp; Volume</span>
        <strong>${cartons.toLocaleString("en-IN")} cartons · ${totalCbm.toFixed(2)} CBM</strong>
        <small>Gross Weight: ${Math.round(grossKg).toLocaleString("en-IN")} kg (incl. carton tare)</small>
      </div>
      <div class="nk-box">
        <span>Air Courier Chargeable Wt</span>
        <strong>${Math.round(chargeableAirKg).toLocaleString("en-IN")} kg</strong>
        <small>${volAirKg > grossKg ? "Volumetric L×W×H÷5000 exceeds actual kg" : "Actual gross kg governs"} · ${limiting}</small>
      </div>`;

    const bar = (name, cbmPct, wtPct) => {
      const cap = Math.max(cbmPct, wtPct);
      const cls = cap > 100 ? "is-over" : cap >= 75 ? "is-full" : "";
      return `
        <div class="cont-row">
          <div class="cont-meta">
            <span>${name}</span>
            <span>${cbmPct.toFixed(0)}% Space · ${wtPct.toFixed(0)}% Weight</span>
          </div>
          <div class="cont-track"><div class="cont-fill ${cls}" style="width:${Math.min(100, cap)}%"></div></div>
        </div>`;
    };

    contEl.innerHTML = `
      <div class="cont-bars">
        ${bar("20ft Standard (28 CBM / 24 MT)", fit20Cbm, fit20Wt)}
        ${bar("40ft Standard (58 CBM / 26.5 MT)", fit40Cbm, (grossKg / 26500) * 100)}
        ${bar("40ft High-Cube (68 CBM / 26.5 MT)", fit40HcCbm, (grossKg / 26500) * 100)}
      </div>`;
  }

  // --- NICHE 3: AGRO, DAIRY & COLD-CHAIN ---
  function getAgroRulesForHs(hs, ch) {
    if (ch === "04") {
      return [
        "Mandatory Export Inspection Council (EIC) Health & Veterinary Certificate + APEDA plant approval.",
        "Maintain sealed reefer temperature log (-18°C for butter/cheese/frozen, 0–4°C chilled) at port gate-in.",
        "EU/Gulf markets strictly test antibiotic residues & somatic cell counts—attach NABL batch lab report."
      ];
    }
    if (hs === "1006") {
      return [
        "Verify active DGFT Notification / Minimum Export Price (MEP) & Non-Basmati duty status before booking vessel.",
        "Tricyclazole & Buprofezin pesticide MRL limits in EU (≤0.01 ppm) & US FDA require pre-shipment LC-MS/MS testing.",
        "Phytosanitary Certificate (PSC) from DPPQS + APEDA Basmati/Non-Basmati registration mandatory."
      ];
    }
    if (hs === "0904" || hs === "0910" || ch === "09") {
      return [
        "Spices Board India CRES + Aflatoxin, Sudan Dye & Ethylene Oxide (EtO) lab clearance required for EU/US/Singapore.",
        "Vacuum / moisture-barrier liner bags recommended inside woven PP sacks to prevent monsoon caking."
      ];
    }
    if (ch === "07" || ch === "08" || hs === "1701") {
      return [
        "Check DGFT current export policy for Onion (0703), Sugar (1701), or Mangoes (0804) for quotas/MEP alerts.",
        "Mangoes/fresh produce to US, Japan, or Australia require APEDA-approved VHT / irradiation packhouse clearance."
      ];
    }
    return [
      "Obtain APEDA / Spices Board / MPEDA RCMC plus DPPQS Phytosanitary or EIC Health Certificate before stuffing.",
      "Pre-cool cargo before reefer stuffing—reefer containers maintain temperature, they do not pull down warm loads."
    ];
  }

  function renderAgroPanel(container, hsCtx) {
    const rules = getAgroRulesForHs(hsCtx.hs, hsCtx.ch);
    container.innerHTML = `
      <div class="niche-grid">
        <div class="niche-card">
          <h4>Cold-Chain &amp; Spoilage Risk Simulator</h4>
          <p class="niche-help">Accounts for transit days and biological weight loss / spoilage in dairy, produce, spices, and marine cargo.</p>
          <div class="niche-form">
            <div class="field">
              <label for="agro-temp">Storage Regime</label>
              <select id="agro-temp" class="context-select">
                <option value="chilled" ${state.coldTemp === "chilled" ? "selected" : ""}>Chilled Reefer (0°C to +4°C · Dairy/Produce)</option>
                <option value="frozen" ${state.coldTemp === "frozen" ? "selected" : ""}>Deep Frozen (-18°C to -22°C · Marine/Butter)</option>
                <option value="ambient" ${state.coldTemp === "ambient" ? "selected" : ""}>Controlled Ventilation (+13°C · Onion/Fruit)</option>
              </select>
            </div>
            <div class="field">
              <label for="agro-days">Port-to-Port Transit (Days)</label>
              <input id="agro-days" type="number" min="1" max="90" step="1" value="${state.coldDays}" />
            </div>
            <div class="field">
              <label for="agro-spoil">Spoilage / Moisture Buffer (%)</label>
              <input id="agro-spoil" type="number" min="0" max="40" step="0.5" value="${state.spoilagePct}" />
            </div>
          </div>
          <div class="niche-kpis" id="agro-kpis"></div>
        </div>

        <div class="niche-card">
          <h4>DGFT, MRL &amp; Rejection Risk Rules (HS ${esc(hsCtx.hs)})</h4>
          <ul class="niche-checklist">
            ${rules.map((r) => `<li>${esc(r)}</li>`).join("")}
          </ul>
        </div>
      </div>`;

    document.getElementById("agro-temp")?.addEventListener("change", (e) => {
      state.coldTemp = e.target.value;
      updateAgroOutputs();
    });
    document.getElementById("agro-days")?.addEventListener("input", (e) => {
      state.coldDays = Math.max(1, Number(e.target.value) || 1);
      updateAgroOutputs();
    });
    document.getElementById("agro-spoil")?.addEventListener("input", (e) => {
      state.spoilagePct = Math.max(0, Number(e.target.value) || 0);
      updateAgroOutputs();
    });
    updateAgroOutputs();
  }

  function updateAgroOutputs() {
    const kpiEl = document.getElementById("agro-kpis");
    if (!kpiEl) return;
    const c = readStep3Numbers();
    const lossFactor = Math.min(0.4, state.spoilagePct / 100);
    const salableQty = Math.round(c.qty * (1 - lossFactor));
    const spoilCostInr = c.fobTotalInr * lossFactor;
    const netAfterSpoil = c.marginInr - spoilCostInr;
    const breakEvenMarkup = ((c.costBaseInr / (1 - lossFactor) - c.costBaseInr) / Math.max(1, c.costBaseInr)) * 100;
    const corr = window.PrajnXEco?.getActiveCorridor?.();
    const transitAlert =
      corr && corr.seaDays > state.coldDays
        ? `<div class="niche-status-banner is-warn">
            <strong>Corridor Sea Transit (${corr.seaDays}d to ${esc(corr.name)}) exceeds simulated ${state.coldDays}d shelf-life window</strong>
            <span>Switch to Air Cargo (${corr.airDays}d) or deep-frozen (-18°C) packaging to avoid spoiled cargo claims.</span>
          </div>`
        : corr
          ? `<div class="niche-status-banner is-ok">
              <strong>Corridor Sea Window Feasible: ${corr.seaDays}d sea transit to ${esc(corr.name)}</strong>
              <span>Fits inside your ${state.coldDays}d cold-chain tolerance (${corr.airDays}d express air backup available).</span>
            </div>`
          : "";

    kpiEl.innerHTML = `
      ${transitAlert}
      <div class="nk-box">
        <span>Salable Arrived Units (${state.coldDays}d window)</span>
        <strong>${salableQty.toLocaleString("en-IN")} / ${c.qty.toLocaleString("en-IN")}</strong>
        <small>Spoilage buffer value: -${fmtInr(spoilCostInr)} (${state.spoilagePct}%)</small>
      </div>
      <div class="nk-box">
        <span>Net Profit After Spoilage</span>
        <strong>${fmtInr(netAfterSpoil)}</strong>
        <small>Min markup needed just to break even: ${breakEvenMarkup.toFixed(1)}%</small>
      </div>`;
  }

  // --- NICHE 4: ENGINEERING, AUTO PARTS & METALS (CBAM & WEIGHT CAP) ---
  function renderEngineeringPanel(container, hsCtx) {
    const c = readStep3Numbers();
    const chNum = Number.parseInt(hsCtx.ch, 10);
    const isCbam = [72, 73, 76].includes(chNum);
    const payload20Pct = (c.totalKg / 24000) * 100;
    const overweight = payload20Pct > 100;

    container.innerHTML = `
      <div class="niche-grid">
        <div class="niche-card">
          <h4>Heavy Cargo Payload vs Container Cap</h4>
          <p class="niche-help">Castings, steel fasteners, brassware, auto components &amp; ceramic tiles hit weight limits long before filling container space.</p>
          <div class="niche-status-banner ${overweight ? "is-warn" : "is-ok"}">
            <strong>20ft Payload Utilization: ${payload20Pct.toFixed(0)}% (${Math.round(c.totalKg).toLocaleString("en-IN")} / 24,000 kg)</strong>
            <span>${overweight ? "Exceeds safe 24 MT Indian road &amp; vessel axle payload limit — split across multiple 20ft Heavy-Duty containers." : "Within safe 24 MT 20ft FCL road weight limit. Prefer 20ft boxes over 40ft for dense metals/tiles."}</span>
          </div>
          <ul class="niche-checklist">
            <li><strong>VGM (Verified Gross Mass):</strong> Weighbridge slip is mandatory at Indian port gate-in (SOLAS rule).</li>
            <li><strong>ISPM-15 Fumigated Pallets:</strong> Heat-treated wooden crates with IPPC stamp required to avoid EU/US quarantine holds.</li>
            <li><strong>EN 10204 3.1 / PPAP:</strong> Industrial buyers expect chemical/tensile Mill Test Certificates or Auto PPAP Level 3 dossier.</li>
          </ul>
        </div>

        <div class="niche-card">
          <h4>EU CBAM Carbon Readiness</h4>
          <div class="niche-status-banner ${isCbam ? "is-warn" : "is-info"}">
            <strong>${isCbam ? `CBAM Covered Chapter (HS Ch ${hsCtx.ch} — Iron, Steel or Aluminium)` : `Non-CBAM Chapter (HS Ch ${hsCtx.ch}) — Reference Guide`}</strong>
            <span>${isCbam ? "EU definitive CBAM regime (effective 2026) requires verified embedded CO₂ emissions per tonne from Indian mills/foundries." : "Currently applies to Iron/Steel (Ch 72–73), Aluminium (Ch 76), Cement, Fertilizers &amp; Hydrogen shipped into the EU."}</span>
          </div>
          <ul class="niche-checklist">
            <li><strong>Precursor Emissions Data:</strong> Track Scope 1 furnace/foundry fuel + electricity grid kWh per tonne of finished SKU.</li>
            <li><strong>Accredited Verifier Report:</strong> Without actual verified plant data, EU importers pay steep punitive default CBAM certificate rates.</li>
            <li><strong>EEPC India Engineering Desk:</strong> Eligible for EEPC export awards, MAI exhibition subsidies &amp; RoDTEP remission.</li>
          </ul>
        </div>
      </div>`;
  }

  // --- NICHE 5: PHARMA, AYURVEDA & NUTRACEUTICALS ---
  const PHARMA_REGS = {
    nafdac: {
      name: "Africa / LATAM (NAFDAC Nigeria, PPB Kenya, INVIMA)",
      leadTime: "6–12 months dossier review + plant inspection",
      stability: "ICH Zone IVb (30°C / 75% RH) accelerated (6M) & real-time",
      docs: ["WHO-GMP Certificate & COPP (Certificate of Pharmaceutical Product)", "ACTD Dossier Modules 1–4 + Site Master File", "Certificate of Analysis (CoA) & Bioequivalence (where required)", "Pharmexcil RCMC + CDSCO Export NOC"]
    },
    fda: {
      name: "United States (US FDA — ANDA / DMF / Dietary Supplement)",
      leadTime: "10–18 months (ANDA) · 2–4 months (Dietary Supplement label/FSVP)",
      stability: "ICH Zone II / IVa controlled room temperature stability",
      docs: ["US FDA Facility Registration + US Agent Designation (DUNS)", "Prior Notice filing before every US-bound shipment", "cGMP 21 CFR Part 211 / Part 111 compliance audit", "FSVP (Foreign Supplier Verification Program) importer sign-off"]
    },
    ema: {
      name: "European Union (EU EMA / National Competent Authorities)",
      leadTime: "9–14 months + EU-GMP Written Confirmation (API/Formulation)",
      stability: "ICH Q1A long-term & intermediate stability + Nitrosamine risk assessment",
      docs: ["EU-GMP / Written Confirmation issued by CDSCO (for APIs)", "Certificate of Suitability (CEP) from EDQM for APIs", "EU Qualified Person (QP) batch release agreement", "Serialisation / Falsified Medicines Directive (FMD) artwork"]
    },
    ayush: {
      name: "Ayurveda, Herbal Extracts & Nutraceuticals (AYUSH / FSSAI)",
      leadTime: "1–3 months for CoPP / Free Sale Cert · varies by buyer country",
      stability: "Shelf-life + Heavy Metal (Pb, As, Cd, Hg) & Microbial Limits",
      docs: ["Ministry of AYUSH COPP / Non-Conviction Certificate (herbal medicines)", "Heavy metal, aflatoxin & solvent residue NABL lab certificate", "Non-animal origin / Vegan capsule TSE-BSE declaration", "SHEFEXIL / Pharmexcil RCMC + Free Sale Certificate"]
    }
  };

  function renderPharmaPanel(container, hsCtx) {
    const reg = PHARMA_REGS[state.pharmaReg] || PHARMA_REGS.nafdac;
    container.innerHTML = `
      <div class="niche-grid">
        <div class="niche-card">
          <h4>Regulatory Pathway &amp; Lead-Time Estimator (HS ${esc(hsCtx.hs)})</h4>
          <p class="niche-help">Plan registration timelines, stability chamber batches, and CDSCO/AYUSH approvals before committing buyer delivery dates.</p>
          <div class="niche-form">
            <div class="field">
              <label for="pharma-reg">Target Regulatory Market</label>
              <select id="pharma-reg" class="context-select">
                <option value="nafdac" ${state.pharmaReg === "nafdac" ? "selected" : ""}>Africa / Emerging Markets (NAFDAC / PPB / MOH)</option>
                <option value="fda" ${state.pharmaReg === "fda" ? "selected" : ""}>USA (US FDA · ANDA / Nutraceutical FSVP)</option>
                <option value="ema" ${state.pharmaReg === "ema" ? "selected" : ""}>European Union (EU EMA / EDQM CEP)</option>
                <option value="ayush" ${state.pharmaReg === "ayush" ? "selected" : ""}>Ayurveda &amp; Herbal Exports (AYUSH / FSSAI)</option>
              </select>
            </div>
          </div>
          <div class="niche-kpis">
            <div class="nk-box">
              <span>Typical Approval Lead Time</span>
              <strong>${esc(reg.leadTime)}</strong>
              <small>${esc(reg.name)}</small>
            </div>
            <div class="nk-box">
              <span>Required Stability Zone</span>
              <strong>${esc(reg.stability)}</strong>
              <small>Include batch CoA + Stability Commitment</small>
            </div>
          </div>
        </div>

        <div class="niche-card">
          <h4>Mandatory Dossier Checklist</h4>
          <ul class="niche-checklist">
            ${reg.docs.map((d) => `<li>${esc(d)}</li>`).join("")}
          </ul>
        </div>
      </div>`;

    document.getElementById("pharma-reg")?.addEventListener("change", (e) => {
      state.pharmaReg = e.target.value;
      renderPharmaPanel(container, hsCtx);
    });
  }

  // --- NICHE 6: INDIA FTAs & SERVICES / SAAS (SAC) CALCULATOR ---
  const INDIA_FTAS = [
    { pact: "India–UAE CEPA", markets: "UAE (Gateway to GCC & Africa)", benefit: "0%–5% duty on ~90%+ goods (gems, apparel, food, engineering)", rule: "DGFT CoO (coo.dgft.gov.in) · ~40% India value add" },
    { pact: "India–Australia ECTA", markets: "Australia", benefit: "0% duty immediately on apparel, footwear, leather, textiles, pharma, toys", rule: "Preferential CoO under ECTA · Zero tariff advantage vs China" },
    { pact: "India–EFTA TEPA", markets: "Switzerland, Norway, Iceland, Liechtenstein", benefit: "Tariff elimination across processed foods, machinery, chemicals & pharma", rule: "Signed TEPA framework · verify product-specific phasing" },
    { pact: "ASEAN–India (AIFTA)", markets: "Singapore, Vietnam, Malaysia, Indonesia, Thailand, Philippines", benefit: "Reduced 0%–5% tariff across most industrial & agro HS lines", rule: "Form AI Certificate of Origin via EIA / FIEO / Chambers" },
    { pact: "SAFTA", markets: "Sri Lanka, Bangladesh, Nepal, Bhutan, Maldives", benefit: "0%–5% preferential duty access across South Asia", rule: "SAFTA CoO + 30%–40% domestic value addition" }
  ];

  function renderFtaSaasPanel(container) {
    container.innerHTML = `
      <div class="niche-grid">
        <div class="niche-card">
          <h4>Services, IT &amp; SaaS Export Payout (Zero Freight)</h4>
          <p class="niche-help">For Indian freelancers, agencies, and SaaS startups billing foreign clients under SAC codes with 0% GST LUT.</p>
          <div class="niche-form">
            <div class="field">
              <label for="saas-sac">SAC Service Category</label>
              <select id="saas-sac" class="context-select">
                <option value="998314" ${state.sacCode === "998314" ? "selected" : ""}>998314 · IT Design, Consulting &amp; SaaS Subscriptions</option>
                <option value="998313" ${state.sacCode === "998313" ? "selected" : ""}>998313 · Custom Software &amp; App Development</option>
                <option value="998361" ${state.sacCode === "998361" ? "selected" : ""}>998361 · Digital Marketing &amp; Growth Advisory</option>
                <option value="998391" ${state.sacCode === "998391" ? "selected" : ""}>998391 · CAD, Product &amp; UI/UX Design</option>
              </select>
            </div>
            <div class="field">
              <label for="saas-usd">Client Invoice Amount ($ USD)</label>
              <input id="saas-usd" type="number" min="10" step="50" value="${state.saasUsd}" />
            </div>
            <div class="field">
              <label for="saas-spread">Bank TT Spread + SWIFT (%)</label>
              <input id="saas-spread" type="number" min="0" max="6" step="0.1" value="${state.bankSpreadPct}" />
            </div>
          </div>
          <div class="niche-kpis" id="saas-kpis"></div>
          <ul class="niche-checklist">
            <li><strong>GST LUT (Form RFD-11):</strong> Export services at <strong>0% IGST</strong> when billing foreign currency outside India.</li>
            <li><strong>e-FIRA / FIRC Certificate:</strong> Download electronic Foreign Inward Remittance Advice for every inward payout.</li>
            <li><strong>RBI SOFTEX (via STPI):</strong> Mandatory for custom software development exports (SAC 998313/998314 over threshold).</li>
          </ul>
        </div>

        <div class="niche-card">
          <h4>India Free Trade Agreements (Zero / Low Buyer Duty)</h4>
          <p class="niche-help">Buyers pay lower customs tax when you attach an official Preferential Certificate of Origin from <strong>coo.dgft.gov.in</strong>.</p>
          <div class="fta-list">
            ${INDIA_FTAS.map(
              (f) => `
              <div class="fta-item">
                <div class="fta-top">
                  <strong>${esc(f.pact)}</strong>
                  <span>${esc(f.markets)}</span>
                </div>
                <p>${esc(f.benefit)}</p>
                <small>${esc(f.rule)}</small>
              </div>`
            ).join("")}
          </div>
        </div>
      </div>`;

    document.getElementById("saas-sac")?.addEventListener("change", (e) => {
      state.sacCode = e.target.value;
    });
    document.getElementById("saas-usd")?.addEventListener("input", (e) => {
      state.saasUsd = Math.max(0, Number(e.target.value) || 0);
      updateSaasOutputs();
    });
    document.getElementById("saas-spread")?.addEventListener("input", (e) => {
      state.bankSpreadPct = Math.max(0, Number(e.target.value) || 0);
      updateSaasOutputs();
    });
    updateSaasOutputs();
  }

  function updateSaasOutputs() {
    const el = document.getElementById("saas-kpis");
    if (!el) return;
    const fx = readStep3Numbers().fx;
    const bankInr = state.saasUsd * fx * (1 - state.bankSpreadPct / 100) - 900;
    const modernInr = state.saasUsd * fx * (1 - state.fintechFeePct / 100);
    const savedInr = Math.max(0, modernInr - bankInr);

    el.innerHTML = `
      <div class="nk-box">
        <span>Traditional Bank Wire (TT)</span>
        <strong>${fmtInr(Math.max(0, bankInr))}</strong>
        <small>After ${state.bankSpreadPct}% FX spread + ~₹900 SWIFT fee</small>
      </div>
      <div class="nk-box">
        <span>Virtual FX Account (${state.fintechFeePct}% Fee)</span>
        <strong>${fmtInr(modernInr)}</strong>
        <small>Saves ~${fmtInr(savedInr)} on this invoice · 0% IGST w/ LUT</small>
      </div>`;
  }

  // --------------------------------------------------------------------------
  // 3. Reactive Wiring to Step 3 Inputs, Presets & Active HS Changes
  // --------------------------------------------------------------------------
  function syncFromContext(forceAutoTab = false) {
    const { ch } = readActiveHsContext();
    if (ch !== state.lastCh) {
      state.lastCh = ch;
      state.remissionCustom = null;
      if (!state.userPickedTab || forceAutoTab) {
        state.activeTab = detectNicheForChapter(ch);
        if (workbenchMount) {
          workbenchMount.querySelectorAll("[data-niche-tab]").forEach((b) => {
            const on = b.dataset.nicheTab === state.activeTab;
            b.classList.toggle("is-active", on);
            b.setAttribute("aria-selected", String(on));
          });
        }
      }
    }
    updateCalcAddons();
    renderActiveNicheBody();
  }

  function updateLiveCalculations() {
    updateCalcAddons();
    if (state.activeTab === "d2c") updateD2cOutputs();
    else if (state.activeTab === "apparel") updateApparelOutputs();
    else if (state.activeTab === "agro") updateAgroOutputs();
    else if (state.activeTab === "engineering") renderActiveNicheBody();
    else if (state.activeTab === "fta") updateSaasOutputs();
  }

  document.getElementById("mod-pricing")?.addEventListener("input", (e) => {
    if (e.target.closest("#niche-workbench-mount") || e.target.id === "niche-rem-pct") return;
    updateLiveCalculations();
  });

  document.getElementById("mod-pricing")?.addEventListener("click", (e) => {
    const preset = e.target.closest("[data-preset]");
    if (!preset) return;
    const p = preset.getAttribute("data-preset");
    if (p === "csbv") {
      state.activeTab = "d2c";
      state.userPickedTab = true;
    } else if (p === "reefer") {
      state.activeTab = "agro";
      state.userPickedTab = true;
    }
    setTimeout(() => {
      if (workbenchMount) {
        workbenchMount.querySelectorAll("[data-niche-tab]").forEach((b) => {
          const on = b.dataset.nicheTab === state.activeTab;
          b.classList.toggle("is-active", on);
          b.setAttribute("aria-selected", String(on));
        });
      }
      renderActiveNicheBody();
      updateCalcAddons();
    }, 0);
  });

  const badgeEl = document.getElementById("active-hs-badge");
  if (badgeEl) {
    new MutationObserver(() => {
      state.userPickedTab = false;
      syncFromContext(true);
    }).observe(badgeEl, { childList: true, characterData: true, subtree: true });
  }

  document.addEventListener("prajnx:corridor-change", () => {
    updateLiveCalculations();
  });

  // Boot
  initCalcAddons();
  renderWorkbenchShell();
  syncFromContext(true);
})();
