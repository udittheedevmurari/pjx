/**
 * PRAJNXPORT — Trade Fair & Expo Finder + Budget Matcher (Feature #8)
 *
 * Helps Indian exporters discover verified global and domestic trade fairs
 * filtered by sector/HS chapter, destination corridor, and trip budget (₹ Lakhs),
 * with MAI / EPC stall-subsidy guidance.
 */

(() => {
  const mount = document.getElementById("eco-expos-mount");
  if (!mount) return;

  const esc = (s) =>
    String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");

  const EXPOS = [
    {
      name: "IndusFood (Greater Noida)",
      sector: "agro",
      region: "IN",
      city: "Greater Noida, India",
      month: "January (Annual)",
      budgetLakhs: 0.9,
      subsidy: "TPCI / APEDA MSME exhibitor rates often available",
      url: "https://www.indusfood.co.in/",
      focus: "Rice, spices, dairy, processed food, beverages"
    },
    {
      name: "Gulfood Dubai",
      sector: "agro",
      region: "AE",
      city: "Dubai, UAE",
      month: "February (Annual)",
      budgetLakhs: 5.5,
      subsidy: "Eligible for APEDA / Spices Board / FIEO MAI pavilion subsidy (check annual circular)",
      url: "https://www.gulfood.com/",
      focus: "Food, dairy, grains, spices, private-label agro"
    },
    {
      name: "Anuga Cologne",
      sector: "agro",
      region: "EU",
      city: "Cologne, Germany",
      month: "October (Biennial)",
      budgetLakhs: 7.5,
      subsidy: "APEDA / FIEO India Pavilion MAI grant eligible for qualifying exporters",
      url: "https://www.anuga.com/",
      focus: "Specialty food, organic agro, dairy, EU retail chains"
    },
    {
      name: "FOODEX Japan",
      sector: "agro",
      region: "JP",
      city: "Tokyo, Japan",
      month: "March (Annual)",
      budgetLakhs: 6.2,
      subsidy: "APEDA / MPEDA / FIEO India Pavilion support available",
      url: "https://www.jma.or.jp/foodex/en/",
      focus: "Marine, spices, rice, mango/processed food"
    },
    {
      name: "Bharat Tex (New Delhi)",
      sector: "apparel",
      region: "IN",
      city: "New Delhi, India",
      month: "February (Annual)",
      budgetLakhs: 1.1,
      subsidy: "AEPC / Texprocil / Ministry of Textiles subsidized MSME stalls",
      url: "https://www.bharat-tex.com/",
      focus: "Apparel, home textiles, yarn, fabrics, technical textiles"
    },
    {
      name: "Texworld Apparel Sourcing Paris",
      sector: "apparel",
      region: "EU",
      city: "Paris, France",
      month: "Feb & Sep (Semi-Annual)",
      budgetLakhs: 5.2,
      subsidy: "AEPC / Texprocil / HEPC MAI stall reimbursement eligible",
      url: "https://texworld-paris.messefrankfurt.com/",
      focus: "Garments, denim, fabrics, sustainable fashion buyers"
    },
    {
      name: "MAGIC Las Vegas",
      sector: "apparel",
      region: "US",
      city: "Las Vegas, USA",
      month: "Feb & Aug (Semi-Annual)",
      budgetLakhs: 7.2,
      subsidy: "Check AEPC / FIEO MAI calendar for India Pavilion slot",
      url: "https://www.magicfashionevents.com/",
      focus: "US apparel, footwear, private-label D2C fashion"
    },
    {
      name: "Automechanika Dubai",
      sector: "engineering",
      region: "AE",
      city: "Dubai, UAE",
      month: "December (Annual)",
      budgetLakhs: 4.8,
      subsidy: "EEPC India / ACMA pavilion MAI support eligible",
      url: "https://automechanikadubai.com/",
      focus: "Auto parts, bearings, fasteners, aftermarket tools"
    },
    {
      name: "Hannover Messe",
      sector: "engineering",
      region: "EU",
      city: "Hannover, Germany",
      month: "April (Annual)",
      budgetLakhs: 7.8,
      subsidy: "EEPC India India Pavilion (MAI reimbursement up to eligible cap)",
      url: "https://www.hannovermesse.de/en/",
      focus: "Industrial machinery, steel/metals, castings, automation"
    },
    {
      name: "IMTEX Bengaluru",
      sector: "engineering",
      region: "IN",
      city: "Bengaluru, India",
      month: "January (Annual)",
      budgetLakhs: 1.4,
      subsidy: "IMTMA / MSME domestic exhibition support schemes",
      url: "https://www.imtex.in/",
      focus: "Machine tools, manufacturing tech, precision parts"
    },
    {
      name: "iPHEX India",
      sector: "pharma",
      region: "IN",
      city: "Hyderabad / Mumbai, India",
      month: "August (Annual)",
      budgetLakhs: 1.2,
      subsidy: "Pharmexcil member rates + reverse buyer-seller meets (RBSM)",
      url: "https://iphex-india.com/",
      focus: "Formulations, APIs, Ayurveda, nutraceuticals, surgicals"
    },
    {
      name: "CPHI Worldwide",
      sector: "pharma",
      region: "EU",
      city: "Frankfurt / Milan, Europe",
      month: "October (Annual)",
      budgetLakhs: 6.8,
      subsidy: "Pharmexcil India Pavilion MAI subsidy eligible",
      url: "https://www.cphi.com/europe/en/home.html",
      focus: "APIs, generics, contract manufacturing (CDMO), excipients"
    },
    {
      name: "Arab Health / WHX Dubai",
      sector: "pharma",
      region: "AE",
      city: "Dubai, UAE",
      month: "January (Annual)",
      budgetLakhs: 5.9,
      subsidy: "Pharmexcil / EEPC medical devices pavilion slots",
      url: "https://www.worldhealthexpo.com/events/healthcare/dubai/en/home.html",
      focus: "Medical devices, hospital supplies, diagnostics, pharma"
    },
    {
      name: "IHGF Delhi Fair",
      sector: "d2c",
      region: "IN",
      city: "Greater Noida, India",
      month: "Apr & Oct (Semi-Annual)",
      budgetLakhs: 0.95,
      subsidy: "EPCH member stalls + global buyer delegations",
      url: "https://www.ihgfdelhifair.in/",
      focus: "Handicrafts, brassware, home decor, giftware, D2C"
    },
    {
      name: "Ambiente Frankfurt",
      sector: "d2c",
      region: "EU",
      city: "Frankfurt, Germany",
      month: "February (Annual)",
      budgetLakhs: 6.0,
      subsidy: "EPCH / FIEO MAI reimbursement eligible for registered MSMEs",
      url: "https://ambiente.messefrankfurt.com/",
      focus: "Kitchen, dining, decor, artisanal exports to Europe"
    },
    {
      name: "GITEX Global Dubai",
      sector: "saas",
      region: "AE",
      city: "Dubai, UAE",
      month: "October (Annual)",
      budgetLakhs: 4.5,
      subsidy: "ESC India / NASSCOM / STPI international pavilion grants",
      url: "https://www.gitex.com/",
      focus: "SaaS, AI, IT services, enterprise software, electronics"
    },
    {
      name: "Web Summit Lisbon",
      sector: "saas",
      region: "EU",
      city: "Lisbon, Portugal",
      month: "November (Annual)",
      budgetLakhs: 3.4,
      subsidy: "Check STPI / state startup export travel reimbursement",
      url: "https://websummit.com/",
      focus: "SaaS, dev tools, startups, EU enterprise buyers"
    }
  ];

  const SECTOR_LABELS = {
    all: "All Sectors",
    agro: "Agro & Dairy",
    apparel: "Apparel & Textiles",
    engineering: "Engineering & Metals",
    pharma: "Pharma & Ayurveda",
    d2c: "D2C & Handicrafts",
    saas: "Tech & SaaS"
  };

  function guessSectorFromHs() {
    const badge = document.getElementById("active-hs-badge")?.textContent || "";
    const m = badge.match(/HS\s+(\d{2})/i);
    const ch = m ? Number.parseInt(m[1], 10) : 10;
    if (ch <= 24) return "agro";
    if (ch === 30 || ch === 33 || ch === 90) return "pharma";
    if (ch >= 50 && ch <= 63) return "apparel";
    if (ch >= 72 && ch <= 87) return "engineering";
    return "all";
  }

  let state = {
    sector: "all",
    region: "all",
    maxBudgetLakhs: 8.5
  };

  function render() {
    const filtered = EXPOS.filter((e) => {
      if (state.sector !== "all" && e.sector !== state.sector) return false;
      if (state.region !== "all" && e.region !== state.region) return false;
      return true;
    }).sort((a, b) => a.budgetLakhs - b.budgetLakhs);

    const withinCount = filtered.filter((e) => e.budgetLakhs <= state.maxBudgetLakhs).length;

    mount.innerHTML = `
      <article class="portal-card expo-finder-card">
        <div class="card-head">
          <div>
            <span class="card-kicker">TRADE FAIR &amp; EXPO FINDER · BUDGET MATCHER</span>
            <h3 class="card-title">Global &amp; Indian Export Exhibitions</h3>
          </div>
          <span class="source-tag">${withinCount} of ${filtered.length} fit budget</span>
        </div>
        <p class="card-note">
          Match real trade shows to your product sector, target region, and trip budget (stall + travel + samples). Verify active MAI / EPC subsidy percentages on your council's current circular.
        </p>

        <div class="dir-controls dir-controls-3 expo-controls">
          <div class="dir-field">
            <label for="expo-sector">Product Sector</label>
            <select id="expo-sector" class="dir-select">
              ${Object.entries(SECTOR_LABELS)
                .map(([k, v]) => `<option value="${k}" ${state.sector === k ? "selected" : ""}>${esc(v)}</option>`)
                .join("")}
            </select>
          </div>
          <div class="dir-field">
            <label for="expo-region">Region / Corridor</label>
            <select id="expo-region" class="dir-select">
              <option value="all" ${state.region === "all" ? "selected" : ""}>All Regions (Global + India)</option>
              <option value="IN" ${state.region === "IN" ? "selected" : ""}>India (Low-Cost Domestic)</option>
              <option value="AE" ${state.region === "AE" ? "selected" : ""}>UAE / Gulf (Dubai)</option>
              <option value="EU" ${state.region === "EU" ? "selected" : ""}>European Union</option>
              <option value="US" ${state.region === "US" ? "selected" : ""}>United States</option>
              <option value="JP" ${state.region === "JP" ? "selected" : ""}>Japan</option>
            </select>
          </div>
          <div class="dir-field">
            <label for="expo-budget">Max Trip Budget (₹ Lakhs)</label>
            <select id="expo-budget" class="dir-select">
              <option value="1.5" ${state.maxBudgetLakhs === 1.5 ? "selected" : ""}>Under ₹1.5L (India Starter)</option>
              <option value="4.0" ${state.maxBudgetLakhs === 4.0 ? "selected" : ""}>Up to ₹4.0L (Regional)</option>
              <option value="6.5" ${state.maxBudgetLakhs === 6.5 ? "selected" : ""}>Up to ₹6.5L (Global Standard)</option>
              <option value="8.5" ${state.maxBudgetLakhs === 8.5 ? "selected" : ""}>₹6.5L+ (Flagship Pavilions)</option>
            </select>
          </div>
        </div>

        <div class="dir-grid expo-grid">
          ${
            filtered.length
              ? filtered
                  .map((e) => {
                    const fits = e.budgetLakhs <= state.maxBudgetLakhs;
                    return `
                  <div class="dir-card expo-card ${fits ? "is-fit" : "is-over"}">
                    <div>
                      <div class="dir-card-top">
                        <span class="dir-badge">${esc(e.region)} · ${esc(e.month)}</span>
                        <span class="dir-badge ${fits ? "dir-badge-india" : ""}">${fits ? "Fits Budget ✓" : "Above Budget"}</span>
                      </div>
                      <h4 class="dir-card-title">${esc(e.name)}</h4>
                      <p class="dir-card-sub"><strong>Est. Cost:</strong> ~₹${e.budgetLakhs.toFixed(1)}L · ${esc(e.city)}</p>
                      <p class="dir-card-sub"><strong>Focus:</strong> ${esc(e.focus)}</p>
                      <p class="dir-card-sub"><strong>Subsidy Note:</strong> ${esc(e.subsidy)}</p>
                    </div>
                    <div class="dir-card-actions">
                      <a class="dir-contact-link" href="${esc(e.url)}" target="_blank" rel="noopener noreferrer">Official Expo Site ↗</a>
                    </div>
                  </div>`;
                  })
                  .join("")
              : `<div class="dir-empty">No exhibitions match this filter. Try switching Region to <strong>All Regions</strong>.</div>`
          }
        </div>
      </article>`;

    document.getElementById("expo-sector")?.addEventListener("change", (ev) => {
      state.sector = ev.target.value;
      render();
    });
    document.getElementById("expo-region")?.addEventListener("change", (ev) => {
      state.region = ev.target.value;
      render();
    });
    document.getElementById("expo-budget")?.addEventListener("change", (ev) => {
      state.maxBudgetLakhs = Number(ev.target.value) || 8.5;
      render();
    });
  }

  state.sector = guessSectorFromHs();
  render();
})();
