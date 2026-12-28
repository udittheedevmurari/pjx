/**
 * PRAJNX TALENT — 1-Click Export-of-Services Invoice Generator & e-FIRA Tracker
 *
 * Generates CA-friendly, GST-LUT compliant USD/EUR/GBP invoices for Indian remote
 * contractors working with US & European employers — print/save as clean A4 PDF.
 * All profile & tracker data stays privately in browser localStorage.
 */

(function () {
  "use strict";

  const PROFILE_KEY = "prajnx_talent_inv_profile_v1";
  const TRACKER_KEY = "prajnx_talent_inv_tracker_v1";

  const CURR_META = {
    USD: { symbol: "$", fxToInr: 92.89, label: "USD ($)" },
    EUR: { symbol: "€", fxToInr: 99.35, label: "EUR (€)" },
    GBP: { symbol: "£", fxToInr: 118.67, label: "GBP (£)" }
  };
  let liveFxLabel = "ECB Ref";

  const PURPOSE_CODES = [
    { code: "P0802", label: "P0802 — Software implementation / IT consultancy" },
    { code: "P0807", label: "P0807 — Off-site software exports & engineering" },
    { code: "P1007", label: "P1007 — Management & business consulting" },
    { code: "P1006", label: "P1006 — Market research, AI eval & data services" },
    { code: "P1002", label: "P1002 — Accounting, finance & tax services" }
  ];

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
      // ignore storage quota
    }
  }

  function todayIso() {
    return new Date().toISOString().slice(0, 10);
  }

  function injectStyles() {
    if (document.getElementById("px-inv-style")) return;
    const style = document.createElement("style");
    style.id = "px-inv-style";
    style.textContent = `
      .px-inv-section {
        padding: 3rem 0;
        border-top: 1px solid var(--t-border, #d7e0ec);
      }
      .px-inv-grid {
        display: grid;
        grid-template-columns: minmax(0, 1.05fr) minmax(0, 0.95fr);
        gap: 1.35rem;
        align-items: start;
      }
      .px-inv-card {
        background: var(--t-surface, #ffffff);
        border: 1px solid var(--t-border, #d7e0ec);
        border-radius: 12px;
        padding: 1.25rem;
        box-shadow: var(--t-shadow, 0 2px 10px rgba(0,0,0,0.04));
      }
      .px-inv-subhead {
        font-family: var(--font-mono, "JetBrains Mono", monospace);
        font-size: 0.7rem;
        letter-spacing: 0.1em;
        text-transform: uppercase;
        color: var(--t-accent-text, #0b5ed7);
        margin: 1rem 0 0.55rem;
      }
      .px-inv-subhead:first-child {
        margin-top: 0;
      }
      .px-inv-fields {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 0.7rem;
      }
      .px-inv-full {
        grid-column: 1 / -1;
      }
      .px-inv-field label {
        display: block;
        font-size: 0.76rem;
        font-weight: 500;
        color: var(--t-text-secondary, #3f5068);
        margin-bottom: 0.24rem;
      }
      .px-inv-check {
        display: flex;
        align-items: center;
        gap: 0.5rem;
        font-size: 0.82rem;
        color: var(--t-text, #0c1829);
        margin-top: 0.65rem;
        cursor: pointer;
      }
      .px-inv-actions {
        display: flex;
        flex-wrap: wrap;
        gap: 0.55rem;
        margin-top: 1rem;
      }

      /* Crisp white A4 Invoice Sheet */
      .px-inv-sheet {
        background: #ffffff;
        color: #0c1829;
        border: 1px solid #cbd5e1;
        border-radius: 10px;
        padding: 1.75rem;
        box-shadow: 0 10px 28px rgba(12, 24, 41, 0.08);
        font-size: 0.86rem;
        line-height: 1.5;
      }
      .px-sheet-top {
        display: flex;
        justify-content: space-between;
        align-items: flex-start;
        gap: 1rem;
        padding-bottom: 1rem;
        border-bottom: 2px solid #071321;
        margin-bottom: 1rem;
      }
      .px-sheet-brand {
        font-size: 1.25rem;
        font-weight: 700;
        letter-spacing: -0.02em;
        color: #071321;
        margin: 0;
      }
      .px-sheet-badge {
        font-family: "JetBrains Mono", monospace;
        font-size: 0.68rem;
        text-transform: uppercase;
        letter-spacing: 0.08em;
        color: #0a7b52;
        background: #e7f6ef;
        border: 1px solid #b6e3ce;
        padding: 0.2rem 0.5rem;
        border-radius: 4px;
        display: inline-block;
        margin-top: 0.25rem;
      }
      .px-sheet-parties {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 1rem;
        margin-bottom: 1.1rem;
      }
      .px-sheet-label {
        font-family: "JetBrains Mono", monospace;
        font-size: 0.66rem;
        letter-spacing: 0.08em;
        text-transform: uppercase;
        color: #64748b;
        display: block;
        margin-bottom: 0.2rem;
      }
      .px-sheet-table {
        width: 100%;
        border-collapse: collapse;
        margin: 0.75rem 0 1rem;
      }
      .px-sheet-table th {
        text-align: left;
        font-family: "JetBrains Mono", monospace;
        font-size: 0.68rem;
        text-transform: uppercase;
        color: #475569;
        padding: 0.55rem 0.6rem;
        background: #f8fafc;
        border-top: 1px solid #cbd5e1;
        border-bottom: 1px solid #cbd5e1;
      }
      .px-sheet-table td {
        padding: 0.6rem;
        border-bottom: 1px solid #e2e8f0;
      }
      .px-sheet-table .num {
        text-align: right;
        font-variant-numeric: tabular-nums;
      }
      .px-sheet-total {
        display: flex;
        justify-content: flex-end;
        margin-bottom: 1rem;
      }
      .px-sheet-total-box {
        min-width: 240px;
        background: #f8fafc;
        border: 1px solid #cbd5e1;
        border-radius: 7px;
        padding: 0.7rem 0.9rem;
      }
      .px-sheet-total-row {
        display: flex;
        justify-content: space-between;
        font-size: 0.84rem;
        padding: 0.2rem 0;
      }
      .px-sheet-total-row.is-grand {
        border-top: 1px solid #94a3b8;
        margin-top: 0.3rem;
        padding-top: 0.45rem;
        font-weight: 700;
        font-size: 1rem;
        color: #071321;
      }
      .px-sheet-decl {
        background: #f0f6ff;
        border-left: 3px solid #0b5ed7;
        padding: 0.65rem 0.8rem;
        font-size: 0.78rem;
        color: #16325c;
        border-radius: 0 6px 6px 0;
        margin-bottom: 0.85rem;
      }
      .px-sheet-bank {
        font-size: 0.79rem;
        color: #334155;
        background: #f8fafc;
        border: 1px solid #e2e8f0;
        border-radius: 6px;
        padding: 0.65rem 0.8rem;
        white-space: pre-line;
      }

      /* Tracker */
      .px-trk-wrap {
        margin-top: 1.5rem;
      }
      .px-trk-kpis {
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: 0.75rem;
        margin-bottom: 0.9rem;
      }
      .px-trk-kpi {
        background: var(--t-surface-subtle, #f8fafd);
        border: 1px solid var(--t-border, #d7e0ec);
        border-radius: 8px;
        padding: 0.7rem 0.85rem;
      }
      .px-trk-kpi strong {
        display: block;
        font-size: 1.15rem;
        color: var(--t-text, #0c1829);
        font-variant-numeric: tabular-nums;
      }
      .px-trk-kpi span {
        font-size: 0.75rem;
        color: var(--t-text-muted, #52657f);
      }
      .px-trk-select {
        padding: 0.25rem 0.45rem;
        font-size: 0.78rem;
        border-radius: 5px;
        border: 1px solid var(--t-border-strong, #b9c9de);
        background: var(--t-surface, #fff);
        color: var(--t-text, #0c1829);
      }

      @media (max-width: 920px) {
        .px-inv-grid {
          grid-template-columns: 1fr;
        }
      }
      @media (max-width: 600px) {
        .px-inv-fields,
        .px-sheet-parties,
        .px-trk-kpis {
          grid-template-columns: 1fr;
        }
        .px-inv-sheet {
          padding: 1.1rem;
        }
      }

      @media print {
        body * {
          visibility: hidden !important;
        }
        #px-inv-sheet,
        #px-inv-sheet * {
          visibility: visible !important;
        }
        #px-inv-sheet {
          position: fixed !important;
          inset: 0 !important;
          width: 100% !important;
          margin: 0 !important;
          border: 0 !important;
          box-shadow: none !important;
          border-radius: 0 !important;
          padding: 18mm !important;
          background: #ffffff !important;
          color: #0c1829 !important;
        }
      }
    `;
    document.head.appendChild(style);
  }

  function mountSection() {
    if (document.getElementById("invoice-generator")) return;
    const anchor = document.getElementById("compliance");
    if (!anchor || !anchor.parentNode) return;

    const defaults = readJson(PROFILE_KEY, {
      sellerName: "",
      sellerAddr: "",
      sellerEmail: "",
      pan: "",
      gstin: "",
      lutArn: "",
      purposeCode: "P0802",
      bankDetails: "Bank Name:\nAccount / IBAN:\nSWIFT / IFSC / ACH Routing:",
      w8ben: true
    });

    const sec = document.createElement("section");
    sec.className = "px-inv-section";
    sec.id = "invoice-generator";
    sec.innerHTML = `
      <div class="t-container">
        <div class="t-section-head">
          <div>
            <p class="t-section-kicker">Step 05 · Daily Utility</p>
            <h2 class="t-section-title">Export-of-Services Invoice &amp; e-FIRA Tracker</h2>
            <p class="t-section-desc">
              Generate clean, CA-ready <strong>USD / EUR / GBP</strong> export invoices with mandatory GST LUT wording, RBI purpose code, W-8BEN status, and A4 PDF export. All details stay privately in your browser.
            </p>
          </div>
        </div>

        <div class="px-inv-grid">
          <div class="px-inv-card">
            <p class="px-inv-subhead">Your Details (Saved Locally)</p>
            <div class="px-inv-fields">
              <div class="px-inv-field"><label for="inv-seller-name">Legal Name / Entity</label><input id="inv-seller-name" class="t-input" value="${esc(defaults.sellerName)}" placeholder="e.g. Rohan Verma" /></div>
              <div class="px-inv-field"><label for="inv-seller-email">Your Email</label><input id="inv-seller-email" type="email" class="t-input" value="${esc(defaults.sellerEmail)}" placeholder="you@domain.com" /></div>
              <div class="px-inv-field px-inv-full"><label for="inv-seller-addr">Address (City, State, India)</label><input id="inv-seller-addr" class="t-input" value="${esc(defaults.sellerAddr)}" placeholder="e.g. GIFT City, Gandhinagar, Gujarat, India" /></div>
              <div class="px-inv-field"><label for="inv-pan">PAN (Optional · W-8BEN FTIN)</label><input id="inv-pan" class="t-input" value="${esc(defaults.pan)}" placeholder="ABCDE1234F" /></div>
              <div class="px-inv-field"><label for="inv-gstin">GSTIN (If &gt; ₹20L turnover)</label><input id="inv-gstin" class="t-input" value="${esc(defaults.gstin)}" placeholder="24ABCDE1234F1Z5" /></div>
              <div class="px-inv-field"><label for="inv-lut">Annual GST LUT ARN</label><input id="inv-lut" class="t-input" value="${esc(defaults.lutArn)}" placeholder="AD2404260012345" /></div>
              <div class="px-inv-field">
                <label for="inv-purpose">RBI Purpose Code</label>
                <select id="inv-purpose" class="t-select">
                  ${PURPOSE_CODES.map((p) => `<option value="${p.code}" ${defaults.purposeCode === p.code ? "selected" : ""}>${esc(p.label)}</option>`).join("")}
                </select>
              </div>
            </div>

            <p class="px-inv-subhead">International Client</p>
            <div class="px-inv-fields">
              <div class="px-inv-field"><label for="inv-client-name">Client Company</label><input id="inv-client-name" class="t-input" placeholder="e.g. Acme Labs Inc." /></div>
              <div class="px-inv-field"><label for="inv-client-addr">City, Country</label><input id="inv-client-addr" class="t-input" placeholder="e.g. San Francisco, CA, USA" /></div>
              <div class="px-inv-field px-inv-full"><label for="inv-client-email">Billing Email (Optional)</label><input id="inv-client-email" type="email" class="t-input" placeholder="ap@acmelabs.com" /></div>
            </div>

            <p class="px-inv-subhead">Invoice &amp; Payment Terms</p>
            <div class="px-inv-fields">
              <div class="px-inv-field"><label for="inv-no">Invoice #</label><input id="inv-no" class="t-input" value="PX-2026-001" /></div>
              <div class="px-inv-field"><label for="inv-date">Invoice Date</label><input id="inv-date" type="date" class="t-input" value="${todayIso()}" /></div>
              <div class="px-inv-field">
                <label for="inv-terms">Payment Terms</label>
                <select id="inv-terms" class="t-select">
                  <option value="Net 15 Days">Net 15 Days</option>
                  <option value="Net 30 Days">Net 30 Days</option>
                  <option value="Due on Receipt">Due on Receipt</option>
                </select>
              </div>
              <div class="px-inv-field">
                <label for="inv-currency">Currency</label>
                <select id="inv-currency" class="t-select">
                  <option value="USD">USD ($)</option>
                  <option value="EUR">EUR (€)</option>
                  <option value="GBP">GBP (£)</option>
                </select>
              </div>
              <div class="px-inv-field px-inv-full"><label for="inv-desc1">Service Description</label><input id="inv-desc1" class="t-input" value="Monthly Software Engineering / Consulting Services" /></div>
              <div class="px-inv-field"><label for="inv-qty1">Qty / Hours / Months</label><input id="inv-qty1" type="number" class="t-input" value="1" min="0" step="0.5" /></div>
              <div class="px-inv-field"><label for="inv-rate1">Unit Rate</label><input id="inv-rate1" type="number" class="t-input" value="4200" min="0" step="10" /></div>
              <div class="px-inv-field px-inv-full"><label for="inv-bank">Bank / Payout Rail Details</label><textarea id="inv-bank" class="t-textarea" rows="3">${esc(defaults.bankDetails)}</textarea></div>
            </div>

            <label class="px-inv-check">
              <input type="checkbox" id="inv-w8ben" ${defaults.w8ben !== false ? "checked" : ""} />
              <span>Include <strong>W-8BEN on file (0% US withholding)</strong> note</span>
            </label>

            <div class="px-inv-actions">
              <button type="button" class="t-btn t-btn-primary" id="inv-print-btn">Print / Save A4 PDF ↓</button>
              <button type="button" class="t-btn t-btn-secondary" id="inv-save-btn">Save to e-FIRA Tracker +</button>
              <button type="button" class="t-btn t-btn-secondary" id="inv-copy-btn">Copy Summary</button>
            </div>
          </div>

          <div class="px-inv-sheet" id="px-inv-sheet" aria-label="Printable Export Invoice Preview"></div>
        </div>

        <div class="px-inv-card px-trk-wrap">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:0.6rem;margin-bottom:0.8rem;">
            <div>
              <p class="px-inv-subhead" style="margin:0;">Private Local Ledger</p>
              <h3 style="margin:0.1rem 0 0;font-size:1.06rem;">Invoice &amp; e-FIRA Compliance Tracker</h3>
            </div>
            <span class="t-role-sub">Track received payments &amp; FIRC/e-FIRA PDFs for GST filings</span>
          </div>
          <div class="px-trk-kpis" id="px-trk-kpis"></div>
          <div class="t-table-wrap">
            <table class="t-table" style="min-width:620px;">
              <thead>
                <tr>
                  <th>Invoice #</th>
                  <th>Date</th>
                  <th>Client</th>
                  <th>Amount</th>
                  <th>Purpose</th>
                  <th>Status</th>
                  <th></th>
                </tr>
              </thead>
              <tbody id="px-trk-tbody"></tbody>
            </table>
          </div>
        </div>
      </div>
    `;

    anchor.parentNode.insertBefore(sec, anchor.nextSibling);
  }

  function getVal(id) {
    return (document.getElementById(id)?.value || "").trim();
  }

  function getNum(id, fallback = 0) {
    const v = parseFloat(document.getElementById(id)?.value);
    return Number.isFinite(v) ? Math.max(0, v) : fallback;
  }

  function saveProfile() {
    writeJson(PROFILE_KEY, {
      sellerName: getVal("inv-seller-name"),
      sellerAddr: getVal("inv-seller-addr"),
      sellerEmail: getVal("inv-seller-email"),
      pan: getVal("inv-pan"),
      gstin: getVal("inv-gstin"),
      lutArn: getVal("inv-lut"),
      purposeCode: getVal("inv-purpose") || "P0802",
      bankDetails: getVal("inv-bank"),
      w8ben: Boolean(document.getElementById("inv-w8ben")?.checked)
    });
  }

  function renderSheet() {
    const sheet = document.getElementById("px-inv-sheet");
    if (!sheet) return;
    const curr = getVal("inv-currency") || "USD";
    const meta = CURR_META[curr] || CURR_META.USD;
    const qty = getNum("inv-qty1", 1);
    const rate = getNum("inv-rate1", 0);
    const total = qty * rate;
    const estInr = Math.round(total * meta.fxToInr);
    const invNo = getVal("inv-no") || "PX-2026-001";
    const invDate = getVal("inv-date") || todayIso();
    const terms = getVal("inv-terms") || "Net 15 Days";
    const purpose = getVal("inv-purpose") || "P0802";
    const lut = getVal("inv-lut");
    const gstin = getVal("inv-gstin");
    const pan = getVal("inv-pan");
    const w8 = Boolean(document.getElementById("inv-w8ben")?.checked);

    sheet.innerHTML = `
      <div class="px-sheet-top">
        <div>
          <p class="px-sheet-brand">TAX / EXPORT INVOICE</p>
          <span class="px-sheet-badge">Export of Services · 0% GST (Zero-Rated)</span>
        </div>
        <div style="text-align:right;">
          <div style="font-weight:700;font-size:1rem;">${esc(invNo)}</div>
          <div style="color:#475569;font-size:0.8rem;">Date: ${esc(invDate)}</div>
          <div style="color:#475569;font-size:0.8rem;">Terms: ${esc(terms)}</div>
        </div>
      </div>

      <div class="px-sheet-parties">
        <div>
          <span class="px-sheet-label">From (Exporter of Services)</span>
          <strong>${esc(getVal("inv-seller-name") || "[Your Legal Name]")}</strong><br />
          <span>${esc(getVal("inv-seller-addr") || "[City, State, India]")}</span><br />
          ${getVal("inv-seller-email") ? `<span>${esc(getVal("inv-seller-email"))}</span><br />` : ""}
          ${pan ? `<span>PAN: ${esc(pan)}</span><br />` : ""}
          ${gstin ? `<span>GSTIN: ${esc(gstin)}</span>` : ""}
        </div>
        <div>
          <span class="px-sheet-label">Bill To (Foreign Client)</span>
          <strong>${esc(getVal("inv-client-name") || "[Client Legal Name]")}</strong><br />
          <span>${esc(getVal("inv-client-addr") || "[City, Country]")}</span><br />
          ${getVal("inv-client-email") ? `<span>${esc(getVal("inv-client-email"))}</span>` : ""}
        </div>
      </div>

      <table class="px-sheet-table">
        <thead>
          <tr>
            <th>Description</th>
            <th class="num">Qty</th>
            <th class="num">Rate (${esc(curr)})</th>
            <th class="num">Amount (${esc(curr)})</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>${esc(getVal("inv-desc1") || "Remote Services")}</td>
            <td class="num">${qty}</td>
            <td class="num">${meta.symbol}${rate.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
            <td class="num">${meta.symbol}${total.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
          </tr>
        </tbody>
      </table>

      <div class="px-sheet-total">
        <div class="px-sheet-total-box">
          <div class="px-sheet-total-row"><span>Subtotal</span><span>${meta.symbol}${total.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span></div>
          <div class="px-sheet-total-row"><span>IGST (Export w/ LUT)</span><span>0.00</span></div>
          <div class="px-sheet-total-row is-grand"><span>Total Due (${esc(curr)})</span><span>${meta.symbol}${total.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span></div>
          <div class="px-sheet-total-row" style="color:#64748b;font-size:0.75rem;"><span>Est. INR (${esc(liveFxLabel)})</span><span>≈ ₹${estInr.toLocaleString("en-IN")}</span></div>
        </div>
      </div>

      <div class="px-sheet-decl">
        <strong>Statutory Export Declaration:</strong>
        Supply meant for export under Letter of Undertaking (LUT) without payment of IGST${lut ? ` (LUT ARN: ${esc(lut)})` : ""}.
        RBI Purpose Code: <strong>${esc(purpose)}</strong>.${w8 ? " IRS Form W-8BEN certified on file (services performed wholly outside the United States — 0% backup withholding)." : ""}
      </div>

      <span class="px-sheet-label">Payment / Wire Instructions</span>
      <div class="px-sheet-bank">${esc(getVal("inv-bank") || "Add bank / ACH / SWIFT / IBAN details on the left.")}</div>
    `;
  }

  function renderTracker() {
    const tbody = document.getElementById("px-trk-tbody");
    const kpis = document.getElementById("px-trk-kpis");
    if (!tbody || !kpis) return;
    const rows = readJson(TRACKER_KEY, []);

    const totalUsdEq = rows.reduce((sum, r) => sum + Number(r.usdEq || 0), 0);
    const paidCount = rows.filter((r) => r.status === "Paid" || r.status === "e-FIRA Received").length;
    const pendingFira = rows.filter((r) => r.status !== "e-FIRA Received").length;

    kpis.innerHTML = `
      <div class="px-trk-kpi"><strong>${rows.length}</strong><span>Saved Invoices</span></div>
      <div class="px-trk-kpi"><strong>$${Math.round(totalUsdEq).toLocaleString("en-US")}</strong><span>Est. Total (USD Eq)</span></div>
      <div class="px-trk-kpi"><strong style="color:${pendingFira ? "var(--t-amber,#945d00)" : "var(--t-emerald,#0a7b52)"};">${pendingFira}</strong><span>Pending e-FIRA (${paidCount} paid)</span></div>
    `;

    if (!rows.length) {
      tbody.innerHTML = `<tr><td colspan="7" style="text-align:center;color:var(--t-text-muted);padding:1.25rem;">No invoices logged yet — click <strong>Save to e-FIRA Tracker +</strong> above to track payments &amp; FIRCs.</td></tr>`;
      return;
    }

    tbody.innerHTML = rows
      .map(
        (r, i) => `
      <tr>
        <td><strong>${esc(r.invNo)}</strong></td>
        <td>${esc(r.date)}</td>
        <td>${esc(r.client)}</td>
        <td class="t-num">${esc(r.displayAmt)}</td>
        <td><span class="t-badge">${esc(r.purpose)}</span></td>
        <td>
          <select class="px-trk-select" data-trk-idx="${i}">
            <option value="Sent" ${r.status === "Sent" ? "selected" : ""}>Sent</option>
            <option value="Paid" ${r.status === "Paid" ? "selected" : ""}>Paid</option>
            <option value="e-FIRA Received" ${r.status === "e-FIRA Received" ? "selected" : ""}>e-FIRA Received</option>
          </select>
        </td>
        <td><button type="button" class="t-close-btn" data-trk-del="${i}" aria-label="Delete invoice">✕</button></td>
      </tr>`
      )
      .join("");

    tbody.querySelectorAll("[data-trk-idx]").forEach((sel) => {
      sel.addEventListener("change", () => {
        const list = readJson(TRACKER_KEY, []);
        const idx = Number(sel.getAttribute("data-trk-idx"));
        if (list[idx]) {
          list[idx].status = sel.value;
          writeJson(TRACKER_KEY, list);
          renderTracker();
        }
      });
    });

    tbody.querySelectorAll("[data-trk-del]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const list = readJson(TRACKER_KEY, []);
        list.splice(Number(btn.getAttribute("data-trk-del")), 1);
        writeJson(TRACKER_KEY, list);
        renderTracker();
      });
    });
  }

  async function syncLiveFx() {
    try {
      const res = await fetch("/api/fx");
      if (!res.ok) return;
      const fxData = await res.json();
      if (fxData?.inrPer?.USD) CURR_META.USD.fxToInr = Number(fxData.inrPer.USD);
      if (fxData?.inrPer?.EUR) CURR_META.EUR.fxToInr = Number(fxData.inrPer.EUR);
      if (fxData?.inrPer?.GBP) CURR_META.GBP.fxToInr = Number(fxData.inrPer.GBP);
      if (fxData?.date) liveFxLabel = fxData.live ? `Live ECB ${fxData.date}` : `ECB ${fxData.date}`;
      renderSheet();
    } catch {
      // keep default baseline FX
    }
  }

  function init() {
    if (!document.getElementById("compliance")) return;
    injectStyles();
    mountSection();
    renderSheet();
    renderTracker();
    syncLiveFx();

    const sec = document.getElementById("invoice-generator");
    sec.addEventListener("input", () => {
      saveProfile();
      renderSheet();
    });
    sec.addEventListener("change", () => {
      saveProfile();
      renderSheet();
    });

    document.getElementById("inv-print-btn")?.addEventListener("click", () => window.print());

    document.getElementById("inv-save-btn")?.addEventListener("click", () => {
      const curr = getVal("inv-currency") || "USD";
      const meta = CURR_META[curr] || CURR_META.USD;
      const total = getNum("inv-qty1", 1) * getNum("inv-rate1", 0);
      const fxFactor = curr === "EUR" ? 1.09 : curr === "GBP" ? 1.27 : 1;
      const list = readJson(TRACKER_KEY, []);
      list.unshift({
        invNo: getVal("inv-no") || `PX-${Date.now()}`,
        date: getVal("inv-date") || todayIso(),
        client: getVal("inv-client-name") || "Foreign Client",
        displayAmt: `${meta.symbol}${total.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${curr}`,
        usdEq: total * fxFactor,
        purpose: getVal("inv-purpose") || "P0802",
        status: "Sent"
      });
      writeJson(TRACKER_KEY, list);
      renderTracker();
    });

    document.getElementById("inv-copy-btn")?.addEventListener("click", async () => {
      const curr = getVal("inv-currency") || "USD";
      const meta = CURR_META[curr] || CURR_META.USD;
      const total = getNum("inv-qty1", 1) * getNum("inv-rate1", 0);
      const txt = `Invoice ${getVal("inv-no")} (${getVal("inv-date")}) | ${getVal("inv-client-name") || "Client"} | ${meta.symbol}${total.toFixed(2)} ${curr} | Terms: ${getVal("inv-terms")} | Purpose: ${getVal("inv-purpose")} | Export under LUT (0% IGST)`;
      try {
        await navigator.clipboard.writeText(txt);
        alert("Invoice summary copied!");
      } catch {
        prompt("Copy invoice summary:", txt);
      }
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
