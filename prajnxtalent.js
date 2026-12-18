/* ==========================================================================
   PRAJNX TALENT — Real-Time Cross-Border Talent Portal
   Zero mandatory sign-up · Live /api/jobs sync · Browser-persisted shortlists
   ========================================================================== */

(() => {
  "use strict";

  const STORAGE_KEYS = {
    theme: "prajnx_talent_theme",
    currency: "prajnx_talent_currency",
    saved: "prajnx_talent_saved_ids",
    checks: "prajnx_talent_checks",
    draftRoles: "prajnx_talent_posted_roles",
    jobsCache: "prajnx_talent_jobs_snapshot_v1"
  };

  const AUTO_SYNC_MS = 5 * 60 * 1000; // 5 minutes while tab is visible
  const PAGE_STEP = 24;

  const FX = {
    USD: 1,
    EUR: 0.92,
    INR: 85.5
  };

  const ROLE_BENCHMARKS = [
    {
      id: "swe-fullstack",
      track: "Engineering",
      title: "Senior Full-Stack / Backend Engineer",
      subtitle: "TypeScript, Python, Go, Cloud & APIs",
      indiaMonthlyUsd: 4200,
      usAnnualUsd: 165000,
      euAnnualUsd: 98000,
      overlap: "4–5h EST / 5–6h CET",
      demand: "Very High"
    },
    {
      id: "ai-ml-eng",
      track: "Engineering",
      title: "Applied AI / ML Engineer",
      subtitle: "LLMs, RAG, PyTorch, Inference & Evals",
      indiaMonthlyUsd: 5400,
      usAnnualUsd: 210000,
      euAnnualUsd: 120000,
      overlap: "4–5h EST / 5–6h CET",
      demand: "Very High"
    },
    {
      id: "data-annotator-domain",
      track: "AI & Data Annotation",
      title: "AI Data Annotator & RLHF Specialist (Domain)",
      subtitle: "Code, Finance, Legal, Medical & Multimodal Evals",
      indiaMonthlyUsd: 1850,
      usAnnualUsd: 68000,
      euAnnualUsd: 48000,
      overlap: "Async + 2–3h sync",
      demand: "High"
    },
    {
      id: "data-annotator-general",
      track: "AI & Data Annotation",
      title: "Computer Vision / Labeling QA Lead",
      subtitle: "Bounding boxes, LiDAR, Taxonomy & QA Audits",
      indiaMonthlyUsd: 1250,
      usAnnualUsd: 52000,
      euAnnualUsd: 39000,
      overlap: "Async + 2–3h sync",
      demand: "High"
    },
    {
      id: "fpa-finance",
      track: "Finance & Tax",
      title: "Senior Accountant / FP&A Analyst (US GAAP / IFRS)",
      subtitle: "CA, CPA, ACCA — Month-end Close, Reporting & Modeling",
      indiaMonthlyUsd: 3100,
      usAnnualUsd: 118000,
      euAnnualUsd: 78000,
      overlap: "4–6h EST / 6h CET",
      demand: "Very High"
    },
    {
      id: "audit-tax",
      track: "Finance & Tax",
      title: "US/EU Tax & Compliance Associate",
      subtitle: "Bookkeeping, Reconciliation, Audit Prep & Payroll",
      indiaMonthlyUsd: 2100,
      usAnnualUsd: 82000,
      euAnnualUsd: 58000,
      overlap: "4–6h EST / 5–6h CET",
      demand: "High"
    },
    {
      id: "data-analyst-bi",
      track: "Analytics & Ops",
      title: "Analytics Engineer / BI Specialist",
      subtitle: "SQL, dbt, Snowflake, Power BI & Attribution",
      indiaMonthlyUsd: 2900,
      usAnnualUsd: 125000,
      euAnnualUsd: 76000,
      overlap: "4h EST / 5–6h CET",
      demand: "High"
    },
    {
      id: "product-designer",
      track: "Design & Product",
      title: "Product Designer (UI/UX & Design Systems)",
      subtitle: "Figma, B2B SaaS Workflows, Prototyping",
      indiaMonthlyUsd: 3200,
      usAnnualUsd: 138000,
      euAnnualUsd: 82000,
      overlap: "4h EST / 5–6h CET",
      demand: "Moderate"
    }
  ];

  const TALENT_CHECKS = [
    {
      id: "t-w8ben",
      title: "File W-8BEN (for US employers)",
      desc: "Certifies foreign status so US payers generally do not withhold 30% US backup tax on remote services performed outside the US."
    },
    {
      id: "t-gst-lut",
      title: "GST Registration & Annual LUT (if > ₹20L turnover)",
      desc: "Exports of services from India are zero-rated (0% GST) when backed by a Letter of Undertaking (LUT) on the GST portal."
    },
    {
      id: "t-fira",
      title: "Collect e-FIRA / FIRC for every USD or EUR payout",
      desc: "Required proof of inward foreign remittance for GST zero-rating and bank compliance (provided by banks or PA-CB fintechs)."
    },
    {
      id: "t-44ada",
      title: "Review Section 44ADA presumptive taxation with a CA",
      desc: "Eligible independent professionals (engineers, analysts, designers, etc.) often assess simplified tax treatment on gross receipts."
    },
    {
      id: "t-contract",
      title: "Sign direct Master Services Agreement (MSA) & IP clause",
      desc: "Lock payment currency, Net-15/Net-30 payout window, FX bank details, termination notice, and clear confidentiality terms."
    }
  ];

  const EMPLOYER_CHECKS = [
    {
      id: "e-model",
      title: "Choose Direct B2B Contractor vs. Full-Time EOR",
      desc: "Direct contractors fit flexible/project roles; an Employer of Record (EOR) handles local Indian payroll, PF, gratuity, and labor compliance."
    },
    {
      id: "e-w8",
      title: "Collect signed W-8BEN / W-8BEN-E before first payout",
      desc: "Standard documentation for US-based companies paying independent Indian contractors or Indian private limited entities."
    },
    {
      id: "e-ip",
      title: "Execute IP Assignment & Confidentiality Agreement",
      desc: "Ensure work-for-hire code, financial models, and labeled datasets transfer cleanly to your US/EU legal entity."
    },
    {
      id: "e-data",
      title: "Verify GDPR / SOC 2 / India DPDP data controls",
      desc: "Critical for finance records and AI data annotation involving customer PII, healthcare, or proprietary source code."
    },
    {
      id: "e-pe",
      title: "Confirm Permanent Establishment (PE) risk",
      desc: "Ensure remote contractor arrangements do not inadvertently create taxable local presence for your US/EU entity."
    }
  ];

  const state = {
    theme: localStorage.getItem(STORAGE_KEYS.theme) || "light",
    currency: localStorage.getItem(STORAGE_KEYS.currency) || "USD",
    audience: "talent",
    trackFilter: "All",
    selectedRoleId: "swe-fullstack",
    search: "",
    oppTrack: "All",
    oppRegion: "All",
    oppSort: "newest",
    indiaOnly: false,
    showSavedOnly: false,
    visibleLimit: PAGE_STEP,
    savedIds: new Set(readJson(STORAGE_KEYS.saved, [])),
    checks: readJson(STORAGE_KEYS.checks, {}),
    draftRoles: readJson(STORAGE_KEYS.draftRoles, []),
    liveJobs: [],
    sources: [],
    syncedAt: null,
    isSyncing: false,
    syncError: "",
    activeApplyOpp: null
  };

  let syncTimer = null;
  let relativeClockTimer = null;

  function readJson(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function writeJson(key, val) {
    try {
      localStorage.setItem(key, JSON.stringify(val));
    } catch {
      // ignore quota errors
    }
  }

  function escapeHtml(str) {
    return String(str ?? "").replace(/[&<>"']/g, (ch) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    }[ch]));
  }

  function getEl(id) {
    return document.getElementById(id);
  }

  function formatMoney(amountUsd, currency = state.currency) {
    const rate = currency === "INR" ? Number(getEl("calc-fx")?.value || FX.INR) : FX[currency] || 1;
    const val = Math.round(amountUsd * rate);
    if (currency === "INR") return `₹${val.toLocaleString("en-IN")}`;
    const symbol = currency === "EUR" ? "€" : "$";
    return `${symbol}${val.toLocaleString("en-US")}`;
  }

  function formatCompactAnnual(amountUsd, currency = state.currency) {
    const rate = currency === "INR" ? Number(getEl("calc-fx")?.value || FX.INR) : FX[currency] || 1;
    const val = amountUsd * rate;
    if (currency === "INR") {
      const lakhs = val / 100000;
      return `₹${lakhs >= 100 ? (lakhs / 100).toFixed(2) + " Cr" : lakhs.toFixed(1) + " L"}`;
    }
    const symbol = currency === "EUR" ? "€" : "$";
    return `${symbol}${Math.round(val / 1000)}k`;
  }

  function timeAgo(isoOrMs) {
    if (!isoOrMs) return "";
    const ms = typeof isoOrMs === "number" ? isoOrMs : Date.parse(isoOrMs);
    if (!Number.isFinite(ms) || ms <= 0) return "";
    const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
    if (diffSec < 60) return "just now";
    const mins = Math.floor(diffSec / 60);
    if (mins < 60) return `${mins}m ago`;
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return `${hrs}h ago`;
    const days = Math.floor(hrs / 24);
    if (days < 30) return `${days}d ago`;
    return `${Math.floor(days / 30)}mo ago`;
  }

  function showToast(msg) {
    const el = getEl("t-toast");
    if (!el) return;
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => {
      el.hidden = true;
    }, 2800);
  }

  function applyTheme(theme) {
    state.theme = theme === "dark" ? "dark" : "light";
    document.documentElement.setAttribute("data-theme", state.theme);
    localStorage.setItem(STORAGE_KEYS.theme, state.theme);
    const btn = getEl("theme-toggle");
    if (btn) btn.textContent = state.theme === "dark" ? "☀ Light" : "☾ Dark";
  }

  function applyCurrency(curr) {
    state.currency = ["USD", "EUR", "INR"].includes(curr) ? curr : "USD";
    localStorage.setItem(STORAGE_KEYS.currency, state.currency);
    document.querySelectorAll("[data-currency]").forEach((btn) => {
      btn.classList.toggle("is-active", btn.getAttribute("data-currency") === state.currency);
    });
    renderBenchmarks();
    updateCalculator();
  }

  function applyAudience(aud) {
    state.audience = aud === "employer" ? "employer" : "talent";
    document.querySelectorAll("[data-audience]").forEach((btn) => {
      btn.classList.toggle("is-active", btn.getAttribute("data-audience") === state.audience);
    });
    const sub = getEl("hero-dynamic-sub");
    const primaryCta = getEl("hero-primary-cta");
    const secondaryCta = getEl("hero-secondary-cta");
    if (sub) {
      sub.textContent =
        state.audience === "talent"
          ? "Live global remote openings from US & European employers — software engineers, AI data annotators, finance specialists, and analysts. Real-time synced feeds, transparent pay benchmarks, and export-of-services compliance guidance."
          : "Benchmark and hire Indian engineers, RLHF & data annotation specialists, CA/CPA/ACCA finance talent, and analysts directly — real-time market rates, direct-contractor vs. EOR cost modeling, and cross-border compliance checklists.";
    }
    if (primaryCta) {
      primaryCta.textContent =
        state.audience === "talent" ? "Browse Live Openings ↓" : "Post a Local Role +";
      primaryCta.onclick =
        state.audience === "talent"
          ? () => getEl("opportunities")?.scrollIntoView({ behavior: "smooth" })
          : () => openPostModal();
    }
    if (secondaryCta) {
      secondaryCta.textContent =
        state.audience === "talent" ? "Calculate Net Take-Home" : "Estimate Hiring Savings";
    }
    updateCalculator();
  }

  function updateSyncBar() {
    const badge = getEl("sync-badge");
    const statusText = getEl("sync-status-text");
    const meta = getEl("sync-meta");
    const pills = getEl("source-pills");
    const syncBtn = getEl("sync-now-btn");

    if (syncBtn) {
      syncBtn.disabled = state.isSyncing;
      syncBtn.textContent = state.isSyncing ? "Syncing…" : "↻ Sync Now";
    }

    if (badge) {
      badge.classList.toggle("is-syncing", state.isSyncing);
      badge.classList.toggle("is-error", !state.isSyncing && Boolean(state.syncError) && !state.liveJobs.length);
    }

    if (statusText) {
      if (state.isSyncing) {
        statusText.textContent = state.liveJobs.length ? "Refreshing live…" : "Syncing live…";
      } else if (state.liveJobs.length) {
        statusText.textContent = `LIVE · ${state.liveJobs.length} openings`;
      } else {
        statusText.textContent = "Sync paused";
      }
    }

    if (meta) {
      if (state.syncError && !state.liveJobs.length) {
        meta.textContent = state.syncError;
      } else if (state.syncedAt) {
        const indiaCount = state.liveJobs.filter((j) => j.indiaEligible).length;
        meta.textContent = `Synced ${timeAgo(state.syncedAt)} · ${indiaCount} global / India-eligible · Auto-syncs every 5m`;
      } else {
        meta.textContent = "Fetching live feeds from Remotive, Jobicy, Arbeitnow & Himalayas…";
      }
    }

    if (pills && state.sources.length) {
      pills.innerHTML = state.sources
        .map(
          (s) =>
            `<span class="t-source-pill ${s.ok ? "is-ok" : ""}" title="${s.ok ? "Live feed healthy" : "Feed temporarily unavailable"}">${escapeHtml(s.name)}${s.ok ? ` (${s.count})` : " ×"}</span>`
        )
        .join("");
    }
  }

  function hydrateCachedJobs() {
    const snap = readJson(STORAGE_KEYS.jobsCache, null);
    if (snap && Array.isArray(snap.jobs) && snap.jobs.length) {
      state.liveJobs = snap.jobs;
      state.sources = Array.isArray(snap.sources) ? snap.sources : [];
      state.syncedAt = snap.syncedAt || null;
      updateSyncBar();
      renderOpportunities();
    }
  }

  async function syncLiveJobs(force = false) {
    if (state.isSyncing) return;
    state.isSyncing = true;
    state.syncError = "";
    updateSyncBar();

    if (!state.liveJobs.length) {
      renderSkeletons();
    }

    try {
      const endpoint = force ? "/api/jobs?refresh=1" : "/api/jobs";
      const res = await fetch(endpoint, { headers: { Accept: "application/json" } });
      if (!res.ok) throw new Error(`Live job feed returned HTTP ${res.status}`);
      const data = await res.json();
      if (!Array.isArray(data?.jobs)) throw new Error("Unexpected response from /api/jobs");

      state.liveJobs = data.jobs;
      state.sources = Array.isArray(data.sources) ? data.sources : [];
      state.syncedAt = data.syncedAt || new Date().toISOString();
      state.syncError = "";
      writeJson(STORAGE_KEYS.jobsCache, {
        syncedAt: state.syncedAt,
        sources: state.sources,
        jobs: state.liveJobs
      });
      if (force) showToast(`Synced ${state.liveJobs.length} live openings`);
    } catch (err) {
      state.syncError = err?.message || "Could not reach live job feed. Retry in a moment.";
      if (force) showToast("Sync failed — showing latest cached roles");
    } finally {
      state.isSyncing = false;
      updateSyncBar();
      renderOpportunities();
    }
  }

  function renderSkeletons() {
    const grid = getEl("opp-grid");
    if (!grid) return;
    grid.innerHTML = Array.from({ length: 6 })
      .map(() => `<div class="t-skeleton" aria-hidden="true"></div>`)
      .join("");
  }

  function renderBenchmarks() {
    const body = getEl("benchmarks-tbody");
    if (!body) return;
    const rows =
      state.trackFilter === "All"
        ? ROLE_BENCHMARKS
        : ROLE_BENCHMARKS.filter((r) => r.track === state.trackFilter);

    body.innerHTML = rows
      .map((r) => {
        const indiaAnnual = r.indiaMonthlyUsd * 12;
        const savingsPct = Math.round(((r.usAnnualUsd - indiaAnnual) / r.usAnnualUsd) * 100);
        const demandBadge =
          r.demand === "Very High" ? "t-badge-green" : r.demand === "High" ? "" : "t-badge-amber";
        return `
          <tr data-role-id="${escapeHtml(r.id)}" class="${r.id === state.selectedRoleId ? "is-selected" : ""}">
            <td>
              <span class="t-role-name">${escapeHtml(r.title)}</span>
              <span class="t-role-sub">${escapeHtml(r.subtitle)}</span>
            </td>
            <td><span class="t-badge">${escapeHtml(r.track)}</span></td>
            <td class="t-num">${formatMoney(r.indiaMonthlyUsd)}/mo</td>
            <td class="t-num">${formatCompactAnnual(r.usAnnualUsd)}/yr</td>
            <td class="t-num">${formatCompactAnnual(r.euAnnualUsd)}/yr</td>
            <td class="t-num" style="color: var(--t-emerald);">~${savingsPct}% vs US</td>
            <td><span class="t-badge ${demandBadge}">${escapeHtml(r.demand)}</span></td>
          </tr>
        `;
      })
      .join("");

    body.querySelectorAll("tr[data-role-id]").forEach((tr) => {
      tr.addEventListener("click", () => {
        const id = tr.getAttribute("data-role-id");
        const role = ROLE_BENCHMARKS.find((item) => item.id === id);
        if (!role) return;
        state.selectedRoleId = id;
        const rateInput = getEl("calc-monthly-usd");
        const usBenchInput = getEl("calc-local-usd");
        const roleSelect = getEl("calc-role");
        if (roleSelect) roleSelect.value = id;
        if (rateInput) rateInput.value = String(role.indiaMonthlyUsd);
        if (usBenchInput) usBenchInput.value = String(role.usAnnualUsd);
        renderBenchmarks();
        updateCalculator();
        showToast(`Loaded ${role.title} into calculator`);
      });
    });
  }

  function getAllOpportunities() {
    return [...state.draftRoles, ...state.liveJobs];
  }

  function getFilteredOpportunities() {
    const q = state.search.trim().toLowerCase();
    const list = getAllOpportunities().filter((o) => {
      if (state.showSavedOnly && !state.savedIds.has(o.id)) return false;
      if (state.indiaOnly && !o.indiaEligible) return false;
      if (state.oppTrack !== "All" && o.track !== state.oppTrack) return false;
      if (state.oppRegion !== "All" && o.region !== state.oppRegion) return false;
      if (q) {
        const hay = `${o.title} ${o.company} ${o.track} ${o.region} ${o.location || ""} ${o.source || ""} ${o.desc || ""} ${(o.skills || []).join(" ")}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (state.oppSort === "salary") {
      list.sort((a, b) => (b.monthlyMaxUsd || 0) - (a.monthlyMaxUsd || 0));
    } else if (state.oppSort === "company") {
      list.sort((a, b) => String(a.company).localeCompare(String(b.company)));
    } else {
      list.sort((a, b) => (b.publishedAt || 0) - (a.publishedAt || 0));
    }
    return list;
  }

  function initialsOf(name) {
    const parts = String(name || "PX").trim().split(/\s+/).slice(0, 2);
    return parts.map((p) => p[0] || "").join("").toUpperCase() || "PX";
  }

  function renderOpportunities() {
    const grid = getEl("opp-grid");
    const countEl = getEl("opp-count");
    const moreWrap = getEl("load-more-wrap");
    const moreBtn = getEl("load-more-btn");
    if (!grid) return;

    const filtered = getFilteredOpportunities();
    const slice = filtered.slice(0, state.visibleLimit);

    if (countEl) {
      countEl.textContent = `${filtered.length} live ${filtered.length === 1 ? "role" : "roles"} matched`;
    }

    if (!filtered.length) {
      grid.innerHTML = state.isSyncing
        ? Array.from({ length: 6 }).map(() => `<div class="t-skeleton" aria-hidden="true"></div>`).join("")
        : `<div class="t-empty" style="grid-column: 1 / -1;">${
            state.syncError
              ? `Unable to load live feeds right now (${escapeHtml(state.syncError)}). Click <strong>Sync Now</strong> to retry.`
              : `No live openings match your current filters. Clear search, broaden region, or turn off "Saved Only".`
          }</div>`;
      if (moreWrap) moreWrap.hidden = true;
      return;
    }

    grid.innerHTML = slice
      .map((o) => {
        const saved = state.savedIds.has(o.id);
        const postedAgo = timeAgo(o.publishedAt);
        const avatar = o.logo
          ? `<img class="t-company-avatar" src="${escapeHtml(o.logo)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.style.display='none'" />`
          : `<span class="t-company-avatar" aria-hidden="true">${escapeHtml(initialsOf(o.company))}</span>`;
        const skillsHtml = (o.skills || [])
          .slice(0, 4)
          .map((s) => `<span class="t-skill-tag">${escapeHtml(s)}</span>`)
          .join("");
        const payLabel = o.salaryText
          ? escapeHtml(o.salaryText)
          : "Salary disclosed on employer listing";
        const isLocal = String(o.id).startsWith("draft-");
        const applyBtn = !isLocal && o.url
          ? `<a href="${escapeHtml(o.url)}" target="_blank" rel="noopener noreferrer" class="t-btn t-btn-primary t-btn-sm">Apply ↗</a>`
          : "";

        return `
          <article class="t-opp-card">
            <div class="t-opp-top">
              <div class="t-opp-head-left">
                ${avatar}
                <div style="min-width: 0;">
                  <span class="t-opp-company">${escapeHtml(o.company)} · ${escapeHtml(o.source || "Direct")}${postedAgo ? ` · ${escapeHtml(postedAgo)}` : ""}</span>
                  <h3 class="t-opp-title">${escapeHtml(o.title)}</h3>
                </div>
              </div>
              <button type="button" class="t-save-btn ${saved ? "is-saved" : ""}" data-save-id="${escapeHtml(o.id)}">
                ${saved ? "★" : "☆"}
              </button>
            </div>
            <div class="t-opp-meta">
              <span class="t-badge">${escapeHtml(o.track)}</span>
              <span class="t-badge ${o.indiaEligible ? "t-badge-green" : ""}">${escapeHtml(o.indiaEligible ? "Global / India-Eligible" : o.region)}</span>
              <span class="t-badge">${escapeHtml(o.engagement || "Full-Time")}</span>
            </div>
            <div class="t-opp-rate" style="${o.salaryText ? "" : "color: var(--t-text-muted); font-size: 0.88rem; font-weight: 500;"}">
              ${payLabel}
            </div>
            <p class="t-opp-desc">${escapeHtml(o.desc || "Click Apply to view the full job specification directly on the employer listing.")}</p>
            ${skillsHtml ? `<div class="t-opp-skills">${skillsHtml}</div>` : ""}
            <div class="t-opp-footer">
              <span class="t-role-sub" title="${escapeHtml(o.location || o.region)}">${escapeHtml((o.location || o.region).slice(0, 34))}</span>
              <div class="t-opp-actions">
                <button type="button" class="t-btn t-btn-secondary t-btn-sm" data-apply-id="${escapeHtml(o.id)}">Pitch</button>
                ${applyBtn}
              </div>
            </div>
          </article>
        `;
      })
      .join("");

    if (moreWrap && moreBtn) {
      const remaining = filtered.length - slice.length;
      moreWrap.hidden = remaining <= 0;
      moreBtn.textContent = `Load More Live Openings (${remaining} remaining)`;
    }

    grid.querySelectorAll("[data-save-id]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-save-id");
        if (state.savedIds.has(id)) {
          state.savedIds.delete(id);
          showToast("Removed from shortlist");
        } else {
          state.savedIds.add(id);
          showToast("Saved to browser shortlist");
        }
        writeJson(STORAGE_KEYS.saved, Array.from(state.savedIds));
        renderOpportunities();
      });
    });

    grid.querySelectorAll("[data-apply-id]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-apply-id");
        const opp = getAllOpportunities().find((item) => item.id === id);
        if (opp) openApplyModal(opp);
      });
    });
  }

  function populateCalcRoles() {
    const sel = getEl("calc-role");
    if (!sel) return;
    sel.innerHTML = ROLE_BENCHMARKS.map(
      (r) => `<option value="${escapeHtml(r.id)}">${escapeHtml(r.title)}</option>`
    ).join("");
    sel.value = state.selectedRoleId;
  }

  function updateCalculator() {
    const monthlyUsd = Math.max(0, Number(getEl("calc-monthly-usd")?.value || 0));
    const fxInr = Math.max(1, Number(getEl("calc-fx")?.value || FX.INR));
    const feePct = Math.max(0, Math.min(35, Number(getEl("calc-fee")?.value || 0)));
    const localAnnualUsd = Math.max(0, Number(getEl("calc-local-usd")?.value || 0));
    const model = getEl("calc-model")?.value || "contractor";

    const grossMonthlyInr = monthlyUsd * fxInr;
    const feeUsd = monthlyUsd * (feePct / 100);
    const eorMonthlyUsd = model === "eor" ? 399 : 0;
    const netMonthlyUsd = Math.max(0, monthlyUsd - feeUsd);
    const netMonthlyInr = netMonthlyUsd * fxInr;
    const annualTalentUsd = netMonthlyUsd * 12;
    const annualEmployerUsd = (monthlyUsd + eorMonthlyUsd) * 12;
    const employerSavingsUsd = localAnnualUsd - annualEmployerUsd;
    const employerSavingsPct = localAnnualUsd > 0 ? Math.round((employerSavingsUsd / localAnnualUsd) * 100) : 0;

    const primaryLabel = getEl("calc-primary-label");
    const primaryVal = getEl("calc-primary-val");
    const primarySub = getEl("calc-primary-sub");
    const breakdown = getEl("calc-breakdown");

    if (state.audience === "employer") {
      if (primaryLabel) primaryLabel.textContent = "Estimated Annual Employer Savings";
      if (primaryVal) primaryVal.textContent = `${formatMoney(Math.max(0, employerSavingsUsd))} / yr`;
      if (primarySub) {
        primarySub.textContent =
          employerSavingsUsd >= 0
            ? `~${employerSavingsPct}% lower than ${formatMoney(localAnnualUsd)}/yr local benchmark (${model === "eor" ? "incl. est. EOR fee" : "direct B2B contractor"})`
            : `Above the ${formatMoney(localAnnualUsd)}/yr local benchmark`;
      }
      if (breakdown) {
        breakdown.innerHTML = `
          <div class="t-b-row"><span class="t-b-label">Monthly Direct Pay to Talent</span><span class="t-b-val">${formatMoney(monthlyUsd)}</span></div>
          <div class="t-b-row"><span class="t-b-label">Indicative EOR Fee (${model === "eor" ? "Full-time EOR" : "Direct Contractor"})</span><span class="t-b-val">${formatMoney(eorMonthlyUsd)}/mo</span></div>
          <div class="t-b-row"><span class="t-b-label">Total Annual India Cost</span><span class="t-b-val">${formatMoney(annualEmployerUsd)}/yr</span></div>
          <div class="t-b-row"><span class="t-b-label">Local US / EU Benchmark Cost</span><span class="t-b-val">${formatMoney(localAnnualUsd)}/yr</span></div>
        `;
      }
    } else {
      if (primaryLabel) primaryLabel.textContent = "Estimated Net Monthly Take-Home (Before Income Tax)";
      if (primaryVal) primaryVal.textContent = state.currency === "INR" ? `₹${Math.round(netMonthlyInr).toLocaleString("en-IN")}` : formatMoney(netMonthlyUsd);
      if (primarySub) {
        primarySub.textContent = `≈ ₹${Math.round(netMonthlyInr).toLocaleString("en-IN")}/mo · ${formatMoney(annualTalentUsd, "USD")}/yr net of ${feePct}% FX/transfer cost`;
      }
      if (breakdown) {
        breakdown.innerHTML = `
          <div class="t-b-row"><span class="t-b-label">Gross Monthly Contract Rate</span><span class="t-b-val">${formatMoney(monthlyUsd)} (₹${Math.round(grossMonthlyInr).toLocaleString("en-IN")})</span></div>
          <div class="t-b-row"><span class="t-b-label">Est. FX / Wire / Platform Cost (${feePct}%)</span><span class="t-b-val">− ${formatMoney(feeUsd)}</span></div>
          <div class="t-b-row"><span class="t-b-label">GST on Export of Services (with LUT)</span><span class="t-b-val" style="color: var(--t-emerald);">0% Zero-Rated*</span></div>
          <div class="t-b-row"><span class="t-b-label">Annualized Net Receipts (Pre-Tax)</span><span class="t-b-val">${formatMoney(annualTalentUsd)} / yr</span></div>
        `;
      }
    }
  }

  function buildOfferSummary() {
    const role = ROLE_BENCHMARKS.find((r) => r.id === state.selectedRoleId) || ROLE_BENCHMARKS[0];
    const monthlyUsd = Math.max(0, Number(getEl("calc-monthly-usd")?.value || 0));
    const fxInr = Math.max(1, Number(getEl("calc-fx")?.value || FX.INR));
    const feePct = Math.max(0, Number(getEl("calc-fee")?.value || 0));
    const model = getEl("calc-model")?.value === "eor" ? "Full-Time EOR" : "Direct B2B Contractor";
    const netUsd = monthlyUsd * (1 - feePct / 100);
    return [
      `# PrajnX Talent — Cross-Border Engagement Brief`,
      `- **Role:** ${role.title} (${role.track})`,
      `- **Engagement Model:** ${model}`,
      `- **Monthly Gross Rate:** $${monthlyUsd.toLocaleString("en-US")} (≈ ₹${Math.round(monthlyUsd * fxInr).toLocaleString("en-IN")})`,
      `- **Est. Net After ${feePct}% FX/Fee:** $${Math.round(netUsd).toLocaleString("en-US")}/mo (≈ ₹${Math.round(netUsd * fxInr).toLocaleString("en-IN")}/mo)`,
      `- **Timezone Overlap:** ${role.overlap}`,
      `- **Source:** https://prajnx.com/prajnxtalent`
    ].join("\n");
  }

  function renderChecklists() {
    renderChecklistGroup("talent-checklist", "talent-progress", "talent-progress-bar", TALENT_CHECKS);
    renderChecklistGroup("employer-checklist", "employer-progress", "employer-progress-bar", EMPLOYER_CHECKS);
  }

  function renderChecklistGroup(listId, countId, barId, items) {
    const ul = getEl(listId);
    if (!ul) return;
    let done = 0;
    ul.innerHTML = items
      .map((item) => {
        const checked = Boolean(state.checks[item.id]);
        if (checked) done++;
        return `
          <li>
            <label class="t-check-item">
              <input type="checkbox" data-check-id="${escapeHtml(item.id)}" ${checked ? "checked" : ""} />
              <span>
                <span class="t-check-title">${escapeHtml(item.title)}</span>
                <span class="t-check-desc">${escapeHtml(item.desc)}</span>
              </span>
            </label>
          </li>
        `;
      })
      .join("");

    const countEl = getEl(countId);
    if (countEl) countEl.textContent = `${done} / ${items.length} completed`;
    const barEl = getEl(barId);
    if (barEl) barEl.style.width = `${Math.round((done / items.length) * 100)}%`;

    ul.querySelectorAll("input[data-check-id]").forEach((input) => {
      input.addEventListener("change", () => {
        state.checks[input.getAttribute("data-check-id")] = input.checked;
        writeJson(STORAGE_KEYS.checks, state.checks);
        renderChecklists();
      });
    });
  }

  function openApplyModal(opp) {
    state.activeApplyOpp = opp;
    const modal = getEl("apply-modal");
    const heading = getEl("apply-modal-role");
    if (heading) heading.textContent = `${opp.title} — ${opp.company} (${opp.location || opp.region})`;
    updateApplyPreview();
    if (modal) modal.hidden = false;
  }

  function updateApplyPreview() {
    const opp = state.activeApplyOpp;
    const out = getEl("apply-preview");
    if (!opp || !out) return;
    const name = getEl("apply-name")?.value.trim() || "[Your Name]";
    const exp = getEl("apply-exp")?.value.trim() || "4+ years";
    const links = getEl("apply-links")?.value.trim() || "[Portfolio / GitHub / LinkedIn URL]";
    const note = getEl("apply-note")?.value.trim() || "Available for direct contractor or EOR engagement with strong timezone overlap.";
    out.value = `Subject: Direct Application — ${opp.title} (${name})

Hi ${opp.company.replace(" (Local Draft)", "")} team,

I'm ${name}, based in India, reaching out directly regarding the ${opp.title} opening (${opp.engagement || "Remote"}).

Experience: ${exp}
Relevant Skills: ${(opp.skills || []).join(", ") || opp.track}
Profile / Proof of Work: ${links}

${note}

Listing reference: ${opp.url || "https://prajnx.com/prajnxtalent"}

Happy to share an async intro or join a quick call during your working hours.

Best regards,
${name}`;
  }

  function openPostModal() {
    const modal = getEl("post-modal");
    if (modal) modal.hidden = false;
  }

  function closeModals() {
    ["apply-modal", "post-modal"].forEach((id) => {
      const m = getEl(id);
      if (m) m.hidden = true;
    });
  }

  function startAutoSync() {
    clearInterval(syncTimer);
    syncTimer = setInterval(() => {
      if (document.visibilityState === "visible") {
        syncLiveJobs(false);
      }
    }, AUTO_SYNC_MS);

    clearInterval(relativeClockTimer);
    relativeClockTimer = setInterval(() => {
      if (state.syncedAt && !state.isSyncing) updateSyncBar();
    }, 30000);
  }

  function init() {
    applyTheme(state.theme);
    populateCalcRoles();
    applyCurrency(state.currency);
    applyAudience("talent");
    renderChecklists();

    // Instant paint from cached snapshot, then live sync from /api/jobs
    hydrateCachedJobs();
    syncLiveJobs(false);
    startAutoSync();

    getEl("sync-now-btn")?.addEventListener("click", () => syncLiveJobs(true));

    getEl("theme-toggle")?.addEventListener("click", () => {
      applyTheme(state.theme === "dark" ? "light" : "dark");
    });

    document.querySelectorAll("[data-currency]").forEach((btn) => {
      btn.addEventListener("click", () => applyCurrency(btn.getAttribute("data-currency")));
    });

    document.querySelectorAll("[data-audience]").forEach((btn) => {
      btn.addEventListener("click", () => applyAudience(btn.getAttribute("data-audience")));
    });

    document.querySelectorAll("[data-track-filter]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.trackFilter = btn.getAttribute("data-track-filter");
        document.querySelectorAll("[data-track-filter]").forEach((b) =>
          b.classList.toggle("is-active", b === btn)
        );
        renderBenchmarks();
      });
    });

    getEl("opp-search")?.addEventListener("input", (e) => {
      state.search = e.target.value;
      state.visibleLimit = PAGE_STEP;
      renderOpportunities();
    });

    getEl("opp-track")?.addEventListener("change", (e) => {
      state.oppTrack = e.target.value;
      state.visibleLimit = PAGE_STEP;
      renderOpportunities();
    });

    getEl("opp-region")?.addEventListener("change", (e) => {
      state.oppRegion = e.target.value;
      state.visibleLimit = PAGE_STEP;
      renderOpportunities();
    });

    getEl("opp-sort")?.addEventListener("change", (e) => {
      state.oppSort = e.target.value;
      renderOpportunities();
    });

    getEl("opp-india-toggle")?.addEventListener("click", (e) => {
      state.indiaOnly = !state.indiaOnly;
      state.visibleLimit = PAGE_STEP;
      e.currentTarget.classList.toggle("is-active", state.indiaOnly);
      renderOpportunities();
    });

    getEl("opp-saved-toggle")?.addEventListener("click", (e) => {
      state.showSavedOnly = !state.showSavedOnly;
      state.visibleLimit = PAGE_STEP;
      e.currentTarget.classList.toggle("is-active", state.showSavedOnly);
      e.currentTarget.textContent = state.showSavedOnly ? "★ Showing Saved" : "☆ Saved Only";
      renderOpportunities();
    });

    getEl("load-more-btn")?.addEventListener("click", () => {
      state.visibleLimit += PAGE_STEP;
      renderOpportunities();
    });

    getEl("calc-role")?.addEventListener("change", (e) => {
      const role = ROLE_BENCHMARKS.find((r) => r.id === e.target.value);
      if (!role) return;
      state.selectedRoleId = role.id;
      getEl("calc-monthly-usd").value = String(role.indiaMonthlyUsd);
      getEl("calc-local-usd").value = String(role.usAnnualUsd);
      renderBenchmarks();
      updateCalculator();
    });

    ["calc-monthly-usd", "calc-fx", "calc-fee", "calc-local-usd", "calc-model"].forEach((id) => {
      getEl(id)?.addEventListener("input", updateCalculator);
      getEl(id)?.addEventListener("change", updateCalculator);
    });

    getEl("copy-summary-btn")?.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(buildOfferSummary());
        showToast("Engagement brief copied to clipboard");
      } catch {
        showToast("Could not copy automatically");
      }
    });

    getEl("download-brief-btn")?.addEventListener("click", () => {
      const blob = new Blob([buildOfferSummary()], { type: "text/markdown;charset=utf-8" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `prajnxtalent-brief-${state.selectedRoleId}.md`;
      a.click();
      URL.revokeObjectURL(a.href);
      showToast("Downloaded Markdown brief");
    });

    getEl("open-post-btn")?.addEventListener("click", openPostModal);

    ["apply-name", "apply-exp", "apply-links", "apply-note"].forEach((id) => {
      getEl(id)?.addEventListener("input", updateApplyPreview);
    });

    getEl("copy-apply-btn")?.addEventListener("click", async () => {
      const txt = getEl("apply-preview")?.value || "";
      try {
        await navigator.clipboard.writeText(txt);
        showToast("Direct intro message copied");
      } catch {
        showToast("Select and copy message manually");
      }
    });

    getEl("post-role-form")?.addEventListener("submit", (e) => {
      e.preventDefault();
      const title = getEl("post-title").value.trim();
      const company = getEl("post-company").value.trim();
      const track = getEl("post-track").value;
      const region = getEl("post-region").value;
      const engagement = getEl("post-engagement").value;
      const minUsd = Math.max(500, Number(getEl("post-min").value || 2000));
      const maxUsd = Math.max(minUsd, Number(getEl("post-max").value || minUsd + 1000));
      const skills = getEl("post-skills")
        .value.split(",")
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 5);
      const desc = getEl("post-desc").value.trim();

      const newRole = {
        id: `draft-${Date.now()}`,
        source: "Local Draft",
        company: `${company} (Local Draft)`,
        logo: "",
        title,
        track,
        region,
        indiaEligible: true,
        location: `${region} / Remote India`,
        engagement,
        salaryText: `$${minUsd.toLocaleString("en-US")} – $${maxUsd.toLocaleString("en-US")}/mo`,
        monthlyMaxUsd: maxUsd,
        desc,
        skills: skills.length ? skills : [track],
        url: "",
        publishedAt: Date.now()
      };
      state.draftRoles.unshift(newRole);
      writeJson(STORAGE_KEYS.draftRoles, state.draftRoles);
      e.target.reset();
      closeModals();
      renderOpportunities();
      showToast("Added local role preview");
    });

    document.querySelectorAll("[data-close-modal]").forEach((btn) => {
      btn.addEventListener("click", closeModals);
    });

    document.querySelectorAll(".t-modal-backdrop").forEach((backdrop) => {
      backdrop.addEventListener("click", (e) => {
        if (e.target === backdrop) closeModals();
      });
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") closeModals();
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
