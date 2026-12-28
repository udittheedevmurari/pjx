/**
 * PRAJNX — Global Instant Command Search (Cmd+K / Ctrl+K) powered by MiniSearch
 *
 * Fuzzy-searches across all PrajnXport calculators, Compliance tools, HS codes,
 * PrajnX Talent calculators/matchers, and live /api/blog SEO playbooks.
 */

(function () {
  "use strict";

  const STATIC_ITEMS = [
    { id: "tool-trade", title: "PrajnXport Export Portal (HS Search & UN Comtrade)", cat: "Tool", desc: "Search 1,200+ HS codes, export gaps, buyers & suppliers", url: "/prajnxport" },
    { id: "tool-tariff", title: "Live Duty, FTA Edge & RoDTEP Calculator", cat: "Tool", desc: "UK Trade Tariff MFN vs DCTS, UAE CEPA, Australia ECTA, World Bank LPI", url: "/prajnxport#mod-pricing" },
    { id: "tool-container", title: "3D Container Load & CBM Packing Planner", cat: "Tool", desc: "Interactive Three.js 20ft/40ft/40HC cargo layout & weight-out vs cube-out", url: "/prajnxport#mod-pricing" },
    { id: "tool-shield", title: "Buyer Scam Shield, Sanctions (OFAC/UN/EU) & RDAP Domain Check", cat: "Tool", desc: "BEC fraud scan, OFAC/EU sanctions screen, RDAP age, MX/SPF/DMARC & 270-day EDPMS clock", url: "/prajnxport#mod-buyers" },
    { id: "tool-sec", title: "Live Company Registry Lookup (GLEIF, SEC EDGAR, INSEE, FDA, Brreg)", cat: "Tool", desc: "Verify 17M+ importers worldwide across 5 official government & LEI registries", url: "/prajnxport#mod-buyers" },
    { id: "tool-talent", title: "PrajnX Talent — Direct India ↔ US & EU Remote Jobs", cat: "Tool", desc: "Live Greenhouse/Ashby Direct ATS & global remote jobs + FX benchmarks", url: "/prajnxtalent" },
    { id: "tool-matcher", title: "Private In-Browser PDF Resume-to-Job Fit Matcher", cat: "Tool", desc: "Zero-upload PDF.js skill match & AI tailored application pitch", url: "/prajnxtalent#opportunities" },
    { id: "tool-invoice", title: "Export-of-Services Invoice Generator & e-FIRA Tracker", cat: "Tool", desc: "A4 GST-LUT 0% IGST USD/EUR/GBP invoice with live ECB FX rates", url: "/prajnxtalent#compliance" },
    { id: "hs-1006", title: "HS 1006 — Export Basmati & Non-Basmati Rice from India", cat: "HS Guide", desc: "APEDA, phytosanitary, UAE CEPA & dynamic pSEO guide", url: "/blog/hs/1006" },
    { id: "hs-0910", title: "HS 0910 — Export Turmeric & Indian Spices", cat: "HS Guide", desc: "Spices Board CRES, EU RASFF MRL, EtO-free testing", url: "/blog/hs/0910" },
    { id: "hs-3004", title: "HS 3004 — Export Pharmaceuticals & Formulations", cat: "HS Guide", desc: "PHARMEXCIL, WHO-GMP, US FDA & iVEDA traceability", url: "/blog/hs/3004" },
    { id: "hs-4202", title: "HS 4202 — Export Leather Bags & Wallets from India", cat: "HS Guide", desc: "CLE registration, EU REACH Chromium-VI & UK DCTS 0% duty", url: "/blog/hs/4202" },
    { id: "hs-8708", title: "HS 8708 — Export Auto Parts & Engineering Components", cat: "HS Guide", desc: "EEPC India, IATF 16949 & US Section 301 differential", url: "/blog/hs/8708" }
  ];

  let items = [...STATIC_ITEMS];
  let miniSearch = null;
  let loadedBlogs = false;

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
    if (document.getElementById("px-cmdk-style")) return;
    const st = document.createElement("style");
    st.id = "px-cmdk-style";
    st.textContent = `
      #px-cmdk-fab {
        position: fixed;
        bottom: 18px;
        left: 18px;
        z-index: 9980;
        display: inline-flex;
        align-items: center;
        gap: 0.45rem;
        padding: 0.52rem 0.85rem;
        border-radius: 999px;
        background: rgba(7, 19, 33, 0.9);
        color: #f8fafc;
        border: 1px solid rgba(148, 163, 184, 0.35);
        box-shadow: 0 8px 24px rgba(2, 6, 23, 0.25);
        font-family: "Inter", system-ui, sans-serif;
        font-size: 0.78rem;
        font-weight: 500;
        cursor: pointer;
        backdrop-filter: blur(8px);
      }
      #px-cmdk-fab kbd {
        font-family: "JetBrains Mono", monospace;
        font-size: 0.68rem;
        padding: 0.1rem 0.35rem;
        border-radius: 4px;
        background: rgba(255,255,255,0.14);
      }
      #px-cmdk-overlay {
        position: fixed;
        inset: 0;
        z-index: 10020;
        background: rgba(2, 6, 23, 0.62);
        backdrop-filter: blur(4px);
        display: flex;
        align-items: flex-start;
        justify-content: center;
        padding: 10vh 1rem 1rem;
      }
      #px-cmdk-overlay[hidden] { display: none; }
      .px-cmdk-box {
        width: 100%;
        max-width: 620px;
        background: #0b1628;
        color: #f1f5f9;
        border: 1px solid rgba(148, 163, 184, 0.26);
        border-radius: 14px;
        box-shadow: 0 24px 60px rgba(0, 0, 0, 0.45);
        overflow: hidden;
        font-family: "Inter", system-ui, sans-serif;
      }
      .px-cmdk-input-row {
        display: flex;
        align-items: center;
        padding: 0.85rem 1rem;
        border-bottom: 1px solid rgba(148, 163, 184, 0.18);
        gap: 0.6rem;
      }
      .px-cmdk-input {
        flex: 1;
        border: none;
        background: transparent;
        color: #ffffff;
        font-size: 0.98rem;
        outline: none;
      }
      .px-cmdk-list {
        max-height: 55vh;
        overflow-y: auto;
        padding: 0.45rem;
      }
      .px-cmdk-item {
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 0.75rem;
        padding: 0.65rem 0.75rem;
        border-radius: 8px;
        color: #e2e8f0;
        text-decoration: none;
      }
      .px-cmdk-item:hover {
        background: rgba(56, 189, 248, 0.14);
      }
      .px-cmdk-cat {
        font-family: "JetBrains Mono", monospace;
        font-size: 0.66rem;
        padding: 0.14rem 0.42rem;
        border-radius: 4px;
        background: rgba(56, 189, 248, 0.16);
        color: #7dd3fc;
        white-space: nowrap;
      }
      @media (max-width: 768px) {
        #px-cmdk-fab { bottom: 68px; left: 12px; }
        .px-cmdk-input { font-size: 16px; }
      }
    `;
    document.head.appendChild(st);
  }

  async function initMiniSearch() {
    if (!loadedBlogs) {
      loadedBlogs = true;
      try {
        const res = await fetch("/api/blog");
        if (res.ok) {
          const data = await res.json();
          for (const p of data.posts || []) {
            items.push({
              id: `blog-${p.slug}`,
              title: p.title,
              cat: p.tag || p.category || "Guide",
              desc: p.description || "",
              url: `/blog/${p.slug}`
            });
          }
        }
      } catch {
        // ignore network issues
      }
    }
    try {
      const mod = await import("https://cdn.jsdelivr.net/npm/minisearch@7.1.0/dist/es/index.js");
      const MiniSearch = mod.default || mod.MiniSearch;
      if (MiniSearch) {
        miniSearch = new MiniSearch({
          fields: ["title", "desc", "cat"],
          storeFields: ["id", "title", "desc", "cat", "url"],
          searchOptions: { prefix: true, fuzzy: 0.2, boost: { title: 2 } }
        });
        miniSearch.addAll(items);
      }
    } catch {
      miniSearch = null;
    }
  }

  function renderResults(q) {
    const list = document.getElementById("px-cmdk-list");
    if (!list) return;
    const query = String(q || "").trim();
    let hits;
    if (!query) {
      hits = items.slice(0, 10);
    } else if (miniSearch) {
      hits = miniSearch.search(query).slice(0, 12);
    } else {
      const low = query.toLowerCase();
      hits = items
        .filter((it) => `${it.title} ${it.desc} ${it.cat}`.toLowerCase().includes(low))
        .slice(0, 12);
    }
    if (!hits.length) {
      list.innerHTML = `<div style="padding:1rem;text-align:center;color:#94a3b8;font-size:0.86rem;">No tools or guides matched "${esc(query)}". Try HS 1006, CBAM, Sanctions, Invoice, or Resume.</div>`;
      return;
    }
    list.innerHTML = hits
      .map(
        (h) => `
        <a class="px-cmdk-item" href="${esc(h.url)}">
          <div style="min-width:0;">
            <div style="font-weight:600;font-size:0.88rem;color:#fff;">${esc(h.title)}</div>
            <div style="font-size:0.76rem;color:#94a3b8;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(h.desc)}</div>
          </div>
          <span class="px-cmdk-cat">${esc(h.cat)}</span>
        </a>`
      )
      .join("");
  }

  async function openModal() {
    const overlay = document.getElementById("px-cmdk-overlay");
    if (!overlay) return;
    overlay.hidden = false;
    const inp = document.getElementById("px-cmdk-input");
    if (inp) {
      inp.focus();
      inp.select();
    }
    renderResults(inp?.value || "");
    if (!miniSearch || !loadedBlogs) {
      await initMiniSearch();
      renderResults(inp?.value || "");
    }
  }

  function closeModal() {
    const overlay = document.getElementById("px-cmdk-overlay");
    if (overlay) overlay.hidden = true;
  }

  function mount() {
    if (document.getElementById("px-cmdk-overlay")) return;
    const fab = document.createElement("button");
    fab.id = "px-cmdk-fab";
    fab.type = "button";
    fab.setAttribute("aria-label", "Quick Search Tools and Guides");
    fab.innerHTML = `<span>Search Tools &amp; Guides</span> <kbd>⌘K</kbd>`;

    const overlay = document.createElement("div");
    overlay.id = "px-cmdk-overlay";
    overlay.hidden = true;
    overlay.innerHTML = `
      <div class="px-cmdk-box" role="dialog" aria-modal="true" aria-label="PrajnX Command Search">
        <div class="px-cmdk-input-row">
          <span style="color:#38bdf8;font-weight:700;">⌕</span>
          <input id="px-cmdk-input" class="px-cmdk-input" type="search" placeholder="Search HS codes, RoDTEP, Sanctions, Resume Matcher, e-FIRA, Blogs…" />
          <button type="button" id="px-cmdk-close" style="background:none;border:none;color:#94a3b8;font-size:1.1rem;cursor:pointer;">✕</button>
        </div>
        <div class="px-cmdk-list" id="px-cmdk-list"></div>
      </div>
    `;

    document.body.append(fab, overlay);

    fab.addEventListener("click", openModal);
    document.getElementById("px-cmdk-close")?.addEventListener("click", closeModal);
    overlay.addEventListener("click", (e) => {
      if (e.target === overlay) closeModal();
    });
    document.getElementById("px-cmdk-input")?.addEventListener("input", (e) => renderResults(e.target.value));
    overlay.addEventListener("click", (e) => {
      if (e.target.closest(".px-cmdk-item")) closeModal();
    });

    document.addEventListener("keydown", (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (overlay.hidden) openModal();
        else closeModal();
      } else if (e.key === "Escape" && !overlay.hidden) {
        closeModal();
      }
    });
  }

  function init() {
    injectStyles();
    mount();
    window.PrajnXSearch = { open: openModal };
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
