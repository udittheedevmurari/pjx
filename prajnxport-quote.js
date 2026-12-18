/**
 * PRAJNXPORT — Connected 4-Document Export Suite (Proforma, Packing List, Sample CSB-V, Commercial Invoice)
 * Syncs with Step 3 Costing, Carton Packer, Pinned Supplier/Buyer (Deal Room) & Destination Corridor.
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

  let activeDocType = "proforma"; // "proforma" | "packing" | "sample" | "commercial"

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
    const stamp = now.toISOString().slice(2, 10).replace(/-/g, "");
    const prefixMap = { proforma: "PQ", packing: "PL", sample: "SM", commercial: "CI", coo: "CO", lut: "LUT", sb: "SB" };
    return {
      issued: now.toISOString().slice(0, 10),
      validUntil: valid.toISOString().slice(0, 10),
      ref: `${prefixMap[activeDocType] || "PQ"}-${stamp}`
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

    const deal = window.PrajnXEco?.getDraftDeal?.() || {};
    const corridor = window.PrajnXEco?.getActiveCorridor?.() || { name: "International Destination", port: "Buyer Port", fta: "Standard", seaDays: 14 };

    // Optional carton dims from Carton Packer inputs if mounted
    const packL = Number(document.getElementById("pack-l")?.value) || 45;
    const packW = Number(document.getElementById("pack-w")?.value) || 35;
    const packH = Number(document.getElementById("pack-h")?.value) || 30;
    const packPcs = Math.max(1, Number(document.getElementById("pack-pcs")?.value) || 24);
    const cartons = Math.ceil(qtyNum / packPcs);
    const netKg = qtyNum * weightNum;
    const grossKg = netKg + cartons * 0.6;
    const totalCbm = cartons * ((packL * packW * packH) / 1e6);

    const defaultSeller = deal.supplier
      ? `${deal.supplier}${deal.supplierLoc ? ` (${deal.supplierLoc})` : ""}`
      : "Indian Exporter (PrajnXport)";
    const defaultBuyer = deal.buyer
      ? `${deal.buyer}${deal.buyerLoc ? `, ${deal.buyerLoc}` : ""}`
      : "International Buyer";

    return {
      hsCode,
      product,
      port: getPortLabel(),
      corridorName: corridor.name,
      corridorPort: corridor.port,
      corridorFta: corridor.fta,
      corridorSeaDays: corridor.seaDays,
      qtyNum,
      qty: qtyNum.toLocaleString("en-IN"),
      unitWeight: `${weightNum} kg`,
      netKg: `${Math.round(netKg).toLocaleString("en-IN")} kg`,
      grossKg: `${Math.round(grossKg).toLocaleString("en-IN")} kg`,
      cartons: cartons.toLocaleString("en-IN"),
      cartonDims: `${packL}×${packW}×${packH} cm (${packPcs}/ctn)`,
      totalCbm: `${totalCbm.toFixed(2)} CBM`,
      cargoLoad: txt("out-cargo-load"),
      fobUnit: txt("out-fob-unit"),
      fobUnitInr: txt("out-fob-unit-inr"),
      cifUnit: txt("out-cif-unit"),
      cifUnitInr: txt("out-cif-unit-inr"),
      fobTotal: txt("out-fob-total"),
      cifTotal: txt("out-cif-total"),
      freightIns: txt("out-freight-ins"),
      seller: sellerInput?.value.trim() || defaultSeller,
      buyer: buyerInput?.value.trim() || defaultBuyer,
      terms: termsSelect?.value || "30% Advance, 70% Against Bill of Lading",
      ...getValidDates()
    };
  }

  const DOC_TITLES = {
    proforma: "Proforma Export Quote",
    packing: "Export Packing List (Draft)",
    sample: "Sample / CSB-V Courier Invoice",
    commercial: "Commercial Export Invoice (Draft)",
    coo: "Certificate of Origin (Draft)",
    lut: "GST LUT Compliance Checklist",
    sb: "Shipping Bill & AD Code Sheet"
  };

  function renderProformaSheet() {
    const q = readQuoteSnapshot();
    const docSwitcher = `
      <div class="doc-tabs-bar" role="tablist" aria-label="Trade Document Types">
        ${[
          ["proforma", "1. Proforma"],
          ["packing", "2. Packing List"],
          ["sample", "3. Sample / CSB-V"],
          ["commercial", "4. Commercial Inv."],
          ["coo", "5. Origin (CoO)"],
          ["lut", "6. GST LUT"],
          ["sb", "7. Shipping Bill"]
        ]
          .map(
            ([id, label]) =>
              `<button type="button" class="doc-tab-btn${activeDocType === id ? " is-active" : ""}" data-doc-tab="${id}">${label}</button>`
          )
          .join("")}
      </div>`;

    let tableHtml = "";
    let footerHtml = "";

    if (activeDocType === "packing") {
      tableHtml = `
        <table class="pf-table">
          <thead>
            <tr>
              <th>Description &amp; HS Code</th>
              <th class="num">Cartons</th>
              <th class="num">Dimensions / Ctn</th>
              <th class="num">Net / Gross Wt</th>
              <th class="num">Total CBM</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>
                <strong>${esc(q.product)}</strong><br />
                <span style="font-size:0.8rem;color:#52657f;">${esc(q.hsCode)} · ${esc(q.qty)} units @ ${esc(q.unitWeight)}</span>
              </td>
              <td class="num">${esc(q.cartons)}</td>
              <td class="num">${esc(q.cartonDims)}</td>
              <td class="num">${esc(q.netKg)} Net<br /><span style="font-size:0.76rem;color:#52657f;">${esc(q.grossKg)} Gross</span></td>
              <td class="num"><strong>${esc(q.totalCbm)}</strong></td>
            </tr>
          </tbody>
        </table>`;
      footerHtml = `
        <span><strong>Marks &amp; Nos:</strong> PRAJNX / ${esc(q.ref)} / 1-${esc(q.cartons)}</span>
        <span><strong>Corridor:</strong> ${esc(q.port)} → ${esc(q.corridorPort)}</span>
        <span><strong>Origin:</strong> Country of Origin: INDIA</span>`;
    } else if (activeDocType === "sample") {
      tableHtml = `
        <table class="pf-table">
          <thead>
            <tr>
              <th>Sample Item &amp; HS Code</th>
              <th class="num">Sample Qty</th>
              <th class="num">Gross Wt</th>
              <th class="num">Customs Value (NCV)</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>
                <strong>${esc(q.product)} — Commercial Sample</strong><br />
                <span style="font-size:0.8rem;color:#52657f;">${esc(q.hsCode)} · Unsolicited trade evaluation sample</span>
              </td>
              <td class="num">${esc(Math.min(10, q.qtyNum))} pcs</td>
              <td class="num">${esc(q.unitWeight)} / pc</td>
              <td class="num"><strong>$10.00 (Value for Customs Purpose Only)</strong></td>
            </tr>
          </tbody>
        </table>`;
      footerHtml = `
        <span><strong>Mode:</strong> CSB-V Courier / DNK Sample Dispatch</span>
        <span><strong>Declaration:</strong> Free trade sample — No Commercial Value (NCV).</span>
        <span><strong>Corridor:</strong> India → ${esc(q.corridorName)}</span>`;
    } else if (activeDocType === "coo") {
      const corridor = window.PrajnXEco?.getActiveCorridor?.() || {};
      const rooText = corridor.roo || "Verify preferential Rules of Origin criterion via DGFT Common Digital Platform.";
      tableHtml = `
        <table class="pf-table">
          <thead>
            <tr>
              <th>CoO Field</th>
              <th>Value (Copy to DGFT CoO Portal)</th>
            </tr>
          </thead>
          <tbody>
            <tr><td><strong>Country of Origin</strong></td><td>Republic of India (IN)</td></tr>
            <tr><td><strong>Destination Country</strong></td><td>${esc(q.corridorName)} (${esc(q.corridorPort)})</td></tr>
            <tr><td><strong>Trade Agreement / Scheme</strong></td><td><strong>${esc(q.corridorFta)}</strong></td></tr>
            <tr><td><strong>Origin Criterion / Rule</strong></td><td>${esc(rooText)}</td></tr>
            <tr><td><strong>HS Code &amp; Description</strong></td><td>${esc(q.hsCode)} — ${esc(q.product)}</td></tr>
            <tr><td><strong>Quantity &amp; Gross Weight</strong></td><td>${esc(q.qty)} units · ${esc(q.cartons)} cartons · ${esc(q.grossKg)}</td></tr>
            <tr><td><strong>FOB Value (Reference)</strong></td><td><strong>${esc(q.fobTotal)}</strong></td></tr>
            <tr><td><strong>Issuing Portal</strong></td><td>DGFT Common Digital Platform — <code>coo.dgft.gov.in</code></td></tr>
          </tbody>
        </table>`;
      footerHtml = `
        <span><strong>Exporter Declaration:</strong> Goods described above are wholly obtained or substantially transformed in India.</span>
        <span><strong>Tip:</strong> Apply online BEFORE vessel departure to save buyer customs duty at ${esc(q.corridorPort)}.</span>`;
    } else if (activeDocType === "lut") {
      tableHtml = `
        <table class="pf-table">
          <thead>
            <tr>
              <th>GST LUT Step</th>
              <th>Requirement &amp; Ready-to-Use Clause</th>
            </tr>
          </thead>
          <tbody>
            <tr><td><strong>1. Form &amp; Filing Portal</strong></td><td>File <strong>Form GST RFD-11</strong> on <code>gst.gov.in</code> before dispatching zero-rated export shipments.</td></tr>
            <tr><td><strong>2. Financial Year Validity</strong></td><td>Valid for one financial year (April 1 – March 31). Renew annually every March to prevent IGST blockage.</td></tr>
            <tr><td><strong>3. Mandatory Invoice Stamp</strong></td><td>Print exactly: <em>"SUPPLY MEANT FOR EXPORT UNDER BOND OR LETTER OF UNDERTAKING WITHOUT PAYMENT OF IGST"</em></td></tr>
            <tr><td><strong>4. Export Realization Window</strong></td><td>Services: within 1 year (e-FIRA/FIRC). Goods: collect foreign exchange within 9 months (RBI FEMA guideline).</td></tr>
            <tr><td><strong>5. Refund of Input Tax Credit</strong></td><td>File GST RFD-01 for unutilized ITC once EGM (Export General Manifest) &amp; BRC/e-BRC link in ICEGATE.</td></tr>
            <tr><td><strong>6. Active Deal Reference</strong></td><td>${esc(q.hsCode)} · ${esc(q.product)} → ${esc(q.corridorName)} (FOB: ${esc(q.fobTotal)})</td></tr>
          </tbody>
        </table>`;
      footerHtml = `
        <span><strong>Status:</strong> Zero-rated export (0% IGST charged on invoice when LUT ARN is active).</span>
        <span><strong>Required Records:</strong> LUT ARN number, Shipping Bill, Bill of Lading / AWB, Bank e-BRC / e-FIRA.</span>`;
    } else if (activeDocType === "sb") {
      tableHtml = `
        <table class="pf-table">
          <thead>
            <tr>
              <th>ICEGATE / CHA Field</th>
              <th>Data Sheet Value</th>
            </tr>
          </thead>
          <tbody>
            <tr><td><strong>Port of Loading (Indian)</strong></td><td><strong>${esc(q.port)}</strong> (Ensure Bank AD Code is registered at this exact port)</td></tr>
            <tr><td><strong>Port of Discharge</strong></td><td>${esc(q.corridorPort)} (${esc(q.corridorName)})</td></tr>
            <tr><td><strong>Exporter IEC / GSTIN / AD Code</strong></td><td><em>Fill your 10-digit IEC, 15-digit GSTIN &amp; 14-digit Bank AD Code before filing</em></td></tr>
            <tr><td><strong>ITC-HS Code &amp; Description</strong></td><td>${esc(q.hsCode)} — ${esc(q.product)}</td></tr>
            <tr><td><strong>Incoterm &amp; Payment</strong></td><td>FOB / CIF · ${esc(q.terms)}</td></tr>
            <tr><td><strong>Quantity / Cartons / Weight</strong></td><td>${esc(q.qty)} units · ${esc(q.cartons)} cartons · ${esc(q.grossKg)} · ${esc(q.totalCbm)}</td></tr>
            <tr><td><strong>FOB / Freight+Ins / CIF</strong></td><td>FOB: <strong>${esc(q.fobTotal)}</strong> · Freight+Ins: ${esc(q.freightIns)} · CIF: <strong>${esc(q.cifTotal)}</strong></td></tr>
            <tr><td><strong>Incentive Claims (Check Box)</strong></td><td>Tick <strong>RoDTEP / RoSCTL / Duty Drawback</strong> in Shipping Bill BEFORE Let Export Order (LEO).</td></tr>
          </tbody>
        </table>`;
      footerHtml = `
        <span><strong>Critical Check:</strong> Verify HS 8-digit code &amp; RoDTEP box before LEO—post-LEO amendments are slow &amp; costly.</span>
        <span><strong>Portal:</strong> <code>icegate.gov.in</code></span>`;
    } else {
      const isComm = activeDocType === "commercial";
      tableHtml = `
        <table class="pf-table">
          <thead>
            <tr>
              <th>Product &amp; HS Code</th>
              <th class="num">Quantity</th>
              <th class="num">FOB Unit</th>
              <th class="num">CIF Unit (${esc(q.corridorPort.split("/")[0].trim())})</th>
              <th class="num">Total ${isComm ? "Invoice" : "CIF"} Value</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>
                <strong>${esc(q.product)}</strong><br />
                <span style="font-size:0.8rem;color:#52657f;">${esc(q.hsCode)} · ${esc(q.cargoLoad)} · ${esc(q.totalCbm)}</span>
              </td>
              <td class="num">${esc(q.qty)} pcs</td>
              <td class="num">${esc(q.fobUnit)}<br /><span style="font-size:0.76rem;color:#52657f;">${esc(q.fobUnitInr)}</span></td>
              <td class="num">${esc(q.cifUnit)}<br /><span style="font-size:0.76rem;color:#52657f;">${esc(q.cifUnitInr)}</span></td>
              <td class="num"><strong>${esc(q.cifTotal)}</strong></td>
            </tr>
          </tbody>
        </table>`;
      footerHtml = isComm
        ? `
          <span><strong>FOB Total:</strong> ${esc(q.fobTotal)}</span>
          <span><strong>Freight + Ins:</strong> ${esc(q.freightIns)}</span>
          <span><strong>Declaration:</strong> We declare goods are of Indian Origin under ${esc(q.corridorFta)}. Supply meant for export under LUT without payment of IGST.</span>`
        : `
          <span><strong>FOB Total:</strong> ${esc(q.fobTotal)}</span>
          <span><strong>Freight + Ins:</strong> ${esc(q.freightIns)}</span>
          <span><strong>Transit &amp; Pact:</strong> ${esc(q.port)} → ${esc(q.corridorPort)} (~${q.corridorSeaDays}d sea · ${esc(q.corridorFta)}).</span>`;
    }

    sheetEl.innerHTML = `
      ${docSwitcher}
      <div class="pf-header">
        <div>
          <span class="pf-brand">PRAJNXPORT · ${esc(q.corridorName.toUpperCase())} CORRIDOR</span>
          <h3 class="pf-title">${esc(DOC_TITLES[activeDocType] || DOC_TITLES.proforma)}</h3>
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
          <div style="font-size:0.82rem;color:#3f5068;margin-top:0.2rem;">Port of Loading: ${esc(q.port)}</div>
        </div>
        <div class="pf-party-box">
          <span class="pf-label">Consignee / Buyer</span>
          <div class="pf-party-val">${esc(q.buyer)}</div>
          <div style="font-size:0.82rem;color:#3f5068;margin-top:0.2rem;">Destination: ${esc(q.corridorPort)} (${esc(q.corridorName)}) · Terms: ${esc(q.terms)}</div>
        </div>
      </div>

      <div class="pf-table-wrap">${tableHtml}</div>
      <div class="pf-footer-note">${footerHtml}</div>`;

    sheetEl.querySelectorAll("[data-doc-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        activeDocType = btn.getAttribute("data-doc-tab") || "proforma";
        renderProformaSheet();
      });
    });
  }

  function buildBuyerMessage() {
    const q = readQuoteSnapshot();
    return [
      `*${(DOC_TITLES[activeDocType] || "PROFORMA EXPORT QUOTATION").toUpperCase()} (${q.ref})*`,
      `From: ${q.seller}`,
      `To: ${q.buyer}`,
      `Corridor: ${q.port} → ${q.corridorPort} (${q.corridorName})`,
      ``,
      `*Product:* ${q.product} (${q.hsCode})`,
      `*Quantity & Load:* ${q.qty} units · ${q.cartons} cartons (${q.totalCbm}, ${q.grossKg})`,
      ``,
      `*FOB Price (Indian Port):* ${q.fobUnit} / unit (Total FOB: ${q.fobTotal})`,
      `*CIF Price (${q.corridorPort}):* ${q.cifUnit} / unit (Total CIF: ${q.cifTotal})`,
      ``,
      `*Payment Terms:* ${q.terms}`,
      `*Origin / FTA:* Indian Origin (${q.corridorFta})`,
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
  document.addEventListener("prajnx:corridor-change", renderProformaSheet);
  document.addEventListener("prajnx:deal-change", renderProformaSheet);
  document.getElementById("mod-pricing")?.addEventListener("click", (e) => {
    if (e.target.closest("[data-preset]")) {
      setTimeout(renderProformaSheet, 0);
    }
  });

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
