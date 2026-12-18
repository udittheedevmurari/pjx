/**
 * PRAJNXPORT — Step 5: India Product Sourcing Atlas & Indian Suppliers Directory
 *
 * Powers #mod-atlas using Cloudflare D1 datasets:
 * - Where to Go in India for Any Product (1,243 ODOP products across 773 districts)
 * - Verified Indian District Suppliers (6,909 Invest India ODOP vendors)
 */

(function () {
  "use strict";

  const atlasState = {
    view: "products",
    prod: { q: "", state: "all", sector: "all", page: 1, facetsLoaded: false },
    supp: { q: "", state: "all", district: "", page: 1, statesLoaded: false }
  };

  function helpers() {
    return window.PrajnXDir || {
      esc: (v) => String(v ?? ""),
      parseContact: () => ({ emails: [], phones: [], raw: "" }),
      activatePortalTab: () => {}
    };
  }

  function switchAtlasView(view, presetQuery = "") {
    if (view === "buyers" && window.PrajnXDir?.openDirectory) {
      window.PrajnXDir.openDirectory("buyers", presetQuery);
      return;
    }
    atlasState.view = view;
    const panel = document.getElementById("mod-atlas");
    if (!panel) return;

    panel.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-pin-supp]");
      if (!btn) return;
      const name = btn.getAttribute("data-pin-supp") || "";
      const loc = btn.getAttribute("data-pin-loc") || "";
      const contactInfo = btn.getAttribute("data-pin-contact") || "";
      if (!name) return;
      window.PrajnXEco?.pinSupplier?.(name, loc, contactInfo);
      panel.querySelectorAll("[data-pin-supp]").forEach((b) => {
        b.classList.remove("is-pinned");
        b.textContent = "Pin Supplier +";
      });
      btn.classList.add("is-pinned");
      btn.textContent = "Pinned ✓";
    });
    panel.querySelectorAll("[data-atlas-view]").forEach((b) =>
      b.classList.toggle("is-active", b.getAttribute("data-atlas-view") === view)
    );
    document.getElementById("atlas-view-products").hidden = view !== "products";
    document.getElementById("atlas-view-suppliers").hidden = view !== "suppliers";
    document.getElementById("atlas-view-buyers").hidden = view !== "buyers";
    window.PrajnXDir?.syncQuickNavState?.(view === "suppliers" ? "suppliers" : "products");

    if (view === "products" && presetQuery) {
      const qEl = document.getElementById("atlas-prod-q");
      if (qEl) qEl.value = presetQuery;
      atlasState.prod.q = presetQuery;
      atlasState.prod.state = "all";
      atlasState.prod.sector = "all";
      atlasState.prod.page = 1;
      fetchSourcingHubs();
      return;
    }

    if (view === "suppliers") {
      if (presetQuery) {
        const sqEl = document.getElementById("atlas-supp-q");
        if (sqEl) sqEl.value = presetQuery;
        atlasState.supp.q = presetQuery;
        atlasState.supp.district = "";
        atlasState.supp.state = "all";
        atlasState.supp.page = 1;
        fetchIndianSuppliers();
      } else if (!atlasState.supp.statesLoaded) {
        fetchIndianSuppliers();
      }
    }
  }

  async function fetchSourcingHubs() {
    const { esc } = helpers();
    const grid = document.getElementById("atlas-prod-grid");
    const summary = document.getElementById("atlas-prod-summary");
    const pager = document.getElementById("atlas-prod-pager");
    if (!grid || !summary) return;

    grid.innerHTML = `<div class="dir-empty">Loading Indian district product hubs…</div>`;
    pager.hidden = true;

    try {
      const qs = new URLSearchParams({
        q: atlasState.prod.q,
        state: atlasState.prod.state,
        sector: atlasState.prod.sector,
        page: String(atlasState.prod.page)
      });
      const res = await fetch(`/api/sourcing?${qs.toString()}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load ODOP directory");

      if (!atlasState.prod.facetsLoaded) {
        const stSel = document.getElementById("atlas-prod-state");
        const secSel = document.getElementById("atlas-prod-sector");
        if (stSel && Array.isArray(data.states)) {
          stSel.innerHTML = `<option value="all">All States &amp; UTs (${data.states.length})</option>` +
            data.states.map((s) => `<option value="${esc(s)}">${esc(s)}</option>`).join("");
        }
        if (secSel && Array.isArray(data.sectors)) {
          secSel.innerHTML = `<option value="all">All Sectors (${data.sectors.length})</option>` +
            data.sectors.map((s) => `<option value="${esc(s)}">${esc(s)}</option>`).join("");
        }
        atlasState.prod.facetsLoaded = true;
      }

      const total = Number(data.total || 0);
      const notePrefix = data.matchedNote ? `${data.matchedNote} · ` : "";
      summary.textContent = `${notePrefix}${total.toLocaleString("en-IN")} district sourcing hubs found (Invest India ODOP 2026)`;

      if (!data.items || !data.items.length) {
        const qBtn = atlasState.prod.q
          ? `<div style="margin-top:0.65rem;"><button type="button" class="dir-btn" id="atlas-prod-try-buyers">Search Foreign Importers for "${esc(atlasState.prod.q)}" →</button></div>`
          : "";
        grid.innerHTML = `<div class="dir-empty">No district product hubs matched your filter. Try clearing the search box or choosing another state.${qBtn}</div>`;
        document.getElementById("atlas-prod-try-buyers")?.addEventListener("click", () => {
          window.PrajnXDir?.openDirectory?.("buyers", atlasState.prod.q);
        });
        return;
      }

      grid.innerHTML = data.items
        .map((item) => {
          const cnt = Number(item.supplierCount || 0);
          return `
            <div class="dir-card">
              <div>
                <div class="dir-card-top">
                  <span class="dir-badge">${esc(item.state)}</span>
                  <span class="dir-badge dir-badge-india">${cnt > 0 ? cnt + " Suppliers" : esc(item.category || "ODOP")}</span>
                </div>
                <h4 class="dir-card-title">${esc(item.product)}</h4>
                <p class="dir-card-sub"><strong>District Hub:</strong> ${esc(item.district)}, ${esc(item.state)}</p>
                <p class="dir-card-sub"><strong>Sector:</strong> ${esc(item.sector)} · <strong>Nearest Port:</strong> ${esc(item.port)}</p>
              </div>
              <div class="dir-card-actions">
                <button type="button" class="dir-btn-ghost" data-open-district="${esc(item.district)}" data-open-state="${esc(item.state)}">
                  View District Suppliers →
                </button>
                <button type="button" class="dir-btn-ghost" data-search-prod-buyers="${esc(item.product)}">
                  Match in Portal ↗
                </button>
              </div>
            </div>
          `;
        })
        .join("");

      grid.querySelectorAll("[data-open-district]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const dist = btn.getAttribute("data-open-district") || "";
          const st = btn.getAttribute("data-open-state") || "all";
          atlasState.supp.district = dist;
          atlasState.supp.state = st;
          atlasState.supp.q = "";
          atlasState.supp.page = 1;
          document.getElementById("atlas-supp-q").value = "";
          const suppStSel = document.getElementById("atlas-supp-state");
          if (suppStSel && [...suppStSel.options].some((o) => o.value === st)) {
            suppStSel.value = st;
          }
          document.getElementById("atlas-supp-reset").hidden = false;
          switchAtlasView("suppliers");
          fetchIndianSuppliers();
        });
      });

      grid.querySelectorAll("[data-search-prod-buyers]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const rawProd = btn.getAttribute("data-search-prod-buyers") || "";
          const keyword = rawProd.split(/[&,/(]/)[0].trim().split(/\s+/).slice(0, 2).join(" ");
          const hsSearch = document.getElementById("hs-search");
          if (hsSearch && keyword) {
            hsSearch.value = keyword;
            hsSearch.dispatchEvent(new Event("input", { bubbles: true }));
            hsSearch.focus();
            document.querySelector(".context-bar-section")?.scrollIntoView({ behavior: "smooth", block: "start" });
          }
        });
      });

      const pages = Math.max(1, Number(data.pages || 1));
      document.getElementById("atlas-prod-page-info").textContent = `Page ${data.page} of ${pages} (${total.toLocaleString("en-IN")} hubs)`;
      if (pages > 1) {
        pager.hidden = false;
        document.getElementById("atlas-prod-prev").disabled = data.page <= 1;
        document.getElementById("atlas-prod-next").disabled = data.page >= pages;
      } else {
        pager.hidden = true;
      }
    } catch (err) {
      summary.textContent = "Unable to load Indian sourcing hubs.";
      grid.innerHTML = `<div class="dir-empty">${esc(err.message)}</div>`;
    }
  }

  async function fetchIndianSuppliers() {
    const { esc, parseContact } = helpers();
    const grid = document.getElementById("atlas-supp-grid");
    const summary = document.getElementById("atlas-supp-summary");
    const pager = document.getElementById("atlas-supp-pager");
    if (!grid || !summary) return;

    grid.innerHTML = `<div class="dir-empty">Loading verified Indian suppliers…</div>`;
    pager.hidden = true;

    try {
      const qs = new URLSearchParams({
        scope: "india",
        q: atlasState.supp.q,
        state: atlasState.supp.state,
        district: atlasState.supp.district,
        page: String(atlasState.supp.page)
      });
      const res = await fetch(`/api/businesses?${qs.toString()}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load suppliers");

      if (!atlasState.supp.statesLoaded && Array.isArray(data.states)) {
        const sel = document.getElementById("atlas-supp-state");
        if (sel) {
          sel.innerHTML = `<option value="all">All Indian States (${data.states.length})</option>` +
            data.states.map((s) => `<option value="${esc(s)}">${esc(s)}</option>`).join("");
          if (atlasState.supp.state !== "all") sel.value = atlasState.supp.state;
        }
        atlasState.supp.statesLoaded = true;
      }

      const total = Number(data.total || 0);
      const distNote = atlasState.supp.district ? ` in ${atlasState.supp.district}` : "";
      const notePrefix = data.matchedNote ? `${data.matchedNote} · ` : "";
      summary.textContent = `${notePrefix}${total.toLocaleString("en-IN")} verified Indian suppliers${distNote} (Invest India ODOP Vendor Directory)`;

      if (!data.items || !data.items.length) {
        const qBtn = atlasState.supp.q
          ? `<div style="margin-top:0.65rem;"><button type="button" class="dir-btn" id="atlas-supp-try-buyers">Search Foreign Importers for "${esc(atlasState.supp.q)}" →</button></div>`
          : "";
        grid.innerHTML = `<div class="dir-empty">No registered ODOP suppliers matched "${esc(atlasState.supp.q || atlasState.supp.district || "your filter")}". Clear filters to browse all 6,909 Indian suppliers.${qBtn}</div>`;
        document.getElementById("atlas-supp-try-buyers")?.addEventListener("click", () => {
          window.PrajnXDir?.openDirectory?.("buyers", atlasState.supp.q);
        });
        return;
      }

      grid.innerHTML = data.items
        .map((s) => {
          const contact = parseContact(s.contact);
          const phoneBtn = contact.phones.length
            ? `<a class="dir-contact-link" href="tel:${esc(contact.phones[0])}">Call ↗</a>`
            : "";
          const digits = contact.phones[0] ? contact.phones[0].replace(/\D/g, "") : "";
          const waNum = digits.length === 10 ? "91" + digits : digits;
          const waBtn = waNum
            ? `<a class="dir-contact-link" href="https://wa.me/${esc(waNum)}" target="_blank" rel="noopener noreferrer">WhatsApp ↗</a>`
            : "";
          const mailBtn = contact.emails.length
            ? `<a class="dir-contact-link" href="mailto:${esc(contact.emails[0])}">Email ↗</a>`
            : "";
          return `
            <div class="dir-card">
              <div>
                <div class="dir-card-top">
                  <span class="dir-badge">${esc(s.state || "India")}</span>
                  <span class="dir-badge dir-badge-india">${esc(s.district || "District Supplier")}</span>
                </div>
                <h4 class="dir-card-title">${esc(s.company)}</h4>
                ${s.product ? `<p class="dir-card-sub"><strong>Product:</strong> ${esc(s.product)}</p>` : ""}
                ${s.seller ? `<p class="dir-card-sub"><strong>Contact Person:</strong> ${esc(s.seller)}</p>` : ""}
                ${contact.raw ? `<p class="dir-card-sub"><strong>Details:</strong> ${esc(contact.raw)}</p>` : ""}
              </div>
              <div class="dir-card-actions">
                ${phoneBtn}${waBtn}${mailBtn}
                <button type="button" class="dir-contact-link dir-pin-btn" data-pin-supp="${esc(s.company)}" data-pin-loc="${esc([s.district, s.state].filter(Boolean).join(", "))}" data-pin-contact="${esc(contact.phones[0] || contact.emails[0] || "")}">Pin Supplier +</button>
                ${!phoneBtn && !mailBtn ? '<span class="dir-card-sub" style="margin:0;">District Listed Vendor</span>' : ""}
              </div>
            </div>
          `;
        })
        .join("");

      const pages = Math.max(1, Number(data.pages || 1));
      document.getElementById("atlas-supp-page-info").textContent = `Page ${data.page} of ${pages} (${total.toLocaleString("en-IN")} suppliers)`;
      if (pages > 1) {
        pager.hidden = false;
        document.getElementById("atlas-supp-prev").disabled = data.page <= 1;
        document.getElementById("atlas-supp-next").disabled = data.page >= pages;
      } else {
        pager.hidden = true;
      }
    } catch (err) {
      summary.textContent = "Unable to load Indian suppliers right now.";
      grid.innerHTML = `<div class="dir-empty">${esc(err.message)}</div>`;
    }
  }

  function initAtlas() {
    const panel = document.getElementById("mod-atlas");
    if (!panel) return;

    panel.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-pin-supp]");
      if (!btn) return;
      const name = btn.getAttribute("data-pin-supp") || "";
      const loc = btn.getAttribute("data-pin-loc") || "";
      const contactInfo = btn.getAttribute("data-pin-contact") || "";
      if (!name) return;
      window.PrajnXEco?.pinSupplier?.(name, loc, contactInfo);
      panel.querySelectorAll("[data-pin-supp]").forEach((b) => {
        b.classList.remove("is-pinned");
        b.textContent = "Pin Supplier +";
      });
      btn.classList.add("is-pinned");
      btn.textContent = "Pinned ✓";
    });

    panel.innerHTML = `
      <div class="dir-atlas-intro">
        <div>
          <span class="card-kicker">PAN-INDIA PRODUCT DISCOVERY &amp; BUSINESS DIRECTORY</span>
          <h3 class="card-title">Where to Go in India for Any Product</h3>
          <p class="card-note" style="margin:0.25rem 0 0;">
            Explore official Government One-District-One-Product (ODOP) hubs, verified Indian district suppliers, and foreign importing companies in one place.
          </p>
        </div>
        <div class="dir-subtabs" role="tablist" aria-label="Directory views">
          <button type="button" class="dir-subtab is-active" data-atlas-view="products">1. Product Hubs (1,243)</button>
          <button type="button" class="dir-subtab" data-atlas-view="suppliers">2. Indian Suppliers (6,909)</button>
          <button type="button" class="dir-subtab" data-atlas-view="buyers">3. Foreign Importers (20,409)</button>
        </div>
      </div>

      <article class="portal-card dir-panel" id="atlas-view-products">
        <div class="card-head">
          <div>
            <span class="card-kicker">INVEST INDIA ODOP V33 MASTER DIRECTORY · 773 DISTRICTS</span>
            <h3 class="card-title">Find Which District &amp; Port Sources Your Product</h3>
          </div>
          <span class="source-tag">1,243 Products · 36 States/UTs</span>
        </div>

        <div class="dir-controls">
          <div class="dir-field">
            <label for="atlas-prod-q">Search any product, district, or state</label>
            <input id="atlas-prod-q" class="dir-input" type="search" placeholder="e.g. Turmeric, Brass, Makhana, Morbi, Leather, Bamboo, Honey…" />
          </div>
          <div class="dir-field">
            <label for="atlas-prod-state">Filter by Indian State / UT</label>
            <select id="atlas-prod-state" class="dir-select">
              <option value="all">All States &amp; UTs (36)</option>
            </select>
          </div>
          <div class="dir-field">
            <label for="atlas-prod-sector">Filter by Sector</label>
            <select id="atlas-prod-sector" class="dir-select">
              <option value="all">All Sectors</option>
            </select>
          </div>
          <div class="dir-field">
            <button type="button" class="dir-btn" id="atlas-prod-btn">Search Hubs</button>
          </div>
        </div>

        <div class="dir-quick-bar">
          <span class="chips-label">Popular Sourcing Searches:</span>
          <button type="button" class="chip-btn" data-prod-pick="Turmeric">Turmeric</button>
          <button type="button" class="chip-btn" data-prod-pick="Brass">Brassware</button>
          <button type="button" class="chip-btn" data-prod-pick="Ceramic">Ceramics / Tiles</button>
          <button type="button" class="chip-btn" data-prod-pick="Honey">Honey</button>
          <button type="button" class="chip-btn" data-prod-pick="Makhana">Makhana (Foxnut)</button>
          <button type="button" class="chip-btn" data-prod-pick="Leather">Leather</button>
          <button type="button" class="chip-btn" data-prod-pick="Silk">Silk &amp; Textiles</button>
          <button type="button" class="chip-btn" data-prod-pick="Mango">Mango</button>
          <button type="button" class="chip-btn" data-prod-pick="">Show All</button>
        </div>

        <div class="dir-meta-row">
          <span id="atlas-prod-summary">Loading Indian sourcing hubs…</span>
          <span class="dir-stat-pill">Click any hub to inspect its verified Indian suppliers</span>
        </div>

        <div class="dir-grid" id="atlas-prod-grid"></div>

        <div class="dir-pager" id="atlas-prod-pager" hidden>
          <span id="atlas-prod-page-info">Page 1</span>
          <div class="dir-pager-btns">
            <button type="button" class="dir-btn-ghost" id="atlas-prod-prev">← Previous</button>
            <button type="button" class="dir-btn-ghost" id="atlas-prod-next">Next →</button>
          </div>
        </div>
      </article>

      <article class="portal-card dir-panel" id="atlas-view-suppliers" hidden>
        <div class="card-head">
          <div>
            <span class="card-kicker">INVEST INDIA OFFICIAL ODOP VENDOR DIRECTORY</span>
            <h3 class="card-title">Verified Indian Manufacturers, Farmers &amp; District Sellers</h3>
          </div>
          <span class="source-tag">6,909 Indian Businesses</span>
        </div>

        <div class="dir-controls dir-controls-3">
          <div class="dir-field">
            <label for="atlas-supp-q">Search company name, product, city, or seller</label>
            <input id="atlas-supp-q" class="dir-input" type="search" placeholder="e.g. Turmeric, Moradabad, Handicraft, Tea, Carpet, Honey…" />
          </div>
          <div class="dir-field">
            <label for="atlas-supp-state">Filter by Indian State</label>
            <select id="atlas-supp-state" class="dir-select">
              <option value="all">All Indian States</option>
            </select>
          </div>
          <div class="dir-field">
            <button type="button" class="dir-btn" id="atlas-supp-btn">Find Suppliers</button>
          </div>
        </div>

        <div class="dir-meta-row">
          <span id="atlas-supp-summary">Loading verified Indian suppliers…</span>
          <button type="button" class="dir-btn-ghost" id="atlas-supp-reset" hidden>Clear District Filter</button>
        </div>

        <div class="dir-grid" id="atlas-supp-grid"></div>

        <div class="dir-pager" id="atlas-supp-pager" hidden>
          <span id="atlas-supp-page-info">Page 1</span>
          <div class="dir-pager-btns">
            <button type="button" class="dir-btn-ghost" id="atlas-supp-prev">← Previous</button>
            <button type="button" class="dir-btn-ghost" id="atlas-supp-next">Next →</button>
          </div>
        </div>
      </article>

      <article class="portal-card dir-panel" id="atlas-view-buyers" hidden>
        <div class="card-head">
          <div>
            <span class="card-kicker">EXPORT DEMAND DIRECTORY · 20,409 BUYER RECORDS + LIVE GLOBAL REGISTRIES</span>
            <h3 class="card-title">Jump Directly to Verified Foreign Importers</h3>
          </div>
          <span class="source-tag">1,126 HS4 Categories</span>
        </div>
        <p class="card-note">
          Use Step 2 to inspect all 20,409 verified 2024 importers in Canada (including 13,812 already buying from India) and check companies live via GLEIF and France INSEE.
        </p>
        <div style="display:flex;flex-wrap:wrap;gap:0.75rem;">
          <button type="button" class="dir-btn" id="atlas-jump-buyers">Open Verified Buyers Directory (Step 2) →</button>
        </div>
      </article>

      <div class="step-footer-nav">
        <button type="button" class="btn-step-prev" data-goto="mod-origin">
          ← Back: Hubs &amp; Paperwork
        </button>
        <button type="button" class="btn-step-next" data-goto="mod-buyers">
          Verify Foreign Buyers (Step 2) →
        </button>
      </div>
    `;

    panel.querySelectorAll("[data-atlas-view]").forEach((btn) => {
      btn.addEventListener("click", () => switchAtlasView(btn.getAttribute("data-atlas-view")));
    });

    let prodTimer = null;
    const prodSearch = () => {
      clearTimeout(prodTimer);
      atlasState.prod.q = document.getElementById("atlas-prod-q").value.trim();
      atlasState.prod.state = document.getElementById("atlas-prod-state").value;
      atlasState.prod.sector = document.getElementById("atlas-prod-sector").value;
      atlasState.prod.page = 1;
      fetchSourcingHubs();
    };
    document.getElementById("atlas-prod-btn").addEventListener("click", prodSearch);
    document.getElementById("atlas-prod-q").addEventListener("input", () => {
      clearTimeout(prodTimer);
      prodTimer = setTimeout(prodSearch, 350);
    });
    document.getElementById("atlas-prod-q").addEventListener("keydown", (e) => {
      if (e.key === "Enter") { e.preventDefault(); prodSearch(); }
    });
    document.getElementById("atlas-prod-state").addEventListener("change", prodSearch);
    document.getElementById("atlas-prod-sector").addEventListener("change", prodSearch);
    panel.querySelectorAll("[data-prod-pick]").forEach((chip) => {
      chip.addEventListener("click", () => {
        document.getElementById("atlas-prod-q").value = chip.getAttribute("data-prod-pick") || "";
        document.getElementById("atlas-prod-state").value = "all";
        document.getElementById("atlas-prod-sector").value = "all";
        prodSearch();
      });
    });
    document.getElementById("atlas-prod-prev").addEventListener("click", () => {
      if (atlasState.prod.page > 1) { atlasState.prod.page -= 1; fetchSourcingHubs(); }
    });
    document.getElementById("atlas-prod-next").addEventListener("click", () => {
      atlasState.prod.page += 1; fetchSourcingHubs();
    });

    let suppTimer = null;
    const suppSearch = () => {
      clearTimeout(suppTimer);
      atlasState.supp.q = document.getElementById("atlas-supp-q").value.trim();
      atlasState.supp.state = document.getElementById("atlas-supp-state").value;
      atlasState.supp.district = "";
      atlasState.supp.page = 1;
      document.getElementById("atlas-supp-reset").hidden = true;
      fetchIndianSuppliers();
    };
    document.getElementById("atlas-supp-btn").addEventListener("click", suppSearch);
    document.getElementById("atlas-supp-q").addEventListener("input", () => {
      clearTimeout(suppTimer);
      suppTimer = setTimeout(suppSearch, 350);
    });
    document.getElementById("atlas-supp-q").addEventListener("keydown", (e) => {
      if (e.key === "Enter") { e.preventDefault(); suppSearch(); }
    });
    document.getElementById("atlas-supp-state").addEventListener("change", suppSearch);
    document.getElementById("atlas-supp-reset").addEventListener("click", () => {
      atlasState.supp.district = "";
      atlasState.supp.q = "";
      atlasState.supp.state = "all";
      document.getElementById("atlas-supp-q").value = "";
      document.getElementById("atlas-supp-state").value = "all";
      document.getElementById("atlas-supp-reset").hidden = true;
      atlasState.supp.page = 1;
      fetchIndianSuppliers();
    });
    document.getElementById("atlas-supp-prev").addEventListener("click", () => {
      if (atlasState.supp.page > 1) { atlasState.supp.page -= 1; fetchIndianSuppliers(); }
    });
    document.getElementById("atlas-supp-next").addEventListener("click", () => {
      atlasState.supp.page += 1; fetchIndianSuppliers();
    });

    document.getElementById("atlas-jump-buyers").addEventListener("click", () => {
      helpers().openDirectory?.("buyers") || helpers().activatePortalTab("mod-buyers");
    });

    if (window.PrajnXDir) {
      window.PrajnXDir._switchAtlasView = switchAtlasView;
    }

    switchAtlasView("products");
    fetchSourcingHubs();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initAtlas);
  } else {
    initAtlas();
  }
})();
