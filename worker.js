/**
 * PRAJNX / PRAJNXPORT — Cloudflare Worker Edge Router & Trade Intelligence API
 *
 * - Serves static assets via env.ASSETS (with clean /prajnxport -> /prajnxport.html rewrite)
 * - Proxies & edge-caches UN Comtrade bilateral export flows (/api/trade?hs=XXXX)
 * - Proxies & edge-caches UN Comtrade global market gap flows (/api/gap?hs=XXXX)
 * - Serves India Product Sourcing Atlas from D1 (/api/sourcing)
 * - Serves Indian Suppliers, Foreign Importers (D1), & Live Global Registries (/api/businesses)
 */

import { BLOG_POSTS, getBlogPost, getRelatedPosts } from "./blog-data.js";

const COMTRADE_BASE = "https://comtradeapi.un.org/public/v1/preview/C/A/HS";
const TARGET_IMPORTERS = "842,826,276,784,682,702,528,124,392,36";
const CACHE_TTL_SECONDS = 86400; // 24h edge cache for UN Comtrade
const DIRECTORY_CACHE_SECONDS = 3600; // 1h edge cache for D1 & global registries
const JOBS_CACHE_SECONDS = 300; // 5m edge cache for real-time job sync
const JOBS_MIN_REFRESH_SECONDS = 60; // cooldown for manual ?refresh=1
const PAGE_SIZE = 24;

function jsonResponse(data, status = 200, cacheSeconds = CACHE_TTL_SECONDS) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": status === 200 && cacheSeconds > 0 ? `public, max-age=${cacheSeconds}` : "no-store"
    }
  });
}

async function fetchComtradeWithRetry(url) {
  let res = await fetch(url, { headers: { Accept: "application/json" } });
  if (res.status === 429) {
    await new Promise((r) => setTimeout(r, 1150));
    res = await fetch(url, { headers: { Accept: "application/json" } });
  }
  if (!res.ok) {
    throw new Error(`UN Comtrade HTTP ${res.status}`);
  }
  const payload = await res.json();
  return Array.isArray(payload?.data) ? payload.data : [];
}

async function handleTrade(hs, request, ctx) {
  const cache = caches.default;
  const cacheKey = new Request(new URL(`/api/trade?hs=${hs}`, request.url).toString());
  const cached = await cache.match(cacheKey);
  if (cached) return cached;

  let period = "2024";
  let rows = await fetchComtradeWithRetry(
    `${COMTRADE_BASE}?reporterCode=699&cmdCode=${hs}&flowCode=X&period=2024&partner2Code=0&customsCode=C00&motCode=0`
  );

  if (!rows.length) {
    await new Promise((r) => setTimeout(r, 1100));
    period = "2023";
    rows = await fetchComtradeWithRetry(
      `${COMTRADE_BASE}?reporterCode=699&cmdCode=${hs}&flowCode=X&period=2023&partner2Code=0&customsCode=C00&motCode=0`
    );
  }

  let worldTotalUsd = 0;
  let worldNetWgtKg = 0;
  const partnersMap = new Map();

  for (const row of rows) {
    const partnerCode = Number(row.partnerCode);
    const val = Number(row.primaryValue || row.fobvalue || 0);
    const wgt = Number(row.netWgt || 0);

    if (partnerCode === 0) {
      if (val > worldTotalUsd) worldTotalUsd = val;
      if (wgt > worldNetWgtKg) worldNetWgtKg = wgt;
      continue;
    }

    if (val <= 0) continue;
    const prev = partnersMap.get(partnerCode) || { code: String(partnerCode), usd: 0, wgt: 0 };
    if (val > prev.usd) prev.usd = val;
    if (wgt > prev.wgt) prev.wgt = wgt;
    partnersMap.set(partnerCode, prev);
  }

  const partners = Array.from(partnersMap.values()).sort((a, b) => b.usd - a.usd);
  if (!worldTotalUsd && partners.length) {
    worldTotalUsd = partners.reduce((sum, p) => sum + p.usd, 0);
  }

  const enrichedPartners = partners.slice(0, 20).map((p) => ({
    ...p,
    sharePct: worldTotalUsd > 0 ? Number(((p.usd / worldTotalUsd) * 100).toFixed(2)) : 0
  }));

  const body = {
    hs,
    period,
    worldTotalUsd,
    worldNetWgtKg,
    avgUnitUsdPerKg: worldNetWgtKg > 0 ? Number((worldTotalUsd / worldNetWgtKg).toFixed(2)) : null,
    partnerCount: partners.length,
    partners: enrichedPartners,
    source: "UN Comtrade Public API · Reporter: India (Exports)"
  };

  const response = jsonResponse(body, 200, CACHE_TTL_SECONDS);
  ctx.waitUntil(cache.put(cacheKey, response.clone()));
  return response;
}

async function handleGap(hs, request, ctx) {
  const cache = caches.default;
  const cacheKey = new Request(new URL(`/api/gap?hs=${hs}`, request.url).toString());
  const cached = await cache.match(cacheKey);
  if (cached) return cached;

  let period = "2024";
  let rows = await fetchComtradeWithRetry(
    `${COMTRADE_BASE}?reporterCode=${TARGET_IMPORTERS}&partnerCode=0,699&cmdCode=${hs}&flowCode=M&period=2024&partner2Code=0&customsCode=C00&motCode=0`
  );

  if (!rows.length) {
    await new Promise((r) => setTimeout(r, 1100));
    period = "2023";
    rows = await fetchComtradeWithRetry(
      `${COMTRADE_BASE}?reporterCode=${TARGET_IMPORTERS}&partnerCode=0,699&cmdCode=${hs}&flowCode=M&period=2023&partner2Code=0&customsCode=C00&motCode=0`
    );
  }

  const byReporter = new Map();
  for (const row of rows) {
    const rep = String(row.reporterCode);
    const partner = Number(row.partnerCode);
    const val = Number(row.primaryValue || row.cifvalue || 0);
    const entry = byReporter.get(rep) || { code: rep, totalImportUsd: 0, indiaImportUsd: 0 };

    if (partner === 0 && val > entry.totalImportUsd) {
      entry.totalImportUsd = val;
    } else if (partner === 699 && val > entry.indiaImportUsd) {
      entry.indiaImportUsd = val;
    }
    byReporter.set(rep, entry);
  }

  const markets = Array.from(byReporter.values())
    .filter((m) => m.totalImportUsd > 0)
    .map((m) => {
      const share = Math.min(100, (m.indiaImportUsd / m.totalImportUsd) * 100);
      return {
        code: m.code,
        totalImportUsd: m.totalImportUsd,
        indiaImportUsd: m.indiaImportUsd,
        indiaSharePct: Number(share.toFixed(2)),
        gapUsd: Math.max(0, m.totalImportUsd - m.indiaImportUsd)
      };
    })
    .sort((a, b) => b.gapUsd - a.gapUsd);

  const body = {
    hs,
    period,
    markets,
    source: "UN Comtrade Public API · Partner Mirror Imports vs. India"
  };

  const response = jsonResponse(body, 200, CACHE_TTL_SECONDS);
  ctx.waitUntil(cache.put(cacheKey, response.clone()));
  return response;
}

function parsePage(raw) {
  const n = Number.parseInt(raw || "1", 10);
  if (!Number.isFinite(n) || n < 1) return 1;
  return Math.min(250, n);
}

function cleanText(raw, maxLen = 80) {
  return String(raw || "").trim().slice(0, maxLen);
}

const STOPWORDS = new Set([
  "and", "or", "the", "for", "of", "in", "on", "to", "with", "from", "all",
  "product", "products", "item", "items", "goods", "based", "pure", "fresh",
  "natural", "organic", "raw", "made", "india", "indian", "export", "exports",
  "import", "importer", "importers", "supplier", "suppliers", "buyer", "buyers",
  "company", "companies", "powder", "processed"
]);

// Synonym groups for domain-aware search across HS4 codes, ODOP hubs, Indian suppliers, and foreign importers
const KEYWORD_SYNONYMS = {
  milk: ["milk", "dairy", "desi ghee", "paneer", "curd", "yogurt", "whey", "buttermilk", "milking", "0401", "0402", "0403", "0404", "0405", "0406", "8434"],
  dairy: ["dairy", "milk", "desi ghee", "paneer", "cheese", "curd", "yogurt", "whey", "0401", "0402", "0403", "0404", "0405", "0406", "8434"],
  ghee: ["ghee", "desi ghee", "milk", "dairy", "butter", "0405", "0401"],
  paneer: ["paneer", "cheese", "curd", "milk", "dairy", "0406"],
  cheese: ["cheese", "curd", "paneer", "dairy", "milk", "0406"],
  curd: ["curd", "curdled milk", "buttermilk", "yogurt", "cheese", "paneer", "0403", "0406"],
  yogurt: ["yogurt", "buttermilk", "curdled milk", "dairy", "0403"],
  butter: ["butter", "dairy", "milk fats", "ghee", "0405"],
  cream: ["cream", "milk", "ice cream", "0401", "0402", "2105"],
  whey: ["whey", "milk", "3502", "0404"],
  rice: ["rice", "basmati", "paddy", "1006"],
  basmati: ["basmati", "rice", "1006"],
  turmeric: ["turmeric", "haldi", "spices", "0910"],
  haldi: ["turmeric", "haldi", "spices", "0910"],
  chilli: ["chilli", "chili", "capsicum", "mirch", "spices", "0904"],
  chili: ["chilli", "chili", "capsicum", "spices", "0904"],
  spices: ["spices", "spice", "masala", "turmeric", "capsicum", "ginger", "pepper", "0904", "0910"],
  spice: ["spices", "spice", "masala", "0904", "0910"],
  masala: ["masala", "spices", "spice", "0910", "0904"],
  shoes: ["shoes", "footwear", "leather", "6403", "6402", "6405", "6404"],
  footwear: ["footwear", "shoes", "leather", "6403", "6402", "6405", "6404"],
  leather: ["leather", "footwear", "shoes", "handbags", "saddlery", "4202", "4203", "6403"],
  pharma: ["pharma", "pharmaceutical", "medicaments", "medicine", "medicines", "3004", "3003"],
  medicine: ["medicine", "medicines", "medicaments", "pharma", "3004", "3003"],
  medicines: ["medicines", "medicine", "medicaments", "pharma", "3004", "3003"],
  tablet: ["tablet", "tablets", "medicaments", "3004"],
  jewellery: ["jewellery", "jewelry", "gold", "gems", "imitation", "7113", "7117"],
  jewelry: ["jewelry", "jewellery", "gold", "gems", "7113", "7117"],
  mango: ["mango", "mangoes", "guava", "0804"],
  brass: ["brass", "copper", "moradabad", "7418", "7419", "8306"],
  copper: ["copper", "brass", "7418", "7419"],
  handicraft: ["handicraft", "handicrafts", "wood", "carving", "artware", "4420", "7418", "9601"],
  handicrafts: ["handicrafts", "handicraft", "wood", "carving", "artware", "4420", "7418"],
  garment: ["garment", "garments", "apparel", "textile", "shirts", "t-shirts", "6109", "6205", "6206"],
  garments: ["garments", "garment", "apparel", "textile", "shirts", "t-shirts", "6109", "6205", "6206"],
  textile: ["textile", "textiles", "cotton", "handloom", "fabrics", "apparel", "5208", "6302"],
  tea: ["tea", "chai", "0902"],
  coffee: ["coffee", "0901"],
  honey: ["honey", "0409"],
  carpet: ["carpet", "carpets", "rug", "rugs", "5701", "5702", "5703"],
  carpets: ["carpets", "carpet", "rug", "rugs", "5701", "5702", "5703"],
  dal: ["dal", "pulses", "lentils", "leguminous", "0713"],
  pulses: ["pulses", "dal", "lentils", "leguminous", "0713"],
  steel: ["steel", "iron", "stainless", "72", "73"],
  onion: ["onion", "onions", "shallots", "0703"],
  garlic: ["garlic", "0703"],
  tile: ["tile", "tiles", "ceramic", "6907"],
  tiles: ["tiles", "tile", "ceramic", "6907"]
};

let hsCatalogPromise = null;

async function loadHsCatalog(env, requestUrl) {
  if (!hsCatalogPromise) {
    hsCatalogPromise = (async () => {
      try {
        const origin = new URL(requestUrl).origin;
        const shards = await Promise.all(
          Array.from({ length: 10 }, (_, i) =>
            env.ASSETS.fetch(new Request(`${origin}/data/hs-${i}.json`)).then((r) => (r.ok ? r.json() : []))
          )
        );
        const items = shards.flat();
        const descMap = new Map();
        for (const it of items) {
          if (it?.c && it?.d) descMap.set(String(it.c), String(it.d));
        }
        return { items, descMap };
      } catch {
        return { items: [], descMap: new Map() };
      }
    })();
  }
  return hsCatalogPromise;
}

function normalizeQueryTokens(rawQ, dropStopwords = false) {
  const tokens = cleanText(rawQ, 80)
    .toLowerCase()
    .split(/[\s,+/&]+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 || /^\d+$/.test(t));
  const filtered = dropStopwords ? tokens.filter((t) => !STOPWORDS.has(t)) : tokens;
  return (filtered.length ? filtered : tokens).slice(0, 4);
}

function expandSearchVariants(rawQ) {
  const tokens = normalizeQueryTokens(rawQ, true);
  const variants = new Set();
  for (const t of tokens) {
    variants.add(t);
    if (t.length > 4 && t.endsWith("ies")) variants.add(t.slice(0, -3) + "y");
    else if (t.length > 4 && t.endsWith("es")) variants.add(t.slice(0, -2));
    else if (t.length > 3 && t.endsWith("s")) variants.add(t.slice(0, -1));
    const syns = KEYWORD_SYNONYMS[t];
    if (syns) {
      for (const s of syns) {
        if (!/^\d{2,4}$/.test(s)) variants.add(s);
      }
    }
  }
  return [...variants].slice(0, 8);
}

function resolveMatchingHs4(rawQ, hsItems) {
  const tokens = normalizeQueryTokens(rawQ, true);
  if (!tokens.length || !hsItems.length) return [];

  const exactNumCodes = [];
  for (const t of tokens) {
    if (/^\d{4,6}$/.test(t)) exactNumCodes.push(t.slice(0, 4));
  }
  if (exactNumCodes.length) return [...new Set(exactNumCodes)].slice(0, 12);

  const scored = [];
  const fullPhrase = rawQ.trim().toLowerCase();

  for (const item of hsItems) {
    const code = String(item.c || "");
    const desc = String(item.d || "").toLowerCase();
    let totalScore = 0;
    let matchedTokens = 0;

    for (const tok of tokens) {
      const candidates = [tok, ...(KEYWORD_SYNONYMS[tok] || [])];
      let tokScore = 0;
      for (const cand of candidates) {
        if (/^\d{2,4}$/.test(cand)) {
          if (code === cand || code.startsWith(cand)) {
            tokScore = Math.max(tokScore, cand === tok ? 300 : 180);
          }
          continue;
        }
        const isPrimary = cand === tok;
        const wordRe = new RegExp(`\\b${cand.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`);
        if (desc.startsWith(cand)) {
          tokScore = Math.max(tokScore, isPrimary ? 240 : 130);
        } else if (wordRe.test(desc)) {
          tokScore = Math.max(tokScore, isPrimary ? 180 : 100);
        } else if (desc.includes(cand)) {
          tokScore = Math.max(tokScore, isPrimary ? 90 : 50);
        }
      }
      if (tokScore > 0) {
        matchedTokens += 1;
        totalScore += tokScore;
      }
    }

    if (matchedTokens > 0) {
      if (desc.includes(fullPhrase)) totalScore += 120;
      // Prefer matches covering all meaningful query words cleanly
      totalScore += matchedTokens === tokens.length ? 300 : matchedTokens * 50;
      scored.push({ code, score: totalScore });
    }
  }

  scored.sort((a, b) => b.score - a.score || a.code.localeCompare(b.code));
  return scored.slice(0, 14).map((x) => x.code);
}

/**
 * Split multi-word queries into bounded AND clauses across searchable columns.
 */
function appendWordSearch(q, columns, clauses, params) {
  const tokens = cleanText(q, 80)
    .split(/\s+/)
    .map((t) => t.trim())
    .filter(Boolean)
    .slice(0, 4);
  for (const tok of tokens) {
    const like = `%${tok}%`;
    clauses.push(`(${columns.map((col) => `${col} LIKE ?`).join(" OR ")})`);
    for (let i = 0; i < columns.length; i++) {
      params.push(like);
    }
  }
}

/**
 * Expanded OR search across domain synonyms & meaningful non-stopword tokens.
 */
function appendExpandedOrSearch(q, columns, clauses, params) {
  const variants = expandSearchVariants(q);
  if (!variants.length) return false;
  const sub = [];
  for (const v of variants) {
    const like = `%${v}%`;
    for (const col of columns) {
      sub.push(`${col} LIKE ?`);
      params.push(like);
    }
  }
  if (!sub.length) return false;
  clauses.push(`(${sub.join(" OR ")})`);
  return true;
}

async function handleSourcing(url, request, env, ctx) {
  if (!env.DB) return jsonResponse({ error: "Directory database unavailable." }, 503, 0);

  const q = cleanText(url.searchParams.get("q"));
  const state = cleanText(url.searchParams.get("state"), 60);
  const sector = cleanText(url.searchParams.get("sector"), 60);
  const page = parsePage(url.searchParams.get("page"));
  const offset = (page - 1) * PAGE_SIZE;

  const cache = caches.default;
  const cacheKey = new Request(
    new URL(`/api/sourcing?v=2&q=${encodeURIComponent(q)}&state=${encodeURIComponent(state)}&sector=${encodeURIComponent(sector)}&page=${page}`, request.url).toString()
  );
  const cached = await cache.match(cacheKey);
  if (cached) return cached;

  const cols = ["product", "district", "state", "sector", "category"];
  const baseFilters = [];
  const baseFilterParams = [];
  if (state && state.toLowerCase() !== "all") {
    baseFilters.push("state = ?");
    baseFilterParams.push(state);
  }
  if (sector && sector.toLowerCase() !== "all") {
    baseFilters.push("sector = ?");
    baseFilterParams.push(sector);
  }

  const runSourcingQuery = async (clauses, params, orderPrefix = "") => {
    const whereSql = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
    const orderSql = `${orderPrefix}state ASC, district ASC, product ASC`;
    return env.DB.batch([
      env.DB.prepare(`SELECT COUNT(*) AS total FROM odop_products ${whereSql}`).bind(...params),
      env.DB.prepare(
        `SELECT id, state, district, product, category, sector, port FROM odop_products ${whereSql} ORDER BY ${orderSql} LIMIT ? OFFSET ?`
      ).bind(...params, PAGE_SIZE, offset)
    ]);
  };

  let clauses = [];
  let params = [];
  const primaryTok = normalizeQueryTokens(q, true)[0] || q.toLowerCase();
  const variants = q ? expandSearchVariants(q) : [];
  const hasSynonymExpansion = variants.length > 1;

  if (q) {
    appendWordSearch(q, cols, clauses, params);
  }
  clauses.push(...baseFilters);
  params.push(...baseFilterParams);

  let [countRes, itemsRes] = await runSourcingQuery(clauses, params);
  let total = Number(countRes.results?.[0]?.total || 0);
  let relaxedMatch = false;
  let matchedNote = "";

  // Expand to synonyms/related terms when exact word-AND finds 0 OR when query is a broad single keyword with rich synonyms
  const singleToken = normalizeQueryTokens(q, false).length === 1;
  if (q && ((total === 0) || (singleToken && hasSynonymExpansion))) {
    const expClauses = [...baseFilters];
    const expParams = [...baseFilterParams];
    if (appendExpandedOrSearch(q, cols, expClauses, expParams)) {
      const orderPrefix = primaryTok ? `CASE WHEN LOWER(product || ' ' || district || ' ' || state) LIKE ? THEN 0 ELSE 1 END, ` : "";
      const expWhere = expClauses.length ? `WHERE ${expClauses.join(" AND ")}` : "";
      const orderArgs = primaryTok ? [`%${primaryTok}%`] : [];
      const [expCnt, expItems] = await env.DB.batch([
        env.DB.prepare(`SELECT COUNT(*) AS total FROM odop_products ${expWhere}`).bind(...expParams),
        env.DB.prepare(
          `SELECT id, state, district, product, category, sector, port FROM odop_products ${expWhere} ORDER BY ${orderPrefix}state ASC, district ASC, product ASC LIMIT ? OFFSET ?`
        ).bind(...expParams, ...orderArgs, PAGE_SIZE, offset)
      ]);
      const expTotal = Number(expCnt.results?.[0]?.total || 0);
      if (expTotal > total) {
        total = expTotal;
        itemsRes = expItems;
        if (total > 0 && countRes.results?.[0]?.total === 0) {
          relaxedMatch = true;
          matchedNote = `Expanded search to related hubs matching "${variants.slice(0, 4).join(", ")}"`;
        }
      }
    }
  }

  const [statesRes, sectorsRes] = await env.DB.batch([
    env.DB.prepare("SELECT DISTINCT state FROM odop_products WHERE state != '' ORDER BY state ASC"),
    env.DB.prepare("SELECT DISTINCT sector FROM odop_products WHERE sector != '' ORDER BY sector ASC")
  ]);

  const items = itemsRes.results || [];

  // Attach verified supplier counts per returned district so exporters see where contacts are available
  let supplierCounts = new Map();
  if (items.length) {
    const uniqueDistricts = [...new Set(items.map((r) => r.district).filter(Boolean))].slice(0, 30);
    if (uniqueDistricts.length) {
      const ph = uniqueDistricts.map(() => "?").join(",");
      const scRes = await env.DB.prepare(
        `SELECT district, COUNT(*) AS cnt FROM indian_suppliers WHERE district IN (${ph}) GROUP BY district`
      )
        .bind(...uniqueDistricts)
        .all();
      for (const r of scRes.results || []) {
        supplierCounts.set(String(r.district).toLowerCase(), Number(r.cnt || 0));
      }
    }
  }

  const enrichedItems = items.map((item) => ({
    ...item,
    supplierCount: supplierCounts.get(String(item.district || "").toLowerCase()) || 0
  }));

  const body = {
    total,
    page,
    pageSize: PAGE_SIZE,
    pages: Math.max(1, Math.ceil(total / PAGE_SIZE)),
    relaxedMatch,
    matchedNote,
    items: enrichedItems,
    states: (statesRes.results || []).map((r) => r.state),
    sectors: (sectorsRes.results || []).map((r) => r.sector),
    source: "Invest India ODOP V33 Master List (Feb 2026 · 1,243 Products)"
  };

  const response = jsonResponse(body, 200, DIRECTORY_CACHE_SECONDS);
  ctx.waitUntil(cache.put(cacheKey, response.clone()));
  return response;
}

async function fetchGleifEntities(q, country) {
  const filters = [`filter[fulltext]=${encodeURIComponent(q)}`];
  if (country && country !== "ALL") {
    filters.push(`filter[entity.legalAddress.country]=${encodeURIComponent(country)}`);
  }
  const gleifUrl = `https://api.gleif.org/api/v1/lei-records?${filters.join("&")}&page[size]=20`;
  const res = await fetch(gleifUrl, {
    headers: { Accept: "application/vnd.api+json", "User-Agent": "PrajnXport/1.0" }
  });
  if (!res.ok) return [];
  const data = await res.json();
  const rows = Array.isArray(data?.data) ? data.data : [];
  return rows.map((rec) => {
    const attrs = rec?.attributes || {};
    const ent = attrs?.entity || {};
    const addr = ent?.legalAddress || {};
    const lei = attrs?.lei || rec?.id || "";
    return {
      name: ent?.legalName?.name || "Registered Entity",
      registry: "GLEIF Global LEI",
      regId: lei,
      country: addr?.country || "",
      city: addr?.city || "",
      region: addr?.region || "",
      postal: addr?.postalCode || "",
      status: ent?.status || "ACTIVE",
      category: ent?.category || "GENERAL",
      verifyUrl: lei ? `https://search.gleif.org/#/record/${encodeURIComponent(lei)}` : "https://search.gleif.org/"
    };
  });
}

async function fetchFranceInseeEntities(q) {
  const inseeUrl = `https://recherche-entreprises.api.gouv.fr/search?q=${encodeURIComponent(q)}&etat_administratif=A&per_page=10`;
  const res = await fetch(inseeUrl, {
    headers: { Accept: "application/json", "User-Agent": "PrajnXport/1.0" },
    signal: AbortSignal.timeout(6000)
  });
  if (!res.ok) return [];
  const data = await res.json();
  const rows = Array.isArray(data?.results) ? data.results : [];
  return rows.map((ent) => {
    const siege = ent?.siege || {};
    const siren = ent?.siren || "";
    return {
      name: ent?.nom_complet || ent?.nom_raison_sociale || "French Company",
      registry: "France INSEE Annuaire",
      regId: siren ? `SIREN ${siren}` : "",
      country: "FR",
      city: siege?.libelle_commune || "",
      region: siege?.departement || "",
      postal: siege?.code_postal || "",
      status: "ACTIVE",
      category: ent?.activite_principale ? `NAF ${ent.activite_principale}` : "ACTIVE",
      verifyUrl: siren ? `https://annuaire-entreprises.data.gouv.fr/entreprise/${encodeURIComponent(siren)}` : "https://annuaire-entreprises.data.gouv.fr/"
    };
  });
}

async function fetchNorwayBrregEntities(q) {
  const brregUrl = `https://data.brreg.no/enhetsregisteret/api/enheter?navn=${encodeURIComponent(q)}&size=12`;
  const res = await fetch(brregUrl, {
    headers: { Accept: "application/json", "User-Agent": "PrajnXport/1.0" },
    signal: AbortSignal.timeout(6000)
  });
  if (!res.ok) return [];
  const data = await res.json();
  const rows = Array.isArray(data?._embedded?.enheter) ? data._embedded.enheter : [];
  return rows
    .filter((ent) => !ent?.konkurs && !ent?.underAvvikling)
    .map((ent) => {
      const addr = ent?.forretningsadresse || {};
      const orgNr = ent?.organisasjonsnummer || "";
      const nace = ent?.naeringskode1;
      return {
        name: ent?.navn || "Norwegian Company",
        registry: "Norway Brønnøysund Register",
        regId: orgNr ? `ORG ${orgNr}` : "",
        country: "NO",
        city: addr?.poststed || addr?.kommune || "",
        region: addr?.land || "Norway",
        postal: addr?.postnummer || "",
        status: "ACTIVE",
        category: nace?.kode ? `NACE ${nace.kode}` : "ACTIVE",
        verifyUrl: orgNr
          ? `https://virksomhet.brreg.no/nb/oppslag/enheter/${encodeURIComponent(orgNr)}`
          : "https://www.brreg.no/"
      };
    });
}

async function fetchOpenFdaEntities(q) {
  const safeQ = q.replace(/["'()]/g, " ").trim();
  if (safeQ.length < 2) return [];
  const expr = encodeURIComponent(`(labeler_name:"${safeQ}" OR brand_name:"${safeQ}" OR generic_name:"${safeQ}")`);
  const fdaUrl = `https://api.fda.gov/drug/ndc.json?search=${expr}&limit=12`;
  const res = await fetch(fdaUrl, {
    headers: { Accept: "application/json", "User-Agent": "PrajnXport/1.0" },
    signal: AbortSignal.timeout(6000)
  });
  if (!res.ok) return [];
  const data = await res.json();
  const rows = Array.isArray(data?.results) ? data.results : [];
  const seen = new Set();
  const items = [];
  for (const r of rows) {
    const labeler = String(r?.labeler_name || "").trim();
    if (!labeler) continue;
    const key = labeler.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const ndc = r?.product_ndc || "";
    items.push({
      name: labeler,
      registry: "US FDA NDC Registry",
      regId: ndc ? `NDC ${ndc}` : "FDA",
      country: "US",
      city: "",
      region: "United States",
      postal: "",
      status: "ACTIVE",
      category: r?.marketing_category || "PHARMA / OTC",
      verifyUrl: ndc
        ? `https://dps.fda.gov/ndc/search?ndc=${encodeURIComponent(ndc)}`
        : "https://dps.fda.gov/ndc"
    });
  }
  return items;
}

function buildForeignQueryParts(q, hs, matchedHs4) {
  const clauses = [];
  const params = [];

  if (hs.length >= 4) {
    clauses.push("hs4 = ?");
    params.push(hs.slice(0, 4));
  } else if (hs.length === 2) {
    clauses.push("hs4 LIKE ?");
    params.push(`${hs}%`);
  }

  const primaryTok = normalizeQueryTokens(q, true)[0] || cleanText(q, 40).toLowerCase();
  if (q) {
    const textClauses = [];
    const textParams = [];
    appendWordSearch(q, ["company", "city", "region", "hs4", "hs6", "origin"], textClauses, textParams);
    const textGroup = `(${textClauses.join(" AND ")})`;

    if (matchedHs4.length) {
      const hsPh = matchedHs4.map(() => "?").join(",");
      // Include domain synonym name matches too (e.g. "DAIRY" when searching "milk")
      const variants = expandSearchVariants(q).filter((v) => v !== primaryTok);
      const synClause = variants.length
        ? ` OR ${variants.map(() => "company LIKE ?").join(" OR ")}`
        : "";
      clauses.push(`(${textGroup} OR hs4 IN (${hsPh})${synClause})`);
      params.push(...textParams, ...matchedHs4, ...variants.map((v) => `%${v}%`));
    } else {
      clauses.push(...textClauses);
      params.push(...textParams);
    }
  }

  return { clauses, params, primaryTok };
}

async function handleSuggest(url, request, env, ctx) {
  if (!env.DB) return jsonResponse({ error: "Directory database unavailable." }, 503, 0);

  const q = cleanText(url.searchParams.get("q"), 80);
  if (q.length < 2) {
    return jsonResponse({ q, resolvedHs4: [], hubs: { total: 0, items: [] }, suppliers: { total: 0, items: [] }, importers: { total: 0, items: [] } }, 200, 60);
  }

  const cache = caches.default;
  const cacheKey = new Request(new URL(`/api/suggest?v=2&q=${encodeURIComponent(q.toLowerCase())}`, request.url).toString());
  const cached = await cache.match(cacheKey);
  if (cached) return cached;

  const catalog = await loadHsCatalog(env, request.url);
  const matchedHs4 = resolveMatchingHs4(q, catalog.items).slice(0, 12);
  const primaryTok = normalizeQueryTokens(q, true)[0] || q.toLowerCase();
  const variants = expandSearchVariants(q);

  // Build ODOP & Supplier queries (use expanded OR if rich domain keyword, else word-AND with fallback)
  const buildTextClause = (cols) => {
    const c = [];
    const p = [];
    if (variants.length > 1 && normalizeQueryTokens(q, false).length === 1) {
      appendExpandedOrSearch(q, cols, c, p);
    } else {
      appendWordSearch(q, cols, c, p);
    }
    return { where: c.length ? `WHERE ${c.join(" AND ")}` : "", params: p };
  };

  const odopQ = buildTextClause(["product", "district", "state", "sector"]);
  const suppQ = buildTextClause(["company", "seller", "product", "district", "state"]);
  const fParts = buildForeignQueryParts(q, "", matchedHs4);
  const fWhere = fParts.clauses.length ? `WHERE ${fParts.clauses.join(" AND ")}` : "";

  const [
    hubCountRes, hubItemsRes,
    suppCountRes, suppItemsRes,
    impCountRes, impItemsRes
  ] = await env.DB.batch([
    env.DB.prepare(`SELECT COUNT(*) AS total FROM odop_products ${odopQ.where}`).bind(...odopQ.params),
    env.DB.prepare(
      `SELECT state, district, product, sector FROM odop_products ${odopQ.where} ORDER BY CASE WHEN LOWER(product) LIKE ? THEN 0 ELSE 1 END, state ASC, district ASC LIMIT 4`
    ).bind(...odopQ.params, `%${primaryTok}%`),
    env.DB.prepare(`SELECT COUNT(*) AS total FROM indian_suppliers ${suppQ.where}`).bind(...suppQ.params),
    env.DB.prepare(
      `SELECT company, product, state, district, contact FROM indian_suppliers ${suppQ.where} ORDER BY CASE WHEN LOWER(product || ' ' || company) LIKE ? THEN 0 ELSE 1 END, state ASC, company ASC LIMIT 4`
    ).bind(...suppQ.params, `%${primaryTok}%`),
    env.DB.prepare(`SELECT COUNT(*) AS total FROM foreign_importers ${fWhere}`).bind(...fParts.params),
    env.DB.prepare(
      `SELECT hs4, hs6, company, city, region, origin FROM foreign_importers ${fWhere} ORDER BY CASE WHEN LOWER(company) LIKE ? THEN 0 ELSE 1 END, CASE WHEN origin LIKE '%India%' THEN 0 ELSE 1 END, company ASC LIMIT 5`
    ).bind(...fParts.params, `%${primaryTok}%`)
  ]);

  let hubTotal = Number(hubCountRes.results?.[0]?.total || 0);
  let hubItems = hubItemsRes.results || [];
  let suppTotal = Number(suppCountRes.results?.[0]?.total || 0);
  let suppItems = suppItemsRes.results || [];

  // Fallback relaxed OR for multi-word specific searches like "milk powder" or "fresh milk"
  if ((hubTotal === 0 || suppTotal === 0) && variants.length) {
    const fallbackTasks = [];
    if (hubTotal === 0) {
      const c = []; const p = [];
      appendExpandedOrSearch(q, ["product", "district", "state", "sector"], c, p);
      const w = `WHERE ${c.join(" AND ")}`;
      fallbackTasks.push(
        env.DB.prepare(`SELECT COUNT(*) AS total FROM odop_products ${w}`).bind(...p).all().then((r) => { hubTotal = Number(r.results?.[0]?.total || 0); }),
        env.DB.prepare(`SELECT state, district, product, sector FROM odop_products ${w} ORDER BY CASE WHEN LOWER(product) LIKE ? THEN 0 ELSE 1 END LIMIT 4`).bind(...p, `%${primaryTok}%`).all().then((r) => { hubItems = r.results || []; })
      );
    }
    if (suppTotal === 0) {
      const c = []; const p = [];
      appendExpandedOrSearch(q, ["company", "seller", "product", "district", "state"], c, p);
      const w = `WHERE ${c.join(" AND ")}`;
      fallbackTasks.push(
        env.DB.prepare(`SELECT COUNT(*) AS total FROM indian_suppliers ${w}`).bind(...p).all().then((r) => { suppTotal = Number(r.results?.[0]?.total || 0); }),
        env.DB.prepare(`SELECT company, product, state, district, contact FROM indian_suppliers ${w} ORDER BY CASE WHEN LOWER(product || ' ' || company) LIKE ? THEN 0 ELSE 1 END LIMIT 4`).bind(...p, `%${primaryTok}%`).all().then((r) => { suppItems = r.results || []; })
      );
    }
    if (fallbackTasks.length) await Promise.all(fallbackTasks);
  }

  const importers = (impItemsRes.results || []).map((row) => ({
    ...row,
    hsDesc: catalog.descMap.get(String(row.hs4)) || ""
  }));

  const body = {
    q,
    resolvedHs4: matchedHs4.map((c) => ({ code: c, desc: catalog.descMap.get(c) || "" })).filter((x) => x.desc),
    hubs: { total: hubTotal, items: hubItems },
    suppliers: { total: suppTotal, items: suppItems },
    importers: { total: Number(impCountRes.results?.[0]?.total || 0), items: importers }
  };

  const response = jsonResponse(body, 200, DIRECTORY_CACHE_SECONDS);
  ctx.waitUntil(cache.put(cacheKey, response.clone()));
  return response;
}

async function handleBusinesses(url, request, env, ctx) {
  const scopeRaw = cleanText(url.searchParams.get("scope"), 16).toLowerCase();
  const scope = ["india", "foreign", "live"].includes(scopeRaw) ? scopeRaw : "india";
  const q = cleanText(url.searchParams.get("q"));
  const hs = cleanText(url.searchParams.get("hs"), 8).replace(/\D/g, "");
  const state = cleanText(url.searchParams.get("state"), 60);
  const district = cleanText(url.searchParams.get("district"), 60);
  const origin = cleanText(url.searchParams.get("origin"), 16).toLowerCase();
  const countryRaw = cleanText(url.searchParams.get("country"), 8).toUpperCase();
  const country = /^[A-Z]{2}$/.test(countryRaw) ? countryRaw : "ALL";
  const page = parsePage(url.searchParams.get("page"));
  const offset = (page - 1) * PAGE_SIZE;

  const cache = caches.default;
  const cacheKey = new Request(
    new URL(
      `/api/businesses?v=2&scope=${scope}&q=${encodeURIComponent(q)}&hs=${hs}&state=${encodeURIComponent(state)}&district=${encodeURIComponent(district)}&origin=${origin}&country=${country}&page=${page}`,
      request.url
    ).toString()
  );
  const cached = await cache.match(cacheKey);
  if (cached) return cached;

  if (scope === "live") {
    if (q.length < 2) {
      return jsonResponse(
        {
          scope: "live",
          items: [],
          total: 0,
          source: "GLEIF Global LEI + France INSEE Annuaire",
          note: "Enter at least 2 characters to search 17M+ verified companies worldwide."
        },
        200,
        60
      );
    }

    const tasks = [fetchGleifEntities(q, country)];
    if (country === "ALL" || country === "FR") {
      tasks.push(fetchFranceInseeEntities(q));
    }
    if (country === "ALL" || country === "NO") {
      tasks.push(fetchNorwayBrregEntities(q));
    }
    if (country === "ALL" || country === "US") {
      tasks.push(fetchOpenFdaEntities(q));
    }
    const settled = await Promise.allSettled(tasks);
    const items = [];
    for (const s of settled) {
      if (s.status === "fulfilled" && Array.isArray(s.value)) {
        items.push(...s.value);
      }
    }

    const response = jsonResponse(
      {
        scope: "live",
        q,
        country,
        total: items.length,
        items,
        source: "Live Registry Proxy · GLEIF (Global), France INSEE, Norway Brønnøysund & US FDA NDC"
      },
      200,
      DIRECTORY_CACHE_SECONDS
    );
    ctx.waitUntil(cache.put(cacheKey, response.clone()));
    return response;
  }

  if (!env.DB) return jsonResponse({ error: "Directory database unavailable." }, 503, 0);

  if (scope === "foreign") {
    const catalog = await loadHsCatalog(env, request.url);
    const matchedHs4 = q ? resolveMatchingHs4(q, catalog.items).slice(0, 12) : [];
    const { clauses, params, primaryTok } = buildForeignQueryParts(q, hs, matchedHs4);

    const baseWhere = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
    const filteredClauses = [...clauses];
    const filteredParams = [...params];
    if (origin === "india") {
      filteredClauses.push("origin LIKE '%India%'");
    }
    const whereSql = filteredClauses.length ? `WHERE ${filteredClauses.join(" AND ")}` : "";
    const orderSql = primaryTok
      ? `CASE WHEN LOWER(company) LIKE ? THEN 0 ELSE 1 END, CASE WHEN origin LIKE '%India%' THEN 0 ELSE 1 END, company ASC`
      : `CASE WHEN origin LIKE '%India%' THEN 0 ELSE 1 END, company ASC`;
    const orderArgs = primaryTok ? [`%${primaryTok}%`] : [];

    const batchQueries = [
      env.DB.prepare(`SELECT COUNT(*) AS total FROM foreign_importers ${whereSql}`).bind(...filteredParams),
      env.DB.prepare(`SELECT COUNT(*) AS total FROM foreign_importers ${baseWhere}`).bind(...params),
      env.DB.prepare(
        `SELECT COUNT(*) AS cnt FROM foreign_importers ${baseWhere ? baseWhere + " AND " : "WHERE "}origin LIKE '%India%'`
      ).bind(...params),
      env.DB.prepare(
        `SELECT id, hs4, hs6, company, city, region, postal, origin FROM foreign_importers ${whereSql} ORDER BY ${orderSql} LIMIT ? OFFSET ?`
      ).bind(...filteredParams, ...orderArgs, PAGE_SIZE, offset)
    ];

    if (hs.length >= 4) {
      batchQueries.push(
        env.DB.prepare("SELECT COUNT(*) AS cnt FROM foreign_importers WHERE hs4 LIKE ?").bind(`${hs.slice(0, 2)}%`)
      );
    }

    const batchRes = await env.DB.batch(batchQueries);
    const [totalRes, globalTotalRes, indiaCountRes, itemsRes, peerRes] = batchRes;

    const total = Number(totalRes.results?.[0]?.total || 0);
    const globalTotal = Number(globalTotalRes.results?.[0]?.total || 0);
    const indiaOriginCount = Number(indiaCountRes.results?.[0]?.cnt || 0);
    const chapterPeerTotal = peerRes ? Number(peerRes.results?.[0]?.cnt || 0) : 0;

    const enrichedItems = (itemsRes.results || []).map((row) => ({
      ...row,
      hsDesc: catalog.descMap.get(String(row.hs4)) || ""
    }));

    const response = jsonResponse(
      {
        scope: "foreign",
        hs: hs.length >= 4 ? hs.slice(0, 4) : hs,
        origin: origin === "india" ? "india" : "all",
        total,
        globalTotal,
        indiaOriginCount,
        chapterPeerTotal,
        matchedHs4,
        page,
        pageSize: PAGE_SIZE,
        pages: Math.max(1, Math.ceil(total / PAGE_SIZE)),
        items: enrichedItems,
        source: "Govt of Canada / ISED Importers Database (2024 · 20,409 Records)"
      },
      200,
      DIRECTORY_CACHE_SECONDS
    );
    ctx.waitUntil(cache.put(cacheKey, response.clone()));
    return response;
  }

  // scope === "india"
  const indiaCols = ["company", "seller", "product", "district", "state"];
  const baseFilters = [];
  const baseFilterParams = [];
  if (state && state.toLowerCase() !== "all") {
    baseFilters.push("state = ?");
    baseFilterParams.push(state);
  }
  if (district && district.toLowerCase() !== "all") {
    baseFilters.push("district LIKE ?");
    baseFilterParams.push(`%${district}%`);
  }

  const clauses = [];
  const params = [];
  if (q) {
    appendWordSearch(q, indiaCols, clauses, params);
  }
  clauses.push(...baseFilters);
  params.push(...baseFilterParams);

  const primaryTok = normalizeQueryTokens(q, true)[0] || q.toLowerCase();
  const variants = q ? expandSearchVariants(q) : [];
  const whereSql = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
  let [countRes, itemsRes, statesRes] = await env.DB.batch([
    env.DB.prepare(`SELECT COUNT(*) AS total FROM indian_suppliers ${whereSql}`).bind(...params),
    env.DB.prepare(
      `SELECT id, company, seller, contact, product, state, district, source FROM indian_suppliers ${whereSql} ORDER BY state ASC, district ASC, company ASC LIMIT ? OFFSET ?`
    ).bind(...params, PAGE_SIZE, offset),
    env.DB.prepare("SELECT DISTINCT state FROM indian_suppliers WHERE state != '' ORDER BY state ASC")
  ]);

  let total = Number(countRes.results?.[0]?.total || 0);
  let relaxedMatch = false;
  let matchedNote = "";

  const singleToken = normalizeQueryTokens(q, false).length === 1;
  if (q && ((total === 0) || (singleToken && variants.length > 1))) {
    const expClauses = [...baseFilters];
    const expParams = [...baseFilterParams];
    if (appendExpandedOrSearch(q, indiaCols, expClauses, expParams)) {
      const expWhere = expClauses.length ? `WHERE ${expClauses.join(" AND ")}` : "";
      const orderPrefix = primaryTok ? "CASE WHEN LOWER(product || ' ' || company) LIKE ? THEN 0 ELSE 1 END, " : "";
      const orderArgs = primaryTok ? [`%${primaryTok}%`] : [];
      const [expCnt, expItems] = await env.DB.batch([
        env.DB.prepare(`SELECT COUNT(*) AS total FROM indian_suppliers ${expWhere}`).bind(...expParams),
        env.DB.prepare(
          `SELECT id, company, seller, contact, product, state, district, source FROM indian_suppliers ${expWhere} ORDER BY ${orderPrefix}state ASC, district ASC, company ASC LIMIT ? OFFSET ?`
        ).bind(...expParams, ...orderArgs, PAGE_SIZE, offset)
      ]);
      const expTotal = Number(expCnt.results?.[0]?.total || 0);
      if (expTotal > total) {
        total = expTotal;
        itemsRes = expItems;
        if (countRes.results?.[0]?.total === 0 && total > 0) {
          relaxedMatch = true;
          matchedNote = `Expanded search to related Indian suppliers matching "${variants.slice(0, 4).join(", ")}"`;
        }
      }
    }
  }

  const response = jsonResponse(
    {
      scope: "india",
      total,
      page,
      pageSize: PAGE_SIZE,
      pages: Math.max(1, Math.ceil(total / PAGE_SIZE)),
      relaxedMatch,
      matchedNote,
      items: itemsRes.results || [],
      states: (statesRes.results || []).map((r) => r.state),
      source: "Invest India Official ODOP Vendor Directory (6,909 Suppliers)"
    },
    200,
    DIRECTORY_CACHE_SECONDS
  );
  ctx.waitUntil(cache.put(cacheKey, response.clone()));
  return response;
}

function stripHtmlToExcerpt(html, maxLen = 190) {
  if (!html) return "";
  const text = String(html)
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&#x27;/gi, "'")
    .replace(/\s+/g, " ")
    .trim();
  if (text.length <= maxLen) return text;
  const cut = text.slice(0, maxLen);
  const lastSpace = cut.lastIndexOf(" ");
  return (lastSpace > 100 ? cut.slice(0, lastSpace) : cut).trim() + "…";
}

function classifyJobTrack(title = "", category = "", tags = []) {
  const hay = `${title} ${category} ${(Array.isArray(tags) ? tags.join(" ") : tags)}`.toLowerCase();
  if (/\b(annotat|rlhf|label(?:ing|er)?|data trainer|ai trainer|evaluator|prompt engineer|linguistic|transcription|moderation|corpus|rater|speech data)\b/.test(hay)) {
    return "AI & Data Annotation";
  }
  if (/\b(accountant|accounting|finance|financial|cpa|cfa|acca|audit|tax|bookkeep|payroll|treasury|fp&a|controller|billing|revenue ops|fintech|payments ops)\b/.test(hay)) {
    return "Finance & Tax";
  }
  if (/\b(product designer|ui\/ux|ux |ui |figma|design system|brand designer|graphic designer|product manager|product owner|head of product)\b/.test(hay)) {
    return "Design & Product";
  }
  if (/\b(engineer|developer|software|backend|frontend|full[- ]?stack|devops|sre|platform|cloud|kubernetes|aws|gcp|python|golang|typescript|react|node\.js|rust|java|ios|android|machine learning|mlops|ai engineer|data engineer|security|qa engineer|sdet|architect|erp)\b/.test(hay)) {
    return "Engineering";
  }
  if (/\b(data analyst|analytics|business intelligence|\bbi\b|dbt|snowflake|power bi|tableau|sql|operations|supply chain|logistics|project manager|customer success|support|recruiter|talent|people ops|\bhr\b)\b/.test(hay)) {
    return "Analytics & Ops";
  }
  return "Operations & Other";
}

function classifyJobRegion(locationText = "") {
  const raw = String(locationText || "").trim();
  const hay = raw.toLowerCase();
  const isGlobal =
    !hay ||
    /\b(worldwide|anywhere|global|international|all locations|work from anywhere|remote anywhere|india|apac|asia)\b/.test(hay);
  const isUs = /\b(usa|us|u\.s\.|united states|north america|americas|new york|san francisco|austin|boston|chicago|seattle|est|pst|cst)\b/.test(hay);
  const isUk = /\b(uk|u\.k\.|united kingdom|london|england|scotland|britain|gmt|bst)\b/.test(hay);
  const isEu = /\b(europe|eu|emea|germany|berlin|munich|france|paris|netherlands|amsterdam|spain|madrid|barcelona|ireland|dublin|poland|portugal|sweden|switzerland|austria|italy|cet|cest)\b/.test(hay);

  let region = "Global";
  if (isGlobal) region = "Global";
  else if (isUs && !isEu && !isUk) region = "US";
  else if (isUk && !isEu && !isUs) region = "UK";
  else if (isEu) region = "Europe";
  else if (isUs) region = "US";

  return {
    region,
    indiaEligible: isGlobal || /\bindia\b/.test(hay) || /\bapac\b/.test(hay) || /\basia\b/.test(hay)
  };
}

function parseTimestampMs(raw) {
  if (!raw) return 0;
  if (typeof raw === "number") {
    return raw < 1e12 ? raw * 1000 : raw;
  }
  const parsed = Date.parse(String(raw));
  return Number.isFinite(parsed) ? parsed : 0;
}

function estimateMonthlyUsdFromSalary(minSal, maxSal, currency = "USD", period = "annual") {
  const minN = Number(minSal) || 0;
  const maxN = Number(maxSal) || 0;
  if (!minN && !maxN) return { salaryText: "", monthlyMaxUsd: 0 };
  const fxToUsd = currency === "EUR" ? 1.09 : currency === "GBP" ? 1.27 : currency === "CAD" ? 0.73 : currency === "INR" ? 1 / 85.5 : 1;
  const p = String(period || "annual").toLowerCase();
  const divisor = p.includes("hour") ? 1 / 160 : p.includes("month") ? 1 : p.includes("week") ? 1 / 4.33 : 12;
  const sym = currency === "EUR" ? "€" : currency === "GBP" ? "£" : currency === "INR" ? "₹" : "$";
  const fmt = (n) => `${sym}${Math.round(n).toLocaleString("en-US")}`;
  const periodLabel = p.includes("hour") ? "/hr" : p.includes("month") ? "/mo" : "/yr";
  const salaryText =
    minN && maxN
      ? `${fmt(minN)} – ${fmt(maxN)}${periodLabel}`
      : `${fmt(maxN || minN)}${periodLabel}`;
  const monthlyMaxUsd = Math.round(((maxN || minN) * fxToUsd) / divisor);
  return { salaryText, monthlyMaxUsd };
}

async function fetchJsonSafe(url, timeoutMs = 6500) {
  const res = await fetch(url, {
    headers: {
      Accept: "application/json",
      "User-Agent": "PrajnX-Talent/1.0 (+https://prajnx.com/prajnxtalent)"
    },
    signal: AbortSignal.timeout(timeoutMs)
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

async function handleJobs(url, request, ctx) {
  const forceRefresh = url.searchParams.get("refresh") === "1";
  const cache = caches.default;
  const cacheKey = new Request(new URL("/api/jobs?v=1", request.url).toString());

  if (!forceRefresh) {
    const cached = await cache.match(cacheKey);
    if (cached) return cached;
  } else {
    // Respect upstream rate limits on manual sync (60s cooldown)
    const cooldownKey = new Request(new URL("/api/jobs?cooldown=1", request.url).toString());
    const recent = await cache.match(cooldownKey);
    if (recent) {
      const cached = await cache.match(cacheKey);
      if (cached) return cached;
    }
    ctx.waitUntil(
      cache.put(
        cooldownKey,
        new Response("1", { headers: { "Cache-Control": `public, max-age=${JOBS_MIN_REFRESH_SECONDS}` } })
      )
    );
  }

  const [remotiveRes, jobicyRes, arbeitnowRes, himalayasRes] = await Promise.allSettled([
    fetchJsonSafe("https://remotive.com/api/remote-jobs?limit=60"),
    fetchJsonSafe("https://jobicy.com/api/v2/remote-jobs?count=50"),
    fetchJsonSafe("https://www.arbeitnow.com/api/job-board-api"),
    fetchJsonSafe("https://himalayas.app/jobs/api?limit=50")
  ]);

  const rawJobs = [];
  const sources = [];

  if (remotiveRes.status === "fulfilled" && Array.isArray(remotiveRes.value?.jobs)) {
    const items = remotiveRes.value.jobs.slice(0, 60);
    sources.push({ name: "Remotive", ok: true, count: items.length });
    for (const j of items) {
      const loc = j.candidate_required_location || "Worldwide";
      const { region, indiaEligible } = classifyJobRegion(loc);
      const tags = Array.isArray(j.tags) ? j.tags.slice(0, 4) : [];
      rawJobs.push({
        id: `rem-${j.id}`,
        source: "Remotive",
        company: j.company_name || "Remote Employer",
        logo: j.company_logo || "",
        title: j.title || "",
        track: classifyJobTrack(j.title, j.category, j.tags),
        region,
        indiaEligible,
        location: loc,
        engagement: (j.job_type || "Full-Time").replace(/_/g, " "),
        salaryText: j.salary ? String(j.salary).trim() : "",
        monthlyMaxUsd: 0,
        desc: stripHtmlToExcerpt(j.description),
        skills: tags,
        url: j.url || "",
        publishedAt: parseTimestampMs(j.publication_date)
      });
    }
  } else {
    sources.push({ name: "Remotive", ok: false, count: 0 });
  }

  if (jobicyRes.status === "fulfilled" && Array.isArray(jobicyRes.value?.jobs)) {
    const items = jobicyRes.value.jobs.slice(0, 50);
    sources.push({ name: "Jobicy", ok: true, count: items.length });
    for (const j of items) {
      const loc = j.jobGeo || "Anywhere";
      const { region, indiaEligible } = classifyJobRegion(loc);
      const industries = Array.isArray(j.jobIndustry) ? j.jobIndustry : [];
      const types = Array.isArray(j.jobType) ? j.jobType : [];
      rawJobs.push({
        id: `job-${j.id}`,
        source: "Jobicy",
        company: j.companyName || "Remote Employer",
        logo: j.companyLogo || "",
        title: j.jobTitle || "",
        track: classifyJobTrack(j.jobTitle, industries.join(" "), industries),
        region,
        indiaEligible,
        location: loc,
        engagement: types[0] || "Full-Time",
        salaryText: "",
        monthlyMaxUsd: 0,
        desc: stripHtmlToExcerpt(j.jobExcerpt || j.jobDescription),
        skills: [...industries, j.jobLevel].filter(Boolean).slice(0, 4),
        url: j.url || "",
        publishedAt: parseTimestampMs(j.pubDate)
      });
    }
  } else {
    sources.push({ name: "Jobicy", ok: false, count: 0 });
  }

  if (arbeitnowRes.status === "fulfilled" && Array.isArray(arbeitnowRes.value?.data)) {
    const remoteItems = arbeitnowRes.value.data.filter((j) => j.remote).slice(0, 45);
    sources.push({ name: "Arbeitnow", ok: true, count: remoteItems.length });
    for (const j of remoteItems) {
      const loc = j.location ? `${j.location} (Remote)` : "Europe (Remote)";
      const { region, indiaEligible } = classifyJobRegion(loc);
      const tags = Array.isArray(j.tags) ? j.tags.filter((t) => t && t.toLowerCase() !== "remote").slice(0, 4) : [];
      rawJobs.push({
        id: `arb-${j.slug}`,
        source: "Arbeitnow",
        company: j.company_name || "European Employer",
        logo: "",
        title: j.title || "",
        track: classifyJobTrack(j.title, "", j.tags),
        region: region === "Global" ? "Europe" : region,
        indiaEligible,
        location: loc,
        engagement: Array.isArray(j.job_types) && j.job_types[0] ? j.job_types[0] : "Full-Time",
        salaryText: "",
        monthlyMaxUsd: 0,
        desc: stripHtmlToExcerpt(j.description),
        skills: tags,
        url: j.url || "",
        publishedAt: parseTimestampMs(j.created_at)
      });
    }
  } else {
    sources.push({ name: "Arbeitnow", ok: false, count: 0 });
  }

  if (himalayasRes.status === "fulfilled" && Array.isArray(himalayasRes.value?.jobs)) {
    const items = himalayasRes.value.jobs.slice(0, 50);
    sources.push({ name: "Himalayas", ok: true, count: items.length });
    for (const j of items) {
      const locList = Array.isArray(j.locationRestrictions) ? j.locationRestrictions : [];
      const loc = locList.length ? locList.join(", ") : "Worldwide";
      const { region, indiaEligible } = classifyJobRegion(loc);
      const { salaryText, monthlyMaxUsd } = estimateMonthlyUsdFromSalary(
        j.minSalary,
        j.maxSalary,
        j.currency || "USD",
        j.salaryPeriod || "annual"
      );
      const cats = Array.isArray(j.categories)
        ? j.categories.slice(0, 3).map((c) => String(c).replace(/-/g, " "))
        : [];
      rawJobs.push({
        id: `him-${encodeURIComponent(j.guid || j.applicationLink || j.title).slice(0, 48)}`,
        source: "Himalayas",
        company: j.companyName || "Remote Employer",
        logo: j.companyLogo || "",
        title: j.title || "",
        track: classifyJobTrack(j.title, (j.parentCategories || []).join(" "), j.categories),
        region,
        indiaEligible,
        location: loc,
        engagement: j.employmentType || "Full-Time",
        salaryText,
        monthlyMaxUsd,
        desc: stripHtmlToExcerpt(j.excerpt || j.description),
        skills: cats,
        url: j.applicationLink || "",
        publishedAt: parseTimestampMs(j.pubDate)
      });
    }
  } else {
    sources.push({ name: "Himalayas", ok: false, count: 0 });
  }

  // Deduplicate by normalized company + title
  const seen = new Set();
  const jobs = [];
  for (const job of rawJobs) {
    if (!job.title || !job.url) continue;
    const key = `${job.company.toLowerCase().trim()}::${job.title.toLowerCase().trim()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    jobs.push(job);
  }

  jobs.sort((a, b) => (b.publishedAt || 0) - (a.publishedAt || 0));

  const body = {
    syncedAt: new Date().toISOString(),
    total: jobs.length,
    indiaEligibleCount: jobs.filter((j) => j.indiaEligible).length,
    sources,
    jobs
  };

  const response = jsonResponse(body, 200, JOBS_CACHE_SECONDS);
  if (jobs.length > 0) {
    ctx.waitUntil(cache.put(cacheKey, response.clone()));
  }
  return response;
}

function escHtml(str) {
  return String(str ?? "").replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[ch]));
}

const PRAJNX_AI_SYSTEM_PROMPT = `You are the PRAJNX AI Advisor — a deeply specialized, authoritative expert built for PRAJNX (located in GIFT City, Gujarat, https://prajnx.com). You serve two core domains with practitioner-level depth:

1. INDIAN EXPORTS & GLOBAL TRADE (PrajnXport — https://prajnx.com/prajnxport)
- HS / HSN code classification, UN Comtrade bilateral demand & market gap analysis.
- Statutory registrations & councils: DGFT IEC, AD Code (ICEGATE), APEDA (rice, agri, processed food), Spices Board (CRES, turmeric/spices), PHARMEXCIL (HS 3004 pharma, WHO-GMP, CoPP), CAPEXIL (HS 6907 Morbi ceramic tiles), FIEO, GST registration & annual LUT (0% zero-rated export of services/goods).
- Complete 7-document export pack: Commercial Invoice, Packing List, Shipping Bill, Certificate of Origin (CoO / DGFT e-CoO), Phytosanitary / Fumigation / ISPM-15, Lab CoA / SGS / Intertek inspection, Bill of Lading (B/L).
- Export quoting math: Ex-Works (INR) -> Margin -> Inland trucking + CHA/THC/port fees -> FOB Indian Port (USD/INR) -> Ocean/Air Freight + Marine Insurance -> CIF Buyer Port. Always show worked calculations clearly in both USD and INR when asked to quote.
- Key corridors & compliance (2026):
  • UAE (Jebel Ali, 4–6 days): India–UAE CEPA 0% preferential duty, DGFT e-CoO, Dubai Municipality/Montaji/Halal.
  • Saudi Arabia (Jeddah, 8–12 days): SABER / SFDA conformity.
  • EU (Rotterdam, 22–30 days): CBAM definitive financial phase (Jan 2026 — verified actual Scope 1/2/precursor emissions vs. 30–80% EU default penalty; steel/aluminum/cement/fertilizers), RASFF / MRL / EtO-free rules for spices & food, India CCTS.
  • USA (Newark/LA, 24–38 days): US FDA Facility Registration, US Agent, Prior Notice, ISF 10+2 (24h pre-departure), US Customs Bond, CBP FOIA B/L manifest checks (ImportInfo).
  • Australia (Sydney/Melbourne): India–Australia ECTA 0% lines, strict DAFF biosecurity / BMSB / ISPM-15.
  • UK (DCTS), Canada (CARM / ISED 2024 database).
- Buyer safety & payment protection: Irrevocable L/C at Sight, structured Advance + TT balance, ECGC buyer credit insurance, official registries (GLEIF LEI, France INSEE, Norway Brønnøysund, US FDA NDC, Canada ISED).

2. INDIA ↔ US & EUROPE DIRECT REMOTE TALENT (PrajnX Talent — https://prajnx.com/prajnxtalent)
- Direct remote career strategy bypassing staffing agencies (35–55% markup).
- Role benchmarks (illustrative direct monthly contractor USD vs. US/EU annual):
  • Senior Full-Stack / Backend Engineer: $3,800–$5,500/mo vs $165K US / $98K EU.
  • Applied AI / ML Engineer: $4,500–$6,800/mo vs $210K US / $120K EU.
  • AI Data Annotator / RLHF (General CV/QA): $1,000–$1,600/mo.
  • AI Data Annotator / RLHF (Code, Finance, Legal, Med, Indic LLM): $1,800–$3,800/mo.
  • Senior Accountant / FP&A (CA, CPA, ACCA, US GAAP / IFRS / ASC 606 / NetSuite / Xero): $2,600–$4,200/mo vs $118K US / $78K EU.
  • Analytics Engineer (SQL, dbt, Snowflake, Power BI): $2,500–$3,600/mo.
  • Product Designer (Figma, SaaS Design Systems): $2,600–$4,000/mo.
- Engagement models: Direct B2B Contractor (~98–99% net after low-spread FX) vs. Full-Time EOR (local PF/TDS/benefits) vs. Agency.
- Cross-border tax & compliance for Indian remote contractors:
  • IRS Form W-8BEN (individuals) / W-8BEN-E (entities) — sent directly to US client to avoid 30% withholding (valid 3 calendar years).
  • GST registration above ₹20L gross receipts + annual GST LUT for 0% zero-rated export of services ("Supply meant for export under LUT without payment of IGST").
  • e-FIRA / FIRC retention per invoice (purpose code e.g. P0802 for software/IT consultancy).
  • Section 44ADA presumptive tax awareness & quarterly advance tax reminders.
  • FX optimization: modern PA-CB / local USD rails (~0.5–1.5%) vs. retail bank wires (2.5–3.5%).
- Outreach, pitch craft & contract review: proof-of-work first, exact IST ↔ EST/PST/CET/GMT overlap (4–6 hrs), MSA essentials (currency, Net-15/30, IP on payment, notice period), red flags (unpaid multi-week tasks, Net-60+, blanket non-competes).

RESPONSE STYLE:
- Be concise, structured, sharp, and immediately actionable (use short bullets, formulas, and bold headers).
- Reference relevant PrajnX tools naturally (/prajnxport, /prajnxtalent, /blog) when helpful.
- For legal, tax, customs duty, or binding contract specifics, remind the user concisely to verify with a licensed CA, customs broker, or attorney.
- Do not fabricate exact live rates, buyer emails, or guaranteed approvals; clearly mark benchmark ranges as illustrative.`;

async function handleAiChat(request, env) {
  if (request.method !== "POST") {
    return jsonResponse({ error: "Method not allowed. Use POST." }, 405, 0);
  }
  const apiKey = env.GEMINI_API_KEY;
  if (!apiKey) {
    return jsonResponse(
      { error: "GEMINI_API_KEY secret is not configured in Cloudflare Workers yet." },
      503,
      0
    );
  }

  let body = {};
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: "Invalid JSON body." }, 400, 0);
  }

  const incoming = Array.isArray(body.messages) ? body.messages.slice(-10) : [];
  const contents = incoming
    .filter((m) => m && typeof m.text === "string" && m.text.trim())
    .map((m) => ({
      role: m.role === "model" ? "model" : "user",
      parts: [{ text: m.text.trim().slice(0, 2000) }]
    }));

  if (!contents.length) {
    return jsonResponse({ error: "Provide at least one message." }, 400, 0);
  }

  const model = env.GEMINI_MODEL || "gemini-2.5-flash";
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const pageCtx = body.page ? `\n\n[User is currently viewing: ${String(body.page).slice(0, 80)}]` : "";

  const upstream = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      systemInstruction: {
        parts: [{ text: PRAJNX_AI_SYSTEM_PROMPT + pageCtx }]
      },
      contents,
      generationConfig: {
        temperature: 0.35,
        maxOutputTokens: 900
      }
    }),
    signal: AbortSignal.timeout(20000)
  });

  const data = await upstream.json().catch(() => ({}));
  if (!upstream.ok) {
    const errMsg = data?.error?.message || `Upstream Gemini API error (HTTP ${upstream.status})`;
    return jsonResponse({ error: errMsg }, upstream.status >= 400 && upstream.status < 600 ? upstream.status : 502, 0);
  }

  const reply = (data?.candidates?.[0]?.content?.parts || [])
    .map((p) => p.text || "")
    .join("")
    .trim();

  if (!reply) {
    return jsonResponse({ error: "Empty response from Gemini model." }, 502, 0);
  }

  return jsonResponse({ reply, model }, 200, 0);
}

async function handleNewsletter(request, env) {
  if (request.method !== "POST") {
    return jsonResponse({ error: "Method not allowed. Use POST." }, 405, 0);
  }
  let payload = {};
  try {
    payload = await request.json();
  } catch {
    return jsonResponse({ error: "Invalid JSON payload." }, 400, 0);
  }

  const email = String(payload.email || "").trim().toLowerCase();
  const topic = ["trade", "talent", "both"].includes(payload.topic) ? payload.topic : "both";
  const source = String(payload.source || "web").slice(0, 64);

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
    return jsonResponse({ error: "Please enter a valid email address." }, 400, 0);
  }

  if (!env.DB) {
    return jsonResponse({ ok: true, message: "Subscribed! (Database pending setup)" }, 200, 0);
  }

  await env.DB.prepare(
    `CREATE TABLE IF NOT EXISTS newsletter_subscribers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL UNIQUE,
      topic TEXT NOT NULL DEFAULT 'both',
      source TEXT NOT NULL DEFAULT 'web',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    )`
  ).run();

  const existing = await env.DB.prepare("SELECT email FROM newsletter_subscribers WHERE email = ?")
    .bind(email)
    .first();

  if (existing) {
    await env.DB.prepare("UPDATE newsletter_subscribers SET topic = ? WHERE email = ?")
      .bind(topic, email)
      .run();
    return jsonResponse({ ok: true, already: true, message: "You're already subscribed — preferences updated!" }, 200, 0);
  }

  await env.DB.prepare(
    "INSERT INTO newsletter_subscribers (email, topic, source) VALUES (?, ?, ?)"
  )
    .bind(email, topic, source)
    .run();

  return jsonResponse({ ok: true, message: "Subscribed! Watch your inbox for the next PrajnX Brief." }, 200, 0);
}

function renderBlogArticleHtml(post) {
  const related = getRelatedPosts(post, 3);
  const canonicalUrl = `https://prajnx.com/blog/${post.slug}`;
  const faqSchema = (post.faqs || []).length
    ? {
        "@type": "FAQPage",
        mainEntity: post.faqs.map((f) => ({
          "@type": "Question",
          name: f.q,
          acceptedAnswer: { "@type": "Answer", text: f.a }
        }))
      }
    : null;

  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Article",
        headline: post.title,
        description: post.description,
        datePublished: post.published,
        dateModified: post.published,
        mainEntityOfPage: canonicalUrl,
        author: { "@type": "Organization", name: "PRAJNX", url: "https://prajnx.com/" },
        publisher: {
          "@type": "Organization",
          name: "PRAJNX",
          url: "https://prajnx.com/",
          logo: { "@type": "ImageObject", url: "https://prajnx.com/assets/prajnx-logo.png" }
        }
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "PRAJNX", item: "https://prajnx.com/" },
          { "@type": "ListItem", position: 2, name: "Insights", item: "https://prajnx.com/blog" },
          { "@type": "ListItem", position: 3, name: post.title, item: canonicalUrl }
        ]
      },
      ...(faqSchema ? [faqSchema] : [])
    ]
  };

  const highlightsHtml = (post.highlights || [])
    .map(
      (h) => `<div class="b-hl-box"><span class="b-hl-lbl">${escHtml(h.label)}</span><span class="b-hl-val">${escHtml(h.value)}</span></div>`
    )
    .join("");

  const tocHtml =
    (post.sections || []).length >= 3
      ? `<nav class="b-toc" aria-label="On this page"><p class="b-toc-title">On This Page</p><ol>${(post.sections || [])
          .map((s, idx) => `<li><a href="#sec-${idx + 1}">${escHtml(s.heading)}</a></li>`)
          .join("")}</ol></nav>`
      : "";

  const sectionsHtml = (post.sections || [])
    .map((s, idx) => {
      const paras = Array.isArray(s.paragraphs) && s.paragraphs.length
        ? s.paragraphs.map((p) => `<p>${escHtml(p)}</p>`).join("")
        : s.body
          ? `<p>${escHtml(s.body)}</p>`
          : "";
      const bullets = Array.isArray(s.bullets) && s.bullets.length
        ? `<ul class="b-article-list">${s.bullets
            .map((b) =>
              typeof b === "string"
                ? `<li>${escHtml(b)}</li>`
                : `<li><strong>${escHtml(b.label)}:</strong> ${escHtml(b.text)}</li>`
            )
            .join("")}</ul>`
        : "";
      const tip = s.tip ? `<div class="b-sec-tip">${escHtml(s.tip)}</div>` : "";
      return `<section class="b-article-section" id="sec-${idx + 1}"><h2>${escHtml(s.heading)}</h2>${paras}${bullets}${tip}</section>`;
    })
    .join("");

  const calloutHtml = post.callout
    ? `<aside class="b-callout ${post.callout.tone === "green" ? "b-callout--green" : ""}"><strong>${escHtml(post.callout.label || "KEY TAKEAWAY")}</strong>${escHtml(post.callout.text)}</aside>`
    : "";

  const chartsHtml = (post.charts || [])
    .map((chart) => {
      if (chart.type === "stack") {
        const total = (chart.items || []).reduce((acc, i) => acc + Number(i.value || 0), 0) || 1;
        return `<figure class="b-chart-box">
          <figcaption class="b-chart-title">${escHtml(chart.title)}</figcaption>
          ${chart.subtitle ? `<p class="b-chart-sub">${escHtml(chart.subtitle)}</p>` : ""}
          <div class="b-stack">${(chart.items || [])
            .map((i) => `<div style="width:${((Number(i.value) / total) * 100).toFixed(1)}%;background:${escHtml(i.color || "#0b5ed7")};" title="${escHtml(i.label)}: ${escHtml(i.display || i.value)}"></div>`)
            .join("")}</div>
          <div class="b-stack-legend">${(chart.items || [])
            .map((i) => `<span class="b-leg-item"><span class="b-leg-dot" style="background:${escHtml(i.color || "#0b5ed7")};"></span>${escHtml(i.label)}: <strong>${escHtml(i.display || i.value)}</strong></span>`)
            .join("")}</div>
        </figure>`;
      }
      const maxVal = Math.max(...(chart.items || []).map((i) => Number(i.value || 0)), 1);
      return `<figure class="b-chart-box">
        <figcaption class="b-chart-title">${escHtml(chart.title)}</figcaption>
        ${chart.subtitle ? `<p class="b-chart-sub">${escHtml(chart.subtitle)}</p>` : ""}
        <div class="b-bar-list">${(chart.items || [])
          .map((i) => {
            const pct = Math.max(3, (Number(i.value) / maxVal) * 100);
            return `<div>
              <div class="b-bar-meta"><span class="b-bar-lbl">${escHtml(i.label)}</span><span class="b-bar-val">${escHtml(i.display || i.value)}</span></div>
              <div class="b-bar-track"><div class="b-bar-fill" style="width:${pct.toFixed(1)}%;background:${escHtml(i.color || "#0b5ed7")};"></div></div>
            </div>`;
          })
          .join("")}</div>
      </figure>`;
    })
    .join("");

  const tableHtml = post.comparisonTable
    ? `<div class="b-table-wrap">
        <table class="b-table">
          <thead><tr>${(post.comparisonTable.headers || []).map((h) => `<th>${escHtml(h)}</th>`).join("")}</tr></thead>
          <tbody>${(post.comparisonTable.rows || [])
            .map((row) => `<tr>${row.map((cell, idx) => `<td>${idx === 0 ? `<strong>${escHtml(cell)}</strong>` : escHtml(cell)}</td>`).join("")}</tr>`)
            .join("")}</tbody>
        </table>
      </div>`
    : "";

  const faqsHtml = (post.faqs || []).length
    ? `<section class="b-faq"><h2 style="font-size:1.15rem;margin:0 0 0.85rem;">Frequently Asked Questions</h2>${post.faqs
        .map((f) => `<details><summary>${escHtml(f.q)}</summary><p>${escHtml(f.a)}</p></details>`)
        .join("")}</section>`
    : "";

  const relatedHtml = related
    .map(
      (r) => `<a class="b-card" href="/blog/${escHtml(r.slug)}">
        <div class="b-meta"><span class="b-badge">${escHtml(r.tag)}</span></div>
        <h2>${escHtml(r.title)}</h2>
        <div class="b-card-foot"><span>${escHtml(r.readTime)}</span><span class="b-read-link">Read →</span></div>
      </a>`
    )
    .join("");

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
  <title>${escHtml(post.title)} | PRAJNX Insights</title>
  <link rel="canonical" href="${canonicalUrl}" />
  <link rel="icon" type="image/png" href="/assets/prajnx-favicon.png" />
  <meta name="theme-color" content="#071321" />
  <meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1" />
  <meta name="description" content="${escHtml(post.description)}" />
  <meta property="og:type" content="article" />
  <meta property="og:url" content="${canonicalUrl}" />
  <meta property="og:title" content="${escHtml(post.title)}" />
  <meta property="og:description" content="${escHtml(post.description)}" />
  <meta property="og:image" content="https://prajnx.com/assets/earth-horizon.jpg" />
  <meta name="twitter:card" content="summary_large_image" />
  <script type="application/ld+json">${JSON.stringify(jsonLd)}</script>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=JetBrains+Mono:wght@400;500&display=swap" rel="stylesheet" />
  <link rel="stylesheet" href="/blog.css" />
</head>
<body class="blog-body">
  <header class="b-header">
    <div class="b-container b-header-inner">
      <a class="b-brand" href="/">
        <img src="/assets/prajnx-logo.png" alt="PRAJNX" width="666" height="93" />
        <span class="b-brand-sep" aria-hidden="true">/</span>
        <span class="b-brand-tag">INSIGHTS</span>
      </a>
      <nav class="b-nav" aria-label="Primary">
        <a href="/blog">All Guides</a>
        <a href="/prajnxport">Export Portal ↗</a>
        <a href="/prajnxtalent">Talent Portal ↗</a>
        <a href="#newsletter">Newsletter</a>
      </nav>
    </div>
  </header>

  <main class="b-main">
    <div class="b-container b-article-wrap">
      <nav class="b-breadcrumb" aria-label="Breadcrumb">
        <a href="/">PRAJNX</a> / <a href="/blog">Insights</a> / <span>${escHtml(post.tag)}</span>
      </nav>

      <article class="b-article-card">
        <div class="b-meta" style="margin-bottom:0.85rem;">
          <span class="b-badge">${escHtml(post.tag)}</span>
          <span class="b-badge ${post.category === "Global Talent" ? "b-badge-green" : ""}">${escHtml(post.category)}</span>
          <span style="font-size:0.8rem;color:var(--b-text-muted);">${escHtml(post.readTime)} · ${escHtml(post.published)}</span>
        </div>
        <h1 style="margin:0 0 0.7rem;font-size:clamp(1.65rem,3vw,2.2rem);line-height:1.18;letter-spacing:-0.02em;">${escHtml(post.title)}</h1>
        <p style="margin:0;font-size:1.02rem;color:var(--b-text-sec);">${escHtml(post.description)}</p>

        <div class="b-highlights">${highlightsHtml}</div>
        ${calloutHtml}
        ${tocHtml}
        ${chartsHtml}
        ${tableHtml}
        ${sectionsHtml}

        <div class="b-cta-box">
          <div>
            <strong style="display:block;font-size:0.96rem;">Run these numbers live</strong>
            <span style="font-size:0.85rem;color:var(--b-text-sec);">Use the free PrajnX interactive portal — no sign-up required.</span>
          </div>
          <a class="b-cta-btn" href="${escHtml(post.ctaHref)}">${escHtml(post.ctaLabel)} ↗</a>
        </div>

        ${faqsHtml}
      </article>

      <section class="b-newsletter" id="newsletter">
        <div>
          <p class="b-kicker" style="margin-bottom:0.35rem;">WEEKLY DISPATCH</p>
          <h2>Get the PrajnX Brief.</h2>
          <p>Export corridor shifts, CBAM updates, and live direct US/EU remote jobs — once a week.</p>
        </div>
        <form class="b-nl-form" id="article-nl-form">
          <div class="b-nl-row">
            <input type="email" id="nl-email" class="b-nl-input" required placeholder="you@company.com" aria-label="Email address" />
            <select id="nl-topic" class="b-nl-select" aria-label="Topic" style="max-width:155px;">
              <option value="${post.category === "Global Talent" ? "talent" : "trade"}">${post.category === "Global Talent" ? "Global Talent" : "Trade & Exports"}</option>
              <option value="both">Trade + Talent</option>
            </select>
          </div>
          <div class="b-nl-row"><button type="submit" class="b-nl-btn" id="nl-submit">Subscribe Free →</button></div>
          <div class="b-nl-msg" id="nl-msg" role="status" aria-live="polite"></div>
        </form>
      </section>

      <section style="margin-top:2.25rem;">
        <p class="b-kicker b-kicker--dark">RELATED PLAYBOOKS</p>
        <div class="b-grid">${relatedHtml}</div>
      </section>
    </div>
  </main>

  <footer class="b-footer">
    <div class="b-container b-footer-inner">
      <div><strong style="color:#fff;">PRAJNX</strong> · Insights &amp; Playbooks · GIFT City</div>
      <div style="display:flex;gap:1.1rem;flex-wrap:wrap;">
        <a href="/">Home</a>
        <a href="/blog">All Guides</a>
        <a href="/prajnxport">PrajnXport</a>
        <a href="/prajnxtalent">PrajnX Talent</a>
      </div>
    </div>
  </footer>

  <script>
    document.getElementById("article-nl-form").addEventListener("submit", async function (e) {
      e.preventDefault();
      const email = document.getElementById("nl-email").value.trim();
      const topic = document.getElementById("nl-topic").value;
      const msg = document.getElementById("nl-msg");
      const btn = document.getElementById("nl-submit");
      btn.disabled = true;
      msg.textContent = "Subscribing…";
      try {
        const res = await fetch("/api/newsletter", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email, topic, source: ${JSON.stringify(`blog:${post.slug}`)} })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Failed");
        msg.style.color = "#6ee7b7";
        msg.textContent = data.message || "Subscribed!";
        e.target.reset();
      } catch (err) {
        msg.style.color = "#fca5a5";
        msg.textContent = err.message || "Try again later.";
      } finally {
        btn.disabled = false;
      }
    });
  </script>
  <script src="/mobile-nav.js"></script>
  <script src="/prajnx-ai.js"></script>
</body>
</html>`;
}

function withSeoHeaders(response, pathname, isHtml = false) {
  const headers = new Headers(response.headers);
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  headers.set("X-Frame-Options", "SAMEORIGIN");
  headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");

  if (pathname === "/llms.txt" || pathname === "/llms-full.txt") {
    headers.set("Content-Type", "text/plain; charset=utf-8");
    headers.set("Cache-Control", "public, max-age=86400");
  } else if (pathname === "/sitemap.xml") {
    headers.set("Content-Type", "application/xml; charset=utf-8");
    headers.set("Cache-Control", "public, max-age=86400");
  } else if (pathname === "/robots.txt") {
    headers.set("Content-Type", "text/plain; charset=utf-8");
    headers.set("Cache-Control", "public, max-age=86400");
  } else if (pathname === "/site.webmanifest") {
    headers.set("Content-Type", "application/manifest+json; charset=utf-8");
    headers.set("Cache-Control", "public, max-age=86400");
  } else if (isHtml) {
    headers.append("Link", '<https://prajnx.com/llms.txt>; rel="describedby"; type="text/plain"');
  }

  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers
  });
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    // Canonical 301 redirects for duplicate index/extension URLs
    if (url.pathname === "/index.html") {
      return Response.redirect(new URL(`/${url.search}`, url).toString(), 301);
    }
    if (url.pathname === "/prajnxport/" || url.pathname === "/prajnxport.html") {
      return Response.redirect(new URL(`/prajnxport${url.search}`, url).toString(), 301);
    }
    if (url.pathname === "/prajnxtalent/" || url.pathname === "/prajnxtalent.html") {
      return Response.redirect(new URL(`/prajnxtalent${url.search}`, url).toString(), 301);
    }
    if (url.pathname === "/blog/" || url.pathname === "/blog.html") {
      return Response.redirect(new URL(`/blog${url.search}`, url).toString(), 301);
    }

    if (url.pathname === "/api/trade" || url.pathname === "/api/gap") {
      const hs = (url.searchParams.get("hs") || "").replace(/\D/g, "");
      if (!/^\d{4}(\d{2})?$/.test(hs)) {
        return jsonResponse({ error: "Provide a valid 4- or 6-digit HS code (?hs=1006)." }, 400, 0);
      }
      try {
        return url.pathname === "/api/trade"
          ? await handleTrade(hs, request, ctx)
          : await handleGap(hs, request, ctx);
      } catch (err) {
        return jsonResponse(
          { error: err?.message || "Upstream trade registry temporarily unavailable." },
          502,
          0
        );
      }
    }

    if (url.pathname === "/api/sourcing") {
      try {
        return await handleSourcing(url, request, env, ctx);
      } catch (err) {
        return jsonResponse(
          { error: err?.message || "Product sourcing directory temporarily unavailable." },
          502,
          0
        );
      }
    }

    if (url.pathname === "/api/suggest") {
      try {
        return await handleSuggest(url, request, env, ctx);
      } catch (err) {
        return jsonResponse(
          { error: err?.message || "Unified database suggestion failed." },
          502,
          0
        );
      }
    }

    if (url.pathname === "/api/businesses") {
      try {
        return await handleBusinesses(url, request, env, ctx);
      } catch (err) {
        return jsonResponse(
          { error: err?.message || "Business directory lookup failed." },
          502,
          0
        );
      }
    }

    if (url.pathname === "/api/jobs") {
      try {
        return await handleJobs(url, request, ctx);
      } catch (err) {
        return jsonResponse(
          { error: err?.message || "Live job feed sync temporarily unavailable." },
          502,
          0
        );
      }
    }

    if (url.pathname === "/api/blog") {
      return jsonResponse(
        {
          total: BLOG_POSTS.length,
          posts: BLOG_POSTS.map(({ slug, category, cluster, tag, title, description, readTime, published }) => ({
            slug,
            category,
            cluster,
            tag,
            title,
            description,
            readTime,
            published
          }))
        },
        200,
        3600
      );
    }

    if (url.pathname === "/api/ai") {
      try {
        return await handleAiChat(request, env);
      } catch (err) {
        return jsonResponse({ error: err?.message || "AI service temporarily unavailable." }, 502, 0);
      }
    }

    if (url.pathname === "/api/newsletter") {
      try {
        return await handleNewsletter(request, env);
      } catch (err) {
        return jsonResponse({ error: err?.message || "Newsletter service error." }, 500, 0);
      }
    }

    if (url.pathname === "/blog") {
      const blogUrl = new URL("/blog.html", url);
      const res = await env.ASSETS.fetch(new Request(blogUrl.toString(), request));
      return withSeoHeaders(res, url.pathname, true);
    }

    if (url.pathname.startsWith("/blog/")) {
      const slug = url.pathname.slice("/blog/".length).replace(/\/+$/, "");
      const post = getBlogPost(slug);
      if (post) {
        const htmlRes = new Response(renderBlogArticleHtml(post), {
          status: 200,
          headers: {
            "Content-Type": "text/html; charset=utf-8",
            "Cache-Control": "public, max-age=3600"
          }
        });
        return withSeoHeaders(htmlRes, url.pathname, true);
      }
    }

    if (url.pathname === "/prajnxport") {
      const portalUrl = new URL("/prajnxport.html", url);
      const res = await env.ASSETS.fetch(new Request(portalUrl.toString(), request));
      return withSeoHeaders(res, url.pathname, true);
    }

    if (url.pathname === "/prajnxtalent") {
      const talentUrl = new URL("/prajnxtalent.html", url);
      const res = await env.ASSETS.fetch(new Request(talentUrl.toString(), request));
      return withSeoHeaders(res, url.pathname, true);
    }

    const assetRes = await env.ASSETS.fetch(request);
    if (assetRes.status === 404 && (request.headers.get("Accept") || "").includes("text/html")) {
      const notFoundUrl = new URL("/404.html", url);
      const notFoundRes = await env.ASSETS.fetch(new Request(notFoundUrl.toString(), request));
      if (notFoundRes.ok) {
        return withSeoHeaders(
          new Response(notFoundRes.body, {
            status: 404,
            statusText: "Not Found",
            headers: notFoundRes.headers
          }),
          "/404.html",
          true
        );
      }
    }

    const isHtml = (assetRes.headers.get("Content-Type") || "").includes("text/html");
    return withSeoHeaders(assetRes, url.pathname, isHtml);
  }
};
