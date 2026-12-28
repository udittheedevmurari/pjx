/**
 * PRAJNXPORT — UCP 600 / ISBP 821 Letter of Credit (L/C) Discrepancy Checker
 *
 * Adapted from open-source L/C checking workflows (JoanDuarte/lc-checker pattern):
 * cross-checks buyer MT700 Letter of Credit terms against PrajnXport's Proforma
 * CIF value & origin port to flag costly bank discrepancy traps before dispatch,
 * paired with deep Workers AI Llama 3.3 70B MT700 audit & 1-click amendment draft.
 */

(function () {
  "use strict";

  const SAMPLE_RISKY_LC = `MT700 ISSUE OF A DOCUMENTARY CREDIT
40A FORM OF DOC CREDIT: REVOCABLE TRANSFERABLE
31D DATE AND PLACE OF EXPIRY: 2027-01-20 DUBAI
32B CURRENCY CODE, AMOUNT: USD 18500.00
43P PARTIAL SHIPMENTS: PROHIBITED
43T TRANSHIPMENT: PROHIBITED
44E PORT OF LOADING: ANY PORT IN CHINA
44F PORT OF DISCHARGE: JEBEL ALI PORT
44C LATEST DATE OF SHIPMENT: 2027-01-12
45A DESCRIPTION OF GOODS: BASMATI RICE GRADE A
46A DOCUMENTS REQUIRED:
+ COMMERCIAL INVOICE IN 3 ORIGINALS
+ FULL SET CLEAN ON BOARD BILL OF LADING MADE OUT TO ORDER
+ INSURANCE POLICY COVERING 100 PCT OF CIF VALUE AGAINST ALL RISKS
48 PERIOD FOR PRESENTATION: WITHIN 7 DAYS AFTER SHIPMENT DATE`;

  const SAMPLE_CLEAN_LC = `MT700 ISSUE OF A DOCUMENTARY CREDIT
40A FORM OF DOC CREDIT: IRREVOCABLE CONFIRMED L/C AT SIGHT
31D DATE AND PLACE OF EXPIRY: 2027-03-15 INDIA (ADVISING BANK)
32B CURRENCY CODE, AMOUNT: USD 22500.00
43P PARTIAL SHIPMENTS: ALLOWED
43T TRANSHIPMENT: ALLOWED
44E PORT OF LOADING: NHAVA SHEVA (INNSA) OR ANY INDIAN PORT
44F PORT OF DISCHARGE: JEBEL ALI (AEJEA)
44C LATEST DATE OF SHIPMENT: 2027-02-20
45A DESCRIPTION OF GOODS: RICE (HS 1006) — VERIFIED PACKING
46A DOCUMENTS REQUIRED:
+ SIGNED COMMERCIAL INVOICE AND PACKING LIST
+ FULL SET CLEAN ON BOARD OCEAN BILL OF LADING
+ MARINE INSURANCE COVERING 110 PCT OF CIF VALUE
48 PERIOD FOR PRESENTATION: WITHIN 21 CALENDAR DAYS AFTER SHIPMENT DATE`;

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
    if (document.getElementById("px-lc-style")) return;
    const style = document.createElement("style");
    style.id = "px-lc-style";
    style.textContent = `
      .px-lc-card {
        background: var(--p-surface, #ffffff);
        border: 1px solid var(--p-border, #d7e0ec);
        border-radius: 14px;
        padding: 1.35rem;
        margin: 1.25rem 0;
        box-shadow: var(--p-shadow, 0 2px 12px rgba(0,0,0,0.04));
      }
      .px-lc-grid {
        display: grid;
        grid-template-columns: minmax(0, 1.05fr) minmax(0, 0.95fr);
        gap: 1.2rem;
        align-items: start;
        margin-top: 0.9rem;
      }
      .px-lc-textarea {
        width: 100%;
        min-height: 215px;
        padding: 0.75rem 0.85rem;
        border: 1px solid var(--p-border-strong, #b9c9de);
        border-radius: 9px;
        background: var(--p-surface-subtle, #f8fafd);
        color: var(--p-text, #0c1829);
        font-family: "JetBrains Mono", monospace;
        font-size: 0.78rem;
        line-height: 1.48;
        resize: vertical;
      }
      .px-lc-flags {
        list-style: none;
        margin: 0;
        padding: 0;
        display: flex;
        flex-direction: column;
        gap: 0.5rem;
      }
      .px-lc-flag {
        padding: 0.6rem 0.75rem;
        border-radius: 8px;
        font-size: 0.82rem;
        line-height: 1.42;
        border-left: 3px solid transparent;
      }
      .px-lc-flag--high { background: #fef2f2; border-left-color: #dc2626; color: #7f1d1d; }
      .px-lc-flag--med  { background: #fffbeb; border-left-color: #d97706; color: #78350f; }
      .px-lc-flag--ok   { background: #ecfdf5; border-left-color: #059669; color: #064e3b; }
      @media (max-width: 860px) {
        .px-lc-grid { grid-template-columns: 1fr; }
        .px-lc-textarea { font-size: 16px; }
      }
    `;
    document.head.appendChild(style);
  }

  function getProformaCifUsd() {
    const raw = document.getElementById("out-cif-total")?.textContent || "";
    const m = raw.match(/\$([\d,]+(?:\.\d+)?)/);
    return m ? Number(m[1].replace(/,/g, "")) : 0;
  }

  function getOriginPortCode() {
    return (document.getElementById("origin-port")?.value || "INNSA").toUpperCase();
  }

  function mount() {
    if (document.getElementById("px-lc-checker")) return;
    const pricingPanel = document.getElementById("mod-pricing");
    const anchor = document.getElementById("px-tariff-panel") || pricingPanel?.querySelector(".step-footer-nav");
    if (!pricingPanel || !anchor) return;

    const card = document.createElement("section");
    card.id = "px-lc-checker";
    card.className = "px-lc-card";
    card.setAttribute("aria-label", "UCP 600 Letter of Credit Discrepancy Checker");
    card.innerHTML = `
      <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-end;gap:0.75rem;">
        <div>
          <span class="card-kicker" style="color:var(--p-accent-text);">TRADE FINANCE GUARD · UCP 600 / ISBP 821</span>
          <h3 class="card-title" style="margin:0.12rem 0 0.25rem;">Letter of Credit (L/C) Draft Discrepancy Checker</h3>
          <p class="card-note" style="margin:0;">Banks reject ~60% of first-presentation L/Cs over minor clause mismatches. Audit buyer MT700 drafts against your Proforma &amp; UCP 600 before shipping.</p>
        </div>
        <span class="source-tag" id="px-lc-score-tag">UCP 600 Ready</span>
      </div>

      <div class="px-lc-grid">
        <div>
          <textarea id="px-lc-input" class="px-lc-textarea" placeholder="Paste SWIFT MT700 L/C clauses (40A, 32B, 43P/T, 44E/F, 44C, 45A, 46A, 47A, 48)…"></textarea>
          <div style="display:flex;flex-wrap:wrap;gap:0.45rem;margin-top:0.6rem;">
            <button type="button" class="btn-quote-primary" id="px-lc-run">Audit UCP 600 Discrepancies</button>
            <button type="button" class="btn-quote-secondary" id="px-lc-ai">Deep AI MT700 Review ✨</button>
            <button type="button" class="btn-quote-secondary" id="px-lc-sample-bad">Load Risky L/C</button>
            <button type="button" class="btn-quote-secondary" id="px-lc-sample-ok">Load Clean L/C</button>
            <button type="button" class="btn-quote-secondary" id="px-lc-amend-btn" hidden>Copy Amendment Email</button>
          </div>
        </div>

        <div>
          <div id="px-lc-results">
            <p class="card-note" style="margin:0;">Paste an L/C draft on the left or click <strong>Load Risky L/C</strong> to detect port mismatches, insufficient insurance, tight presentation windows, and revocable clauses.</p>
          </div>
          <div id="px-lc-ai-out" style="margin-top:0.65rem;"></div>
        </div>
      </div>
    `;
    pricingPanel.insertBefore(card, anchor);
  }

  function runAudit() {
    const raw = (document.getElementById("px-lc-input")?.value || "").trim();
    const out = document.getElementById("px-lc-results");
    const tag = document.getElementById("px-lc-score-tag");
    const amendBtn = document.getElementById("px-lc-amend-btn");
    if (!out) return;
    if (!raw) {
      out.innerHTML = `<p class="card-note" style="margin:0;">Paste SWIFT MT700 text or load a sample L/C first.</p>`;
      if (amendBtn) amendBtn.hidden = true;
      return;
    }

    const low = raw.toLowerCase();
    const findings = [];
    const amendments = [];
    let deductions = 0;

    // 1. UCP 600 Art. 2 / Art. 3 — Irrevocable check
    if (/\brevocal?ble\b|\brevocable\b/i.test(raw) && !/\birrevocable\b/i.test(raw)) {
      deductions += 35;
      findings.push({ lvl: "high", title: "UCP 600 Art. 3 Trap: Revocable / Missing Irrevocable", text: "Always insist Field 40A reads IRREVOCABLE (revocable credits can be cancelled without seller consent; UCP 600 only recognizes irrevocable credits)." });
      amendments.push("Amend Field 40A to 'IRREVOCABLE'.");
    } else if (/\birrevocable\b/i.test(raw)) {
      findings.push({ lvl: "ok", title: "Field 40A Irrevocable", text: "Irrevocable undertaking confirmed." });
    }

    // 2. UCP 600 Art. 28(f)(ii) — Minimum 110% CIF/CIP insurance coverage
    const insM = raw.match(/(?:cover(?:ing)?|insured for)\s*(\d{2,3})\s*(?:%|pct|percent)/i);
    if (insM && Number(insM[1]) < 110) {
      deductions += 22;
      findings.push({ lvl: "high", title: `UCP 600 Art. 28(f) Violation: ${insM[1]}% Insurance`, text: "Mandatory minimum marine insurance under UCP 600 Art. 28(f)(ii) is 110% of CIF/CIP value. Lower coverage causes immediate rejection unless amended." });
      amendments.push("Amend Field 46A insurance clause to '110% OF CIF VALUE'.");
    } else if (/110\s*(?:%|pct|percent)/i.test(raw)) {
      findings.push({ lvl: "ok", title: "UCP 600 Art. 28(f) Insurance 110%", text: "Matches minimum 110% CIF coverage rule." });
    }

    // 3. Field 32B Amount vs Proforma CIF Total
    const amtM = raw.match(/(?:32B|USD|EUR)\D{0,18}([\d,]+(?:\.\d+)?)/i);
    const proformaCif = getProformaCifUsd();
    if (amtM && proformaCif > 0) {
      const lcUsd = Number(amtM[1].replace(/,/g, ""));
      if (lcUsd > 0 && lcUsd < proformaCif * 0.98) {
        deductions += 20;
        findings.push({ lvl: "high", title: `Field 32B Shortfall ($${lcUsd.toLocaleString()} vs Proforma $${Math.round(proformaCif).toLocaleString()})`, text: "L/C credit value is lower than your Step 3 CIF quote total. Bank will refuse excess drawing (UCP 600 Art. 18b)." });
        amendments.push(`Increase Field 32B L/C Amount to USD ${Math.ceil(proformaCif).toLocaleString()} (with +/-5% tolerance).`);
      }
    }

    // 4. Field 44E Port of Loading mismatch
    const polM = raw.match(/44E[^\n:]*:\s*([^\n]+)/i);
    const originPort = getOriginPortCode();
    if (polM) {
      const polTxt = polM[1].trim();
      if (!/india|nhava|jnpt|mundra|chennai|kolkata|cochin|delhi|innsa|inmun|inmaa/i.test(polTxt)) {
        deductions += 25;
        findings.push({ lvl: "high", title: `Field 44E Port Mismatch ("${polTxt}")`, text: `L/C specifies "${polTxt}", which conflicts with Indian loading port (${originPort}).` });
        amendments.push(`Amend Field 44E Port of Loading to 'ANY INDIAN PORT (${originPort})'.`);
      } else {
        findings.push({ lvl: "ok", title: "Field 44E Indian Port Match", text: `Compatible with Indian departure (${polTxt}).` });
      }
    }

    // 5. UCP 600 Art. 14(c) — Presentation Window Check
    const presM = raw.match(/(?:within|48[^\n]*?)\s*(\d{1,2})\s*(?:calendar\s*)?days?/i);
    if (presM && Number(presM[1]) < 15) {
      deductions += 16;
      findings.push({ lvl: "med", title: `Tight Presentation Window (${presM[1]} Days — UCP Art. 14c)`, text: "Standard UCP 600 Art. 14(c) allows 21 calendar days after shipment. <15 days risks late-presentation discrepancies waiting for B/L, CoO & courier." });
      amendments.push("Extend Field 48 Presentation Period to '21 CALENDAR DAYS AFTER SHIPMENT DATE'.");
    }

    // 6. Field 43T Transshipment Prohibited risk
    if (/43T[^\n]*PROHIBITED/i.test(raw)) {
      deductions += 10;
      findings.push({ lvl: "med", title: "Field 43T Transshipment Prohibited", text: "Most containerized ocean lines transship via Colombo, Jebel Ali, or Singapore. Prohibiting transshipment risks B/L rejection under UCP 600 Art. 20 unless direct vessel confirmed." });
      amendments.push("Change Field 43T Transshipment to 'ALLOWED'.");
    }

    // 7. Confirmation / Expiry check
    if (!/\bconfirm/i.test(low)) {
      deductions += 8;
      findings.push({ lvl: "med", title: "Unconfirmed L/C Notice", text: "Verify issuing bank SWIFT tier with your Indian AD bank, or add a prime bank confirmation line for sovereign/counterparty protection." });
    }

    const score = Math.max(10, Math.min(100, 100 - deductions));
    if (tag) tag.textContent = `Readiness: ${score}/100 (${amendments.length} amends)`;

    out.innerHTML = `<ul class="px-lc-flags">${findings
      .map((f) => `<li class="px-lc-flag px-lc-flag--${f.lvl}"><strong>${esc(f.title)}:</strong> ${esc(f.text)}</li>`)
      .join("")}</ul>`;

    if (amendBtn) {
      amendBtn.hidden = amendments.length === 0;
      amendBtn.dataset.amends = amendments.join("\n- ");
    }
  }

  function init() {
    injectStyles();
    mount();
    if (!document.getElementById("px-lc-checker")) return;

    document.getElementById("px-lc-run")?.addEventListener("click", runAudit);
    document.getElementById("px-lc-sample-bad")?.addEventListener("click", () => {
      document.getElementById("px-lc-input").value = SAMPLE_RISKY_LC;
      runAudit();
    });
    document.getElementById("px-lc-sample-ok")?.addEventListener("click", () => {
      document.getElementById("px-lc-input").value = SAMPLE_CLEAN_LC;
      runAudit();
    });

    document.getElementById("px-lc-amend-btn")?.addEventListener("click", async (e) => {
      const list = e.currentTarget.dataset.amends || "";
      const txt = `Dear Buyer Team,\n\nThank you for sharing the draft MT700 L/C. Before formal issuance, kindly request your issuing bank to incorporate these UCP 600 alignment amendments so clean presentation is smooth:\n\n- ${list}\n\nPlease confirm once updated so we can proceed with production & vessel booking.`;
      try {
        await navigator.clipboard.writeText(txt);
        alert("L/C Amendment email draft copied!");
      } catch {
        prompt("Copy L/C amendment draft:", txt);
      }
    });

    document.getElementById("px-lc-ai")?.addEventListener("click", async (e) => {
      const raw = (document.getElementById("px-lc-input")?.value || "").trim();
      const aiOut = document.getElementById("px-lc-ai-out");
      const btn = e.currentTarget;
      if (!raw || !aiOut) return;
      runAudit();
      btn.disabled = true;
      btn.textContent = "Auditing MT700…";
      aiOut.innerHTML = `<div class="px-lc-flag px-lc-flag--ok">Running Deep AI UCP 600 / ISBP 821 clause check…</div>`;
      try {
        const res = await fetch("/api/ai", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            page: "/prajnxport#ucp600",
            messages: [
              {
                role: "user",
                text: `Perform a concise UCP 600 / ISBP 821 discrepancy audit on this MT700 L/C draft for an Indian exporter shipping from ${getOriginPortCode()} (Proforma CIF ~$${Math.round(getProformaCifUsd())}). List: 1) Critical traps, 2) Exact SWIFT field amendments needed.\n\n${raw.slice(0, 1800)}`
              }
            ]
          })
        });
        const d = await res.json();
        if (!res.ok) throw new Error(d.error || `HTTP ${res.status}`);
        aiOut.innerHTML = `<div class="px-lc-flag px-lc-flag--ok" style="border-left-color:#0b5ed7;background:#eef5ff;color:#0c2f63;"><strong>AI MT700 Review (${esc(d.model || "AI")}):</strong><br>${esc(d.reply || "").replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>").replace(/\n/g, "<br>")}</div>`;
      } catch (err) {
        aiOut.innerHTML = `<div class="px-lc-flag px-lc-flag--med">AI Audit unavailable: ${esc(err.message)}</div>`;
      } finally {
        btn.disabled = false;
        btn.textContent = "Deep AI MT700 Review ✨";
      }
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
