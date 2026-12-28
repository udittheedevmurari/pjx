/**
 * PRAJNXPORT — Export Scam Shield & FEMA / EDPMS Realization Clock
 *
 * Solves two existential daily problems for Indian MSME exporters:
 *   1. Instant forensic scam / payment-risk scanner for buyer emails & WhatsApp inquiries
 *      (advance-fee traps, BEC bank swaps, free-email impersonation, risky D/A terms).
 *   2. Shipping Bill realization countdown tracker (9-month / 270-day RBI FEMA clock)
 *      to prevent EDPMS flags, frozen RoDTEP/GST refunds, and late penalties.
 */

(function () {
  "use strict";

  const EDPMS_KEY = "prajnx_edpms_tracker_v1";
  const RBI_DAYS = 270; // 9 months standard benchmark (confirm exact RBI circular with AD Bank)

  const RISK_RULES = [
    {
      id: "advance-fee",
      weight: 35,
      severity: "high",
      label: "Advance-Fee / Fake Tender or Customs Fee Trap",
      desc: "Asks the exporter to pay an upfront registration, notary, legal, port, or tender fee before receiving an order. Legitimate buyers NEVER charge exporters upfront fees.",
      regex: /\b(registration fee|tender fee|notary fee|certificate fee|escrow fee|clearance fee|legalization fee|bond fee|refundable deposit|processing fee|upfront fee|pay .{0,20}(fee|charge|deposit)|agent commission upfront)\b/i
    },
    {
      id: "bec-bank-swap",
      weight: 35,
      severity: "high",
      label: "Business Email Compromise (BEC) / Bank-Swap Alert",
      desc: "Mentions changing bank accounts, beneficiary details, or urgent wire redirects. Always verify via a known phone number — never trust emailed bank changes.",
      regex: /\b(new bank account|updated bank|changed bank|different beneficiary|wire to .{0,20}account|account has been (frozen|audited|changed)|switch payment to|remit to new)\b/i
    },
    {
      id: "unsafe-rail",
      weight: 30,
      severity: "high",
      label: "Unprotected Payment Rail",
      desc: "Requests Western Union, MoneyGram, crypto, gift cards, or personal bank transfer — irreversible and non-compliant with RBI EDPMS export realization.",
      regex: /\b(western union|moneygram|crypto|usdt|bitcoin|gift card|cash transfer|personal account|zelle|cashapp)\b/i
    },
    {
      id: "risky-terms",
      weight: 22,
      severity: "med",
      label: "High-Risk Credit Terms (D/A, Open Account, Net 60–120)",
      desc: "Ships cargo before getting paid without bank protection. For a first-time buyer, insist on Irrevocable L/C at Sight or 30–50% Advance TT + balance against scanned B/L.",
      regex: /\b(d\/a|documents against acceptance|open account|net ?60|net ?90|net ?120|100% after arrival|pay after delivery|after selling|consignment basis)\b/i
    },
    {
      id: "free-email",
      weight: 18,
      severity: "med",
      label: "Free Personal Email Address (@gmail / @yahoo / @outlook)",
      desc: "Real corporate importers usually email from their own company domain matching their GLEIF / national registry website.",
      regex: /@(gmail|yahoo|hotmail|outlook|ymail|rediffmail|protonmail|aol|mail)\.com\b/i
    },
    {
      id: "urgency",
      weight: 14,
      severity: "med",
      label: "Artificial Urgency / Pressure Language",
      desc: "Scammers pressure exporters to skip verification, lab tests, or bank checks with fake deadlines.",
      regex: /\b(urgent order|very urgent|asap today|immediately today|deadline tomorrow|last chance|do not delay|strictly confidential|skip inspection)\b/i
    },
    {
      id: "too-good",
      weight: 15,
      severity: "med",
      label: "Unrealistic Order Size / Guaranteed Contract Claim",
      desc: "Promises massive trial orders or 'guaranteed multi-year contracts' with zero technical specs, MOQ, or sample stage.",
      regex: /\b(guaranteed contract|100% guaranteed|huge trial order|50 containers|100 containers|no sample needed|money is no issue|any price accepted)\b/i
    },
    {
      id: "fake-escrow",
      weight: 25,
      severity: "high",
      label: "Third-Party / Unverified Escrow Link",
      desc: "Fake escrow sites mimic banks to steal shipping documents or upfront deposits. Only use recognized scheduled commercial banks for L/C.",
      regex: /\b(private escrow|escrow service|escrow agent|online escrow|my shipping agent will hold)\b/i
    }
  ];

  const POSITIVE_RULES = [
    { label: "Mentions Irrevocable L/C / Bank Instrument", regex: /\b(l\/c|letter of credit|lc at sight|irrevocable)\b/i },
    { label: "Mentions Pre-Shipment Inspection (SGS / Intertek / BV)", regex: /\b(sgs|intertek|bureau veritas|pre[- ]shipment inspection)\b/i },
    { label: "Specifies Incoterms (FOB / CIF / CFR)", regex: /\b(fob|cif|cfr|exw|incoterm)\b/i },
    { label: "Includes Specific HS Code or Product Spec", regex: /\b(hs ?\d{4}|moisture|curcumin|gsm|coa|specification|moq)\b/i }
  ];

  const SAMPLE_SCAM = `From: procurement.globalcorp@gmail.com
Hello Dear Supplier,
VERY URGENT ORDER — We need 50 containers of Basmati rice immediately, no sample needed and price is no issue!
Payment will be 100% Open Account Net 90 after delivery.
Before we issue the guaranteed contract, kindly wire a refundable registration fee of $1,850 to our private escrow agent for customs legalization today. Do not delay!`;

  const SAMPLE_SAFE = `From: sourcing@alnoorfoods.ae
Hi team,
Please quote FOB Mundra (USD/MT) for 2× 20ft FCL 1121 Steam Basmati Rice (HS 1006.30, moisture max 12.5%, broken max 1%).
Target delivery: Jebel Ali under India-UAE CEPA (please confirm DGFT e-CoO availability).
Inspection: SGS pre-shipment inspection at loading port.
Payment: 30% Advance TT, 70% Irrevocable L/C at Sight.`;

  function esc(str) {
    return String(str ?? "").replace(/[&<>"']/g, (c) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    }[c]));
  }

  function readJson(key, fallback) {
    try {
      const r = localStorage.getItem(key);
      return r ? JSON.parse(r) : fallback;
    } catch {
      return fallback;
    }
  }

  function writeJson(key, val) {
    try {
      localStorage.setItem(key, JSON.stringify(val));
    } catch {
      // ignore quota
    }
  }

  function todayIso() {
    return new Date().toISOString().slice(0, 10);
  }

  function daysBetween(startIso, endDate = new Date()) {
    const start = new Date(`${startIso}T00:00:00`);
    if (Number.isNaN(start.getTime())) return 0;
    return Math.floor((endDate.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
  }

  function injectStyles() {
    if (document.getElementById("px-shield-style")) return;
    const style = document.createElement("style");
    style.id = "px-shield-style";
    style.textContent = `
      .px-sh-wrap {
        display: grid;
        grid-template-columns: minmax(0, 1.05fr) minmax(0, 0.95fr);
        gap: 1.25rem;
        margin: 1.25rem 0 1.5rem;
      }
      .px-sh-card {
        background: var(--p-surface, #ffffff);
        border: 1px solid var(--p-border, #d7e0ec);
        border-radius: 12px;
        padding: 1.25rem;
        box-shadow: var(--p-shadow, 0 2px 10px rgba(0,0,0,0.04));
      }
      .px-sh-textarea {
        width: 100%;
        min-height: 128px;
        resize: vertical;
        padding: 0.7rem 0.85rem;
        border: 1px solid var(--p-border-strong, #b9c9de);
        border-radius: 8px;
        background: var(--p-surface-subtle, #f8fafd);
        color: var(--p-text, #0c1829);
        font-family: inherit;
        font-size: 0.88rem;
        line-height: 1.48;
      }
      .px-sh-btns {
        display: flex;
        flex-wrap: wrap;
        gap: 0.45rem;
        margin: 0.65rem 0 0.85rem;
      }
      .px-sh-score-row {
        display: flex;
        align-items: center;
        gap: 1rem;
        padding: 0.8rem 0.9rem;
        border-radius: 9px;
        border: 1px solid var(--p-border, #d7e0ec);
        background: var(--p-surface-subtle, #f8fafd);
        margin-bottom: 0.75rem;
      }
      .px-sh-verdict {
        font-size: 1rem;
        font-weight: 700;
        display: block;
      }
      .px-sh-flags {
        display: flex;
        flex-direction: column;
        gap: 0.45rem;
        margin: 0;
        padding: 0;
        list-style: none;
      }
      .px-sh-flag {
        padding: 0.55rem 0.75rem;
        border-radius: 7px;
        font-size: 0.82rem;
        line-height: 1.42;
        border-left: 3px solid transparent;
      }
      .px-sh-flag--high {
        background: #fef2f2;
        border-left-color: #dc2626;
        color: #7f1d1d;
      }
      .px-sh-flag--med {
        background: #fffbeb;
        border-left-color: #d97706;
        color: #78350f;
      }
      .px-sh-flag--ok {
        background: #ecfdf5;
        border-left-color: #059669;
        color: #064e3b;
      }
      .px-edpms-form {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 0.55rem;
        margin-bottom: 0.8rem;
      }
      .px-edpms-form input {
        width: 100%;
        padding: 0.5rem 0.65rem;
        border: 1px solid var(--p-border-strong, #b9c9de);
        border-radius: 6px;
        background: var(--p-surface, #fff);
        color: var(--p-text, #0c1829);
        font-size: 0.85rem;
      }
      .px-edpms-kpis {
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: 0.5rem;
        margin-bottom: 0.75rem;
      }
      .px-edpms-kpi {
        background: var(--p-surface-subtle, #f8fafd);
        border: 1px solid var(--p-border, #d7e0ec);
        border-radius: 7px;
        padding: 0.5rem 0.65rem;
      }
      .px-edpms-kpi strong {
        display: block;
        font-size: 1rem;
        color: var(--p-text, #0c1829);
      }
      .px-edpms-kpi span {
        font-size: 0.7rem;
        color: var(--p-text-muted, #52657f);
      }
      .px-edpms-list {
        display: flex;
        flex-direction: column;
        gap: 0.5rem;
        max-height: 250px;
        overflow-y: auto;
      }
      .px-edpms-row {
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 0.5rem;
        padding: 0.55rem 0.7rem;
        border: 1px solid var(--p-border, #d7e0ec);
        border-radius: 7px;
        font-size: 0.8rem;
      }
      .px-edpms-pill {
        font-family: "JetBrains Mono", monospace;
        font-size: 0.68rem;
        font-weight: 600;
        padding: 0.16rem 0.45rem;
        border-radius: 4px;
        white-space: nowrap;
      }
      .px-edpms-pill--safe { background: #e7f6ef; color: #0a7b52; }
      .px-edpms-pill--warn { background: #fff6e5; color: #945d00; }
      .px-edpms-pill--bad { background: #fef2f2; color: #b91c1c; }
      @media (max-width: 900px) {
        .px-sh-wrap { grid-template-columns: 1fr; }
      }
      @media (max-width: 560px) {
        .px-edpms-form, .px-edpms-kpis { grid-template-columns: 1fr; }
        .px-sh-textarea, .px-edpms-form input { font-size: 16px; }
      }
    `;
    document.head.appendChild(style);
  }

  function ringSvg(score, color) {
    const safe = Math.max(0, Math.min(100, Math.round(score)));
    const r = 24;
    const c = 2 * Math.PI * r;
    const off = c * (1 - safe / 100);
    return `<svg width="60" height="60" viewBox="0 0 60 60" style="flex-shrink:0;">
      <circle cx="30" cy="30" r="${r}" fill="none" stroke="var(--p-bar-bg,#e2e8f0)" stroke-width="6" />
      <circle cx="30" cy="30" r="${r}" fill="none" stroke="${color}" stroke-width="6" stroke-linecap="round"
        stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${off.toFixed(1)}" transform="rotate(-90 30 30)" />
      <text x="50%" y="50%" dominant-baseline="central" text-anchor="middle" fill="var(--p-text,#0c1829)"
        font-size="13" font-weight="700" font-family="JetBrains Mono, monospace">${safe}</text>
    </svg>`;
  }

  function mount() {
    if (document.getElementById("px-export-shield")) return;
    const buyersPanel = document.getElementById("mod-buyers");
    if (!buyersPanel) return;
    const anchor = buyersPanel.querySelector(".step-footer-nav");
    if (!anchor) return;

    const wrap = document.createElement("section");
    wrap.id = "px-export-shield";
    wrap.className = "px-sh-wrap";
    wrap.setAttribute("aria-label", "Export Scam Shield and FEMA EDPMS Tracker");
    wrap.innerHTML = `
      <div class="px-sh-card">
        <span class="card-kicker" style="color:var(--p-accent-text);">ANTI-FRAUD PAINKILLER</span>
        <h3 class="card-title" style="margin:0.12rem 0 0.25rem;">Buyer Scam &amp; Payment-Risk Scanner</h3>
        <p class="card-note" style="margin:0 0 0.65rem;">Paste any buyer email, WhatsApp inquiry, or Proforma clause. Instantly detects advance-fee traps, BEC bank swaps, free-email impersonation &amp; risky D/A terms.</p>
        <textarea id="px-sh-input" class="px-sh-textarea" placeholder="Paste buyer message, email address, and payment terms here…"></textarea>
        <div class="px-sh-btns">
          <button type="button" class="btn-quote-primary" id="px-sh-scan-btn">Scan Risk Now</button>
          <button type="button" class="btn-quote-secondary" id="px-sh-ai-btn">Deep AI Analysis ✨</button>
          <button type="button" class="btn-quote-secondary" id="px-sh-scam-demo">Test Scam Sample</button>
          <button type="button" class="btn-quote-secondary" id="px-sh-safe-demo">Test Safe Sample</button>
          <button type="button" class="btn-quote-secondary" id="px-sh-reply-btn" hidden>Copy Safe Reply</button>
        </div>
        <div id="px-sh-result"></div>
        <div id="px-sh-ai-result" style="margin-top:0.7rem;"></div>

        <div style="margin-top:1rem;padding-top:0.9rem;border-top:1px solid var(--p-border,#d7e0ec);">
          <span class="card-kicker" style="color:var(--p-accent-text);">SANCTIONS &amp; DENIED-PARTY SCREENING</span>
          <p class="card-note" style="margin:0.15rem 0 0.5rem;">Screen any buyer, bank, or vessel name live against <strong>OFAC SDN, UN, EU &amp; UK OFSI</strong> watchlists before signing or dispatching.</p>
          <div style="display:flex;gap:0.45rem;flex-wrap:wrap;">
            <input id="px-sh-sanction-q" type="text" placeholder="Enter buyer or company name (e.g. Acme Trading LLC)…"
              style="flex:1 1 220px;padding:0.5rem 0.7rem;border:1px solid var(--p-border-strong,#b9c9de);border-radius:7px;background:var(--p-surface-subtle,#f8fafd);color:var(--p-text,#0c1829);font-size:0.86rem;" />
            <button type="button" class="btn-quote-primary" id="px-sh-sanction-btn">Screen Watchlists</button>
          </div>
          <div id="px-sh-sanction-result" style="margin-top:0.6rem;"></div>
        </div>

        <div style="margin-top:1rem;padding-top:0.9rem;border-top:1px solid var(--p-border,#d7e0ec);">
          <span class="card-kicker" style="color:var(--p-accent-text);">DOMAIN AGE, MX &amp; SPOOFING CHECK (RDAP + DoH)</span>
          <p class="card-note" style="margin:0.15rem 0 0.5rem;">Check if a buyer's domain is newly registered (&lt;90d burner site), lacks active email MX servers, or misses SPF/DMARC anti-spoofing.</p>
          <div style="display:flex;gap:0.45rem;flex-wrap:wrap;">
            <input id="px-sh-domain-q" type="text" placeholder="Buyer email or domain (e.g. sourcing@alnoorfoods.ae)…"
              style="flex:1 1 220px;padding:0.5rem 0.7rem;border:1px solid var(--p-border-strong,#b9c9de);border-radius:7px;background:var(--p-surface-subtle,#f8fafd);color:var(--p-text,#0c1829);font-size:0.86rem;" />
            <button type="button" class="btn-quote-secondary" id="px-sh-domain-btn">Verify Domain</button>
          </div>
          <div id="px-sh-domain-result" style="margin-top:0.6rem;"></div>
        </div>
      </div>

      <div class="px-sh-card">
        <span class="card-kicker" style="color:var(--p-accent-text);">RBI / FEMA COMPLIANCE</span>
        <h3 class="card-title" style="margin:0.12rem 0 0.25rem;">EDPMS Payment Realization Clock</h3>
        <p class="card-note" style="margin:0 0 0.65rem;">Track every Shipping Bill against the <strong>9-month (270-day)</strong> export proceeds window to prevent AD-bank holds, stalled RoDTEP/GST refunds &amp; FEMA notices.</p>
        <form id="px-edpms-form" class="px-edpms-form">
          <input id="edpms-sb" type="text" required placeholder="Shipping Bill # (e.g. SB-482193)" />
          <input id="edpms-buyer" type="text" required placeholder="Buyer Name" />
          <input id="edpms-usd" type="number" min="1" step="any" required placeholder="Invoice Value (USD)" />
          <input id="edpms-date" type="date" required value="${todayIso()}" />
          <button type="submit" class="btn-quote-primary" style="grid-column:1 / -1;">Log Shipping Bill +</button>
        </form>
        <div class="px-edpms-kpis" id="px-edpms-kpis"></div>
        <div class="px-edpms-list" id="px-edpms-list"></div>
      </div>
    `;

    buyersPanel.insertBefore(wrap, anchor);
  }

  function runScan() {
    const text = (document.getElementById("px-sh-input")?.value || "").trim();
    const out = document.getElementById("px-sh-result");
    const replyBtn = document.getElementById("px-sh-reply-btn");
    if (!out) return;
    if (!text) {
      out.innerHTML = `<p class="card-note" style="margin:0;">Paste a message above or click <strong>Test Scam Sample</strong> to see instant fraud detection.</p>`;
      if (replyBtn) replyBtn.hidden = true;
      return;
    }

    const hits = [];
    let score = 0;
    for (const rule of RISK_RULES) {
      if (rule.regex.test(text)) {
        hits.push(rule);
        score += rule.weight;
      }
    }
    const positives = POSITIVE_RULES.filter((p) => p.regex.test(text));
    score = Math.min(100, Math.max(0, score - positives.length * 6));

    const color = score >= 55 ? "#dc2626" : score >= 22 ? "#d97706" : "#0a7b52";
    const verdict =
      score >= 55
        ? "HIGH SCAM / PAYMENT RISK — Do NOT pay fees or ship"
        : score >= 22
          ? "CAUTION — Verify company registry & tighten terms"
          : "LOW RISK — Standard checks still recommended";

    const listHtml = [
      ...hits.map(
        (h) => `<li class="px-sh-flag px-sh-flag--${h.severity}"><strong>${esc(h.label)}:</strong> ${esc(h.desc)}</li>`
      ),
      ...positives.map(
        (p) => `<li class="px-sh-flag px-sh-flag--ok"><strong>Good Signal:</strong> ${esc(p.label)}</li>`
      )
    ].join("");

    out.innerHTML = `
      <div class="px-sh-score-row">
        ${ringSvg(score, color)}
        <div>
          <span class="px-sh-verdict" style="color:${color};">${esc(verdict)}</span>
          <span class="card-note" style="margin:0;">${hits.length} risk flag(s) · ${positives.length} protective signal(s)</span>
        </div>
      </div>
      <ul class="px-sh-flags">${listHtml || `<li class="px-sh-flag px-sh-flag--ok">No obvious fraud keywords found. Still verify legal registry, domain, and bank L/C before dispatch.</li>`}</ul>
    `;
    if (replyBtn) replyBtn.hidden = false;
  }

  function renderEdpms() {
    const kpis = document.getElementById("px-edpms-kpis");
    const listEl = document.getElementById("px-edpms-list");
    if (!kpis || !listEl) return;
    const rows = readJson(EDPMS_KEY, []);

    let pendingUsd = 0;
    let urgentCount = 0;
    let closedCount = 0;

    const enriched = rows.map((r, idx) => {
      const elapsed = daysBetween(r.date);
      const remaining = RBI_DAYS - elapsed;
      const isClosed = r.status === "Closed";
      if (!isClosed) {
        pendingUsd += Number(r.usd || 0);
        if (remaining <= 60) urgentCount++;
      } else {
        closedCount++;
      }
      return { ...r, idx, remaining, isClosed };
    });

    kpis.innerHTML = `
      <div class="px-edpms-kpi"><strong>$${Math.round(pendingUsd).toLocaleString("en-US")}</strong><span>Pending Realization</span></div>
      <div class="px-edpms-kpi"><strong style="color:${urgentCount ? "#b91c1c" : "#0a7b52"};">${urgentCount}</strong><span>Due ≤60d / Overdue</span></div>
      <div class="px-edpms-kpi"><strong>${closedCount} / ${rows.length}</strong><span>Closed in EDPMS</span></div>
    `;

    if (!enriched.length) {
      listEl.innerHTML = `<p class="card-note" style="margin:0.4rem 0;text-align:center;">No Shipping Bills logged yet. Track your 270-day RBI realization clock privately in your browser.</p>`;
      return;
    }

    listEl.innerHTML = enriched
      .map((r) => {
        let pillCls = "px-edpms-pill--safe";
        let pillTxt = `${r.remaining}d left`;
        if (r.isClosed) {
          pillCls = "px-edpms-pill--safe";
          pillTxt = "CLOSED";
        } else if (r.remaining < 0) {
          pillCls = "px-edpms-pill--bad";
          pillTxt = `OVERDUE ${Math.abs(r.remaining)}d`;
        } else if (r.remaining <= 60) {
          pillCls = "px-edpms-pill--warn";
          pillTxt = `AT RISK · ${r.remaining}d`;
        }
        return `
          <div class="px-edpms-row">
            <div style="min-width:0;">
              <strong>${esc(r.sb)}</strong> · ${esc(r.buyer)}<br />
              <span style="color:var(--p-text-muted);">$${Number(r.usd).toLocaleString("en-US")} · Shipped ${esc(r.date)}</span>
            </div>
            <div style="display:flex;align-items:center;gap:0.35rem;">
              <span class="px-edpms-pill ${pillCls}">${esc(pillTxt)}</span>
              <button type="button" class="btn-quote-secondary" style="padding:0.2rem 0.45rem;font-size:0.72rem;" data-edpms-toggle="${r.idx}">${r.isClosed ? "Reopen" : "Close"}</button>
              <button type="button" class="btn-quote-secondary" style="padding:0.2rem 0.4rem;font-size:0.72rem;" data-edpms-del="${r.idx}" aria-label="Delete">✕</button>
            </div>
          </div>`;
      })
      .join("");

    listEl.querySelectorAll("[data-edpms-toggle]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const list = readJson(EDPMS_KEY, []);
        const i = Number(btn.getAttribute("data-edpms-toggle"));
        if (list[i]) {
          list[i].status = list[i].status === "Closed" ? "Pending" : "Closed";
          writeJson(EDPMS_KEY, list);
          renderEdpms();
        }
      });
    });

    listEl.querySelectorAll("[data-edpms-del]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const list = readJson(EDPMS_KEY, []);
        list.splice(Number(btn.getAttribute("data-edpms-del")), 1);
        writeJson(EDPMS_KEY, list);
        renderEdpms();
      });
    });
  }

  function init() {
    injectStyles();
    mount();
    if (!document.getElementById("px-export-shield")) return;
    renderEdpms();

    document.getElementById("px-sh-scan-btn")?.addEventListener("click", runScan);

    async function runSanctionsScreen(explicitName) {
      const inputEl = document.getElementById("px-sh-sanction-q");
      const outEl = document.getElementById("px-sh-sanction-result");
      const btn = document.getElementById("px-sh-sanction-btn");
      if (!inputEl || !outEl) return;
      if (typeof explicitName === "string" && explicitName.trim()) {
        inputEl.value = explicitName.trim();
      }
      const q = inputEl.value.trim();
      if (q.length < 2) {
        outEl.innerHTML = `<div class="px-sh-flag px-sh-flag--med">Enter at least 2 characters to check watchlists.</div>`;
        return;
      }
      if (btn) {
        btn.disabled = true;
        btn.textContent = "Screening…";
      }
      outEl.innerHTML = `<div class="px-sh-flag px-sh-flag--ok">Checking OFAC SDN, UN, EU &amp; UK OFSI watchlists for "${esc(q)}"…</div>`;
      try {
        const res = await fetch(`/api/sanctions?q=${encodeURIComponent(q)}`);
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
        if (data.cleared) {
          outEl.innerHTML = `<div class="px-sh-flag px-sh-flag--ok"><strong>CLEARED (0 Watchlist Hits):</strong> No entity matching <em>${esc(q)}</em> found in OFAC, UN, EU, or UK sanctions lists (${esc(data.source)}).</div>`;
        } else {
          const cards = (data.matches || []).slice(0, 5).map((m) => {
            const aliases = (m.names || []).slice(0, 3).map((n) => esc(n)).join(" · ");
            const meta = [m.source, m.sourceId ? `#${m.sourceId}` : "", m.targetType, m.listedOn].filter(Boolean).join(" · ");
            return `<li class="px-sh-flag px-sh-flag--high"><strong>${esc(meta)}</strong><br>${aliases}${m.remarks ? `<br><span style="opacity:0.85;">${esc(String(m.remarks).slice(0, 140))}</span>` : ""}</li>`;
          }).join("");
          outEl.innerHTML = `<div class="px-sh-flag px-sh-flag--high" style="margin-bottom:0.45rem;"><strong>⚠ WATCHLIST MATCH (${data.count}):</strong> Verify legal registration &amp; halt shipment until AD bank compliance clears <em>${esc(q)}</em>.</div><ul class="px-sh-flags">${cards}</ul>`;
        }
      } catch (err) {
        outEl.innerHTML = `<div class="px-sh-flag px-sh-flag--med"><strong>Screening Unavailable:</strong> ${esc(err.message)}</div>`;
      } finally {
        if (btn) {
          btn.disabled = false;
          btn.textContent = "Screen Watchlists";
        }
      }
    }

    document.getElementById("px-sh-sanction-btn")?.addEventListener("click", () => runSanctionsScreen());
    document.getElementById("px-sh-sanction-q")?.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        runSanctionsScreen();
      }
    });

    window.PrajnXShield = {
      screenCompany(companyName) {
        const el = document.getElementById("px-export-shield");
        if (el) el.scrollIntoView({ behavior: "smooth", block: "center" });
        runSanctionsScreen(companyName);
      }
    };

    async function runDomainCheck(explicitDomain) {
      const inputEl = document.getElementById("px-sh-domain-q");
      const outEl = document.getElementById("px-sh-domain-result");
      const btn = document.getElementById("px-sh-domain-btn");
      if (!inputEl || !outEl) return;
      if (typeof explicitDomain === "string" && explicitDomain.trim()) {
        inputEl.value = explicitDomain.trim();
      }
      const q = inputEl.value.trim();
      if (!q) {
        outEl.innerHTML = `<div class="px-sh-flag px-sh-flag--med">Enter a buyer email or domain name first.</div>`;
        return;
      }
      if (btn) {
        btn.disabled = true;
        btn.textContent = "Checking…";
      }
      outEl.innerHTML = `<div class="px-sh-flag px-sh-flag--ok">Querying RDAP registration age &amp; Cloudflare DNS (MX / SPF / DMARC)…</div>`;
      try {
        const res = await fetch(`/api/domain-check?domain=${encodeURIComponent(q)}`);
        const d = await res.json();
        if (!res.ok) throw new Error(d.error || `HTTP ${res.status}`);
        const cls = d.riskLevel === "high" ? "px-sh-flag--high" : d.riskLevel === "caution" ? "px-sh-flag--med" : "px-sh-flag--ok";
        if (d.isFreeWebmail) {
          outEl.innerHTML = `<div class="px-sh-flag ${cls}"><strong>${esc(d.verdict)}:</strong> ${esc(d.note)}</div>`;
          return;
        }
        const ageTxt = d.ageDays != null ? `${d.ageYears} yrs (${d.ageDays}d · reg ${d.createdIso || "verified"})` : "Unavailable via RDAP";
        outEl.innerHTML = `
          <div class="px-sh-flag ${cls}">
            <strong>${esc(d.domain)} — ${esc(d.verdict)}</strong><br>
            • <strong>Domain Age:</strong> ${esc(ageTxt)}${d.registrar ? ` · ${esc(d.registrar)}` : ""}<br>
            • <strong>Mail Server (MX):</strong> ${d.mxValid ? `Active (${esc((d.mxHosts || [])[0] || "verified")})` : "None (cannot receive mail!)"}<br>
            • <strong>Anti-Spoofing:</strong> SPF ${d.spfValid ? "✓" : "Missing"} · DMARC ${d.dmarcValid ? "✓" : "Missing"}
          </div>`;
      } catch (err) {
        outEl.innerHTML = `<div class="px-sh-flag px-sh-flag--med"><strong>Domain Check Unavailable:</strong> ${esc(err.message)}</div>`;
      } finally {
        if (btn) {
          btn.disabled = false;
          btn.textContent = "Verify Domain";
        }
      }
    }

    document.getElementById("px-sh-domain-btn")?.addEventListener("click", () => runDomainCheck());
    document.getElementById("px-sh-domain-q")?.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        runDomainCheck();
      }
    });

    // Auto-extract any email inside pasted inquiry when clicking Scan Risk Now
    document.getElementById("px-sh-scan-btn")?.addEventListener("click", () => {
      const txt = document.getElementById("px-sh-input")?.value || "";
      const emailM = txt.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
      const domInput = document.getElementById("px-sh-domain-q");
      if (emailM && domInput && !domInput.value.trim()) {
        runDomainCheck(emailM[0]);
      }
    });
    document.getElementById("px-sh-ai-btn")?.addEventListener("click", async () => {
      const text = (document.getElementById("px-sh-input")?.value || "").trim();
      const out = document.getElementById("px-sh-ai-result");
      const btn = document.getElementById("px-sh-ai-btn");
      if (!out || !btn) return;
      if (!text) {
        out.innerHTML = `<div class="px-sh-flag px-sh-flag--med">Paste a buyer email, WhatsApp inquiry, or contract clause above first.</div>`;
        return;
      }
      runScan();
      btn.disabled = true;
      btn.textContent = "Analyzing…";
      out.innerHTML = `<div class="px-sh-flag px-sh-flag--ok">Running Deep AI forensic review…</div>`;
      try {
        const res = await fetch("/api/ai", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            page: "/prajnxport#step2-shield",
            messages: [
              {
                role: "user",
                text: `Perform a concise forensic Indian-export fraud & payment-risk review of this message/contract. Return: 1) Verdict (Safe / Caution / High Risk), 2) Exact hidden red flags, 3) Recommended safe Incoterm + payment term, 4) A crisp 3-line counter-reply.\n\n---\n${text.slice(0, 1800)}`
              }
            ]
          })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
        const html = esc(data.reply || "")
          .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
          .replace(/\n/g, "<br>");
        out.innerHTML = `<div class="px-sh-flag px-sh-flag--ok" style="border-left-color:#0b5ed7;background:#eef5ff;color:#0c2f63;"><strong>Deep AI Forensic Review (${esc(data.model || "AI")}):</strong><br>${html}</div>`;
      } catch (err) {
        out.innerHTML = `<div class="px-sh-flag px-sh-flag--med"><strong>AI Review Unavailable:</strong> ${esc(err.message)}</div>`;
      } finally {
        btn.disabled = false;
        btn.textContent = "Deep AI Analysis ✨";
      }
    });
    document.getElementById("px-sh-scam-demo")?.addEventListener("click", () => {
      document.getElementById("px-sh-input").value = SAMPLE_SCAM;
      runScan();
    });
    document.getElementById("px-sh-safe-demo")?.addEventListener("click", () => {
      document.getElementById("px-sh-input").value = SAMPLE_SAFE;
      runScan();
    });
    document.getElementById("px-sh-reply-btn")?.addEventListener("click", async () => {
      const safeReply = `Thank you for your inquiry. Please share your official company registration number, corporate domain email, target HS code, and destination port. For new partnerships, we operate on FOB/CIF terms with SGS pre-shipment inspection and payment via 30% Advance TT + 70% Irrevocable L/C at Sight (no upfront registration or escrow fees).`;
      try {
        await navigator.clipboard.writeText(safeReply);
        alert("Safe professional counter-reply copied!");
      } catch {
        prompt("Copy safe counter-reply:", safeReply);
      }
    });

    document.getElementById("px-edpms-form")?.addEventListener("submit", (e) => {
      e.preventDefault();
      const list = readJson(EDPMS_KEY, []);
      list.unshift({
        sb: document.getElementById("edpms-sb").value.trim(),
        buyer: document.getElementById("edpms-buyer").value.trim(),
        usd: Number(document.getElementById("edpms-usd").value || 0),
        date: document.getElementById("edpms-date").value || todayIso(),
        status: "Pending"
      });
      writeJson(EDPMS_KEY, list);
      e.target.reset();
      document.getElementById("edpms-date").value = todayIso();
      renderEdpms();
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
