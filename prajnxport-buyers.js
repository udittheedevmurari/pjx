/**
 * PRAJNXPORT — Shared Directory Helpers & Step 2 Foreign Buyers Finder
 *
 * Powers Step 2 (#dir-buyers-mount): Real Foreign Importers (20,409 ISED Canada 2024 records
 * across 1,126 HS4 codes, 13,812 buying from India) + Live Global Registry Proxy (GLEIF + INSEE).
 */

(function () {
  "use strict";

  const COUNTRY_LABELS = {
    CA: "Canada",
    US: "United States",
    GB: "United Kingdom",
    DE: "Germany",
    FR: "France",
    AE: "UAE",
    SG: "Singapore",
    NL: "Netherlands",
    JP: "Japan",
    AU: "Australia",
    NO: "Norway",
    IN: "India"
  };

  function esc(val) {
    return String(val ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function getActiveHs() {
    const badge = document.getElementById("active-hs-badge");
    const m = (badge?.textContent || "").match(/\bHS\s+(\d{4,6})\b/i);
    return m ? m[1] : "1006";
  }

  function getActiveProductTitle() {
    return (document.getElementById("active-hs-title")?.textContent || "Rice").trim();
  }

  function parseContact(raw) {
    const txt = String(raw || "").trim();
    if (!txt) return { emails: [], phones: [], raw: "" };
    const normalizedForEmail = txt.replace(/(@[A-Z0-9.-]+)\.\s+([A-Z]{2,})/gi, "$1.$2");
    const emails = normalizedForEmail.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi) || [];
    const digitsMatches = txt.match(/(?:\+91[\s-]?)?[6-9]\d{9}|\d{8,12}/g) || [];
    const phones = [...new Set(digitsMatches.map((p) => p.replace(/\s+/g, "")))];
    return { emails: [...new Set(emails)], phones, raw: txt };
  }

  function syncQuickNavState(activeKey) {
    document.querySelectorAll("[data-quick-nav]").forEach((pill) => {
      pill.classList.toggle("is-active", pill.getAttribute("data-quick-nav") === activeKey);
    });
  }

  function activatePortalTab(targetId, scrollElId = "portal-steps") {
    const targetPanel = document.getElementById(targetId);
    if (!targetPanel) return;

    document.querySelectorAll(".module-tab").forEach((btn) => {
      const active = btn.getAttribute("data-tab") === targetId;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-selected", String(active));
    });

    document.querySelectorAll(".module-panel").forEach((panel) => {
      const active = panel.id === targetId;
      panel.classList.toggle("is-active", active);
      panel.hidden = !active;
    });

    const scrollTarget = document.getElementById(scrollElId) || document.getElementById("portal-steps");
    if (scrollTarget) {
      scrollTarget.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  function switchBuyerMode(mode, presetQuery = "") {
    buyersState.mode = mode === "live" ? "live" : "foreign";
    const mount = document.getElementById("dir-buyers-mount");
    if (mount) {
      mount.querySelectorAll("[data-buyer-mode]").forEach((b) =>
        b.classList.toggle("is-active", b.getAttribute("data-buyer-mode") === buyersState.mode)
      );
    }
    const isLive = buyersState.mode === "live";
    const foreignCtrl = document.getElementById("dir-foreign-controls");
    const liveCtrl = document.getElementById("dir-live-controls");
    const clearBtn = document.getElementById("dir-clear-hs-btn");
    const noteEl = document.getElementById("dir-buyer-note");
    if (foreignCtrl) foreignCtrl.hidden = isLive;
    if (liveCtrl) liveCtrl.hidden = !isLive;
    if (clearBtn) clearBtn.hidden = isLive;
    if (noteEl) {
      noteEl.textContent = isLive
        ? "Real-time lookup against GLEIF (Global LEI), France INSEE, Norway Brønnøysund, and US FDA NDC official company registers. Confirm legal standing before exporting."
        : "Real companies recorded importing this HS category in 2024 (Govt of Canada ISED Importers Directory), with an instant filter for buyers who already source from India.";
    }
    if (isLive) {
      const liveInput = document.getElementById("dir-live-q");
      if (liveInput) {
        if (presetQuery) {
          liveInput.value = presetQuery;
        } else if (!liveInput.value.trim()) {
          const title = getActiveProductTitle().split(/[&,/(]/)[0].trim();
          liveInput.value = title.length >= 3 ? title : "Foods";
        }
      }
      fetchLiveRegistries();
    } else {
      const fInput = document.getElementById("dir-foreign-q");
      if (presetQuery && fInput) {
        fInput.value = presetQuery;
        buyersState.q = presetQuery;
        buyersState.hs = "";
        buyersState.origin = "all";
        buyersState.autoNotice = "";
        const fOrigin = document.getElementById("dir-foreign-origin");
        if (fOrigin) fOrigin.value = "all";
        if (clearBtn) clearBtn.textContent = "Lock to HS " + getActiveHs();
      }
      buyersState.page = 1;
      fetchForeignBuyers(true);
    }
  }

  function openDirectory(target, presetQuery = "") {
    syncQuickNavState(target);
    if (target === "buyers") {
      activatePortalTab("mod-buyers", "dir-buyers-mount");
      switchBuyerMode("foreign", presetQuery);
      return;
    }
    if (target === "live") {
      activatePortalTab("mod-buyers", "dir-buyers-mount");
      switchBuyerMode("live", presetQuery);
      document.getElementById("dir-live-q")?.focus();
      return;
    }
    if (target === "products" || target === "suppliers") {
      activatePortalTab("mod-atlas", "portal-steps");
      if (window.PrajnXDir._switchAtlasView) {
        window.PrajnXDir._switchAtlasView(target, presetQuery);
      }
      return;
    }
    if (target === "pricing") {
      activatePortalTab("mod-pricing", "portal-steps");
      return;
    }
    if (target === "niches") {
      activatePortalTab("mod-pricing", "niche-workbench-mount");
      return;
    }
    if (target === "origin") {
      activatePortalTab("mod-origin", "portal-steps");
      return;
    }
    activatePortalTab("mod-market", "portal-steps");
  }

  window.PrajnXDir = {
    esc,
    getActiveHs,
    getActiveProductTitle,
    parseContact,
    activatePortalTab,
    openDirectory,
    syncQuickNavState
  };

  function wireTabSync() {
    document.addEventListener("click", (e) => {
      const quickTrigger = e.target.closest("[data-quick-nav]");
      if (quickTrigger) {
        const key = quickTrigger.getAttribute("data-quick-nav");
        if (key) openDirectory(key);
        return;
      }

      const trigger = e.target.closest("[data-tab], [data-goto]");
      if (!trigger) return;
      const targetId = trigger.getAttribute("data-tab") || trigger.getAttribute("data-goto");
      if (!targetId) return;
      const atlasTab = document.getElementById("tab-atlas");
      const atlasPanel = document.getElementById("mod-atlas");
      if (targetId === "mod-atlas") {
        activatePortalTab("mod-atlas");
        syncQuickNavState("products");
      } else {
        if (atlasPanel && atlasTab) {
          atlasPanel.classList.remove("is-active");
          atlasPanel.hidden = true;
          atlasTab.classList.remove("is-active");
          atlasTab.setAttribute("aria-selected", "false");
        }
        const navMap = {
          "mod-buyers": buyersState.mode === "live" ? "live" : "buyers",
          "mod-pricing": "pricing",
          "mod-origin": "origin"
        };
        syncQuickNavState(navMap[targetId] || "");
      }
    });
  }

  const buyersState = {
    mode: "foreign",
    hs: "1006",
    origin: "india",
    q: "",
    country: "ALL",
    page: 1,
    autoNotice: ""
  };

  function updateBuyerHeader() {
    const lbl = document.getElementById("dir-buyer-hs-label");
    if (!lbl) return;
    if (!buyersState.hs) lbl.textContent = "All 1,126 HS Categories";
    else if (buyersState.hs.length === 2) lbl.textContent = `Chapter ${buyersState.hs} Categories`;
    else lbl.textContent = `HS ${buyersState.hs}`;
  }

  function renderBuyersShell(mount) {
    mount.innerHTML = `
      <article class="portal-card dir-panel" id="dir-foreign-buyers-card">
        <div class="card-head">
          <div>
            <span class="card-kicker">VERIFIED BUSINESS DATABASE · 20,409 IMPORTERS + LIVE REGISTRIES</span>
            <h3 class="card-title">Search Real Importing Companies for <span id="dir-buyer-hs-label">HS 1006</span></h3>
          </div>
          <div class="dir-toggle-group" role="tablist" aria-label="Buyer database source">
            <button type="button" class="dir-toggle-btn is-active" data-buyer-mode="foreign">2024 Importer Records</button>
            <button type="button" class="dir-toggle-btn" data-buyer-mode="live">Live Global Registry</button>
          </div>
        </div>

        <p class="card-note" id="dir-buyer-note">
          Real companies recorded importing this HS category in 2024 (Govt of Canada ISED Importers Directory), with an instant filter for buyers who already source from India.
        </p>

        <div id="dir-foreign-controls" class="dir-controls dir-controls-3">
          <div class="dir-field">
            <label for="dir-foreign-q">Search product, buyer name, city, or HS code</label>
            <input id="dir-foreign-q" class="dir-input" type="search" placeholder="e.g. milk, spices, Toronto, or 0401 (blank = all)…" />
          </div>
          <div class="dir-field">
            <label for="dir-foreign-origin">Supply Origin Filter</label>
            <select id="dir-foreign-origin" class="dir-select">
              <option value="india">Already Importing from India (Warm Leads)</option>
              <option value="all">All Global Importers in HS Category</option>
            </select>
          </div>
          <div class="dir-field">
            <button type="button" class="dir-btn" id="dir-foreign-search-btn">Find Buyers</button>
          </div>
        </div>

        <div id="dir-live-controls" class="dir-controls dir-controls-3" hidden>
          <div class="dir-field">
            <label for="dir-live-q">Company Name, Legal Entity, or Trade Keyword</label>
            <input id="dir-live-q" class="dir-input" type="search" placeholder="e.g. Carrefour, Sysco, Walmart, Agro Foods…" />
          </div>
          <div class="dir-field">
            <label for="dir-live-country">Target Country</label>
            <select id="dir-live-country" class="dir-select">
              <option value="ALL">All Countries (GLEIF + INSEE + Norway + US FDA)</option>
              <option value="US">United States (US · GLEIF + FDA NDC)</option>
              <option value="GB">United Kingdom (GB)</option>
              <option value="DE">Germany (DE)</option>
              <option value="FR">France (FR · Official INSEE + LEI)</option>
              <option value="NO">Norway (NO · Official Brønnøysund + LEI)</option>
              <option value="AE">United Arab Emirates (AE)</option>
              <option value="SG">Singapore (SG)</option>
              <option value="CA">Canada (CA)</option>
              <option value="NL">Netherlands (NL)</option>
              <option value="IN">India (IN)</option>
            </select>
          </div>
          <div class="dir-field">
            <button type="button" class="dir-btn" id="dir-live-search-btn">Verify Live Entities</button>
          </div>
        </div>

        <div class="dir-meta-row">
          <span id="dir-buyer-summary">Loading verified importers…</span>
          <div class="dir-atlas-stats">
            <button type="button" class="dir-btn-ghost" id="dir-clear-hs-btn">Search All HS Codes</button>
          </div>
        </div>
        <div class="dir-info-banner" id="dir-buyer-notice" hidden></div>

        <div class="dir-grid" id="dir-buyers-results"></div>

        <div class="dir-pager" id="dir-buyers-pager" hidden>
          <span id="dir-buyers-page-info">Page 1</span>
          <div class="dir-pager-btns">
            <button type="button" class="dir-btn-ghost" id="dir-buyers-prev">← Previous</button>
            <button type="button" class="dir-btn-ghost" id="dir-buyers-next">Next →</button>
          </div>
        </div>
      </article>
    `;

    mount.querySelectorAll("[data-buyer-mode]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const mode = btn.getAttribute("data-buyer-mode") || "foreign";
        syncQuickNavState(mode === "live" ? "live" : "buyers");
        switchBuyerMode(mode);
      });
    });

    const fBtn = document.getElementById("dir-foreign-search-btn");
    const fInput = document.getElementById("dir-foreign-q");
    const fOrigin = document.getElementById("dir-foreign-origin");
    const clearHsBtn = document.getElementById("dir-clear-hs-btn");
    let foreignTimer = null;

    const triggerForeignSearch = () => {
      clearTimeout(foreignTimer);
      buyersState.q = fInput.value.trim();
      buyersState.origin = fOrigin.value;
      buyersState.page = 1;
      buyersState.autoNotice = "";
      fetchForeignBuyers(true);
    };

    fBtn.addEventListener("click", triggerForeignSearch);
    fInput.addEventListener("input", () => {
      clearTimeout(foreignTimer);
      foreignTimer = setTimeout(triggerForeignSearch, 320);
    });
    fInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        triggerForeignSearch();
      }
    });
    fOrigin.addEventListener("change", () => {
      buyersState.origin = fOrigin.value;
      buyersState.page = 1;
      buyersState.autoNotice = "";
      fetchForeignBuyers(false);
    });
    clearHsBtn.addEventListener("click", () => {
      if (buyersState.hs) {
        buyersState.hs = "";
        clearHsBtn.textContent = "Lock to HS " + getActiveHs();
      } else {
        buyersState.hs = getActiveHs();
        clearHsBtn.textContent = "Search All HS Codes";
      }
      buyersState.page = 1;
      buyersState.autoNotice = "";
      updateBuyerHeader();
      fetchForeignBuyers(false);
    });

    document.getElementById("dir-live-search-btn").addEventListener("click", fetchLiveRegistries);
    document.getElementById("dir-live-q").addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        fetchLiveRegistries();
      }
    });
    document.getElementById("dir-live-country").addEventListener("change", fetchLiveRegistries);

    document.getElementById("dir-buyers-prev").addEventListener("click", () => {
      if (buyersState.page > 1) {
        buyersState.page -= 1;
        fetchForeignBuyers();
      }
    });
    document.getElementById("dir-buyers-next").addEventListener("click", () => {
      buyersState.page += 1;
      fetchForeignBuyers();
    });
  }

  async function fetchForeignBuyers(allowAutoExpand = true) {
    const grid = document.getElementById("dir-buyers-results");
    const summary = document.getElementById("dir-buyer-summary");
    const noticeEl = document.getElementById("dir-buyer-notice");
    const pager = document.getElementById("dir-buyers-pager");
    if (!grid || !summary) return;

    updateBuyerHeader();
    if (noticeEl) {
      noticeEl.hidden = !buyersState.autoNotice;
      noticeEl.textContent = buyersState.autoNotice || "";
    }
    grid.innerHTML = `<div class="dir-empty">Searching verified 2024 importers…</div>`;
    pager.hidden = true;

    try {
      const qs = new URLSearchParams({
        scope: "foreign",
        hs: buyersState.hs,
        q: buyersState.q,
        origin: buyersState.origin,
        page: String(buyersState.page)
      });
      const res = await fetch(`/api/businesses?${qs.toString()}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load importers");

      const total = Number(data.total || 0);
      const globalTotal = Number(data.globalTotal || 0);
      const chapterPeerTotal = Number(data.chapterPeerTotal || 0);
      const indiaCnt = Number(data.indiaOriginCount || 0);

      // Auto-expand empty results so exporters never hit silent dead ends for products like Milk (0401)
      if (allowAutoExpand && total === 0) {
        const fOrigin = document.getElementById("dir-foreign-origin");
        const clearBtn = document.getElementById("dir-clear-hs-btn");
        if (buyersState.origin === "india" && globalTotal > 0) {
          buyersState.origin = "all";
          if (fOrigin) fOrigin.value = "all";
          buyersState.autoNotice = `0 India-tagged records for this filter yet — showing all ${globalTotal.toLocaleString("en-IN")} global importers.`;
          return fetchForeignBuyers(false);
        }
        if (buyersState.hs && buyersState.q) {
          const prevHs = buyersState.hs;
          buyersState.hs = "";
          buyersState.origin = "all";
          if (fOrigin) fOrigin.value = "all";
          if (clearBtn) clearBtn.textContent = "Lock to HS " + getActiveHs();
          buyersState.autoNotice = `0 matches inside HS ${prevHs} for "${buyersState.q}" — automatically showing matches across all 1,126 HS categories.`;
          return fetchForeignBuyers(false);
        }
        if (buyersState.hs.length === 4 && !buyersState.q && chapterPeerTotal > 0) {
          const prevHs = buyersState.hs;
          const chPrefix = prevHs.slice(0, 2);
          buyersState.hs = chPrefix;
          buyersState.origin = "all";
          if (fOrigin) fOrigin.value = "all";
          if (clearBtn) clearBtn.textContent = "Lock to HS " + getActiveHs();
          buyersState.autoNotice = `0 exact HS ${prevHs} importers in Canada ISED 2024 — showing all ${chapterPeerTotal.toLocaleString("en-IN")} Chapter ${chPrefix} importers instead.`;
          return fetchForeignBuyers(false);
        }
      }

      summary.textContent = `${total.toLocaleString("en-IN")} importers shown · ${indiaCnt.toLocaleString("en-IN")} already import from India (Source: Canada ISED 2024)`;

      if (!data.items || !data.items.length) {
        const unlockBtnHtml = buyersState.hs
          ? `<div style="margin-top:0.75rem;"><button type="button" class="dir-btn" id="dir-empty-unlock-hs">Search All 20,409 Buyers Across All HS Codes →</button></div>`
          : "";
        grid.innerHTML = `<div class="dir-empty">No Canada 2024 importers matched this filter. Try switching Origin Filter to <strong>All Global Importers</strong> or click <strong>Search All HS Codes</strong>.${unlockBtnHtml}</div>`;
        document.getElementById("dir-empty-unlock-hs")?.addEventListener("click", () => {
          buyersState.hs = "";
          buyersState.origin = "all";
          buyersState.autoNotice = "";
          const origSel = document.getElementById("dir-foreign-origin");
          if (origSel) origSel.value = "all";
          const clrBtn = document.getElementById("dir-clear-hs-btn");
          if (clrBtn) clrBtn.textContent = "Lock to HS " + getActiveHs();
          buyersState.page = 1;
          fetchForeignBuyers(false);
        });
        return;
      }

      grid.innerHTML = data.items
        .map((item) => {
          const fromIndia = String(item.origin || "").toLowerCase().includes("india");
          const loc = [item.city, item.region, item.postal].filter(Boolean).join(", ");
          const hsLabel = item.hsDesc ? `${item.hs6 || item.hs4} · ${item.hsDesc}` : `${item.hs6 || item.hs4}`;
          const searchUrl = `https://www.google.com/search?q=${encodeURIComponent(item.company + " " + (item.city || "") + " importer")}`;
          const linkedinUrl = `https://www.google.com/search?q=${encodeURIComponent(`site:linkedin.com/in "${item.company}" (procurement OR buyer OR sourcing OR import)`)}`;
          const manifestUrl = `https://www.importinfo.com/search?q=${encodeURIComponent(item.company)}`;
          return `
            <div class="dir-card">
              <div>
                <div class="dir-card-top">
                  <span class="dir-badge">HS ${esc(item.hs6 || item.hs4)}</span>
                  ${fromIndia ? '<span class="dir-badge dir-badge-india">Imports from India</span>' : '<span class="dir-badge">Global Buyer</span>'}
                </div>
                <h4 class="dir-card-title">${esc(item.company)}</h4>
                ${item.hsDesc ? `<p class="dir-card-sub"><strong>Category:</strong> ${esc(hsLabel)}</p>` : ""}
                <p class="dir-card-sub"><strong>Location:</strong> ${esc(loc || "Canada")}</p>
                <p class="dir-card-sub"><strong>Origins:</strong> ${esc(item.origin || "Reported Importer")}</p>
              </div>
              <div class="dir-card-actions">
                <a class="dir-contact-link" href="${searchUrl}" target="_blank" rel="noopener noreferrer">Website ↗</a>
                <a class="dir-contact-link" href="${linkedinUrl}" target="_blank" rel="noopener noreferrer">Buyer LinkedIn ↗</a>
                <a class="dir-contact-link" href="${manifestUrl}" target="_blank" rel="noopener noreferrer">US B/L ↗</a>
                <button type="button" class="dir-contact-link" data-screen-sanction="${esc(item.company)}">Sanctions</button>
                <button type="button" class="dir-contact-link dir-pin-btn" data-pin-buyer="${esc(item.company)}" data-pin-loc="${esc(loc || "Canada")}">Pin +</button>
              </div>
            </div>
          `;
        })
        .join("");

      const pages = Math.max(1, Number(data.pages || 1));
      document.getElementById("dir-buyers-page-info").textContent = `Page ${data.page} of ${pages} (${total.toLocaleString("en-IN")} records)`;
      if (pages > 1) {
        pager.hidden = false;
        document.getElementById("dir-buyers-prev").disabled = data.page <= 1;
        document.getElementById("dir-buyers-next").disabled = data.page >= pages;
      } else {
        pager.hidden = true;
      }
    } catch (err) {
      summary.textContent = "Unable to load buyer records right now.";
      grid.innerHTML = `<div class="dir-empty">${esc(err.message)}</div>`;
    }
  }

  async function fetchLiveRegistries() {
    const grid = document.getElementById("dir-buyers-results");
    const summary = document.getElementById("dir-buyer-summary");
    const pager = document.getElementById("dir-buyers-pager");
    const q = document.getElementById("dir-live-q")?.value.trim() || "";
    const country = document.getElementById("dir-live-country")?.value || "ALL";
    if (!grid || !summary) return;

    pager.hidden = true;
    if (q.length < 2) {
      summary.textContent = "Enter at least 2 characters to search official global registries.";
      grid.innerHTML = `<div class="dir-empty">Type any company name or trade keyword above and press <strong>Verify Live Entities</strong>.</div>`;
      return;
    }

    summary.textContent = "Querying GLEIF, France INSEE, Norway Brønnøysund & US FDA NDC…";
    grid.innerHTML = `<div class="dir-empty">Checking live global company records…</div>`;

    try {
      const qs = new URLSearchParams({ scope: "live", q, country });
      const res = await fetch(`/api/businesses?${qs.toString()}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Registry query failed");

      summary.textContent = `${Number(data.total || 0)} verified entities found via ${data.source}`;
      if (!data.items || !data.items.length) {
        grid.innerHTML = `<div class="dir-empty">No active registered entities matched "${esc(q)}" in ${country === "ALL" ? "selected registries" : COUNTRY_LABELS[country] || country}.</div>`;
        return;
      }

      grid.innerHTML = data.items
        .map((ent) => {
          const loc = [ent.city, ent.region, COUNTRY_LABELS[ent.country] || ent.country].filter(Boolean).join(", ");
          const linkedinUrl = `https://www.google.com/search?q=${encodeURIComponent(`site:linkedin.com/in "${ent.name}" (procurement OR buyer OR sourcing OR import)`)}`;
          const manifestUrl = `https://www.importinfo.com/search?q=${encodeURIComponent(ent.name)}`;
          return `
            <div class="dir-card">
              <div>
                <div class="dir-card-top">
                  <span class="dir-badge">${esc(ent.registry)}</span>
                  <span class="dir-badge dir-badge-india">${esc(ent.status || "ACTIVE")}</span>
                </div>
                <h4 class="dir-card-title">${esc(ent.name)}</h4>
                <p class="dir-card-sub"><strong>ID:</strong> ${esc(ent.regId || "Registered")}</p>
                <p class="dir-card-sub"><strong>HQ:</strong> ${esc(loc || "Global")}</p>
                ${ent.category ? `<p class="dir-card-sub"><strong>Classification:</strong> ${esc(ent.category)}</p>` : ""}
              </div>
              <div class="dir-card-actions">
                <a class="dir-contact-link" href="${esc(ent.verifyUrl)}" target="_blank" rel="noopener noreferrer">Official Record ↗</a>
                <a class="dir-contact-link" href="${linkedinUrl}" target="_blank" rel="noopener noreferrer">Buyer LinkedIn ↗</a>
                <a class="dir-contact-link" href="${manifestUrl}" target="_blank" rel="noopener noreferrer">US B/L ↗</a>
                <button type="button" class="dir-contact-link" data-screen-sanction="${esc(ent.name)}">Sanctions</button>
                <button type="button" class="dir-contact-link dir-pin-btn" data-pin-buyer="${esc(ent.name)}" data-pin-loc="${esc(loc || "Global")}">Pin +</button>
              </div>
            </div>
          `;
        })
        .join("");
    } catch (err) {
      summary.textContent = "Registry check failed.";
      grid.innerHTML = `<div class="dir-empty">${esc(err.message)}</div>`;
    }
  }

  function renderRegionalHubs() {
    const mount = document.getElementById("eco-regional-hubs");
    if (!mount) return;
    const regions = [
      {
        iso: "AE",
        title: "United Arab Emirates",
        badge: "CEPA 0–5% Duty",
        desc: "Verify Dubai/UAE mainland & free-zone trading companies and launch instant GLEIF entity lookups.",
        links: [
          ["Dubai Chambers Dir. ↗", "https://www.dubaichambers.com/en/"],
          ["MoIAT / ESMA ↗", "https://moiat.gov.ae/"]
        ]
      },
      {
        iso: "DE",
        title: "European Union (DE / NL / FR)",
        badge: "VIES + INSEE + LEI",
        desc: "Validate EU VAT numbers, search France's official INSEE business registry, or run live GLEIF checks.",
        links: [
          ["EU VIES VAT Check ↗", "https://ec.europa.eu/taxation_customs/vies/"],
          ["EU Access2Markets ↗", "https://trade.ec.europa.eu/access-to-markets/en/home"]
        ]
      },
      {
        iso: "GB",
        title: "United Kingdom",
        badge: "UK DCTS Regime",
        desc: "Inspect live UK importer filings, incorporation dates, and officers directly on Companies House.",
        links: [
          ["Companies House ↗", "https://find-and-update.company-information.service.gov.uk/"],
          ["UK Trade Tariff ↗", "https://www.trade-tariff.service.gov.uk/"]
        ]
      },
      {
        iso: "US",
        title: "United States",
        badge: "FDA + SEC + USITC",
        desc: "Verify US public importers via SEC EDGAR, check FDA compliance rules, and look up HTSUS duties.",
        links: [
          ["SEC EDGAR ↗", "https://www.sec.gov/edgar/search/"],
          ["USITC DataWeb / HTS ↗", "https://hts.usitc.gov/"]
        ]
      },
      {
        iso: "AU",
        title: "Australia",
        badge: "IndAus ECTA 0% Duty",
        desc: "Confirm active ABN / GST registrations before quoting under zero-duty Australia ECTA preferences.",
        links: [
          ["ABN Lookup ↗", "https://abr.business.gov.au/"],
          ["DAFF BICON Rules ↗", "https://bicon.agriculture.gov.au/"]
        ]
      },
      {
        iso: "CA",
        title: "Canada",
        badge: "20,409 Live Records",
        desc: "Already indexed in the search card above—filter by HS code and Warm Leads importing from India.",
        links: [
          ["Canada ISED Source ↗", "https://ised-isde.canada.ca/site/canadian-importers-database/en"],
          ["CBSA CARM Portal ↗", "https://ccp-pcc.cbsa-asfc.cloud-nuage.canada.ca/"]
        ]
      }
    ];

    mount.innerHTML = `
      <div class="card-head">
        <div>
          <span class="card-kicker">MULTI-REGION BUYER EXPANSION · OFFICIAL PUBLIC REGISTRIES</span>
          <h3 class="card-title">Verify Importers Across 6 Global Trade Regions</h3>
        </div>
        <span class="source-tag">Live API + Govt Portals</span>
      </div>
      <p class="card-note">
        Jump straight from any target market into official company verification portals or trigger a live global GLEIF / France INSEE search in one click.
      </p>
      <div class="eco-region-grid">
        ${regions
          .map(
            (r) => `
          <div class="dir-card">
            <div>
              <div class="dir-card-top">
                <span class="dir-badge">${esc(r.iso)}</span>
                <span class="dir-badge dir-badge-india">${esc(r.badge)}</span>
              </div>
              <h4 class="dir-card-title">${esc(r.title)}</h4>
              <p class="dir-card-sub">${esc(r.desc)}</p>
            </div>
            <div class="dir-card-actions">
              <button type="button" class="dir-contact-link dir-pin-btn" data-live-region="${esc(r.iso)}">Query Live LEI ↗</button>
              ${r.links
                .map(
                  ([lbl, url]) =>
                    `<a class="dir-contact-link" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(lbl)}</a>`
                )
                .join("")}
            </div>
          </div>`
          )
          .join("")}
      </div>`;

    mount.querySelectorAll("[data-live-region]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const iso = btn.getAttribute("data-live-region") || "ALL";
        switchBuyerMode("live");
        syncQuickNavState("live");
        const sel = document.getElementById("dir-live-country");
        if (sel) {
          sel.value = [...sel.options].some((o) => o.value === iso) ? iso : "ALL";
        }
        const qInput = document.getElementById("dir-live-q");
        if (qInput) {
          qInput.scrollIntoView({ behavior: "smooth", block: "center" });
          qInput.focus();
        }
      });
    });
  }

  function init() {
    wireTabSync();
    const buyersMount = document.getElementById("dir-buyers-mount");
    if (!buyersMount) return;

    renderBuyersShell(buyersMount);
    renderRegionalHubs();
    buyersState.hs = getActiveHs();
    fetchForeignBuyers();

    buyersMount.addEventListener("click", (e) => {
      const sancBtn = e.target.closest("[data-screen-sanction]");
      if (sancBtn) {
        const name = sancBtn.getAttribute("data-screen-sanction") || "";
        if (name) window.PrajnXShield?.screenCompany?.(name);
        return;
      }
      const btn = e.target.closest("[data-pin-buyer]");
      if (!btn) return;
      const name = btn.getAttribute("data-pin-buyer") || "";
      const loc = btn.getAttribute("data-pin-loc") || "";
      if (!name) return;
      window.PrajnXEco?.pinBuyer?.(name, loc);
      buyersMount.querySelectorAll("[data-pin-buyer]").forEach((b) => {
        b.classList.remove("is-pinned");
        b.textContent = "Pin Buyer +";
      });
      btn.classList.add("is-pinned");
      btn.textContent = "Pinned ✓";
    });

    const hsBadge = document.getElementById("active-hs-badge");
    if (hsBadge && typeof MutationObserver !== "undefined") {
      const obs = new MutationObserver(() => {
        const nextHs = getActiveHs();
        if (buyersState.hs !== "" && nextHs !== buyersState.hs) {
          buyersState.hs = nextHs;
          buyersState.origin = "india";
          buyersState.autoNotice = "";
          const fOrigin = document.getElementById("dir-foreign-origin");
          if (fOrigin) fOrigin.value = "india";
          buyersState.page = 1;
          if (buyersState.mode === "foreign") fetchForeignBuyers(true);
          else updateBuyerHeader();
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
