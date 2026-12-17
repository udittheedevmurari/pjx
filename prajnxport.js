/**
 * PRAJNXPORT — Exporter-Friendly Trade Portal Logic
 * Loads sharded HSN/India-2026 datasets, queries live UN Comtrade
 * Worker endpoints (/api/trade, /api/gap), runs FOB/CIF profit math,
 * and drives guided 4-step navigation + daylight/dark theme switching.
 */

(() => {
  const SHARD_COUNT = 10;
  const DEFAULT_HS = "1006";

  const state = {
    hsItems: [],
    chapters: {},
    partners: {},
    originData: null,
    selected: { c: "1006", d: "Rice", ch: "10", b: "0", g: "0" },
    currency: "USD",
    portCode: "INNSA",
    tradeData: null,
    gapData: null
  };

  // DOM References
  const searchInput = document.getElementById("hs-search");
  const indexStatus = document.getElementById("hs-index-status");
  const suggestionsEl = document.getElementById("hs-suggestions");
  const portSelect = document.getElementById("origin-port");
  const currencySelect = document.getElementById("currency-toggle");
  const currencyBtns = document.querySelectorAll(".currency-btn");
  const chipBtns = document.querySelectorAll(".chip-btn");
  const tabBtns = document.querySelectorAll(".module-tab");
  const tabPanels = document.querySelectorAll(".module-panel");
  const gotoBtns = document.querySelectorAll("[data-goto]");
  const themeToggleBtn = document.getElementById("theme-toggle");
  const themeToggleLabel = document.getElementById("theme-toggle-label");

  const activeBadge = document.getElementById("active-hs-badge");
  const activeTitle = document.getElementById("active-hs-title");
  const activeChapter = document.getElementById("active-hs-chapter");
  const kpiTax = document.getElementById("kpi-tax");
  const kpiPeriod = document.getElementById("kpi-period");
  const kpiExports = document.getElementById("kpi-exports");
  const kpiUnit = document.getElementById("kpi-unit");
  const kpiEpc = document.getElementById("kpi-epc");

  const exportsWrap = document.getElementById("exports-table-wrap");
  const gapWrap = document.getElementById("gap-table-wrap");
  const tradeSourceTag = document.getElementById("trade-source-tag");
  const gapSourceTag = document.getElementById("gap-source-tag");

  const buyerHsRef = document.getElementById("buyer-hs-ref");
  const registryList = document.getElementById("registry-list");
  const checklistEl = document.getElementById("buyer-checklist");
  const checklistProgressEl = document.getElementById("checklist-progress");

  const calcInputs = {
    exworks: document.getElementById("calc-exworks"),
    qty: document.getElementById("calc-qty"),
    weight: document.getElementById("calc-weight"),
    margin: document.getElementById("calc-margin"),
    inland: document.getElementById("calc-inland"),
    cha: document.getElementById("calc-cha"),
    freight: document.getElementById("calc-freight"),
    fx: document.getElementById("calc-fx"),
    insurance: document.getElementById("calc-insurance")
  };

  const presetBtns = document.querySelectorAll("[data-preset]");
  const exportBriefBtn = document.getElementById("export-brief-btn");
  const exportBriefFooterBtn = document.getElementById("export-brief-btn-footer");

  // Theme Switcher (Daylight default / Dark optional)
  function syncThemeLabel() {
    const current = document.documentElement.getAttribute("data-theme") || "light";
    if (themeToggleLabel) {
      themeToggleLabel.textContent = current === "dark" ? "Daylight View" : "Dark View";
    }
  }
  syncThemeLabel();

  themeToggleBtn?.addEventListener("click", () => {
    const current = document.documentElement.getAttribute("data-theme") || "light";
    const next = current === "dark" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", next);
    try {
      localStorage.setItem("prajnxport_theme", next);
    } catch {}
    syncThemeLabel();
  });

  // Formatters
  const fmtUsd = (val) => {
    if (val === null || val === undefined || Number.isNaN(val)) return "—";
    if (val >= 1e9) return `$${(val / 1e9).toFixed(2)}B`;
    if (val >= 1e6) return `$${(val / 1e6).toFixed(2)}M`;
    if (val >= 1e3) return `$${(val / 1e3).toFixed(1)}K`;
    return `$${Number(val).toFixed(2)}`;
  };

  const fmtInr = (val) => {
    if (val === null || val === undefined || Number.isNaN(val)) return "—";
    if (val >= 1e7) return `₹${(val / 1e7).toFixed(2)} Cr`;
    if (val >= 1e5) return `₹${(val / 1e5).toFixed(2)} L`;
    return `₹${Math.round(val).toLocaleString("en-IN")}`;
  };

  const fmtDisplayCurrency = (usdVal, fx = 85) => {
    if (state.currency === "INR") return fmtInr(usdVal * fx);
    return fmtUsd(usdVal);
  };

  const getPartnerName = (code) => {
    const entry = state.partners[String(code)];
    return entry ? entry[1] : `Country ${code}`;
  };

  const getSectorForChapter = (ch) => {
    if (!state.originData) return null;
    const padded = String(ch).padStart(2, "0");
    return (
      state.originData.sectors.find((s) => s.chapters.includes(padded)) ||
      state.originData.defaultSector
    );
  };

  const escapeHtml = (str) =>
    String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");

  // 1. Load Sharded Datasets
  async function loadDatasets() {
    try {
      const shardPromises = Array.from({ length: SHARD_COUNT }, (_, i) =>
        fetch(`data/hs-${i}.json`).then((r) => r.json())
      );

      const [chaptersRes, partnersRes, originRes, ...shards] = await Promise.all([
        fetch("data/chapters.json").then((r) => r.json()),
        fetch("data/partners.json").then((r) => r.json()),
        fetch("data/origin-clusters.json").then((r) => r.json()),
        ...shardPromises
      ]);

      state.chapters = chaptersRes.chapters || {};
      state.partners = partnersRes || {};
      state.originData = originRes;
      state.hsItems = shards.flat();

      if (indexStatus) {
        indexStatus.textContent = `${state.hsItems.length.toLocaleString()} items ready`;
      }

      populatePorts();
      const urlHs = new URLSearchParams(window.location.search).get("hs");
      const initialItem =
        state.hsItems.find((x) => x.c === (urlHs || DEFAULT_HS)) ||
        state.hsItems[0];
      if (initialItem) selectHsItem(initialItem, false);
    } catch (err) {
      if (indexStatus) indexStatus.textContent = "Index offline";
      console.error("Failed to load datasets:", err);
    }
  }

  function populatePorts() {
    if (!portSelect || !state.originData) return;
    portSelect.innerHTML = state.originData.ports
      .map(
        (p) =>
          `<option value="${escapeHtml(p.code)}">${escapeHtml(p.name)} (${escapeHtml(p.code)})</option>`
      )
      .join("");
    portSelect.value = state.portCode;
  }

  // Plain-English Aliases for Everyday Exporters
  const SEARCH_ALIASES = {
    turmeric: "tumeric",
    chilli: "capsicum",
    chili: "capsicum",
    basmati: "1006",
    pharma: "medicaments",
    medicine: "medicaments",
    medicines: "medicaments",
    tablet: "medicaments",
    tablets: "medicaments",
    jewelry: "jewellery",
    shoes: "footwear",
    tshirt: "t-shirts",
    "t-shirt": "t-shirts",
    clothes: "apparel",
    garment: "apparel",
    garments: "apparel",
    mango: "mangoes",
    tile: "ceramic",
    tiles: "ceramic",
    "car parts": "8708",
    "auto parts": "8708",
    brass: "copper",
    bag: "trunks",
    bags: "trunks",
    masala: "0910",
    spices: "0910",
    onion: "onions",
    steel: "iron or steel"
  };

  // 2. Instant HS Autocomplete Search
  function renderSuggestions(query) {
    if (!suggestionsEl) return;
    const q = query.trim().toLowerCase();
    if (!q || !state.hsItems.length) {
      suggestionsEl.hidden = true;
      searchInput?.setAttribute("aria-expanded", "false");
      return;
    }

    const terms = [q];
    for (const [alias, canonical] of Object.entries(SEARCH_ALIASES)) {
      if (q.includes(alias)) terms.push(q.replace(alias, canonical));
    }

    const matches = [];
    for (const item of state.hsItems) {
      const descLower = item.d.toLowerCase();
      const chLower = (state.chapters[item.ch] || "").toLowerCase();
      if (terms.some((t) => item.c.startsWith(t) || descLower.includes(t) || chLower.includes(t))) {
        matches.push(item);
        if (matches.length >= 14) break;
      }
    }

    if (!matches.length) {
      suggestionsEl.innerHTML = `<li role="presentation"><span class="suggestion-item"><span class="suggestion-desc">No matching product found. Try a simpler word like rice, spices, shoes, or a 4-digit HS code.</span></span></li>`;
      suggestionsEl.hidden = false;
      searchInput?.setAttribute("aria-expanded", "true");
      return;
    }

    suggestionsEl.innerHTML = matches
      .map(
        (m) => `
        <li role="presentation">
          <button type="button" class="suggestion-item" role="option" data-code="${escapeHtml(m.c)}">
            <span class="suggestion-main">
              <span class="suggestion-code">HS ${escapeHtml(m.c)}</span>
              <span class="suggestion-desc">${escapeHtml(m.d)}</span>
            </span>
            <span class="suggestion-tax">${escapeHtml(m.b ?? "—")}% Duty · ${escapeHtml(m.g ?? "—")}% GST</span>
          </button>
        </li>`
      )
      .join("");

    suggestionsEl.hidden = false;
    searchInput?.setAttribute("aria-expanded", "true");
  }

  searchInput?.addEventListener("input", (e) => {
    renderSuggestions(e.target.value);
  });

  searchInput?.addEventListener("focus", (e) => {
    const val = e.target.value.trim();
    if (val.includes(" — ")) {
      e.target.select();
    } else if (val) {
      renderSuggestions(val);
    }
  });

  searchInput?.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && suggestionsEl && !suggestionsEl.hidden) {
      suggestionsEl.hidden = true;
      searchInput.setAttribute("aria-expanded", "false");
    }
  });

  suggestionsEl?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-code]");
    if (!btn) return;
    const item = state.hsItems.find((x) => x.c === btn.dataset.code);
    if (item) {
      selectHsItem(item);
      suggestionsEl.hidden = true;
      searchInput?.setAttribute("aria-expanded", "false");
    }
  });

  document.addEventListener("click", (e) => {
    if (!suggestionsEl || suggestionsEl.hidden) return;
    if (!e.target.closest(".context-search-wrap")) {
      suggestionsEl.hidden = true;
      searchInput?.setAttribute("aria-expanded", "false");
    }
  });

  chipBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      const code = btn.dataset.hs;
      const item = state.hsItems.find((x) => x.c === code);
      if (item) selectHsItem(item);
    });
  });

  // 3. Select HS Code & Sync All 4 Modules
  let activeRequestId = 0;

  async function selectHsItem(item, pushUrl = true) {
    state.selected = item;
    if (searchInput) searchInput.value = `${item.c} — ${item.d}`;

    chipBtns.forEach((b) =>
      b.classList.toggle("is-active", b.dataset.hs === item.c)
    );

    if (pushUrl) {
      const url = new URL(window.location.href);
      url.searchParams.set("hs", item.c);
      window.history.replaceState({}, "", url.toString());
    }

    const sector = getSectorForChapter(item.ch);
    if (activeBadge) activeBadge.textContent = `HS ${item.c} · CHAPTER ${item.ch}`;
    if (activeTitle) activeTitle.textContent = item.d;
    if (activeChapter) activeChapter.textContent = state.chapters[item.ch] || sector?.sector || "";
    if (kpiTax) kpiTax.textContent = `${item.b ?? "—"}% Duty · ${item.g ?? "—"}% GST`;
    if (kpiEpc) kpiEpc.textContent = sector?.epc?.name || "FIEO";
    if (buyerHsRef) buyerHsRef.textContent = `HS ${item.c}`;

    renderOriginModule(sector);
    renderRegistries(item, sector);

    const reqId = ++activeRequestId;
    if (kpiExports) kpiExports.textContent = "Checking…";
    if (kpiUnit) kpiUnit.textContent = "—";
    if (exportsWrap) exportsWrap.innerHTML = `<p class="empty-state">Checking top buyer countries for HS ${escapeHtml(item.c)}…</p>`;
    if (gapWrap) gapWrap.innerHTML = `<p class="empty-state">Comparing global demand vs. India's share…</p>`;

    try {
      const tradeRes = await fetch(`/api/trade?hs=${encodeURIComponent(item.c)}`);
      if (reqId !== activeRequestId) return;
      if (!tradeRes.ok) throw new Error(`Trade API HTTP ${tradeRes.status}`);
      const tradeJson = await tradeRes.json();
      state.tradeData = tradeJson;
      renderTradeTable();

      // Polite stagger under UN Comtrade's 1 req/s rate limit on cache miss
      await new Promise((r) => setTimeout(r, 1150));
      if (reqId !== activeRequestId) return;

      const gapRes = await fetch(`/api/gap?hs=${encodeURIComponent(item.c)}`);
      if (reqId !== activeRequestId) return;
      if (!gapRes.ok) throw new Error(`Gap API HTTP ${gapRes.status}`);
      const gapJson = await gapRes.json();
      state.gapData = gapJson;
      renderGapTable();
    } catch (err) {
      if (reqId !== activeRequestId) return;
      if (kpiExports) kpiExports.textContent = "Unavailable";
      const fallbackHtml = `
        <p class="empty-state">
          Live trade numbers are temporarily unavailable (${escapeHtml(err.message)}). You can still check official figures directly on
          <a href="https://tradestat.commerce.gov.in/" target="_blank" rel="noopener" style="color:var(--p-accent-text);text-decoration:underline;">DGFT Tradestat ↗</a>.
        </p>`;
      if (exportsWrap) exportsWrap.innerHTML = fallbackHtml;
      if (gapWrap) gapWrap.innerHTML = fallbackHtml;
    }
  }

  function renderTradeTable() {
    const d = state.tradeData;
    if (!d) return;
    const fx = Number(calcInputs.fx?.value) || 85;

    if (kpiPeriod) kpiPeriod.textContent = d.period || "2024";
    if (kpiExports) kpiExports.textContent = fmtDisplayCurrency(d.worldTotalUsd, fx);
    if (kpiUnit) {
      if (d.avgUnitUsdPerKg) {
        kpiUnit.textContent =
          state.currency === "INR"
            ? `₹${(d.avgUnitUsdPerKg * fx).toFixed(0)} / kg`
            : `$${d.avgUnitUsdPerKg.toFixed(2)} / kg`;
      } else {
        kpiUnit.textContent = "N/A";
      }
    }
    if (tradeSourceTag) tradeSourceTag.textContent = `UN Comtrade · ${d.period}`;

    if (!d.partners?.length) {
      exportsWrap.innerHTML = `<p class="empty-state">No export country breakdown found for HS ${escapeHtml(d.hs)} in ${escapeHtml(d.period)}.</p>`;
      return;
    }

    const maxShare = Math.max(...d.partners.map((p) => p.sharePct), 1);
    exportsWrap.innerHTML = `
      <table class="trade-table">
        <thead>
          <tr>
            <th>Country</th>
            <th class="num">Orders (${escapeHtml(state.currency)})</th>
            <th class="num">India Share</th>
          </tr>
        </thead>
        <tbody>
          ${d.partners
            .slice(0, 12)
            .map(
              (p) => `
            <tr>
              <td>${escapeHtml(getPartnerName(p.code))}</td>
              <td class="num">${escapeHtml(fmtDisplayCurrency(p.usd, fx))}</td>
              <td class="num">
                <span class="share-bar-bg"><span class="share-bar-fill" style="width:${Math.min(100, (p.sharePct / maxShare) * 100).toFixed(1)}%"></span></span>
                ${p.sharePct.toFixed(1)}%
              </td>
            </tr>`
            )
            .join("")}
        </tbody>
      </table>`;
  }

  function renderGapTable() {
    const g = state.gapData;
    if (!g) return;
    const fx = Number(calcInputs.fx?.value) || 85;
    if (gapSourceTag) gapSourceTag.textContent = `Global Demand · ${g.period}`;

    if (!g.markets?.length) {
      gapWrap.innerHTML = `<p class="empty-state">No global import comparison available for HS ${escapeHtml(g.hs)}.</p>`;
      return;
    }

    gapWrap.innerHTML = `
      <table class="trade-table">
        <thead>
          <tr>
            <th>Target Country</th>
            <th class="num">Buys Worldwide</th>
            <th class="num">From India</th>
            <th class="num">Untapped Room</th>
          </tr>
        </thead>
        <tbody>
          ${g.markets
            .map(
              (m) => `
            <tr>
              <td>${escapeHtml(getPartnerName(m.code))}</td>
              <td class="num">${escapeHtml(fmtDisplayCurrency(m.totalImportUsd, fx))}</td>
              <td class="num">${m.indiaSharePct.toFixed(1)}%</td>
              <td class="num" style="color:var(--p-accent-text)">${escapeHtml(fmtDisplayCurrency(m.gapUsd, fx))}</td>
            </tr>`
            )
            .join("")}
        </tbody>
      </table>`;
  }

  // 4. Step 2: Public Registries & Safety Checklist Progress
  function renderRegistries(item, sector) {
    if (!registryList || !state.originData) return;
    const list = [...state.originData.registries];
    const eudamed = state.originData.eudamed;
    if (eudamed && eudamed.chapters.includes(String(item.ch).padStart(2, "0"))) {
      list.unshift({
        country: "European Union (Medical)",
        name: eudamed.name,
        scope: eudamed.scope,
        url: eudamed.url
      });
    }

    registryList.innerHTML = list
      .map(
        (r) => `
      <a class="registry-item" href="${escapeHtml(r.url)}" target="_blank" rel="noopener">
        <div>
          <span class="registry-country">${escapeHtml(r.country)}</span>
          <h4 class="registry-name">${escapeHtml(r.name)}</h4>
          <p class="registry-scope">${escapeHtml(r.scope)}</p>
        </div>
        <span class="registry-arrow" aria-hidden="true">↗</span>
      </a>`
      )
      .join("");
  }

  const CHECKLIST_KEY = "prajnxport_vetting_v1";
  function updateChecklistProgress() {
    if (!checklistEl || !checklistProgressEl) return;
    const boxes = checklistEl.querySelectorAll("input[data-check]");
    const checked = Array.from(boxes).filter((b) => b.checked).length;
    checklistProgressEl.textContent = `${checked} of ${boxes.length} done`;
  }

  function initChecklist() {
    if (!checklistEl) return;
    let saved = {};
    try {
      saved = JSON.parse(localStorage.getItem(CHECKLIST_KEY) || "{}");
    } catch {
      saved = {};
    }
    checklistEl.querySelectorAll("input[data-check]").forEach((cb) => {
      cb.checked = Boolean(saved[cb.dataset.check]);
      cb.addEventListener("change", () => {
        saved[cb.dataset.check] = cb.checked;
        try {
          localStorage.setItem(CHECKLIST_KEY, JSON.stringify(saved));
        } catch {}
        updateChecklistProgress();
      });
    });
    updateChecklistProgress();
  }

  // 5. Step 3: Reactive Price & Profit Calculator
  function recalcPricing() {
    const exw = Math.max(0, Number(calcInputs.exworks?.value) || 0);
    const qty = Math.max(1, Number(calcInputs.qty?.value) || 1);
    const wt = Math.max(0.001, Number(calcInputs.weight?.value) || 0.001);
    const marginPct = Math.max(0, Number(calcInputs.margin?.value) || 0);
    const inland = Math.max(0, Number(calcInputs.inland?.value) || 0);
    const cha = Math.max(0, Number(calcInputs.cha?.value) || 0);
    const freightUsd = Math.max(0, Number(calcInputs.freight?.value) || 0);
    const fx = Math.max(1, Number(calcInputs.fx?.value) || 85);
    const insPct = Math.max(0, Number(calcInputs.insurance?.value) || 0);

    const exwTotalInr = exw * qty;
    const costBaseInr = exwTotalInr + inland + cha;
    const marginInr = costBaseInr * (marginPct / 100);
    const fobTotalInr = costBaseInr + marginInr;
    const fobTotalUsd = fobTotalInr / fx;
    const fobUnitUsd = fobTotalUsd / qty;
    const fobUnitInr = fobTotalInr / qty;

    const cfrUsd = fobTotalUsd + freightUsd;
    const insRate = Math.min(0.15, insPct / 100);
    const cifTotalUsd = cfrUsd / Math.max(0.01, 1 - insRate);
    const insUsd = cifTotalUsd - cfrUsd;
    const cifTotalInr = cifTotalUsd * fx;
    const cifUnitUsd = cifTotalUsd / qty;
    const cifUnitInr = cifTotalInr / qty;

    const totalKg = qty * wt;
    const fclPct = Math.min(999, (totalKg / 26000) * 100);

    const set = (id, txt) => {
      const el = document.getElementById(id);
      if (el) el.textContent = txt;
    };

    set("out-fob-unit", `$${fobUnitUsd.toFixed(2)}`);
    set("out-fob-unit-inr", `₹${fobUnitInr.toFixed(2)} per piece`);
    set("out-cif-unit", `$${cifUnitUsd.toFixed(2)}`);
    set("out-cif-unit-inr", `₹${cifUnitInr.toFixed(2)} per piece`);
    set("out-cost-base", `${fmtInr(costBaseInr)} ($${Math.round(costBaseInr / fx).toLocaleString()})`);
    set("out-margin-val", `${fmtInr(marginInr)} ($${Math.round(marginInr / fx).toLocaleString()})`);
    set("out-fob-total", `$${Math.round(fobTotalUsd).toLocaleString()} (${fmtInr(fobTotalInr)})`);
    set("out-freight-ins", `$${(freightUsd + insUsd).toFixed(0)} ($${freightUsd.toFixed(0)} freight + $${insUsd.toFixed(0)} ins)`);
    set("out-cif-total", `$${Math.round(cifTotalUsd).toLocaleString()} (${fmtInr(cifTotalInr)})`);
    set("out-cargo-load", `${Math.round(totalKg).toLocaleString()} kg (${fclPct.toFixed(0)}% of 20ft FCL)`);
  }

  Object.values(calcInputs).forEach((el) => {
    el?.addEventListener("input", () => {
      recalcPricing();
      if (el === calcInputs.fx) {
        renderTradeTable();
        renderGapTable();
      }
    });
  });

  presetBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      presetBtns.forEach((b) => b.classList.remove("is-selected"));
      btn.classList.add("is-selected");
      const p = btn.dataset.preset;
      if (p === "fcl") {
        calcInputs.qty.value = 20000;
        calcInputs.inland.value = 38000;
        calcInputs.cha.value = 26000;
        calcInputs.freight.value = 1650;
      } else if (p === "lcl") {
        calcInputs.qty.value = 5000;
        calcInputs.inland.value = 16000;
        calcInputs.cha.value = 14000;
        calcInputs.freight.value = 620;
      } else if (p === "air") {
        calcInputs.qty.value = 500;
        calcInputs.inland.value = 6500;
        calcInputs.cha.value = 9500;
        calcInputs.freight.value = 1450;
      }
      recalcPricing();
    });
  });

  // 6. Step 4: Sourcing Hubs & Paperwork
  function renderOriginModule(sector) {
    if (!sector) return;
    const epcTag = document.getElementById("origin-epc-tag");
    const sectorDesc = document.getElementById("origin-sector-desc");
    const clusterList = document.getElementById("cluster-list");
    const epcBox = document.getElementById("epc-box");
    const expoList = document.getElementById("expo-list");
    const complianceList = document.getElementById("compliance-list");

    if (epcTag) epcTag.textContent = sector.epc.name;
    if (sectorDesc) sectorDesc.textContent = `${sector.sector} — major Indian sourcing hubs and nearest ports.`;

    if (clusterList) {
      clusterList.innerHTML = sector.clusters
        .map(
          (cl) => `
        <div class="cluster-item">
          <div class="cluster-top">
            <span class="cluster-place">${escapeHtml(cl.district)}, ${escapeHtml(cl.state)}</span>
            <div class="cluster-badges">
              ${cl.gi ? `<span class="badge-gi">GI CERTIFIED</span>` : ""}
              <span class="badge-port">${escapeHtml(cl.port)}</span>
            </div>
          </div>
          <p class="cluster-prod">${escapeHtml(cl.product)}</p>
        </div>`
        )
        .join("");
    }

    if (epcBox) {
      epcBox.innerHTML = `
        <div>
          <strong>${escapeHtml(sector.epc.name)}</strong>
          <span>${escapeHtml(sector.epc.full)}</span>
        </div>
        <a class="btn-epc" href="${escapeHtml(sector.epc.url)}" target="_blank" rel="noopener">Visit Board ↗</a>`;
    }

    if (expoList) {
      expoList.innerHTML = sector.expos.map((ex) => `<li>${escapeHtml(ex)}</li>`).join("");
    }

    if (complianceList) {
      complianceList.innerHTML = sector.compliance.map((c) => `<li>${escapeHtml(c)}</li>`).join("");
    }
  }

  // 7. Guided Step Navigation, Currency & Export Plan Download
  function switchToTab(targetId, scrollIntoView = false) {
    tabBtns.forEach((b) => {
      const active = b.dataset.tab === targetId;
      b.classList.toggle("is-active", active);
      b.setAttribute("aria-selected", String(active));
    });
    tabPanels.forEach((panel) => {
      const active = panel.id === targetId;
      panel.classList.toggle("is-active", active);
      panel.hidden = !active;
    });
    if (scrollIntoView) {
      document.getElementById("portal-steps")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  tabBtns.forEach((btn) => {
    btn.addEventListener("click", () => switchToTab(btn.dataset.tab, false));
  });

  gotoBtns.forEach((btn) => {
    btn.addEventListener("click", () => switchToTab(btn.dataset.goto, true));
  });

  portSelect?.addEventListener("change", (e) => {
    state.portCode = e.target.value;
    const tag = document.getElementById("calc-port-tag");
    if (tag) tag.textContent = state.portCode;
  });

  function setCurrency(nextCurrency) {
    state.currency = nextCurrency;
    if (currencySelect) currencySelect.value = nextCurrency;
    currencyBtns.forEach((b) => b.classList.toggle("is-active", b.dataset.currency === nextCurrency));
    renderTradeTable();
    renderGapTable();
  }

  currencyBtns.forEach((btn) => {
    btn.addEventListener("click", () => setCurrency(btn.dataset.currency));
  });

  currencySelect?.addEventListener("change", (e) => {
    setCurrency(e.target.value);
  });

  function downloadExportPlan() {
    const item = state.selected;
    const sector = getSectorForChapter(item.ch);
    const lines = [
      `# PRAJNXPORT — Exporter Action Plan`,
      `Generated: ${new Date().toISOString().slice(0, 10)}`,
      ``,
      `## 1. Product Summary`,
      `- **Product / HS Code:** ${item.c} — ${item.d}`,
      `- **Category:** ${state.chapters[item.ch] || ""}`,
      `- **India Import Duty / GST:** ${item.b ?? "—"}% / ${item.g ?? "—"}%`,
      `- **Indian Port Selected:** ${state.portCode}`,
      `- **Support Board:** ${sector?.epc?.name || "FIEO"} (${sector?.epc?.url || ""})`,
      ``,
      `## 2. Export Quote Calculation`,
      `- **FOB Price at Indian Port:** ${document.getElementById("out-fob-unit")?.textContent || "—"} (${document.getElementById("out-fob-unit-inr")?.textContent || ""})`,
      `- **CIF Price at Buyer Port:** ${document.getElementById("out-cif-unit")?.textContent || "—"} (${document.getElementById("out-cif-unit-inr")?.textContent || ""})`,
      `- **Total FOB Order Value:** ${document.getElementById("out-fob-total")?.textContent || "—"}`,
      `- **Total CIF Buyer Value:** ${document.getElementById("out-cif-total")?.textContent || "—"}`,
      `- **Estimated Profit:** ${document.getElementById("out-margin-val")?.textContent || "—"}`,
      ``,
      `## 3. Top Buying Countries (UN Comtrade ${state.tradeData?.period || "2024"})`,
      ...(state.tradeData?.partners?.slice(0, 6).map(
        (p) => `- ${getPartnerName(p.code)}: ${fmtUsd(p.usd)} (${p.sharePct}%)`
      ) || ["- View live data on https://prajnx.com/prajnxport"]),
      ``,
      `## 4. Required Export Documents`,
      ...(sector?.compliance?.map((c) => `- [ ] ${c}`) || []),
      ``,
      `---`,
      `Prepared on PrajnXport (https://prajnx.com/prajnxport)`
    ];

    const blob = new Blob([lines.join("\n")], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `prajnxport-hs-${item.c}-plan.md`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  exportBriefBtn?.addEventListener("click", downloadExportPlan);
  exportBriefFooterBtn?.addEventListener("click", downloadExportPlan);

  // Boot
  initChecklist();
  recalcPricing();
  loadDatasets();
})();
