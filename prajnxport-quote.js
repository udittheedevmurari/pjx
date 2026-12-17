/**
 * PRAJNXPORT — Proforma Quote Sheet, WhatsApp Share & PDF Print Helper
 * Reads live Step 3 calculator & product values without coupling to prajnxport.js internals.
 */

(() => {
  const META_KEY = "prajnxport_quote_meta_v1";

  const sellerInput = document.getElementById("quote-seller");
  const buyerInput = document.getElementById("quote-buyer");
  const termsSelect = document.getElementById("quote-terms");
  const sheetEl = document.getElementById("proforma-sheet");
  const waBtn = document.getElementById("btn-share-whatsapp");
  const copyBtn = document.getElementById("btn-copy-quote");
  const printBtn = document.getElementById("btn-print-quote");

  if (!sheetEl) return;

  const esc = (s) =>
    String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");

  const txt = (id, fallback = "—") => {
    const el = document.getElementById(id);
    return el ? el.textContent.trim() || fallback : fallback;
  };

  function getValidDates() {
    const now = new Date();
    const valid = new Date(now.getTime() + 7 * 86400000);
    return {
      issued: now.toISOString().slice(0, 10),
      validUntil: valid.toISOString().slice(0, 10),
      ref: `PQ-${now.toISOString().slice(2, 10).replace(/-/g, "")}`
    };
  }

  function getPortLabel() {
    const sel = document.getElementById("origin-port");
    if (!sel || !sel.options.length) return txt("calc-port-tag", "INNSA");
    const opt = sel.options[sel.selectedIndex];
    return opt ? opt.textContent.trim() : sel.value;
  }

  function readQuoteSnapshot() {
    const badge = txt("active-hs-badge", "HS 1006");
    const hsCode = badge.split("·")[0].trim();
    const product = txt("active-hs-title", "Rice");
    const qtyNum = Math.max(1, Number(document.getElementById("calc-qty")?.value) || 1);
    const weightNum = Math.max(0.001, Number(document.getElementById("calc-weight")?.value) || 1);

    return {
      hsCode,
      product,
      port: getPortLabel(),
      qty: qtyNum.toLocaleString("en-IN"),
      unitWeight: `${weightNum} kg`,
      cargoLoad: txt("out-cargo-load"),
      fobUnit: txt("out-fob-unit"),
      fobUnitInr: txt("out-fob-unit-inr"),
      cifUnit: txt("out-cif-unit"),
      cifUnitInr: txt("out-cif-unit-inr"),
      fobTotal: txt("out-fob-total"),
      cifTotal: txt("out-cif-total"),
      freightIns: txt("out-freight-ins"),
      seller: sellerInput?.value.trim() || "Indian Exporter (PrajnXport)",
      buyer: buyerInput?.value.trim() || "International Buyer",
      terms: termsSelect?.value || "30% Advance, 70% Against Bill of Lading",
      ...getValidDates()
    };
  }

  function renderProformaSheet() {
    const q = readQuoteSnapshot();
    sheetEl.innerHTML = `
      <div class="pf-header">
        <div>
          <span class="pf-brand">PRAJNXPORT · EXPORT QUOTATION</span>
          <h3 class="pf-title">Proforma Export Quote</h3>
        </div>
        <div class="pf-meta">
          <div>Ref: <strong>${esc(q.ref)}</strong></div>
          <div>Date: ${esc(q.issued)}</div>
          <div>Valid Until: ${esc(q.validUntil)}</div>
        </div>
      </div>

      <div class="pf-parties">
        <div class="pf-party-box">
          <span class="pf-label">Exporter / Seller</span>
          <div class="pf-party-val">${esc(q.seller)}</div>
          <div style="font-size:0.82rem;color:#3f5068;margin-top:0.2rem;">Origin Port: ${esc(q.port)}</div>
        </div>
        <div class="pf-party-box">
          <span class="pf-label">Consignee / Buyer</span>
          <div class="pf-party-val">${esc(q.buyer)}</div>
          <div style="font-size:0.82rem;color:#3f5068;margin-top:0.2rem;">Terms: ${esc(q.terms)}</div>
        </div>
      </div>

      <div class="pf-table-wrap">
        <table class="pf-table">
          <thead>
            <tr>
              <th>Product &amp; HS Code</th>
              <th class="num">Quantity</th>
              <th class="num">FOB Unit (${esc((q.port.match(/\(([^)]+)\)$/) || [, txt("calc-port-tag", "INNSA")])[1])})</th>
              <th class="num">CIF Unit (Delivered)</th>
              <th class="num">Total CIF Value</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>
                <strong>${esc(q.product)}</strong><br />
                <span style="font-size:0.8rem;color:#52657f;">${esc(q.hsCode)} · ${esc(q.cargoLoad)}</span>
              </td>
              <td class="num">${esc(q.qty)} pcs</td>
              <td class="num">${esc(q.fobUnit)}<br /><span style="font-size:0.76rem;color:#52657f;">${esc(q.fobUnitInr)}</span></td>
              <td class="num">${esc(q.cifUnit)}<br /><span style="font-size:0.76rem;color:#52657f;">${esc(q.cifUnitInr)}</span></td>
              <td class="num"><strong>${esc(q.cifTotal)}</strong></td>
            </tr>
          </tbody>
        </table>
      </div>

      <div class="pf-footer-note">
        <span><strong>FOB Total:</strong> ${esc(q.fobTotal)}</span>
        <span><strong>Freight + Ins:</strong> ${esc(q.freightIns)}</span>
        <span><strong>Note:</strong> Subject to final packing weight &amp; vessel schedule.</span>
      </div>`;
  }

  function buildBuyerMessage() {
    const q = readQuoteSnapshot();
    return [
      `*PROFORMA EXPORT QUOTATION (${q.ref})*`,
      `From: ${q.seller}`,
      `To: ${q.buyer}`,
      ``,
      `*Product:* ${q.product} (${q.hsCode})`,
      `*Quantity:* ${q.qty} units (${q.cargoLoad})`,
      `*Indian Port:* ${q.port}`,
      ``,
      `*FOB Price (Indian Port):* ${q.fobUnit} / unit`,
      `  Total FOB: ${q.fobTotal}`,
      `*CIF Price (Delivered Buyer Port):* ${q.cifUnit} / unit`,
      `  Total CIF: ${q.cifTotal}`,
      ``,
      `*Payment Terms:* ${q.terms}`,
      `*Valid Until:* ${q.validUntil}`,
      ``,
      `Prepared via PrajnXport (https://prajnx.com/prajnxport)`
    ].join("\n");
  }

  function loadMeta() {
    try {
      const saved = JSON.parse(localStorage.getItem(META_KEY) || "{}");
      if (sellerInput && saved.seller) sellerInput.value = saved.seller;
      if (buyerInput && saved.buyer) buyerInput.value = saved.buyer;
      if (termsSelect && saved.terms) termsSelect.value = saved.terms;
    } catch {}
  }

  function saveMeta() {
    try {
      localStorage.setItem(
        META_KEY,
        JSON.stringify({
          seller: sellerInput?.value || "",
          buyer: buyerInput?.value || "",
          terms: termsSelect?.value || ""
        })
      );
    } catch {}
    renderProformaSheet();
  }

  [sellerInput, buyerInput].forEach((el) => el?.addEventListener("input", saveMeta));
  termsSelect?.addEventListener("change", saveMeta);
  document.getElementById("origin-port")?.addEventListener("change", renderProformaSheet);
  document.getElementById("mod-pricing")?.addEventListener("input", renderProformaSheet);
  document.getElementById("mod-pricing")?.addEventListener("click", (e) => {
    if (e.target.closest("[data-preset]")) {
      setTimeout(renderProformaSheet, 0);
    }
  });

  // Watch DOM text updates from prajnxport.js (e.g. product switches / initial load)
  const observer = new MutationObserver(renderProformaSheet);
  ["out-cif-total", "active-hs-badge", "active-hs-title"].forEach((id) => {
    const el = document.getElementById(id);
    if (el) observer.observe(el, { childList: true, characterData: true, subtree: true });
  });

  waBtn?.addEventListener("click", () => {
    const url = `https://wa.me/?text=${encodeURIComponent(buildBuyerMessage())}`;
    window.open(url, "_blank", "noopener,noreferrer");
  });

  copyBtn?.addEventListener("click", async () => {
    const msg = buildBuyerMessage();
    try {
      await navigator.clipboard.writeText(msg);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = msg;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
    }
    const orig = copyBtn.textContent;
    copyBtn.textContent = "Copied ✓";
    setTimeout(() => {
      copyBtn.textContent = orig;
    }, 2000);
  });

  printBtn?.addEventListener("click", () => {
    renderProformaSheet();
    window.print();
  });

  loadMeta();
  renderProformaSheet();
})();
