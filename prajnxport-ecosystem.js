/**
 * PRAJNXPORT — Connected Expert Export Ecosystem Engine
 *
 * Unifies Steps 1–5 around two persistent contexts:
 *  1. Active Trade Corridor (Origin Indian Port × Destination Market)
 *     -> FTA tariff edge, Rules of Origin, Sea/Air transit days, EPC/PCFC financing cost,
 *        Destination Non-Tariff Barriers (US FDA, EU CBAM/RASFF, Saudi SABER, UAE ESMA, CARM),
 *        and Sanctions/ECGC screening links.
 *  2. Persistent Export Deal Room (localStorage)
 *     -> Pins Product (HS) + Indian Supplier (Step 5) + Corridor (Step 1) + Foreign Buyer (Step 2)
 *        + Costing (Step 3) across stages (Researching -> Sample Sent -> Quoted -> L/C -> Shipped).
 */

(() => {
  const STORAGE_CORRIDOR = "prajnxport_corridor_v1";
  const STORAGE_DEALS = "prajnxport_deals_v1";

  const esc = (s) =>
    String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");

  const CORRIDORS = {
    AE: {
      iso: "AE",
      name: "United Arab Emirates",
      port: "Jebel Ali / Dubai",
      seaDays: 6,
      airDays: 1,
      fta: "India–UAE CEPA (Active)",
      ftaEdge: "0%–5% preferential import duty on 90%+ Indian lines (vs 5% GCC MFN)",
      roo: "CTH + 40% India Value Addition · Apply via DGFT CoO Portal",
      riskBand: "ECGC Open Cover (A1)",
      barriers: [
        "ESMA / MoIAT conformity for electronics, toys, cosmetics & food labels (Arabic + English).",
        "Emirates Halal certification mandatory for food/dairy/meat & gelatin-bearing nutra.",
        "Commercial Invoice & Origin Cert attested if requested by buyer L/C."
      ]
    },
    US: {
      iso: "US",
      name: "United States",
      port: "Newark / Los Angeles",
      seaDays: 28,
      airDays: 3,
      fta: "MFN Tariff Regime (GSP expired)",
      ftaEdge: "Check US CBP Section 301 China differential (India holds 7.5%–25% tariff advantage vs CN)",
      roo: "Non-Preferential CoO + Marking of Origin ('Made in India')",
      riskBand: "ECGC Low Risk (A1)",
      barriers: [
        "ISF (10+2) security filing must be submitted 24h before ocean vessel sails India.",
        "Food, Agro, Pharma & Nutra require US FDA Facility Registration + Prior Notice + FSVP Importer.",
        "ISPM-15 heat-treated fumigated pallets mandatory for all wooden crating."
      ]
    },
    EU: {
      iso: "EU",
      name: "European Union",
      port: "Rotterdam / Hamburg",
      seaDays: 24,
      airDays: 2,
      fta: "EU MFN / GSP Standard",
      ftaEdge: "REX self-certification where GSP eligible; check MFN rate on TARIC by HS6",
      roo: "REX Registered Exporter statement on invoice (for GSP goods)",
      riskBand: "ECGC Low Risk (A1)",
      barriers: [
        "EU CBAM (Definitive 2026): Verified embedded CO₂ report mandatory for Iron/Steel (Ch 72–73) & Aluminium (Ch 76).",
        "RASFF & TRACES: Ultra-strict pesticide MRL (≤0.01 ppm) & Ethylene Oxide (EtO) lab clearance for spices/rice/dairy.",
        "REACH AZO-free dye / CE Marking for textiles, chemicals, machinery & footwear."
      ]
    },
    UK: {
      iso: "UK",
      name: "United Kingdom",
      port: "Felixstowe / London Gateway",
      seaDays: 23,
      airDays: 2,
      fta: "UK DCTS (Developing Countries Trading Scheme)",
      ftaEdge: "Reduced / 0% DCTS tariff across eligible apparel, textiles, agri & light engineering",
      roo: "UK DCTS Origin Declaration on Commercial Invoice (Rule of Origin 30%–40% VA)",
      riskBand: "ECGC Low Risk (A1)",
      barriers: [
        "UK Border Target Operating Model (BTOM) IPAFFS pre-notification + Phytosanitary/Health cert for food.",
        "UKCA / CE marking recognized for electricals, machinery & PPE.",
        "Ensure UK EORI number is printed on buyer consignee block."
      ]
    },
    AU: {
      iso: "AU",
      name: "Australia",
      port: "Sydney / Melbourne",
      seaDays: 19,
      airDays: 2,
      fta: "IndAus ECTA (Active · Zero Duty)",
      ftaEdge: "0% customs duty immediately on 96%+ Indian goods (apparel, textiles, leather, pharma, engineering)",
      roo: "ECTA Preferential CoO via DGFT Common Digital Platform (coo.dgft.gov.in)",
      riskBand: "ECGC Low Risk (A1)",
      barriers: [
        "DAFF BICON strict biosecurity: cleanliness declaration + BMSB seasonal stink-bug fumigation (Sep–Apr) for machinery/vehicles.",
        "Zero-tolerance contamination rules on agricultural grains, spices & timber packaging."
      ]
    },
    SA: {
      iso: "SA",
      name: "Saudi Arabia",
      port: "Jeddah / Dammam",
      seaDays: 9,
      airDays: 1,
      fta: "GCC MFN (India–GCC FTA pending)",
      ftaEdge: "Standard 5%–15% GCC tariff · check SABER HS duty rate & Vision 2030 local demand",
      roo: "Chamber-attested CoO + Commercial Invoice",
      riskBand: "ECGC Open Cover (A1)",
      barriers: [
        "Mandatory SABER Portal Product & Shipment Certificate of Conformity (PCoC + SCoC) BEFORE dispatch.",
        "SFDA approval required for food, cosmetics, pharma & medical devices + Arabic ingredient label.",
        "SASO energy/water efficiency badges for appliances, tiles & industrial fittings."
      ]
    },
    CA: {
      iso: "CA",
      name: "Canada",
      port: "Montreal / Vancouver",
      seaDays: 30,
      airDays: 3,
      fta: "GPT / MFN Regime",
      ftaEdge: "Matched directly with 20,409 verified 2024 Canada ISED importing companies in Step 2",
      roo: "Commercial Invoice Origin Declaration ('Made in India')",
      riskBand: "ECGC Low Risk (A1)",
      barriers: [
        "CBSA CARM (Assessment & Revenue Management) digital importer registration required for customs release.",
        "CFIA Safe Food for Canadians (SFCR) license required by buyer for food, dairy, honey & spices.",
        "Bilingual English + French consumer packaging labels for retail SKUs."
      ]
    },
    SG: {
      iso: "SG",
      name: "Singapore",
      port: "PSA Singapore",
      seaDays: 8,
      airDays: 1,
      fta: "ASEAN–India AIFTA + CECA",
      ftaEdge: "0%–5% preferential duty + Regional Transshipment Hub into SE Asia",
      roo: "Form AI Preferential Certificate of Origin via EIA / FIEO / DGFT",
      riskBand: "ECGC Low Risk (A1)",
      barriers: [
        "Singapore Food Agency (SFA) pre-import lab testing for spices, dairy & processed food.",
        "TradeNet Advance Electronic Customs Declaration handled by buyer's Singapore broker."
      ]
    },
    CH: {
      iso: "CH",
      name: "Switzerland & EFTA",
      port: "Basel / Zurich",
      seaDays: 25,
      airDays: 2,
      fta: "India–EFTA TEPA (Signed)",
      ftaEdge: "Preferential industrial, chemical, pharma & processed-food access across CH/NO/IS/LI",
      roo: "TEPA Origin Declaration · Verify tariff phase-in schedule on DGFT",
      riskBand: "ECGC Low Risk (A1)",
      barriers: [
        "Strict Swiss BLV food/pharma quality checks + German/French/Italian retail labeling.",
        "REACH-aligned chemical & heavy-metal thresholds for textiles, brass & pharmaceuticals."
      ]
    },
    JP: {
      iso: "JP",
      name: "Japan",
      port: "Tokyo / Yokohama",
      seaDays: 17,
      airDays: 2,
      fta: "India–Japan CEPA (Active)",
      ftaEdge: "0%–4% preferential duty on marine products, textiles, spices, chemicals & auto parts",
      roo: "CEPA Certificate of Origin via EIA / Textiles Committee / FIEO",
      riskBand: "ECGC Low Risk (A1)",
      barriers: [
        "MHLW Positive List pesticide MRL inspection on every agro/spice/marine consignment.",
        "JIS / strict cosmetic & defect AQL tolerances expected by Japanese trading houses (Sogo Shosha)."
      ]
    },
    NG: {
      iso: "NG",
      name: "Nigeria & West Africa",
      port: "Lagos (Apapa / Tin Can)",
      seaDays: 32,
      airDays: 3,
      fta: "ECOWAS CET MFN",
      ftaEdge: "Strong price/volume competitiveness on generic pharma, machinery, textiles & agro",
      roo: "Chamber CoO + Form M & SONCAP / NAFDAC tracking",
      riskBand: "Use Confirmed Irrevocable L/C + ECGC Cover (B1/C)",
      barriers: [
        "Mandatory SONCAP Product Certificate (engineering/tiles/consumer goods) OR NAFDAC Registration (pharma/food).",
        "Buyer must open Nigerian Central Bank Form M + PAAR prior to shipment arrival.",
        "Insist on Confirmed Irrevocable L/C at Sight or 50%+ Advance + ECGC Specific Buyer Cover."
      ]
    }
  };

  // Partner code / name mapping for Step 1 click-to-corridor lock
  const PARTNER_TO_ISO = {
    "784": "AE", "842": "US", "826": "UK", "276": "EU", "528": "EU", "250": "EU",
    "380": "EU", "724": "EU", "56": "EU", "36": "AU", "682": "SA", "124": "CA",
    "702": "SG", "756": "CH", "392": "JP", "566": "NG"
  };

  function getDgftAlertForHs(hs, ch) {
    const c = Number.parseInt(ch, 10);
    if (hs === "1006") return { status: "NOTIFICATION WATCH", note: "Rice exports: confirm active DGFT MEP / export duty / white-vs-parboiled policy before vessel booking." };
    if (hs === "0703" || hs === "1701") return { status: "RESTRICTED / QUOTA WATCH", note: "Onion & Sugar carry active DGFT Minimum Export Price (MEP) or quantitative quota caps—check latest DGFT Trade Notice." };
    if (c === 4) return { status: "EIC & DAIRY MONITORING", note: "Milk & dairy (Ch 04) require EIC Health Certificate, NDDB registration & cold-chain inspection." };
    if (c === 30) return { status: "CDSCO + iVEDA TRACEABILITY", note: "Formulations require valid manufacturing license, Pharmexcil RCMC, and QR/barcode serialization on secondary/tertiary packs." };
    if (c === 72 || c === 73 || c === 76) return { status: "QCO + EU CBAM TRACK", note: "Verify BIS QCO compliance & prepare plant carbon-intensity sheet if shipping to EU." };
    return { status: "FREE EXPORT (ITC-HS)", note: "Freely exportable under India Foreign Trade Policy with valid IEC, AD Code & GST LUT." };
  }

  let activeCorridorIso = "AE";
  let deals = [];
  let draftDeal = {
    id: "",
    title: "",
    hs: "1006",
    product: "Rice",
    corridor: "AE",
    port: "INNSA",
    supplier: "",
    supplierLoc: "",
    supplierContact: "",
    buyer: "",
    buyerLoc: "",
    stage: "Researching",
    fobTotal: "$20,160",
    cifTotal: "$21,920",
    updatedAt: ""
  };

  try {
    const savedC = localStorage.getItem(STORAGE_CORRIDOR);
    if (savedC && CORRIDORS[savedC]) activeCorridorIso = savedC;
    const savedDeals = JSON.parse(localStorage.getItem(STORAGE_DEALS) || "[]");
    if (Array.isArray(savedDeals)) deals = savedDeals;
  } catch {}

  const destSelect = document.getElementById("dest-country");

  function getActiveCorridor() {
    return CORRIDORS[activeCorridorIso] || CORRIDORS.AE;
  }

  function setCorridor(iso, scrollStepBanner = false) {
    if (!CORRIDORS[iso]) return;
    activeCorridorIso = iso;
    draftDeal.corridor = iso;
    if (destSelect && destSelect.value !== iso) destSelect.value = iso;
    try {
      localStorage.setItem(STORAGE_CORRIDOR, iso);
    } catch {}
    renderCorridorEverywhere();
    renderDealRoomBar();
    document.dispatchEvent(new CustomEvent("prajnx:corridor-change", { detail: getActiveCorridor() }));
    if (scrollStepBanner) {
      document.getElementById("eco-corridor-banner")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }

  function getContextSnapshot() {
    const badge = document.getElementById("active-hs-badge")?.textContent || "HS 1006 · CHAPTER 10";
    const title = document.getElementById("active-hs-title")?.textContent?.trim() || "Rice";
    const hsM = badge.match(/HS\s+(\d{4,6})/i);
    const chM = badge.match(/CHAPTER\s+(\d{1,2})/i);
    const hs = hsM ? hsM[1] : "1006";
    const ch = chM ? chM[1].padStart(2, "0") : hs.slice(0, 2);
    const port = document.getElementById("origin-port")?.value || "INNSA";
    return { hs, ch, title, port, corridor: getActiveCorridor() };
  }

  // Estimate EPC / PCFC export working capital interest cost over credit cycle
  function getFinancingSummary() {
    const corr = getActiveCorridor();
    const num = (id, fb) => {
      const v = Number(document.getElementById(id)?.value);
      return Number.isFinite(v) ? v : fb;
    };
    const exw = Math.max(0, num("calc-exworks", 72));
    const qty = Math.max(1, num("calc-qty", 20000));
    const inland = Math.max(0, num("calc-inland", 38000));
    const cha = Math.max(0, num("calc-cha", 26000));
    const marginPct = Math.max(0, num("calc-margin", 14));
    const fx = Math.max(1, num("calc-fx", 85));
    const costBaseInr = exw * qty + inland + cha;
    const fobInr = costBaseInr * (1 + marginPct / 100);

    const terms = document.getElementById("quote-terms")?.value || "";
    let creditDays = corr.seaDays + 14; // default pre-shipment + transit
    if (terms.includes("100% Advance")) creditDays = 10;
    else if (terms.includes("50% Advance")) creditDays = Math.round(corr.seaDays * 0.5 + 10);
    else if (terms.includes("L/C")) creditDays = corr.seaDays + 30;
    else creditDays = corr.seaDays + 21;

    const annualRatePct = 8.75; // Typical Rupee EPC / PCFC net rate benchmark
    const interestInr = costBaseInr * (annualRatePct / 100) * (creditDays / 365);
    return { creditDays, annualRatePct, interestInr, interestUsd: interestInr / fx, fobInr };
  }

  // --------------------------------------------------------------------------
  // Render Corridor Integrations Across Steps 1, 2, 3, and 4
  // --------------------------------------------------------------------------
  function renderCorridorEverywhere() {
    const { hs, ch, title, port, corridor } = getContextSnapshot();
    const dgft = getDgftAlertForHs(hs, ch);

    // Step 1 Corridor Banner
    const step1El = document.getElementById("eco-corridor-banner");
    if (step1El) {
      step1El.innerHTML = `
        <div class="eco-corridor-main">
          <div>
            <span class="eco-kicker">ACTIVE TRADE CORRIDOR · ${esc(port)} → ${esc(corridor.port.toUpperCase())} (${esc(corridor.iso)})</span>
            <h4 class="eco-corridor-title">${esc(title.split(/[;,]/)[0])} into ${esc(corridor.name)}</h4>
            <p class="eco-corridor-sub"><strong>${esc(corridor.fta)}:</strong> ${esc(corridor.ftaEdge)} · <em>${esc(corridor.roo)}</em></p>
          </div>
          <div class="eco-corridor-pills">
            <span class="eco-pill">Sea: ~${corridor.seaDays}d</span>
            <span class="eco-pill">Air: ${corridor.airDays}d</span>
            <span class="eco-pill ${corridor.riskBand.includes("B1") ? "is-warn" : ""}">${esc(corridor.riskBand)}</span>
          </div>
        </div>`;
    }

    // Step 2 Sanctions & Credit Risk Strip
    const step2El = document.getElementById("eco-sanctions-bar");
    if (step2El) {
      const buyerQ = encodeURIComponent(draftDeal.buyer || corridor.name);
      step2El.innerHTML = `
        <div class="eco-screening-strip">
          <div>
            <span class="eco-kicker">SANCTIONS &amp; CREDIT SCREENING · ${esc(corridor.name.toUpperCase())}</span>
            <p class="eco-corridor-sub"><strong>Payment Advice:</strong> ${esc(corridor.riskBand)} · Always run denied-party check before sharing proforma or shipping goods.</p>
          </div>
          <div class="eco-screen-links">
            <a href="https://sanctionssearch.ofac.treas.gov/" target="_blank" rel="noopener noreferrer">US OFAC Check ↗</a>
            <a href="https://www.sanctionsmap.eu/" target="_blank" rel="noopener noreferrer">EU / UN Sanctions ↗</a>
            <a href="https://www.ecgc.in/" target="_blank" rel="noopener noreferrer">ECGC India Cover ↗</a>
            <a href="https://www.google.com/search?q=${buyerQ}+import+company+reviews" target="_blank" rel="noopener noreferrer">Web Due Diligence ↗</a>
          </div>
        </div>`;
    }

    // Step 4 Non-Tariff Barriers & DGFT Policy Panel
    const step4El = document.getElementById("eco-step4-barriers");
    if (step4El) {
      step4El.innerHTML = `
        <div class="eco-barriers-card">
          <div class="eco-barriers-head">
            <div>
              <span class="eco-kicker">CORRIDOR NON-TARIFF BARRIERS &amp; DGFT EXPORT POLICY</span>
              <h4 class="eco-corridor-title">Customs &amp; Regulatory Gatekeepers: India (${esc(hs)}) → ${esc(corridor.name)}</h4>
            </div>
            <span class="eco-policy-pill">${esc(dgft.status)}</span>
          </div>
          <p class="eco-dgft-note"><strong>Indian DGFT Policy:</strong> ${esc(dgft.note)}</p>
          <ul class="niche-checklist">
            ${corridor.barriers.map((b) => `<li>${esc(b)}</li>`).join("")}
          </ul>
        </div>`;
    }

    // Update Step 3 corridor route & financing readout if rendered
    const fin = getFinancingSummary();
    const finEl = document.getElementById("out-fin-cost");
    const routeEl = document.getElementById("niche-corridor-tag");
    if (routeEl) routeEl.textContent = `${port} → ${corridor.iso} (${corridor.seaDays}d Sea / ${corridor.airDays}d Air)`;
    if (finEl) finEl.textContent = `-${Math.round(fin.interestInr).toLocaleString("en-IN")} ₹ (${fin.creditDays}d @ ${fin.annualRatePct}% EPC)`;
  }

  // Highlight clickable partner rows in Step 1 & wire click-to-select corridor
  function wireStep1CorridorClicks() {
    document.getElementById("mod-market")?.addEventListener("click", (e) => {
      const tr = e.target.closest("tr[data-partner-iso]");
      if (!tr) return;
      const iso = tr.getAttribute("data-partner-iso");
      if (iso && CORRIDORS[iso]) {
        setCorridor(iso, true);
      }
    });
  }

  // --------------------------------------------------------------------------
  // Connected Deal Room (Step 5 Supplier + Step 2 Buyer + Step 3 Quote + Stages)
  // --------------------------------------------------------------------------
  function syncDraftFromDom() {
    const ctx = getContextSnapshot();
    draftDeal.hs = ctx.hs;
    draftDeal.product = ctx.title.split(/[;,]/)[0].trim();
    draftDeal.port = ctx.port;
    draftDeal.corridor = ctx.corridor.iso;
    draftDeal.fobTotal = document.getElementById("out-fob-total")?.textContent?.trim() || draftDeal.fobTotal;
    draftDeal.cifTotal = document.getElementById("out-cif-total")?.textContent?.trim() || draftDeal.cifTotal;
    const qBuyer = document.getElementById("quote-buyer")?.value?.trim();
    if (qBuyer) draftDeal.buyer = qBuyer;
    const qSeller = document.getElementById("quote-seller")?.value?.trim();
    if (qSeller && !draftDeal.supplier) draftDeal.supplier = qSeller;
  }

  function renderDealRoomBar() {
    const mount = document.getElementById("eco-deal-room-mount");
    if (!mount) return;
    syncDraftFromDom();
    const c = getActiveCorridor();

    mount.innerHTML = `
      <div class="deal-bar">
        <div class="deal-bar-summary">
          <div class="deal-pill-tag">ACTIVE EXPORT DEAL ROOM</div>
          <div class="deal-meta-grid">
            <span><strong>Product:</strong> HS ${esc(draftDeal.hs)} · ${esc(draftDeal.product)}</span>
            <span><strong>Corridor:</strong> ${esc(draftDeal.port)} → ${esc(c.iso)} (${c.seaDays}d)</span>
            <span><strong>Supplier:</strong> ${esc(draftDeal.supplier || "Not pinned (Pick in Step 5)")}</span>
            <span><strong>Buyer:</strong> ${esc(draftDeal.buyer || "Not pinned (Pick in Step 2)")}</span>
          </div>
        </div>
        <div class="deal-bar-controls">
          <label for="deal-stage-sel" class="sr-only">Deal Stage</label>
          <select id="deal-stage-sel" class="deal-select">
            ${["Researching", "Sample Sent", "Quoted", "L/C Opened", "Shipped"]
              .map((st) => `<option value="${st}" ${draftDeal.stage === st ? "selected" : ""}>Stage: ${st}</option>`)
              .join("")}
          </select>
          <button type="button" class="deal-btn deal-btn--primary" id="btn-save-deal">Save Deal (${deals.length})</button>
          <button type="button" class="deal-btn" id="btn-toggle-deals">Pipeline ▾</button>
        </div>
      </div>

      <div class="deal-drawer" id="deal-drawer" hidden>
        <div class="deal-drawer-head">
          <strong>Saved Export Deal Pipeline</strong>
          <span class="deal-drawer-hint">Pinned combinations of HS Product, Indian Supplier, Destination Corridor &amp; Foreign Buyer</span>
        </div>
        <div id="deal-list-wrap"></div>
      </div>`;

    document.getElementById("deal-stage-sel")?.addEventListener("change", (e) => {
      draftDeal.stage = e.target.value;
    });

    document.getElementById("btn-save-deal")?.addEventListener("click", () => {
      syncDraftFromDom();
      const dealObj = {
        ...draftDeal,
        id: draftDeal.id || `D-${Date.now().toString(36).toUpperCase()}`,
        updatedAt: new Date().toISOString().slice(0, 10)
      };
      const idx = deals.findIndex((d) => d.id === dealObj.id);
      if (idx >= 0) deals[idx] = dealObj;
      else deals.unshift(dealObj);
      deals = deals.slice(0, 20);
      draftDeal.id = dealObj.id;
      try {
        localStorage.setItem(STORAGE_DEALS, JSON.stringify(deals));
      } catch {}
      renderDealRoomBar();
      const drawer = document.getElementById("deal-drawer");
      if (drawer) {
        drawer.hidden = false;
        renderSavedDealsList();
      }
    });

    document.getElementById("btn-toggle-deals")?.addEventListener("click", () => {
      const drawer = document.getElementById("deal-drawer");
      if (!drawer) return;
      drawer.hidden = !drawer.hidden;
      if (!drawer.hidden) renderSavedDealsList();
    });
  }

  function renderSavedDealsList() {
    const wrap = document.getElementById("deal-list-wrap");
    if (!wrap) return;
    if (!deals.length) {
      wrap.innerHTML = `<p class="deal-empty">No deals saved yet. Pin a Supplier in Step 5 or Buyer in Step 2, check your quote in Step 3, and click <strong>Save Deal</strong>.</p>`;
      return;
    }
    wrap.innerHTML = deals
      .map(
        (d, i) => `
      <div class="deal-row">
        <div>
          <strong>HS ${esc(d.hs)} · ${esc(d.product)} → ${esc(d.corridor)}</strong>
          <span class="deal-row-badge">${esc(d.stage)}</span>
          <p>Supplier: ${esc(d.supplier || "—")} · Buyer: ${esc(d.buyer || "—")} · CIF: ${esc(d.cifTotal)}</p>
        </div>
        <div class="deal-row-actions">
          <button type="button" class="deal-btn" data-load-deal="${i}">Load</button>
          <button type="button" class="deal-btn" data-del-deal="${i}">Remove</button>
        </div>
      </div>`
      )
      .join("");

    wrap.querySelectorAll("[data-load-deal]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const d = deals[Number(btn.getAttribute("data-load-deal"))];
        if (!d) return;
        draftDeal = { ...d };
        if (d.corridor) setCorridor(d.corridor);
        const qb = document.getElementById("quote-buyer");
        if (qb && d.buyer) {
          qb.value = [d.buyer, d.buyerLoc].filter(Boolean).join(", ");
          qb.dispatchEvent(new Event("input", { bubbles: true }));
        }
        renderDealRoomBar();
      });
    });

    wrap.querySelectorAll("[data-del-deal]").forEach((btn) => {
      btn.addEventListener("click", () => {
        deals.splice(Number(btn.getAttribute("data-del-deal")), 1);
        try {
          localStorage.setItem(STORAGE_DEALS, JSON.stringify(deals));
        } catch {}
        renderSavedDealsList();
        const saveBtn = document.getElementById("btn-save-deal");
        if (saveBtn) saveBtn.textContent = `Save Deal (${deals.length})`;
      });
    });
  }

  function pinBuyer(name, loc = "") {
    draftDeal.buyer = name;
    draftDeal.buyerLoc = loc;
    const qb = document.getElementById("quote-buyer");
    if (qb) {
      qb.value = [name, loc].filter(Boolean).join(", ");
      qb.dispatchEvent(new Event("input", { bubbles: true }));
    }
    renderDealRoomBar();
    document.dispatchEvent(new CustomEvent("prajnx:deal-change", { detail: { ...draftDeal } }));
  }

  function pinSupplier(name, loc = "", contact = "") {
    draftDeal.supplier = name;
    draftDeal.supplierLoc = loc;
    draftDeal.supplierContact = contact;
    renderDealRoomBar();
    document.dispatchEvent(new CustomEvent("prajnx:deal-change", { detail: { ...draftDeal } }));
  }

  // Listen to global inputs/events
  destSelect?.addEventListener("change", (e) => setCorridor(e.target.value));
  document.getElementById("origin-port")?.addEventListener("change", () => {
    renderCorridorEverywhere();
    renderDealRoomBar();
  });
  document.getElementById("quote-terms")?.addEventListener("change", renderCorridorEverywhere);
  document.getElementById("mod-pricing")?.addEventListener("input", () => {
    renderCorridorEverywhere();
    renderDealRoomBar();
  });

  const badgeEl = document.getElementById("active-hs-badge");
  if (badgeEl) {
    new MutationObserver(() => {
      renderCorridorEverywhere();
      renderDealRoomBar();
    }).observe(badgeEl, { childList: true, characterData: true, subtree: true });
  }

  window.PrajnXEco = {
    CORRIDORS,
    PARTNER_TO_ISO,
    getActiveCorridor,
    setCorridor,
    getFinancingSummary,
    getDraftDeal: () => ({ ...draftDeal }),
    pinBuyer,
    pinSupplier
  };

  wireStep1CorridorClicks();
  renderCorridorEverywhere();
  renderDealRoomBar();
})();
