/**
 * PRAJNX — Programmatic SEO (pSEO) & Editorial Article Catalog
 * Imported by worker.js to edge-render /blog/:slug with Article + FAQ JSON-LD
 * and expose /api/blog for the /blog hub index.
 */

export const BLOG_POSTS = [
  {
    slug: "how-to-export-rice-basmati-from-india",
    category: "Trade & Exports",
    cluster: "HS Product Guide",
    tag: "HS 1006",
    title: "How to Export Basmati & Non-Basmati Rice from India (2026 Guide)",
    description: "Step-by-step guide to exporting HS 1006 rice from India: APEDA registration, top importing countries, FOB/CIF pricing, sourcing clusters, and buyer verification.",
    readTime: "11 min read",
    published: "2026-12-20",
    ctaLabel: "Open HS 1006 in PrajnXport",
    ctaHref: "/prajnxport?q=1006",
    highlights: [
      { label: "HS Code", value: "1006 (Rice)" },
      { label: "Key Hubs", value: "Karnal, Amritsar, Kakinada" },
      { label: "Top Ports", value: "Mundra, Nhava Sheva, Kandla" },
      { label: "Key Body", value: "APEDA" }
    ],
    callout: {
      tone: "green",
      label: "DECISION RULE FOR FIRST-TIME SHIPPERS",
      text: "Quote FOB Mundra or Nhava Sheva for your first 2–3 orders while locking payment with 30% advance + 70% irrevocable L/C or ECGC-backed TT before releasing the original Bill of Lading."
    },
    charts: [
      {
        type: "stack",
        title: "Illustrative 20ft FCL Basmati Rice CIF Cost Anatomy (~24 MT)",
        subtitle: "Indicative cost share per $1,000 of delivered CIF value — verify live rates in PrajnXport Step 3.",
        items: [
          { label: "Ex-Works Mill", value: 72, display: "72%", color: "#0c1829" },
          { label: "Exporter Margin", value: 11, display: "11%", color: "#0a7b52" },
          { label: "Inland + CHA + Fumigation", value: 6, display: "6%", color: "#6366f1" },
          { label: "Ocean Freight", value: 10, display: "10%", color: "#0b5ed7" },
          { label: "Cargo Insurance", value: 1, display: "1%", color: "#d97706" }
        ]
      }
    ],
    comparisonTable: {
      headers: ["Corridor", "Primary Port", "Transit (Sea)", "Key Compliance", "Duty Edge"],
      rows: [
        ["UAE", "Jebel Ali", "4–6 days", "Dubai Municipality + CoO", "CEPA Preferential"],
        ["Saudi Arabia", "Jeddah", "8–12 days", "SFDA / SABER", "Standard MFN"],
        ["UK", "Felixstowe", "22–28 days", "DCTS + Phytosanitary", "Preferential Lines"],
        ["USA", "Newark / LA", "28–38 days", "US FDA Prior Notice", "Standard MFN"]
      ]
    },
    sections: [
      {
        heading: "1. Market Demand, Variety Selection & Top Corridors",
        paragraphs: [
          "India anchors global rice trade across two distinct segments: aromatic Basmati (grown primarily in the GI-tagged Indo-Gangetic belt of Punjab, Haryana, Himachal Pradesh, Uttarakhand, Delhi, and western Uttar Pradesh) and non-Basmati varieties led by Andhra Pradesh, Telangana, Chhattisgarh, and West Bengal. Understanding which segment matches your target buyer is the single most important decision before requesting mill quotes.",
          "Middle East buyers (Saudi Arabia, UAE, Iraq, Kuwait) prioritize long-grain 1121 Steam, Golden Sella, and White Sella Basmati in 5 kg, 10 kg, and 40 kg non-woven or BOPP bags. European Union, UK, and North American buyers increasingly favor private-label retail packs, aged Pusa/Traditional Basmati, and pesticide-compliant lots meeting strict MRL limits."
        ],
        bullets: [
          { label: "1121 Steam / Sella", text: "Extra-long grain (8.3+ mm average), highest volume in Gulf and US ethnic grocery channels." },
          { label: "1509 Basmati", text: "Slightly more price-competitive than 1121; strong fit for foodservice, HORECA, and institutional buyers." },
          { label: "Sona Masoori & IR-64", text: "High-demand non-Basmati staples for West Africa, Singapore, US South Asian retail, and bulk trading." }
        ],
        tip: "Always lock moisture (≤12.5%–13.5%), broken-grain percentage (≤1%–2% for premium Basmati), and average grain length in writing inside your Proforma Invoice before stuffing."
      },
      {
        heading: "2. Mandatory Registrations & Complete 7-Document Export Pack",
        paragraphs: [
          "First-time exporters often delay shipment by two weeks because one certificate is missing after the mill finishes packing. Set up your statutory registrations once, then reuse a standardized 7-document pack on every container leaving Mundra, Kandla, or Nhava Sheva."
        ],
        bullets: [
          { label: "DGFT IEC & AD Code", text: "Importer-Exporter Code linked with your bank's Authorized Dealer (AD) Code registered at each customs port (ICEGATE)." },
          { label: "APEDA RCMC", text: "Mandatory Registration-Cum-Membership Certificate for scheduled agricultural products including rice." },
          { label: "GST Registration + Annual LUT", text: "Enables 0% zero-rated export billing without locking working capital in IGST refunds." },
          { label: "Commercial Invoice & Packing List", text: "Itemized HS code (1006.30 for Basmati), net/gross weights, bag counts, lot numbers, and Incoterm (FOB/CIF)." },
          { label: "Phytosanitary & Fumigation Certificates", text: "Mandatory for almost every importing country; methyl bromide or aluminium phosphide treatment per buyer rules." },
          { label: "Certificate of Origin (CoO)", text: "Issued via DGFT Common Digital Platform — required to unlock preferential duty under UAE CEPA or Australia ECTA." },
          { label: "Bill of Lading (B/L)", text: "Title document issued by the shipping line once loaded on board. Never release the original B/L before payment terms are satisfied." }
        ]
      },
      {
        heading: "3. Worked Example: Pricing a 20ft FCL Container (24 Metric Tons)",
        paragraphs: [
          "Suppose you buy 24,000 kg (24 MT) of 1121 Steam Basmati ex-mill in Karnal at ₹82/kg (₹19,68,000 ex-works). Adding a 10% exporter margin (₹1,96,800), inland trucking to Mundra port (₹62,000), CHA customs clearance, fumigation, phytosanitary, and THC port handling (₹38,000) brings total FOB Indian Port value to ₹22,64,800 — approximately $26,645 at ₹85/USD (~$1.11/kg FOB).",
          "If the buyer asks for CIF Jebel Ali (UAE), add ocean freight (~$950 for a 20ft FCL), marine cargo insurance (~0.35% of 110% CIF ≈ $105), bringing total CIF value to roughly $27,700 (~$1.15/kg CIF). For long-haul Newark/LA shipments where freight can reach $2,400–$3,200, your unit CIF climbs noticeably — always test live freight rates inside PrajnXport Step 3 before emailing a binding quote."
        ],
        tip: "Add a 7-day quote validity clause to every Proforma Invoice so ocean freight surges or USD/INR volatility cannot wipe out your margin."
      },
      {
        heading: "4. Buyer Verification, Payment Security & Common Mistakes",
        paragraphs: [
          "The most expensive mistake new rice exporters make is shipping on loose 'Documents Against Acceptance (DA)' or unverified open-account terms to win a first order. Even one rejected or unpaid 20ft container can erase the profit of ten successful shipments."
        ],
        bullets: [
          { label: "Verify Company Standing", text: "Check active registration via GLEIF, Canada ISED, France INSEE, Norway Brreg, or local DED registries in PrajnXport Step 2." },
          { label: "Lock Payment Structure", text: "Use 100% Irrevocable L/C at Sight or 30%–50% advance TT + balance against scanned B/L copy backed by ECGC policy limits." },
          { label: "Mandate Third-Party Inspection", text: "Book SGS, Intertek, or Bureau Veritas for pre-shipment sampling and container-loading photo seals to prevent post-arrival quality claims." }
        ]
      }
    ],
    faqs: [
      {
        q: "Which HS code is used for exporting Basmati rice from India?",
        a: "HS 1006 covers rice generally; Basmati rice is classified under HS 1006.30 at the 6-digit level."
      },
      {
        q: "Is APEDA registration mandatory for rice exporters?",
        a: "Yes. Rice falls under scheduled products requiring APEDA Registration-Cum-Membership Certificate (RCMC)."
      },
      {
        q: "How many metric tons fit in a 20ft container of Basmati rice?",
        a: "Typically 22 to 25 metric tons depending on bag size (5 kg, 10 kg, 20 kg, or 40 kg) and whether shipments are palletized or floor-loaded."
      }
    ]
  },
  {
    slug: "how-to-export-turmeric-spices-from-india",
    category: "Trade & Exports",
    cluster: "HS Product Guide",
    tag: "HS 0910",
    title: "How to Export Turmeric & Indian Spices to US, EU & UAE",
    description: "Complete guide to exporting HS 0910 turmeric and spices from India: Spices Board registration, Erode & Sangli sourcing hubs, curcumin specs, and EU/US compliance.",
    readTime: "6 min read",
    published: "2026-12-20",
    ctaLabel: "Open HS 0910 in PrajnXport",
    ctaHref: "/prajnxport?q=0910",
    highlights: [
      { label: "HS Code", value: "0910 (Turmeric / Ginger)" },
      { label: "Key Hubs", value: "Erode, Sangli, Nizamabad" },
      { label: "Key Body", value: "Spices Board of India" },
      { label: "Critical Spec", value: "Curcumin % & MRL limits" }
    ],
    sections: [
      {
        heading: "1. Sourcing Clusters & Quality Grading",
        body: "India produces the majority of global turmeric supply. Erode (Tamil Nadu), Sangli (Maharashtra), and Nizamabad (Telangana) dominate bulk finger and powder trade, while Lakadong (Meghalaya) commands premium pricing for high-curcumin specialty grades exported to health and nutraceutical buyers."
      },
      {
        heading: "2. Navigating US FDA & EU RASFF Testing",
        body: "EU and US spice importers reject shipments that fail pesticide Maximum Residue Limits (MRL), ethylene oxide (EtO), aflatoxin, or heavy metal screening. Always attach an accredited lab Certificate of Analysis (CoA) covering moisture (<10%), curcumin content, microbial counts, and heavy metals before stuffing the container."
      },
      {
        heading: "3. Packaging & Shelf-Life Optimization",
        body: "Use multi-layer kraft paper bags with food-grade inner liners or vacuum-sealed bulk bags to preserve volatile oil aroma during 25–40 day ocean transits. For UAE and Australia, leverage CEPA and ECTA tariff advantages using a valid Certificate of Origin."
      }
    ],
    faqs: [
      {
        q: "Which council oversees turmeric exports from India?",
        a: "The Spices Board of India issues Certificate of Registration as Exporter of Spices (CRES) and supports quality testing."
      },
      {
        q: "What causes the most EU spice shipment rejections?",
        a: "Exceeding EU MRL pesticide limits, ethylene oxide residues, or mycotoxin thresholds flagged through RASFF."
      }
    ]
  },
  {
    slug: "export-to-uae-cepa-guide-india",
    category: "Trade & Exports",
    cluster: "Country Corridor",
    tag: "UAE · CEPA",
    title: "Exporting from India to UAE: CEPA Zero-Duty Guide & Jebel Ali Checklist",
    description: "Use the India–UAE CEPA trade agreement to cut import duties to 0%, plan Jebel Ali port logistics, verify Dubai buyers, and handle halal/labeling rules.",
    readTime: "5 min read",
    published: "2026-12-20",
    ctaLabel: "Explore UAE Corridor",
    ctaHref: "/prajnxport",
    highlights: [
      { label: "Agreement", value: "India–UAE CEPA" },
      { label: "Primary Port", value: "Jebel Ali (AEJEA)" },
      { label: "Transit Time", value: "4–6 days (West Coast)" },
      { label: "Key Benefit", value: "Up to 0% Duty Access" }
    ],
    callout: {
      tone: "green",
      label: "WHY UAE IS CORRIDOR #1",
      text: "With 4–6 day sailings from Mundra/Nhava Sheva and rapid CEPA customs clearance, exporters can complete a full cash conversion cycle 3–5× faster than US or EU shipments."
    },
    charts: [
      {
        type: "bars",
        title: "Typical Ocean Transit Time from West Coast India (Days)",
        subtitle: "Approximate port-to-port sailing days (Mundra / Nhava Sheva origin).",
        items: [
          { label: "UAE (Jebel Ali)", value: 5, display: "4–6 days", color: "#0a7b52" },
          { label: "Saudi Arabia (Jeddah)", value: 10, display: "8–12 days", color: "#0891b2" },
          { label: "Singapore (PSA)", value: 12, display: "10–14 days", color: "#6366f1" },
          { label: "EU (Rotterdam)", value: 26, display: "22–30 days", color: "#0b5ed7" },
          { label: "USA (Newark / NY)", value: 33, display: "28–38 days", color: "#0c1829" }
        ]
      }
    ],
    comparisonTable: {
      headers: ["Dimension", "UAE (CEPA)", "EU (Rotterdam)", "USA (Newark/LA)"],
      rows: [
        ["First-Shipment Ease", "High — fast turnaround", "Medium — strict MRL/CBAM", "Medium — FDA & bonds"],
        ["Standard Duty", "0% on CEPA lines", "MFN / GSP", "MFN"],
        ["Origin Proof", "DGFT e-CoO (CEPA)", "REX / CoO", "Commercial CoO"],
        ["Re-export Hub Value", "GCC + East Africa", "Single EU Market", "Direct Retail / B2B"]
      ]
    },
    sections: [
      {
        heading: "1. Why UAE Is India's Fastest First-Export Corridor",
        body: "Sailings from Mundra or Nhava Sheva reach Jebel Ali in under a week, making the UAE ideal for first-time Indian exporters shipping food, textiles, ceramics, brassware, gems, and auto components. Under India–UAE CEPA, thousands of tariff lines qualify for immediate 0% or reduced customs duty."
      },
      {
        heading: "2. Claiming CEPA Rules of Origin Benefits",
        body: "To unlock preferential duty for your Dubai buyer, your goods must meet CEPA Rules of Origin and ship with a valid electronic Certificate of Origin (CoO) issued via the DGFT Common Digital Platform. Confirm HS code matching between the Indian shipping bill and UAE customs declaration."
      },
      {
        heading: "3. Buyer Verification & Payment Protection",
        body: "Verify active trade license details via UAE DED registries before dispatching cargo. For new counterparties, insist on an irrevocable bank L/C, a 30–50% advance TT, or ECGC buyer-limit approval before releasing the original Bill of Lading."
      }
    ],
    faqs: [
      {
        q: "How fast is sea freight from Nhava Sheva to Jebel Ali?",
        a: "Direct container services typically transit in 4 to 6 days port-to-port."
      },
      {
        q: "Do exporters need a Certificate of Origin for India–UAE CEPA?",
        a: "Yes. Without a valid CEPA Certificate of Origin, the importer pays standard MFN duty instead of the preferential rate."
      }
    ]
  },
  {
    slug: "export-to-eu-cbam-compliance-guide-2026",
    category: "Trade & Exports",
    cluster: "Country Corridor",
    tag: "EU · CBAM 2026",
    title: "EU CBAM Definitive Phase (2026): Compliance Guide for Indian Exporters",
    description: "Practical guide to EU Carbon Border Adjustment Mechanism (CBAM) financial rules starting 2026 for Indian steel, aluminum, cement, and fertilizer exporters.",
    readTime: "7 min read",
    published: "2026-12-20",
    ctaLabel: "Check EU Corridor in PrajnXport",
    ctaHref: "/prajnxport",
    highlights: [
      { label: "Status", value: "Definitive Phase (2026)" },
      { label: "Main Sectors", value: "Steel, Aluminum, Cement" },
      { label: "Primary Hub", value: "Rotterdam (NLRTM)" },
      { label: "Risk", value: "30–80% Default Penalty" }
    ],
    callout: {
      label: "MARGIN IMPACT ALERT (2026)",
      text: "Exporters who hand EU buyers verified plant-level emission reports avoid punitive EU default values — preserving pricing competitiveness on long-term supply contracts."
    },
    charts: [
      {
        type: "bars",
        title: "Illustrative Carbon Liability Penalty: Actual vs. EU Default Values",
        subtitle: "Relative indexed CBAM cost burden (100 = verified actual emissions baseline).",
        items: [
          { label: "Renewable-Powered EAF (Verified)", value: 62, display: "62 index", color: "#0a7b52" },
          { label: "Conventional Plant (Verified Actual)", value: 100, display: "100 baseline", color: "#0b5ed7" },
          { label: "No Data — EU Default Estimate (Low)", value: 135, display: "135 (+35%)", color: "#d97706" },
          { label: "No Data — EU Default Estimate (High)", value: 175, display: "175 (+75%)", color: "#dc2626" }
        ]
      }
    ],
    comparisonTable: {
      headers: ["Approach", "Data Effort", "CBAM Certificate Cost", "EU Buyer Preference"],
      rows: [
        ["No Verified Emissions", "Minimal", "Highest (+30–80% penalty)", "Low (avoided in RFQs)"],
        ["Verified Actual (Grid Mix)", "Medium (monthly metering)", "Moderate (fair market)", "High"],
        ["Verified Actual + Solar/Wind PPA", "Medium–High", "Lowest (competitive edge)", "Preferred Supplier"]
      ]
    },
    sections: [
      {
        heading: "1. What Changed in January 2026",
        body: "Following the 2023–2025 reporting transition, the EU's CBAM entered its definitive financial phase in 2026. European importers must now purchase CBAM certificates corresponding to the embedded greenhouse gas emissions of imported iron, steel, aluminum, cement, electricity, and fertilizers."
      },
      {
        heading: "2. Avoiding Punitive Default Values",
        body: "When an Indian exporter cannot furnish verified, product-level actual emissions data, EU buyers must fall back on conservative EU default values — typically inflating calculated carbon liability by 30% to 80% and pricing Indian suppliers out of tenders. Automated factory-level energy metering and verified Scope 1/2 reporting now directly protect export margins."
      },
      {
        heading: "3. Preparing Audit-Ready Supplier Packets",
        body: "Maintain production-batch electricity and fuel logs, document renewable energy power purchase agreements (PPAs), and align internal tracking with India's Carbon Credit Trading Scheme (CCTS) so you can hand European buyers clean, verifiable CBAM declarations with every commercial invoice."
      }
    ],
    faqs: [
      {
        q: "Which Indian export sectors face the highest CBAM impact?",
        a: "Iron, steel, and aluminum represent the vast majority of India's direct CBAM financial exposure in the EU."
      },
      {
        q: "Why do EU importers ask for actual emission data?",
        a: "Verified actual emissions are usually much lower than EU default values, saving the importer money on CBAM certificates."
      }
    ]
  },
  {
    slug: "export-to-usa-fda-fob-cif-guide-india",
    category: "Trade & Exports",
    cluster: "Country Corridor",
    tag: "USA · FDA",
    title: "Exporting from India to USA: FDA Rules, FOB/CIF Pricing & Buyer Checks",
    description: "Essential checklist for Indian SMEs exporting to the United States: US FDA prior notice, customs bonds, Newark/LA transit, and FOB vs CIF quoting.",
    readTime: "6 min read",
    published: "2026-12-20",
    ctaLabel: "Open Quote Calculator",
    ctaHref: "/prajnxport",
    highlights: [
      { label: "Major Ports", value: "Newark, Los Angeles, Savannah" },
      { label: "Key Agency", value: "US CBP & FDA" },
      { label: "Manifest Tool", value: "ImportInfo / CBP B/L" },
      { label: "Best Incoterm", value: "FOB (for new shippers)" }
    ],
    sections: [
      {
        heading: "1. Food, Spice & Pharma FDA Requirements",
        body: "Any food, beverage, dietary supplement, or pharmaceutical shipment entering the US requires FDA Facility Registration (with a US Agent), accurate nutrition/drug labeling, and Prior Notice submission before arrival. Check the US FDA NDC Registry via PrajnXport Step 2 to verify active US labelers and distributors."
      },
      {
        heading: "2. Choosing FOB Indian Port vs. CIF Buyer Port",
        body: "First-time exporters often prefer FOB (Nhava Sheva / Mundra) so ocean freight volatility and US demurrage risks remain with the buyer's forwarder. Experienced shippers quote CIF Newark or Los Angeles to capture margin and control the carrier schedule."
      },
      {
        heading: "3. Checking Buyer History Before Quoting Credit",
        body: "Always verify active corporate registration (GLEIF LEI / Secretary of State) and inspect US Bill of Lading history to confirm the importer actively receives ocean containers in your HS code before offering open-account or Net-30 terms."
      }
    ],
    faqs: [
      {
        q: "Is US FDA registration required for food exports from India?",
        a: "Yes. Foreign food facilities manufacturing, processing, packing, or holding food for US consumption must register with the FDA and file Prior Notice."
      }
    ]
  },
  {
    slug: "how-to-export-ceramic-tiles-morbi-india",
    category: "Trade & Exports",
    cluster: "HS Product Guide",
    tag: "HS 6907",
    title: "How to Export Ceramic & Vitrified Tiles from Morbi, India (HS 6907)",
    description: "Guide to exporting HS 6907 glazed vitrified and porcelain tiles from Morbi via Mundra & Kandla ports: container weights, breakage control, and top markets.",
    readTime: "5 min read",
    published: "2026-12-20",
    ctaLabel: "Open HS 6907 in PrajnXport",
    ctaHref: "/prajnxport?q=6907",
    highlights: [
      { label: "HS Code", value: "6907 (Ceramic Tiles)" },
      { label: "Primary Hub", value: "Morbi, Gujarat" },
      { label: "Nearest Ports", value: "Mundra & Kandla" },
      { label: "Council", value: "CAPEXIL" }
    ],
    sections: [
      {
        heading: "1. The Morbi Export Advantage",
        body: "Morbi produces the overwhelming share of India's ceramic and porcelain tile exports, with direct highway connectivity to Mundra and Kandla ports. Low inland freight distances make Morbi globally competitive across the US, Saudi Arabia, UAE, UK, Europe, and Latin America."
      },
      {
        heading: "2. Container Payload & Breakage Prevention",
        body: "Tiles are heavy cargo: a 20ft FCL container typically maxes out on weight (26–27 metric tons gross) before filling cubic volume. Use heat-treated ISPM-15 wooden pallets, steel/PET strapping, corner protectors, and documented container-loading photos to eliminate insurance disputes."
      },
      {
        heading: "3. Navigating Destination Standards",
        body: "Check anti-dumping duties and technical conformity rules (such as Saudi SABER/SASO, EU CE marking, and water-absorption grading) before confirming shipment terms."
      }
    ],
    faqs: [
      {
        q: "Which ports handle most ceramic tile exports from Morbi?",
        a: "Mundra and Kandla ports in Gujarat handle the vast majority of Morbi container traffic."
      }
    ]
  },
  {
    slug: "how-to-export-medicines-pharma-from-india",
    category: "Trade & Exports",
    cluster: "HS Product Guide",
    tag: "HS 3004",
    title: "How to Export Medicines & Pharmaceuticals from India (HS 3004 Guide)",
    description: "Essential roadmap for exporting HS 3004 finished formulations from India: PHARMEXCIL, WHO-GMP, US FDA / NAFDAC compliance, and cold-chain quoting.",
    readTime: "6 min read",
    published: "2026-12-20",
    ctaLabel: "Open HS 3004 in PrajnXport",
    ctaHref: "/prajnxport?q=3004",
    highlights: [
      { label: "HS Code", value: "3004 (Medicaments)" },
      { label: "Key Hubs", value: "Hyderabad, Ahmedabad, Baddi" },
      { label: "Council", value: "PHARMEXCIL" },
      { label: "Compliance", value: "WHO-GMP / CoPP" }
    ],
    sections: [
      {
        heading: "1. Core Pharma Manufacturing Clusters",
        body: "India's global pharmacy exports originate primarily from Hyderabad (Telangana), Ahmedabad/Vadodara (Gujarat), Baddi (Himachal Pradesh), and Mumbai/Pune (Maharashtra). Always align product dossiers with destination regulatory agencies early in buyer negotiations."
      },
      {
        heading: "2. Dossiers, Registrations & Cold-Chain",
        body: "Mandatory export documents include PHARMEXCIL RCMC, WHO-GMP certification, Certificate of Pharmaceutical Product (CoPP), Free Sale Certificate, Batch Release Certificate of Analysis, and stability data. For biologics and temperature-sensitive formulations, factor validated reefer containers or air-cargo thermal blankets into your CIF quote."
      }
    ],
    faqs: [
      {
        q: "Which Export Promotion Council supports Indian pharma exporters?",
        a: "PHARMEXCIL (Pharmaceuticals Export Promotion Council of India) handles RCMC and international trade facilitation."
      }
    ]
  },
  {
    slug: "export-to-australia-ecta-duty-guide",
    category: "Trade & Exports",
    cluster: "Country Corridor",
    tag: "Australia · ECTA",
    title: "India–Australia ECTA Export Guide: Duty-Free Access & Sydney Port Checklist",
    description: "How Indian exporters leverage India–Australia ECTA for zero-duty exports across apparel, engineering goods, spices, and leather into Sydney & Melbourne.",
    readTime: "5 min read",
    published: "2026-12-20",
    ctaLabel: "Explore Australia Corridor",
    ctaHref: "/prajnxport",
    highlights: [
      { label: "Agreement", value: "India–Australia ECTA" },
      { label: "Key Ports", value: "Sydney, Melbourne, Brisbane" },
      { label: "Biosecurity", value: "DAFF / ISPM-15 Strict" },
      { label: "Duty Access", value: "Preferential / 0% Lines" }
    ],
    sections: [
      {
        heading: "1. High-Opportunity Product Lines Under ECTA",
        body: "Textiles, apparel, leather goods, footwear, furniture, jewelry, and selected engineering components benefit significantly from ECTA tariff elimination. Combine preferential pricing with reliable lead times to compete directly with East Asian suppliers."
      },
      {
        heading: "2. Passing Strict Australian Biosecurity",
        body: "Australia's Department of Agriculture, Fisheries and Forestry (DAFF) strictly enforces wood-packaging fumigation (ISPM-15), BMSB seasonal treatment rules, and cleanliness inspections. Ensure zero soil/seed contamination in containers to avoid costly re-export orders."
      }
    ],
    faqs: [
      {
        q: "What is the biggest surprise cost when exporting to Australia?",
        a: "Strict DAFF biosecurity holds caused by untreated wooden pallets or seasonal Brown Marmorated Stink Bug (BMSB) noncompliance."
      }
    ]
  },
  {
    slug: "how-indian-engineers-land-direct-us-eu-remote-jobs",
    category: "Global Talent",
    cluster: "Career Playbook",
    tag: "Engineering & AI",
    title: "How Indian Software & AI Engineers Land Direct US & Europe Remote Jobs",
    description: "Practical guide to bypassing staffing agencies and landing direct US/EU remote engineering contracts: pay bands, timezone overlap, and outreach strategy.",
    readTime: "10 min read",
    published: "2026-12-20",
    ctaLabel: "Browse Live Engineering Roles",
    ctaHref: "/prajnxtalent",
    highlights: [
      { label: "Typical Band", value: "$3,800 – $6,500 / mo" },
      { label: "US Cost Delta", value: "~60–70% Savings" },
      { label: "Overlap", value: "4–6h EST / CET" },
      { label: "Models", value: "Direct B2B or EOR" }
    ],
    callout: {
      tone: "green",
      label: "THE AGENCY MARGIN GAP",
      text: "Switching from a staffing intermediary to a direct B2B contractor or transparent EOR lets the engineer earn 30–50% more while the US/EU employer still saves 55–65% vs. domestic hiring."
    },
    charts: [
      {
        type: "bars",
        title: "Annual Senior Engineer Cost Comparison (USD)",
        subtitle: "Loaded annual employer benchmark across hiring models (excl. equity).",
        items: [
          { label: "India Direct Contractor (Senior)", value: 50400, display: "$50,400 / yr", color: "#0a7b52" },
          { label: "India Full-Time via EOR", value: 55200, display: "$55,200 / yr", color: "#0891b2" },
          { label: "Staffing Agency (35–45% markup)", value: 84000, display: "~$84,000 / yr", color: "#d97706" },
          { label: "Europe Domestic Hire", value: 98000, display: "$98,000 / yr", color: "#6366f1" },
          { label: "US Domestic Hire", value: 165000, display: "$165,000 / yr", color: "#0c1829" }
        ]
      }
    ],
    comparisonTable: {
      headers: ["Engagement Model", "Talent Net Share", "Setup Speed", "Compliance Owner", "Best For"],
      rows: [
        ["Direct B2B Contractor", "~98–99% (after FX)", "2–5 days", "Talent (W-8BEN / LUT)", "Senior engineers & startups"],
        ["Full-Time EOR", "Salary + Indian benefits", "1–2 weeks", "EOR Platform (PF/TDS)", "Long-term core hires"],
        ["Traditional Agency", "~45–65%", "2–6 weeks", "Agency", "Short-term staff aug only"]
      ]
    },
    sections: [
      {
        heading: "1. Why Direct Remote Hiring Replaced Traditional Outsourcing",
        paragraphs: [
          "For two decades, Indian software engineers mostly reached US and European companies through multi-layered IT services firms or staffing agencies. Those intermediaries routinely billed clients $6,500–$9,000/month while paying the engineer $2,200–$3,500/month — capturing 35% to 55% of the value while keeping engineers isolated from product decisions.",
          "Modern cloud infrastructure, transparent Employer of Record (EOR) platforms, and instant cross-border FX rails broke that bottleneck. Today, Series A–C startups in San Francisco, New York, Berlin, and London routinely hire senior Indian engineers directly — paying globally competitive USD/EUR rates while keeping annual engineering spend dramatically below domestic hiring costs."
        ]
      },
      {
        heading: "2. Step-by-Step Positioning That Actually Converts",
        paragraphs: [
          "US and EU hiring managers filter out generic resumes within seconds. The fastest way to stand out in a global applicant pool is to prove two things immediately: autonomous async execution and verifiable shipped systems."
        ],
        bullets: [
          { label: "Lead With Proof of Work", text: "Put your live product links, public GitHub PRs, system architecture notes, or open-source commits in the first three lines of your application." },
          { label: "State Exact Timezone Overlap", text: "Write '4–5h overlap with EST / 6h overlap with CET' rather than vague 'flexible hours' — predictability removes remote-hiring hesitation." },
          { label: "Quantify Impact in Business Terms", text: "Replace 'worked on microservices' with 'cut API p99 latency from 480ms to 110ms and reduced AWS compute bill by $4,200/month'." },
          { label: "Target Funded Mid-Market Teams", text: "Teams with 10–150 engineers move fastest, skip bureaucratic vendor lists, and reply directly to sharp cold outreach." }
        ]
      },
      {
        heading: "3. Worked Take-Home Example: $4,500/mo Direct Contract",
        paragraphs: [
          "At a $4,500/month gross direct contract (₹3,84,750/month at ₹85.50/USD), modern low-spread cross-border payment rails (~1% FX/transfer cost) deduct roughly $45/month — leaving ~$4,455/month (~₹3,80,900/month) pre-tax. Because software engineering services exported outside India are zero-rated for GST once backed by a valid Letter of Undertaking (LUT), you do not add 18% GST on top of your US/EU invoice.",
          "Over 12 months, that equals $53,460 net receipts (~₹45.7 lakh gross before income tax). Compare that directly inside the PrajnX Talent calculator against Section 44ADA assumptions and your local CTC benchmarks before accepting any offer."
        ],
        tip: "Always quote a monthly retainer or annual rate anchored to US/EU value rather than your previous Indian CTC."
      },
      {
        heading: "4. Handling Interviews, Contracts & Red Flags",
        paragraphs: [
          "Before starting your first sprint, lock key commercial terms inside a concise Master Services Agreement (MSA): currency (USD or EUR), billing cycle (Net-15 or Net-30), notice period (typically 14–30 days mutual), IP assignment triggered upon payment, and explicit ownership of your pre-existing open-source tools."
        ],
        bullets: [
          { label: "Green Flag", text: "Clear scope, direct access to founding engineers or CTO, transparent pay band, and paid trial sprint." },
          { label: "Red Flag", text: "Unpaid multi-week take-home builds, vague Net-60+ payment windows, or non-compete clauses blocking all global remote work." }
        ]
      }
    ],
    faqs: [
      {
        q: "Do US startups hire Indian engineers directly without an Indian entity?",
        a: "Yes — either as direct B2B independent contractors using a W-8BEN form or via an Employer of Record (EOR)."
      },
      {
        q: "Should I quote an hourly rate or monthly retainer?",
        a: "Full-time dedicated engagements usually work best on a predictable monthly retainer; advisory, audits, or short sprints fit hourly or milestone billing."
      }
    ]
  },
  {
    slug: "ai-data-annotation-rlhf-jobs-india-guide",
    category: "Global Talent",
    cluster: "Career Playbook",
    tag: "AI & RLHF",
    title: "AI Data Annotation & RLHF Remote Jobs from India: Rates & Skills Guide",
    description: "How Indian domain specialists (code, finance, legal, medical, Indic languages) earn USD/EUR remotely in AI training, RLHF evaluation, and QA.",
    readTime: "5 min read",
    published: "2026-12-20",
    ctaLabel: "Find Live AI & Data Roles",
    ctaHref: "/prajnxtalent",
    highlights: [
      { label: "General QA", value: "$1,000 – $1,600 / mo" },
      { label: "Domain RLHF", value: "$1,800 – $3,000+ / mo" },
      { label: "High Demand", value: "Code, Finance, Indic LLM" },
      { label: "Schedule", value: "Mostly Async" }
    ],
    charts: [
      {
        type: "bars",
        title: "Monthly Direct Remote Pay Bands by AI Data Specialization (USD)",
        subtitle: "Indicative full-time-equivalent contractor rates from US & EU AI labs.",
        items: [
          { label: "Image / Bounding Box QA", value: 1250, display: "$1,000–$1,500", color: "#64748b" },
          { label: "Multilingual Indic-EN Evaluation", value: 1700, display: "$1,400–$2,000", color: "#0891b2" },
          { label: "Domain RLHF (Finance / Legal / Med)", value: 2400, display: "$1,800–$3,000", color: "#0b5ed7" },
          { label: "Code & Reasoning Evals (Python/SQL)", value: 3100, display: "$2,400–$3,800", color: "#0a7b52" }
        ]
      }
    ],
    comparisonTable: {
      headers: ["Track", "Barrier to Entry", "Pay Ceiling", "Schedule"],
      rows: [
        ["General Labeling / CV QA", "Low–Moderate", "$1,600 / mo", "Async"],
        ["Indic Language RLHF", "Fluent Bilingual + Writing", "$2,200 / mo", "Async"],
        ["Finance / Legal / Medical Evals", "CA / CFA / Degree", "$3,200+ / mo", "Async + 1–2h sync"],
        ["Code / Math Reasoning", "Strong Python / SQL / STEM", "$4,000+ / mo", "Async + rubric QA"]
      ]
    },
    sections: [
      {
        heading: "1. Shift From Simple Labeling to Domain Reasoning",
        body: "Frontier AI labs in the US and Europe now pay premiums for specialists who can grade multi-step Python/SQL reasoning traces, audit financial spreadsheets, validate legal citations, and benchmark multilingual Indic-to-English outputs."
      },
      {
        heading: "2. Building a High-Acceptance Profile",
        body: "Highlight exact domain credentials (CS degree, CA/CFA, medical/bio background, or senior QA experience), rubric adherence, and crisp English writing. Use PrajnX Talent's live synced board filtered to 'AI & Data Annotation' to spot active remote openings immediately."
      }
    ],
    faqs: [
      {
        q: "What skills pay the highest in AI data annotation?",
        a: "Coding (Python, TypeScript, SQL), quantitative finance, legal/medical domain accuracy, and multilingual RLHF evaluation consistently command the top rates."
      }
    ]
  },
  {
    slug: "indian-ca-cpa-acca-remote-finance-jobs-us-eu",
    category: "Global Talent",
    cluster: "Career Playbook",
    tag: "Finance & Tax",
    title: "Remote US & EU Finance Jobs for Indian CAs, CPAs & ACCAs (2026 Guide)",
    description: "How Indian finance professionals connect directly with US and European employers for FP&A, US GAAP/IFRS close, audit prep, and bookkeeping roles.",
    readTime: "5 min read",
    published: "2026-12-20",
    ctaLabel: "Explore Finance & Tax Roles",
    ctaHref: "/prajnxtalent",
    highlights: [
      { label: "FP&A / GAAP", value: "$2,800 – $4,200 / mo" },
      { label: "Certifications", value: "CA, CPA, ACCA, CFA" },
      { label: "Tools", value: "NetSuite, Xero, QuickBooks" },
      { label: "Overlap", value: "4–6h EST / GMT / CET" }
    ],
    charts: [
      {
        type: "bars",
        title: "Annual Senior Finance & Accounting Cost Comparison (USD)",
        subtitle: "US GAAP / IFRS close, FP&A & reporting benchmark.",
        items: [
          { label: "India Direct (CA / CPA / ACCA)", value: 37200, display: "$37,200 / yr", color: "#0a7b52" },
          { label: "India Full-Time via EOR", value: 42000, display: "$42,000 / yr", color: "#0891b2" },
          { label: "UK / EU Domestic Hire", value: 78000, display: "$78,000 / yr", color: "#6366f1" },
          { label: "US Domestic Hire", value: 118000, display: "$118,000 / yr", color: "#0c1829" }
        ]
      }
    ],
    comparisonTable: {
      headers: ["Role Focus", "Core Stack", "India Direct / mo", "US Annual Bench"],
      rows: [
        ["Bookkeeping & AP/AR", "QuickBooks / Xero", "$1,400 – $2,100", "$62,000"],
        ["US Tax & Audit Prep", "UltraTax / Workpapers", "$2,000 – $2,900", "$82,000"],
        ["Senior GAAP / FP&A", "NetSuite / Excel / SQL", "$2,800 – $4,200", "$118,000"]
      ]
    },
    sections: [
      {
        heading: "1. Why US & UK Firms Hire Indian Finance Talent Directly",
        body: "Growing SaaS companies and accounting practices face severe shortages of CPAs and ACCAs domestically. India's deep CA/ACCA talent pool delivers strong technical accuracy at 55–65% lower loaded cost while offering natural afternoon/evening overlap for month-end close."
      },
      {
        heading: "2. High-Demand Finance Tracks",
        body: "Top-paying remote roles focus on SaaS revenue recognition (ASC 606), NetSuite/QuickBooks administration, multi-entity consolidation under IFRS/US GAAP, board reporting decks, and tax/audit workpaper preparation."
      }
    ],
    faqs: [
      {
        q: "Which accounting tools appear most in US/UK remote finance roles?",
        a: "NetSuite, QuickBooks Online, Xero, Stripe Billing, Excel/Google Sheets financial modeling, and SQL/BI dashboards."
      }
    ]
  },
  {
    slug: "w8ben-gst-lut-efira-tax-guide-indian-remote-contractors",
    category: "Global Talent",
    cluster: "Compliance Guide",
    tag: "W-8BEN · GST LUT",
    title: "W-8BEN, GST LUT & e-FIRA Guide for Indian Remote Contractors (2026)",
    description: "Clean compliance checklist for Indians earning USD or EUR from US/EU employers: W-8BEN tax form, 0% export GST with LUT, e-FIRA proof, and Section 44ADA.",
    readTime: "10 min read",
    published: "2026-12-20",
    ctaLabel: "Open Compliance Checklist",
    ctaHref: "/prajnxtalent#compliance",
    highlights: [
      { label: "US Tax Form", value: "W-8BEN" },
      { label: "Export GST", value: "0% (with LUT)" },
      { label: "Bank Proof", value: "e-FIRA / FIRC" },
      { label: "Tax Regime", value: "Review Sec. 44ADA" }
    ],
    callout: {
      label: "CRITICAL FIRST-INVOICE CHECKLIST",
      text: "Before receiving your first international USD or EUR payout, verify (1) signed W-8BEN on file with your US client, (2) active GST LUT if crossing ₹20L turnover, and (3) automatic e-FIRA download for every inward wire."
    },
    charts: [
      {
        type: "bars",
        title: "Indicative FX & Payout Fee Cost on a $50,000 Annual Contract (USD)",
        subtitle: "Lower transfer spreads directly save $1,000–$1,800 per year in take-home income.",
        items: [
          { label: "Modern PA-CB / Local USD Account (~0.5%–0.8%)", value: 350, display: "~$250–$400 / yr", color: "#0a7b52" },
          { label: "Fintech Multi-Currency Rail (~1.0%–1.5%)", value: 625, display: "~$500–$750 / yr", color: "#0b5ed7" },
          { label: "Traditional Retail Bank Wire (~2.5%–3.5%)", value: 1500, display: "~$1,250–$1,750 / yr", color: "#d97706" },
          { label: "Legacy Card / Platform Spread (~4%–5%)", value: 2250, display: "~$2,000–$2,500 / yr", color: "#dc2626" }
        ]
      }
    ],
    comparisonTable: {
      headers: ["Requirement", "Trigger / Threshold", "Where to File", "Common Mistake"],
      rows: [
        ["IRS Form W-8BEN", "Every US client", "Sent directly to client", "Leaving treaty/foreign status blank"],
        ["GST Registration", "₹20L annual gross receipts", "gst.gov.in", "Waiting until audit after crossing threshold"],
        ["Annual GST LUT", "Every financial year (Apr–Mar)", "gst.gov.in", "Charging 18% GST unnecessarily to US buyers"],
        ["e-FIRA / FIRC", "Every USD/EUR inward wire", "Bank / PA-CB dashboard", "Not archiving remittance certificates per invoice"],
        ["Advance Tax", "Estimated tax > ₹10,000/yr", "Income Tax e-Filing Portal", "Missing quarterly installments (Jun/Sep/Dec/Mar)"]
      ]
    },
    sections: [
      {
        heading: "1. Avoiding 30% US Backup Withholding With W-8BEN",
        paragraphs: [
          "When a US company pays an overseas individual contractor for services performed outside the United States, IRS rules require them to document your non-US status via Form W-8BEN (or W-8BEN-E if billing through an Indian Private Limited or LLP). Without it, US payers are often legally forced to withhold 30% at source.",
          "Sign and date the W-8BEN carefully using your Indian residential address and PAN as your Foreign Tax Identifying Number (FTIN). A signed W-8BEN generally remains valid for three calendar years unless your residency or entity structure changes."
        ]
      },
      {
        heading: "2. GST Registration & Zero-Rated Export of Services (LUT)",
        paragraphs: [
          "Under Indian GST law, services exported to a foreign client qualify as 'zero-rated supplies' (0% GST charged on your invoice) only when all conditions are met: the supplier is in India, the recipient and place of supply are outside India, payment is received in convertible foreign exchange (or permitted RBI mode), and the two entities are distinct persons.",
          "Once your aggregate annual turnover exceeds ₹20 lakh (₹10 lakh in specified special-category states), register for GST and file a free annual Letter of Undertaking (LUT) on the GST portal before raising zero-rated export invoices."
        ],
        tip: "Mention 'Supply meant for export under LUT without payment of IGST' and your LUT ARN number directly on every export invoice PDF."
      },
      {
        heading: "3. Retaining e-FIRA / FIRC & Optimizing Payout Rails",
        paragraphs: [
          "Every international transfer into India generates an electronic Foreign Inward Remittance Advice (e-FIRA) or FIRC showing the exact purpose code (e.g., P0802 for software/IT consultancy), sender name, foreign currency amount, and INR conversion rate. Archive one e-FIRA per invoice — your Chartered Accountant will need it during GST filings or any refund claims."
        ]
      },
      {
        heading: "4. Income Tax Planning & Section 44ADA Overview",
        paragraphs: [
          "Many independent Indian technical professionals (software engineers, data analysts, product designers, and specified consultants) ask their CA about Section 44ADA presumptive taxation, which allows eligible taxpayers below the statutory gross-receipts limit (with predominantly non-cash/digital receipts) to simplify bookkeeping rather than maintaining full audited ledgers. Confirm eligibility for your exact profession code, advance tax dates, and deduction strategy with a qualified Chartered Accountant before filing."
        ]
      }
    ],
    faqs: [
      {
        q: "Does an Indian remote contractor charge GST to a US client?",
        a: "Generally no — qualifying export of services billed in convertible foreign exchange with an active LUT is zero-rated (0% GST)."
      },
      {
        q: "Do I send Form W-8BEN to the IRS or to my US client?",
        a: "You send the signed Form W-8BEN directly to your US client/payer (they retain it on file for IRS compliance)."
      },
      {
        q: "What purpose code is commonly used for software consulting exports?",
        a: "Purpose code P0802 is commonly used for software implementation/consultancy services — confirm the exact RBI code with your bank or CA."
      }
    ]
  }
];

export function getBlogPost(slug) {
  return BLOG_POSTS.find((p) => p.slug === slug) || null;
}

export function getRelatedPosts(post, limit = 3) {
  return BLOG_POSTS.filter((p) => p.slug !== post.slug)
    .sort((a, b) => Number(b.category === post.category) - Number(a.category === post.category))
    .slice(0, limit);
}
