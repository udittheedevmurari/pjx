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

async function fetchSecEdgarEntities(q, ctx) {
  const safeQ = q.trim().toLowerCase();
  if (safeQ.length < 2) return [];
  const cache = caches.default;
  const cacheKey = new Request("https://prajnx.cache/sec-company-tickers-v1");
  let data = null;
  const cached = await cache.match(cacheKey);
  if (cached) {
    try {
      data = await cached.json();
    } catch {
      data = null;
    }
  }
  if (!data) {
    const res = await fetch("https://www.sec.gov/files/company_tickers.json", {
      headers: {
        Accept: "application/json",
        "User-Agent": "PrajnX Research admin@prajnx.com"
      },
      signal: AbortSignal.timeout(6000)
    });
    if (!res.ok) return [];
    data = await res.json();
    if (ctx && data && typeof data === "object") {
      ctx.waitUntil(
        cache.put(
          cacheKey,
          new Response(JSON.stringify(data), {
            headers: {
              "Content-Type": "application/json",
              "Cache-Control": "public, max-age=86400"
            }
          })
        )
      );
    }
  }
  const tokens = safeQ.split(/\s+/).filter((t) => t.length >= 2);
  const matches = [];
  for (const row of Object.values(data || {})) {
    if (!row || !row.title) continue;
    const titleLow = String(row.title).toLowerCase();
    const tickerLow = String(row.ticker || "").toLowerCase();
    if (tickerLow === safeQ || titleLow.includes(safeQ) || (tokens.length && tokens.every((t) => titleLow.includes(t)))) {
      const cikStr = String(row.cik_str || "").padStart(10, "0");
      matches.push({
        name: row.title,
        registry: "US SEC EDGAR",
        regId: `CIK ${cikStr}${row.ticker ? ` · ${row.ticker}` : ""}`,
        country: "US",
        city: "",
        region: "United States (Public Co.)",
        postal: "",
        status: "SEC FILER",
        category: "US PUBLIC CORP",
        verifyUrl: `https://www.sec.gov/edgar/browse/?CIK=${cikStr}`
      });
      if (matches.length >= 10) break;
    }
  }
  return matches;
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
      `/api/businesses?v=3&scope=${scope}&q=${encodeURIComponent(q)}&hs=${hs}&state=${encodeURIComponent(state)}&district=${encodeURIComponent(district)}&origin=${origin}&country=${country}&page=${page}`,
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
          source: "GLEIF Global LEI + SEC EDGAR + France INSEE + Norway Brreg + US FDA",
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
      tasks.push(fetchSecEdgarEntities(q, ctx));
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
        source: "Live Registry Proxy · GLEIF (Global), US SEC EDGAR, France INSEE, Norway Brønnøysund & US FDA"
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

const FX_FALLBACK_RATES = {
  USD: 1,
  INR: 92.89,
  EUR: 0.935,
  GBP: 0.783,
  AUD: 1.535,
  CAD: 1.436,
  JPY: 161.95,
  SGD: 1.299,
  AED: 3.6725
};

async function handleFx(url, request, ctx) {
  const refresh = url.searchParams.get("refresh") === "1";
  const cache = caches.default;
  const cacheKey = new Request("https://prajnx.cache/api/fx?v=1");
  if (!refresh) {
    const cached = await cache.match(cacheKey);
    if (cached) return cached;
  }

  let live = false;
  let date = new Date().toISOString().slice(0, 10);
  let rates = { ...FX_FALLBACK_RATES };

  const remote = await fetchJsonSafe(
    "https://api.frankfurter.dev/v1/latest?base=USD&symbols=INR,EUR,GBP,AUD,CAD,JPY,SGD"
  );
  if (remote && remote.rates && Number(remote.rates.INR) > 0) {
    live = true;
    date = remote.date || date;
    rates = {
      USD: 1,
      ...remote.rates,
      AED: 3.6725
    };
  }

  const inr = Number(rates.INR) || FX_FALLBACK_RATES.INR;
  const inrPer = {
    USD: Number(inr.toFixed(2)),
    EUR: Number((inr / (Number(rates.EUR) || FX_FALLBACK_RATES.EUR)).toFixed(2)),
    GBP: Number((inr / (Number(rates.GBP) || FX_FALLBACK_RATES.GBP)).toFixed(2)),
    AED: Number((inr / 3.6725).toFixed(2)),
    AUD: Number((inr / (Number(rates.AUD) || FX_FALLBACK_RATES.AUD)).toFixed(2)),
    CAD: Number((inr / (Number(rates.CAD) || FX_FALLBACK_RATES.CAD)).toFixed(2)),
    SGD: Number((inr / (Number(rates.SGD) || FX_FALLBACK_RATES.SGD)).toFixed(2))
  };

  const response = jsonResponse(
    {
      live,
      date,
      base: "USD",
      rates,
      inrPer,
      source: live
        ? "European Central Bank via Frankfurter (CBUAE peg for AED)"
        : "ECB Reference Baseline (Fallback)"
    },
    200,
    live ? 21600 : 300
  );
  if (live) {
    ctx.waitUntil(cache.put(cacheKey, response.clone()));
  }
  return response;
}

const FREE_WEBMAIL_DOMAINS = new Set([
  "gmail.com", "googlemail.com", "yahoo.com", "yahoo.co.in", "ymail.com",
  "hotmail.com", "outlook.com", "live.com", "msn.com", "icloud.com", "me.com",
  "proton.me", "protonmail.com", "aol.com", "rediffmail.com", "mail.com", "zoho.com"
]);

function extractDomainFromInput(raw) {
  let s = String(raw || "").trim().toLowerCase();
  if (s.includes("@")) s = s.split("@").pop() || "";
  s = s.replace(/^https?:\/\//, "").split(/[/?#:\s]/)[0].replace(/^www\./, "");
  return /^[a-z0-9][a-z0-9.-]*\.[a-z]{2,}$/.test(s) ? s : "";
}

async function fetchDohJson(name, type) {
  const res = await fetch(
    `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(name)}&type=${type}`,
    {
      headers: { Accept: "application/dns-json" },
      signal: AbortSignal.timeout(5000)
    }
  );
  if (!res.ok) return null;
  return res.json();
}

async function handleDomainCheck(url, request, ctx) {
  const raw = cleanText(url.searchParams.get("domain") || url.searchParams.get("q"), 140);
  const domain = extractDomainFromInput(raw);
  if (!domain) {
    return jsonResponse({ error: "Enter a valid buyer email (e.g. buyer@company.com) or domain (company.com)." }, 400, 0);
  }

  if (FREE_WEBMAIL_DOMAINS.has(domain)) {
    return jsonResponse(
      {
        domain,
        isFreeWebmail: true,
        riskLevel: "caution",
        verdict: "FREE WEBMAIL PROVIDER — Not a Corporate Domain",
        note: `@${domain} is a free consumer webmail service. Require official company registration (GLEIF/INSEE), corporate email confirmation, and L/C before dispatch.`,
        mxValid: true,
        spfValid: true,
        dmarcValid: true,
        ageDays: null
      },
      200,
      86400
    );
  }

  const cache = caches.default;
  const cacheKey = new Request(`https://prajnx.cache/api/domain-check?v=1&d=${encodeURIComponent(domain)}`);
  const cached = await cache.match(cacheKey);
  if (cached) return cached;

  const [mxRes, txtRes, dmarcRes, rdapRes] = await Promise.allSettled([
    fetchDohJson(domain, "MX"),
    fetchDohJson(domain, "TXT"),
    fetchDohJson(`_dmarc.${domain}`, "TXT"),
    fetchJsonSafe(`https://rdap.org/domain/${encodeURIComponent(domain)}`)
  ]);

  const mxAnswers = mxRes.status === "fulfilled" && Array.isArray(mxRes.value?.Answer) ? mxRes.value.Answer : [];
  const mxHosts = mxAnswers.map((a) => String(a.data || "").replace(/^\d+\s+/, "").replace(/\.$/, "")).filter(Boolean);
  const txtAnswers = txtRes.status === "fulfilled" && Array.isArray(txtRes.value?.Answer) ? txtRes.value.Answer : [];
  const spfValid = txtAnswers.some((a) => /v=spf1/i.test(String(a.data || "")));
  const dmarcAnswers = dmarcRes.status === "fulfilled" && Array.isArray(dmarcRes.value?.Answer) ? dmarcRes.value.Answer : [];
  const dmarcValid = dmarcAnswers.some((a) => /v=dmarc1/i.test(String(a.data || "")));

  let createdIso = "";
  let ageDays = null;
  let registrar = "";
  if (rdapRes.status === "fulfilled" && rdapRes.value) {
    const events = Array.isArray(rdapRes.value.events) ? rdapRes.value.events : [];
    const regEv = events.find((e) => /registration/i.test(String(e.eventAction || "")));
    if (regEv?.eventDate) {
      createdIso = String(regEv.eventDate).slice(0, 10);
      const ms = Date.parse(regEv.eventDate);
      if (Number.isFinite(ms)) {
        ageDays = Math.max(0, Math.floor((Date.now() - ms) / 86400000));
      }
    }
    const entities = Array.isArray(rdapRes.value.entities) ? rdapRes.value.entities : [];
    const regEnt = entities.find((e) => Array.isArray(e.roles) && e.roles.includes("registrar"));
    const vcard = regEnt?.vcardArray?.[1];
    const fn = Array.isArray(vcard) ? vcard.find((row) => row[0] === "fn") : null;
    if (fn && fn[3]) registrar = String(fn[3]);
  }

  let riskLevel = "safe";
  let verdict = "CORPORATE DOMAIN VERIFIED";
  if (mxHosts.length === 0) {
    riskLevel = "high";
    verdict = "NO ACTIVE MAIL SERVER (MX) — Domain Cannot Receive Official Email";
  } else if (ageDays !== null && ageDays < 90) {
    riskLevel = "high";
    verdict = `HIGH RISK — Brand New Domain (${ageDays} days old)`;
  } else if (ageDays !== null && ageDays < 365) {
    riskLevel = "caution";
    verdict = `CAUTION — Young Domain (${ageDays} days old)`;
  } else if (!spfValid || !dmarcValid) {
    riskLevel = "caution";
    verdict = "ACTIVE DOMAIN — Weak Anti-Spoofing (Missing SPF/DMARC)";
  }

  const response = jsonResponse(
    {
      domain,
      isFreeWebmail: false,
      riskLevel,
      verdict,
      mxValid: mxHosts.length > 0,
      mxHosts: mxHosts.slice(0, 4),
      spfValid,
      dmarcValid,
      createdIso,
      ageDays,
      ageYears: ageDays !== null ? Number((ageDays / 365.25).toFixed(1)) : null,
      registrar,
      source: "Cloudflare DoH DNS + RDAP Global Registry"
    },
    200,
    43200
  );
  ctx.waitUntil(cache.put(cacheKey, response.clone()));
  return response;
}

const SANCTIONS_GENERIC_TOKENS = new Set([
  "llc", "ltd", "limited", "inc", "incorporated", "corp", "corporation", "co", "company",
  "gmbh", "sarl", "sas", "bv", "nv", "plc", "pte", "pvt", "private", "public", "sa", "ag",
  "trading", "traders", "trade", "international", "global", "enterprises", "enterprise",
  "industries", "industry", "exports", "export", "imports", "import", "group", "holdings",
  "services", "solutions", "logistics", "foods", "food", "textiles", "pharma", "demo", "test"
]);

async function handleSanctions(url, request, ctx) {
  const q = cleanText(url.searchParams.get("q"), 100);
  if (q.length < 2) {
    return jsonResponse({ error: "Enter at least 2 characters to screen against sanctions lists." }, 400, 0);
  }

  const cache = caches.default;
  const cacheKey = new Request(`https://prajnx.cache/api/sanctions?v=2&q=${encodeURIComponent(q.toLowerCase())}`);
  const cached = await cache.match(cacheKey);
  if (cached) return cached;

  const raw = await fetchJsonSafe(
    `https://api.sanctions.network/rpc/search_sanctions?name=${encodeURIComponent(q)}`
  );
  if (!Array.isArray(raw)) {
    return jsonResponse(
      { error: "Sanctions watchlist service temporarily unreachable. Verify manually via OFAC / EU Sanctions Map." },
      502,
      0
    );
  }

  const normQuery = q.toLowerCase().replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
  const allTokens = normQuery.split(" ").filter((t) => t.length >= 2);
  const distinctiveTokens = allTokens.filter((t) => !SANCTIONS_GENERIC_TOKENS.has(t));
  const matchTokens = distinctiveTokens.length ? distinctiveTokens : allTokens;

  const filteredRaw = raw.filter((row) => {
    const names = Array.isArray(row.names) ? row.names : [];
    return names.some((n) => {
      const normName = String(n || "").toLowerCase().replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
      if (!normName) return false;
      if (normQuery.length >= 4 && normName.includes(normQuery)) return true;
      return matchTokens.length > 0 && matchTokens.every((tok) => normName.includes(tok));
    });
  });

  const sourceBreakdown = {};
  const matches = filteredRaw.map((row) => {
    const src = String(row.source || "watchlist").toUpperCase();
    sourceBreakdown[src] = (sourceBreakdown[src] || 0) + 1;
    return {
      id: row.id || row.source_id || "",
      source: src,
      sourceId: row.source_id || "",
      targetType: row.target_type || "entity",
      names: Array.isArray(row.names) ? row.names.slice(0, 6) : [],
      positions: Array.isArray(row.positions) ? row.positions.slice(0, 3) : [],
      remarks: row.remarks || "",
      listedOn: row.listed_on || (row.created_at ? String(row.created_at).slice(0, 10) : "")
    };
  });

  const response = jsonResponse(
    {
      query: q,
      checkedAt: new Date().toISOString(),
      cleared: matches.length === 0,
      count: matches.length,
      rawCandidateCount: raw.length,
      matches: matches.slice(0, 12),
      sourceBreakdown,
      listsCovered: ["OFAC SDN (US)", "UN Consolidated", "EU Financial Sanctions", "UK OFSI"],
      source: "Sanctions.network Open Watchlist Index"
    },
    200,
    3600
  );
  ctx.waitUntil(cache.put(cacheKey, response.clone()));
  return response;
}

function getChapterTariffProfile(hs4) {
  const ch = Number.parseInt(String(hs4 || "1006").slice(0, 2), 10) || 10;
  // Illustrative chapter-level India RoDTEP, Drawback & key FTA / MFN regimes
  if (ch >= 1 && ch <= 24) {
    // Agri, Rice, Spices, Food, Honey
    const isRice = String(hs4) === "1006";
    const isSpiceOrHoney = ch === 9 || ch === 4;
    return {
      sector: "Agri, Spices & Processed Food",
      rodtepRate: isRice ? "Exempt / Verify DGFT Cap" : isSpiceOrHoney ? "1.0% – 1.7% (RoDTEP)" : "0.7% – 2.1% (RoDTEP)",
      rodtepPctNum: isRice ? 0 : 1.2,
      dbkRate: "0.15% – 1.0% (All-Industry DBK)",
      aeCepa: isRice ? "0%–5% (Check rice TRQ / quota)" : "0%–5% CEPA Preferential",
      auEcta: isSpiceOrHoney ? "0% (IndAus ECTA)" : "0%–5% (Verify quarantine)",
      usRegime: "0%–6.4% MFN · US FDA Prior Notice",
      usCnAdvantage: "China goods face +10%–25% Sec 301 / IEEPA differential",
      euRegime: "EU MFN / GSP · Strict RASFF MRL ≤0.01 ppm",
      jpCepa: "0%–8.5% India–Japan CEPA phased"
    };
  }
  if (ch >= 28 && ch <= 40) {
    // Chemicals, Pharma, Plastics
    const isPharma = ch === 30;
    return {
      sector: isPharma ? "Pharmaceuticals & Formulations" : "Chemicals & Plastics",
      rodtepRate: isPharma ? "0.7% – 1.2% (RoDTEP)" : "0.8% – 1.6% (RoDTEP)",
      rodtepPctNum: isPharma ? 0.9 : 1.1,
      dbkRate: "1.1% – 2.2% (DBK)",
      aeCepa: "0% (India–UAE CEPA Zero Duty)",
      auEcta: "0% (IndAus ECTA Zero Duty)",
      usRegime: isPharma ? "0% MFN (Generics duty-free · US FDA ANDA)" : "3.7%–6.5% MFN (TSCA)",
      usCnAdvantage: "India avoids 7.5%–25% US Sec 301 China chemical/API surcharges",
      euRegime: isPharma ? "0% MFN · EU GMP / QP" : "3%–6.5% MFN · EU REACH mandatory",
      jpCepa: "0%–3.9% India–Japan CEPA"
    };
  }
  if (ch >= 41 && ch <= 43 || ch === 64) {
    // Leather & Footwear
    return {
      sector: "Leather Goods & Footwear",
      rodtepRate: "1.6% – 2.7% (RoDTEP)",
      rodtepPctNum: 2.0,
      dbkRate: "1.8% – 3.8% (DBK)",
      aeCepa: "0% (India–UAE CEPA Zero Duty vs 5% MFN)",
      auEcta: "0% (IndAus ECTA Zero Duty vs 5% MFN)",
      usRegime: "5.3%–17.6% MFN (Line-specific)",
      usCnAdvantage: "India enjoys +15%–25% duty advantage vs Chinese leather/footwear",
      euRegime: "2.4%–4.7% GSP Reduced (REACH Cr-VI ≤3 mg/kg)",
      jpCepa: "Phased CEPA quota reduction (Check leather footwear TRQ)"
    };
  }
  if (ch >= 50 && ch <= 63) {
    // Textiles & Apparel
    return {
      sector: "Textiles & Apparel (RoSCTL / RoDTEP)",
      rodtepRate: ch >= 61 ? "2.4% – 4.3% (RoSCTL Apparel Rebate)" : "1.4% – 2.6% (RoDTEP Textiles)",
      rodtepPctNum: ch >= 61 ? 3.2 : 1.8,
      dbkRate: "1.5% – 2.6% (DBK)",
      aeCepa: "0% (India–UAE CEPA Zero Duty vs 5% MFN)",
      auEcta: "0% (IndAus ECTA Zero Duty vs 5% MFN)",
      usRegime: "8.4%–16.5% MFN (Fiber-dependent · FTC/CPSIA)",
      usCnAdvantage: "India holds +7.5%–25% Sec 301 advantage over China apparel/home textiles",
      euRegime: "6.4%–9.6% EU Standard GSP (20% cut vs 12% MFN · AZO-free)",
      jpCepa: "0% (India–Japan CEPA with Yarn-Forward / double transformation RoO)"
    };
  }
  if (ch >= 68 && ch <= 71) {
    // Ceramics, Glass, Gems & Jewelry
    return {
      sector: ch === 71 ? "Gems & Jewellery" : "Ceramic Tiles, Stone & Glass",
      rodtepRate: ch === 71 ? "0.01% – 0.5% (RoDTEP)" : "1.0% – 2.1% (RoDTEP)",
      rodtepPctNum: ch === 71 ? 0.3 : 1.4,
      dbkRate: ch === 71 ? "Verify Diamond/Gold scheme" : "1.4% – 2.0% (DBK)",
      aeCepa: ch === 71 ? "0%–1% CEPA Special Rate" : "0% (India–UAE CEPA Zero Duty)",
      auEcta: "0% (IndAus ECTA Zero Duty)",
      usRegime: ch === 71 ? "0%–5.5% MFN (FTC Marking)" : "4%–8.5% MFN (Check AD/CVD orders)",
      usCnAdvantage: "China ceramics & stone carry steep US Sec 301 + AD/CVD duties (100%+)",
      euRegime: "0%–5% MFN/GSP · CE EN-14411 (for ceramic tiles)",
      jpCepa: "0% (India–Japan CEPA)"
    };
  }
  if (ch >= 72 && ch <= 83) {
    // Iron, Steel, Aluminium, Brass Hardware
    const cbam = ch === 72 || ch === 73 || ch === 76;
    return {
      sector: cbam ? "Metals & Engineering (EU CBAM Scope)" : "Brass, Copper & Metal Artware",
      rodtepRate: "0.7% – 1.9% (RoDTEP)",
      rodtepPctNum: 1.1,
      dbkRate: "1.4% – 2.4% (DBK)",
      aeCepa: "0% (India–UAE CEPA Zero Duty vs 5% MFN)",
      auEcta: "0% (IndAus ECTA Zero Duty vs 5% MFN)",
      usRegime: cbam ? "0%–3.5% MFN + Sec 232 Steel/Alu checks" : "2.5%–5.7% MFN",
      usCnAdvantage: "China metal hardware faces +25% US Sec 301 surcharge vs India",
      euRegime: cbam ? "0%–4% MFN + 2026 CBAM CO₂ Certificate Cost!" : "1.7%–3.7% MFN / GSP",
      jpCepa: "0%–2.1% India–Japan CEPA"
    };
  }
  // Chapters 84-97: Machinery, Auto Parts, Electronics, Misc
  return {
    sector: "Engineering, Auto Components & Electronics",
    rodtepRate: "0.5% – 1.5% (RoDTEP)",
    rodtepPctNum: 1.0,
    dbkRate: "1.3% – 2.3% (DBK)",
    aeCepa: "0% (India–UAE CEPA Zero Duty vs 5% MFN)",
    auEcta: "0% (IndAus ECTA Zero Duty vs 5% MFN)",
    usRegime: "0%–2.5% MFN (DOT/UL/FCC per item)",
    usCnAdvantage: "India avoids 25%–50% US Sec 301 EV/auto/machinery duties on China",
    euRegime: "0%–4.5% MFN/GSP (CE / RoHS / REACH)",
    jpCepa: "0% (India–Japan CEPA)"
  };
}

function extractUkMeasureRate(measures, byId, predicate) {
  for (const m of measures) {
    const rel = m.relationships || {};
    const geoId = rel.geographical_area?.data?.id;
    const mtypeId = rel.measure_type?.data?.id;
    const dutyId = rel.duty_expression?.data?.id;
    const geo = byId.get(`geographical_area::${geoId}`)?.attributes || {};
    const mtype = byId.get(`measure_type::${mtypeId}`)?.attributes || {};
    const duty = byId.get(`duty_expression::${dutyId}`)?.attributes || {};
    if (predicate({ geoId, geo, mtype, duty })) {
      return {
        duty: String(duty.base || duty.formatted_base || "Check UK Tariff").replace(/<[^>]+>/g, "").trim() || "0.00 %",
        geoDesc: geo.description || geoId || "",
        measureType: mtype.description || ""
      };
    }
  }
  return null;
}

const DEST_TO_WB_ISO3 = {
  AE: "ARE", US: "USA", UK: "GBR", EU: "NLD", AU: "AUS",
  SA: "SAU", CA: "CAN", SG: "SGP", CH: "CHE", JP: "JPN", NG: "NGA"
};

async function fetchWorldBankLpi(dest) {
  const iso3 = DEST_TO_WB_ISO3[dest] || "ARE";
  try {
    const res = await fetchJsonSafe(
      `https://api.worldbank.org/v2/country/${iso3}/indicator/LP.LPI.OVRL.XQ?format=json&mrnev=1`
    );
    const rec = Array.isArray(res) && Array.isArray(res[1]) ? res[1][0] : null;
    if (rec && rec.value != null) {
      return {
        live: true,
        score: Number(Number(rec.value).toFixed(2)),
        year: String(rec.date || "2022"),
        country: rec.country?.value || dest
      };
    }
  } catch {
    // non-fatal
  }
  return null;
}

async function handleTariff(url, request, env, ctx) {
  const rawHs = (url.searchParams.get("hs") || "1006").replace(/[^0-9]/g, "");
  const hs4 = rawHs.slice(0, 4).padStart(4, "0");
  const dest = cleanText(url.searchParams.get("dest") || "AE", 6).toUpperCase();

  const cache = caches.default;
  const cacheKey = new Request(`https://prajnx.cache/api/tariff?v=3&hs=${hs4}&dest=${dest}`);
  const cached = await cache.match(cacheKey);
  if (cached) return cached;

  const [catalog, lpi] = await Promise.all([
    loadHsCatalog(env, request.url),
    fetchWorldBankLpi(dest)
  ]);
  const hsDesc = catalog.descMap.get(hs4) || `HS Chapter ${hs4.slice(0, 2)} Product`;
  const profile = getChapterTariffProfile(hs4);

  // Live query against UK Govt Trade Tariff API (zero-auth official schedule)
  let ukLive = {
    live: false,
    commodityCode: `${hs4}000000`,
    commodityDesc: hsDesc,
    mfnDuty: "Check UK Tariff",
    indiaPreferentialDuty: "0%–Reduced (UK DCTS)",
    controls: [],
    url: `https://www.trade-tariff.service.gov.uk/headings/${hs4}`
  };

  try {
    const heading = await fetchJsonSafe(`https://www.trade-tariff.service.gov.uk/api/v2/headings/${hs4}`);
    const inc = Array.isArray(heading?.included) ? heading.included : [];
    const firstComm = inc.find((x) => x.type === "commodity" && x.attributes?.declarable) || inc.find((x) => x.type === "commodity");
    const cid = firstComm?.attributes?.goods_nomenclature_item_id;
    if (cid) {
      const comm = await fetchJsonSafe(`https://www.trade-tariff.service.gov.uk/api/v2/commodities/${cid}`);
      const cInc = Array.isArray(comm?.included) ? comm.included : [];
      const byId = new Map(cInc.map((x) => [`${x.type}::${x.id}`, x]));
      const measures = cInc.filter((x) => x.type === "measure");

      const mfn = extractUkMeasureRate(measures, byId, ({ geoId, mtype }) =>
        /third country/i.test(String(mtype.description || "")) && (geoId === "1011" || !geoId)
      ) || extractUkMeasureRate(measures, byId, ({ mtype }) =>
        /third country/i.test(String(mtype.description || ""))
      );

      const indiaPref = extractUkMeasureRate(measures, byId, ({ geoId, geo, mtype }) =>
        /tariff preference/i.test(String(mtype.description || "")) &&
        (geoId === "IN" || geoId === "1060" || /india|dcts.*standard/i.test(String(geo.description || "")))
      );

      const controlsSet = new Set();
      for (const m of measures) {
        const mtypeId = m.relationships?.measure_type?.data?.id;
        const mDesc = String(byId.get(`measure_type::${mtypeId}`)?.attributes?.description || "");
        if (/control|prohibition|phytosanitary|veterinary|cites|licence/i.test(mDesc)) {
          controlsSet.add(mDesc);
        }
      }

      ukLive = {
        live: true,
        commodityCode: cid,
        commodityDesc: firstComm.attributes?.formatted_description?.replace(/<[^>]+>/g, " ").trim() || firstComm.attributes?.description || hsDesc,
        mfnDuty: mfn?.duty || "0.00 %",
        indiaPreferentialDuty: indiaPref
          ? `${indiaPref.duty} (${String(indiaPref.geoDesc).replace(/Developing Countries Trading Scheme\s*\(DCTS\)\s*-\s*/i, "DCTS ")})`
          : "MFN Rate Applies",
        controls: Array.from(controlsSet).slice(0, 4),
        url: `https://www.trade-tariff.service.gov.uk/commodities/${cid}`
      };
    }
  } catch {
    // Keep non-fatal fallback
  }

  const corridors = [
    { iso: "AE", market: "UAE (CEPA)", duty: profile.aeCepa, mfnBaseline: "5% GCC MFN", tag: "FTA Active" },
    { iso: "AU", market: "Australia (ECTA)", duty: profile.auEcta, mfnBaseline: "5% AU MFN", tag: "Zero Duty FTA" },
    {
      iso: "UK",
      market: "United Kingdom (DCTS)",
      duty: ukLive.indiaPreferentialDuty,
      mfnBaseline: `${ukLive.mfnDuty} UK MFN`,
      tag: ukLive.live ? "Live UK Gov API" : "UK DCTS"
    },
    { iso: "US", market: "United States", duty: profile.usRegime, mfnBaseline: profile.usCnAdvantage, tag: "China Sec-301 Edge" },
    { iso: "EU", market: "European Union", duty: profile.euRegime, mfnBaseline: "REX Self-Cert", tag: "GSP / CBAM" },
    { iso: "JP", market: "Japan (CEPA)", duty: profile.jpCepa, mfnBaseline: "DGFT CoO Req.", tag: "CEPA Active" }
  ];

  const response = jsonResponse(
    {
      hs: hs4,
      hsDesc,
      dest,
      sector: profile.sector,
      rodtepRate: profile.rodtepRate,
      rodtepPctNum: profile.rodtepPctNum,
      dbkRate: profile.dbkRate,
      ukLive,
      worldBankLpi: lpi,
      corridors,
      note: "UK MFN/DCTS duty fetched live from UK Govt Trade Tariff API; LPI score via World Bank. Confirm exact 8/10-digit HS line duty with your CHA before filing Shipping Bill.",
      source: "UK Trade Tariff API (gov.uk) + World Bank LPI + DGFT RoDTEP Matrix"
    },
    200,
    43200
  );
  ctx.waitUntil(cache.put(cacheKey, response.clone()));
  return response;
}

const PORT_COORDS = {
  INNSA: { name: "Nhava Sheva (JNPT)", lat: 18.95, lon: 72.95, type: "West Coast Gateway" },
  INMUN: { name: "Mundra Port", lat: 22.74, lon: 69.72, type: "Gujarat Deep-Water" },
  INMAA: { name: "Chennai Port", lat: 13.08, lon: 80.29, type: "East Coast Hub" },
  INCCU: { name: "Kolkata / Haldia", lat: 22.55, lon: 88.31, type: "Eastern Gateway" },
  INKOC: { name: "Cochin Port", lat: 9.96, lon: 76.26, type: "South India Hub" },
  INDEL: { name: "Delhi IGI Air / ICD", lat: 28.56, lon: 77.10, type: "Air & Dry Port" },
  AE: { name: "Jebel Ali, Dubai", lat: 25.01, lon: 55.06, nmBase: 1080, seaDays: 6, airHrs: 3.5, lane: ["Arabian Sea", "Strait of Hormuz"] },
  SA: { name: "Jeddah Islamic Port", lat: 21.48, lon: 39.15, nmBase: 2350, seaDays: 9, airHrs: 5.5, lane: ["Arabian Sea", "Red Sea"] },
  SG: { name: "PSA Singapore", lat: 1.26, lon: 103.84, nmBase: 2450, seaDays: 8, airHrs: 5.5, lane: ["Andaman Sea", "Malacca Strait"] },
  JP: { name: "Tokyo / Yokohama", lat: 35.44, lon: 139.65, nmBase: 4850, seaDays: 17, airHrs: 8.5, lane: ["Malacca Strait", "East China Sea"] },
  AU: { name: "Sydney (Port Botany)", lat: -33.97, lon: 151.22, nmBase: 5600, seaDays: 19, airHrs: 12.5, lane: ["Indian Ocean", "Bass Strait"] },
  EU: { name: "Rotterdam Europort", lat: 51.95, lon: 4.14, nmBase: 6350, seaDays: 24, airHrs: 9.5, lane: ["Suez Canal", "Mediterranean", "English Channel"] },
  UK: { name: "Felixstowe, UK", lat: 51.95, lon: 1.31, nmBase: 6420, seaDays: 23, airHrs: 9.8, lane: ["Suez Canal", "Gibraltar", "North Sea"] },
  CH: { name: "Basel / Zurich Air", lat: 47.45, lon: 8.56, nmBase: 6650, seaDays: 26, airHrs: 9.0, lane: ["Rotterdam Rail / Barge", "Rhine Corridor"] },
  US: { name: "Newark / NY Harbor", lat: 40.68, lon: -74.14, nmBase: 8250, seaDays: 28, airHrs: 15.5, lane: ["Suez Canal", "North Atlantic"] },
  CA: { name: "Montreal / Vancouver", lat: 45.51, lon: -73.54, nmBase: 8550, seaDays: 27, airHrs: 15.0, lane: ["Suez Canal", "St. Lawrence Seaway"] },
  NG: { name: "Lagos (Apapa)", lat: 6.44, lon: 3.36, nmBase: 6900, seaDays: 32, airHrs: 11.5, lane: ["Cape of Good Hope", "Gulf of Guinea"] }
};

async function fetchPortWeather(lat, lon) {
  const wUrl = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,wind_speed_10m,weather_code&timezone=auto`;
  const mUrl = `https://marine-api.open-meteo.com/v1/marine?latitude=${lat}&longitude=${lon}&current=wave_height,wave_period&timezone=auto`;
  const [wRes, mRes] = await Promise.allSettled([fetchJsonSafe(wUrl, 4500), fetchJsonSafe(mUrl, 4500)]);
  const w = wRes.status === "fulfilled" ? wRes.value?.current : null;
  const m = mRes.status === "fulfilled" ? mRes.value?.current : null;
  const waveM = m?.wave_height != null ? Number(m.wave_height) : null;
  const windKmh = w?.wind_speed_10m != null ? Number(w.wind_speed_10m) : null;
  const tempC = w?.temperature_2m != null ? Number(w.temperature_2m) : null;
  let seaState = "Smooth Sailing";
  if ((waveM != null && waveM >= 2.5) || (windKmh != null && windKmh >= 42)) seaState = "Rough Swell Advisory";
  else if ((waveM != null && waveM >= 1.3) || (windKmh != null && windKmh >= 24)) seaState = "Moderate Swell";
  return { waveM, windKmh, tempC, seaState };
}

async function handlePortStatus(url, request, ctx) {
  const origin = cleanText(url.searchParams.get("origin") || "INNSA", 8).toUpperCase();
  const dest = cleanText(url.searchParams.get("dest") || "AE", 6).toUpperCase();
  const oPort = PORT_COORDS[origin] || PORT_COORDS.INNSA;
  const dPort = PORT_COORDS[dest] || PORT_COORDS.AE;

  const cache = caches.default;
  const cacheKey = new Request(`https://prajnx.cache/api/port-status?v=1&o=${origin}&d=${dest}`);
  const cached = await cache.match(cacheKey);
  if (cached) return cached;

  const [oWeather, dWeather] = await Promise.all([
    fetchPortWeather(oPort.lat, oPort.lon),
    fetchPortWeather(dPort.lat, dPort.lon)
  ]);

  const nm = dPort.nmBase || 1200;
  const km = Math.round(nm * 1.852);
  // Standard GLEC emissions intensity per metric ton-km: Container ship ~0.016 kg CO2e/t-km vs Air cargo ~0.602 kg CO2e/t-km
  const seaCo2PerMtKg = Math.round(km * 0.016);
  const airCo2PerMtKg = Math.round(km * 0.602);

  const response = jsonResponse(
    {
      origin: { code: origin, ...oPort, weather: oWeather },
      dest: { code: dest, ...dPort, weather: dWeather },
      nauticalMiles: nm,
      km,
      seaDays: dPort.seaDays || 14,
      airHrs: dPort.airHrs || 8,
      waypoints: dPort.lane || [],
      carbonPerMtKg: { sea: seaCo2PerMtKg, air: airCo2PerMtKg },
      source: "Open-Meteo Marine & Atmospheric API + GLEC Freight Emissions"
    },
    200,
    1800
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

const DIRECT_GREENHOUSE_BOARDS = [
  { slug: "gitlab", company: "GitLab" },
  { slug: "canonical", company: "Canonical" },
  { slug: "scaleai", company: "Scale AI" },
  { slug: "cloudflare", company: "Cloudflare" },
  { slug: "sourcegraph91", company: "Sourcegraph" }
];

const DIRECT_ASHBY_BOARDS = [
  { slug: "linear", company: "Linear" },
  { slug: "supabase", company: "Supabase" },
  { slug: "replit", company: "Replit" }
];

function isRemoteLocationText(locText = "", isRemoteFlag = false) {
  if (isRemoteFlag) return true;
  return /\b(remote|anywhere|worldwide|global|india|apac|asia|emea|distributed|home based)\b/i.test(String(locText || ""));
}

async function handleJobs(url, request, ctx) {
  const forceRefresh = url.searchParams.get("refresh") === "1";
  const cache = caches.default;
  const cacheKey = new Request(new URL("/api/jobs?v=3", request.url).toString());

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

  const [remotiveRes, jobicyRes, jobicyUsRes, arbeitnowRes, arbeitnowP2Res, himalayasRes, himalayasP2Res, remoteOkRes, workingNomadsRes, ...atsRes] =
    await Promise.allSettled([
      fetchJsonSafe("https://remotive.com/api/remote-jobs?limit=100"),
      fetchJsonSafe("https://jobicy.com/api/v2/remote-jobs?count=100"),
      fetchJsonSafe("https://jobicy.com/api/v2/remote-jobs?count=50&geo=usa"),
      fetchJsonSafe("https://www.arbeitnow.com/api/job-board-api?page=1"),
      fetchJsonSafe("https://www.arbeitnow.com/api/job-board-api?page=2"),
      fetchJsonSafe("https://himalayas.app/jobs/api?limit=50&offset=0"),
      fetchJsonSafe("https://himalayas.app/jobs/api?limit=50&offset=50"),
      fetchJsonSafe("https://remoteok.com/api"),
      fetchJsonSafe("https://www.workingnomads.com/api/exposed_jobs/"),
      ...DIRECT_GREENHOUSE_BOARDS.map((b) =>
        fetchJsonSafe(`https://boards-api.greenhouse.io/v1/boards/${b.slug}/jobs`, 6000)
      ),
      ...DIRECT_ASHBY_BOARDS.map((b) =>
        fetchJsonSafe(`https://api.ashbyhq.com/posting-api/job-board/${b.slug}`, 6000)
      )
    ]);

  const rawJobs = [];
  const sources = [];

  if (remotiveRes.status === "fulfilled" && Array.isArray(remotiveRes.value?.jobs)) {
    const items = remotiveRes.value.jobs.slice(0, 100);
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

  const jobicyList = [];
  if (jobicyRes.status === "fulfilled" && Array.isArray(jobicyRes.value?.jobs)) {
    jobicyList.push(...jobicyRes.value.jobs);
  }
  if (jobicyUsRes.status === "fulfilled" && Array.isArray(jobicyUsRes.value?.jobs)) {
    jobicyList.push(...jobicyUsRes.value.jobs);
  }
  if (jobicyList.length) {
    sources.push({ name: "Jobicy", ok: true, count: jobicyList.length });
    for (const j of jobicyList) {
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

  const arbAll = [];
  if (arbeitnowRes.status === "fulfilled" && Array.isArray(arbeitnowRes.value?.data)) {
    arbAll.push(...arbeitnowRes.value.data);
  }
  if (arbeitnowP2Res.status === "fulfilled" && Array.isArray(arbeitnowP2Res.value?.data)) {
    arbAll.push(...arbeitnowP2Res.value.data);
  }
  if (arbAll.length) {
    const remoteItems = arbAll.filter((j) => j.remote).slice(0, 120);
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

  const himAll = [];
  if (himalayasRes.status === "fulfilled" && Array.isArray(himalayasRes.value?.jobs)) {
    himAll.push(...himalayasRes.value.jobs);
  }
  if (himalayasP2Res.status === "fulfilled" && Array.isArray(himalayasP2Res.value?.jobs)) {
    himAll.push(...himalayasP2Res.value.jobs);
  }
  if (himAll.length) {
    sources.push({ name: "Himalayas", ok: true, count: himAll.length });
    for (const j of himAll) {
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

  if (remoteOkRes.status === "fulfilled" && Array.isArray(remoteOkRes.value)) {
    const items = remoteOkRes.value.filter((j) => j && j.position && (j.apply_url || j.url)).slice(0, 95);
    sources.push({ name: "RemoteOK", ok: true, count: items.length });
    for (const j of items) {
      const loc = j.location ? String(j.location).trim() : "Worldwide";
      const { region, indiaEligible } = classifyJobRegion(loc);
      const { salaryText, monthlyMaxUsd } = estimateMonthlyUsdFromSalary(j.salary_min, j.salary_max, "USD", "annual");
      const tags = Array.isArray(j.tags) ? j.tags.slice(0, 4) : [];
      rawJobs.push({
        id: `rok-${j.id || j.slug}`,
        source: "RemoteOK",
        company: j.company || "Remote Employer",
        logo: j.company_logo || "",
        title: j.position || "",
        track: classifyJobTrack(j.position, "", tags),
        region,
        indiaEligible,
        location: loc,
        engagement: "Remote",
        salaryText,
        monthlyMaxUsd,
        desc: stripHtmlToExcerpt(j.description),
        skills: tags,
        url: j.apply_url || j.url || "",
        publishedAt: parseTimestampMs(j.epoch || j.date)
      });
    }
  } else {
    sources.push({ name: "RemoteOK", ok: false, count: 0 });
  }

  if (workingNomadsRes.status === "fulfilled" && Array.isArray(workingNomadsRes.value)) {
    const items = workingNomadsRes.value.filter((j) => j && j.title && j.url).slice(0, 60);
    sources.push({ name: "WorkingNomads", ok: true, count: items.length });
    for (const j of items) {
      const loc = j.location ? String(j.location).trim() : "Worldwide";
      const { region, indiaEligible } = classifyJobRegion(loc);
      const tags = typeof j.tags === "string"
        ? j.tags.split(",").map((t) => t.trim()).filter(Boolean).slice(0, 4)
        : Array.isArray(j.tags) ? j.tags.slice(0, 4) : [];
      rawJobs.push({
        id: `wn-${encodeURIComponent(j.url).slice(-40)}`,
        source: "WorkingNomads",
        company: j.company_name || "Remote Employer",
        logo: "",
        title: j.title || "",
        track: classifyJobTrack(j.title, j.category_name || "", tags),
        region,
        indiaEligible,
        location: loc,
        engagement: "Remote",
        salaryText: "",
        monthlyMaxUsd: 0,
        desc: stripHtmlToExcerpt(j.description),
        skills: tags,
        url: j.url || "",
        publishedAt: parseTimestampMs(j.pub_date)
      });
    }
  } else {
    sources.push({ name: "WorkingNomads", ok: false, count: 0 });
  }

  // Direct Company ATS feeds (Greenhouse + Ashby — zero staffing agency middlemen)
  let directAtsCount = 0;
  const ghCount = DIRECT_GREENHOUSE_BOARDS.length;
  DIRECT_GREENHOUSE_BOARDS.forEach((b, idx) => {
    const res = atsRes[idx];
    if (res?.status !== "fulfilled" || !Array.isArray(res.value?.jobs)) return;
    const remoteJobs = res.value.jobs
      .filter((j) => j && j.title && j.absolute_url && isRemoteLocationText(j.location?.name, false))
      .slice(0, 18);
    directAtsCount += remoteJobs.length;
    for (const j of remoteJobs) {
      const loc = j.location?.name || "Remote";
      const { region, indiaEligible } = classifyJobRegion(loc);
      rawJobs.push({
        id: `gh-${b.slug}-${j.id}`,
        source: "Direct ATS",
        company: j.company_name || b.company,
        logo: "",
        title: j.title || "",
        track: classifyJobTrack(j.title, "", []),
        region,
        indiaEligible,
        location: loc,
        engagement: "Direct Company ATS (Greenhouse)",
        salaryText: "",
        monthlyMaxUsd: 0,
        desc: `Direct-hire role on ${b.company}'s official Greenhouse careers board (${loc}). Zero staffing agency markup.`,
        skills: ["Direct Hire", "Greenhouse ATS"],
        url: j.absolute_url,
        publishedAt: parseTimestampMs(j.updated_at || j.first_published)
      });
    }
  });
  DIRECT_ASHBY_BOARDS.forEach((b, idx) => {
    const res = atsRes[ghCount + idx];
    if (res?.status !== "fulfilled" || !Array.isArray(res.value?.jobs)) return;
    const remoteJobs = res.value.jobs
      .filter((j) => j && j.title && j.jobUrl && isRemoteLocationText(j.location, Boolean(j.isRemote)))
      .slice(0, 18);
    directAtsCount += remoteJobs.length;
    for (const j of remoteJobs) {
      const loc = j.location || (j.isRemote ? "Remote" : "Worldwide");
      const { region, indiaEligible } = classifyJobRegion(loc);
      const dept = j.department || j.team || "";
      rawJobs.push({
        id: `ash-${b.slug}-${j.id}`,
        source: "Direct ATS",
        company: b.company,
        logo: "",
        title: j.title || "",
        track: classifyJobTrack(j.title, dept, []),
        region,
        indiaEligible,
        location: loc,
        engagement: "Direct Company ATS (Ashby)",
        salaryText: j.compensationTierSummary ? String(j.compensationTierSummary) : "",
        monthlyMaxUsd: 0,
        desc: `Direct-hire role on ${b.company}'s official Ashby careers board${dept ? ` (${dept})` : ""}. Zero staffing agency markup.`,
        skills: [dept || "Direct Hire", "Ashby ATS"].filter(Boolean),
        url: j.jobUrl,
        publishedAt: parseTimestampMs(j.publishedAt)
      });
    }
  });
  sources.push({ name: "Direct ATS", ok: directAtsCount > 0, count: directAtsCount });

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

async function buildLiveRagContext(lastUserText, request, env, ctx) {
  const notes = [];
  const groundedWith = [];
  const text = String(lastUserText || "");
  const hsMatches = text.match(/\b(\d{4})\b/g) || [];

  try {
    if (hsMatches.length || /\b(hs|hsn|export|tariff|gst|bcd|rice|turmeric|tile|pharma|spice|leather)\b/i.test(text)) {
      const catalog = await loadHsCatalog(env, request.url);
      const uniqueHs = [...new Set(hsMatches)].slice(0, 3);
      for (const code of uniqueHs) {
        const desc = catalog.descMap.get(code);
        if (desc) {
          const rec = catalog.items.find((x) => x.c === code);
          notes.push(`LIVE HS CATALOG — HS ${code}: ${desc} (Chapter ${rec?.ch || code.slice(0, 2)}, India BCD: ${rec?.b ?? "N/A"}%, GST: ${rec?.g ?? "N/A"}%)`);
          groundedWith.push(`HS ${code}`);
        }
      }
    }
  } catch {
    // non-fatal RAG lookup
  }

  try {
    if (/\b(job|jobs|role|roles|hire|hiring|remote|engineer|rlhf|annotat|finance|cpa|acca|salary|pay|talent)\b/i.test(text)) {
      const jobsUrl = new URL("/api/jobs", request.url);
      const jobsRes = await handleJobs(jobsUrl, new Request(jobsUrl.toString()), ctx);
      if (jobsRes.ok) {
        const jd = await jobsRes.json();
        const sample = (jd.jobs || [])
          .slice(0, 6)
          .map((j) => `- ${j.title} at ${j.company} (${j.track}, ${j.region}${j.salaryText ? `, ${j.salaryText}` : ""})`)
          .join("\n");
        notes.push(
          `LIVE PRAJNX TALENT SNAPSHOT (${jd.total || 0} synced openings, ${jd.indiaEligibleCount || 0} global/India-eligible, synced ${jd.syncedAt || "recently"}):\n${sample}`
        );
        groundedWith.push("Live /api/jobs");
      }
    }
  } catch {
    // non-fatal RAG lookup
  }

  return {
    contextText: notes.length ? `\n\n[LIVE PRAJNX DATA CONTEXT]\n${notes.join("\n\n")}` : "",
    groundedWith
  };
}

async function runWorkersAiText(env, messages, temperature = 0.35, maxTokens = 900) {
  if (!env?.AI || typeof env.AI.run !== "function") return null;
  const models = [
    env.CF_AI_MODEL || "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
    "@cf/meta/llama-4-scout-17b-16e-instruct"
  ];
  let lastErr = null;
  for (const cfModel of models) {
    try {
      const aiRes = await env.AI.run(cfModel, {
        messages,
        max_tokens: maxTokens,
        temperature
      });
      const text = String(aiRes?.response ?? aiRes?.result?.response ?? "").trim();
      if (text) return { text, model: cfModel };
    } catch (e) {
      lastErr = e;
    }
  }
  if (lastErr) throw lastErr;
  return null;
}

async function handleAiChat(request, env, ctx) {
  if (request.method !== "POST") {
    return jsonResponse({ error: "Method not allowed. Use POST." }, 405, 0);
  }
  const apiKey = env.VERTEX_API_KEY || env.GEMINI_API_KEY;
  if (!apiKey && !env.AI) {
    return jsonResponse(
      { error: "Configure Cloudflare Workers AI binding (AI) or GEMINI_API_KEY secret." },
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

  const lastUser = [...contents].reverse().find((c) => c.role === "user")?.parts?.[0]?.text || "";
  const { contextText, groundedWith } = await buildLiveRagContext(lastUser, request, env, ctx);
  const pageCtx = body.page ? `\n\n[User is currently viewing: ${String(body.page).slice(0, 80)}]` : "";
  const fullSystemPrompt = PRAJNX_AI_SYSTEM_PROMPT + pageCtx + contextText;

  let geminiError = "";
  let geminiStatus = 502;
  let geminiProvider = "gemini";

  if (apiKey) {
    const useVertex = env.AI_PROVIDER === "vertex" || Boolean(env.VERTEX_API_KEY) || apiKey.startsWith("AQ.");
    geminiProvider = useVertex ? "vertex-ai" : "gemini-ai-studio";
    const model = env.GEMINI_MODEL || (useVertex ? "gemini-3-flash-preview" : "gemini-2.5-flash");
    const endpoint = useVertex
      ? `https://aiplatform.googleapis.com/v1/publishers/google/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`
      : `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

    try {
      const upstream = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: fullSystemPrompt }] },
          contents,
          generationConfig: { temperature: 0.35, maxOutputTokens: 900 }
        }),
        signal: AbortSignal.timeout(20000)
      });
      const data = await upstream.json().catch(() => ({}));
      if (upstream.ok) {
        const reply = (data?.candidates?.[0]?.content?.parts || []).map((p) => p.text || "").join("").trim();
        if (reply) return jsonResponse({ reply, model, provider: geminiProvider, groundedWith }, 200, 0);
      } else {
        geminiStatus = upstream.status >= 400 && upstream.status < 600 ? upstream.status : 502;
        geminiError = data?.error?.message || `Upstream ${geminiProvider} error (HTTP ${upstream.status})`;
      }
    } catch (e) {
      geminiError = e?.message || "Gemini request failed.";
    }
  }

  // Fallback to Cloudflare Workers AI (open-source Llama 3.3 / Llama 4)
  if (env.AI && typeof env.AI.run === "function") {
    try {
      const llamaMessages = [
        { role: "system", content: fullSystemPrompt },
        ...contents.map((c) => ({
          role: c.role === "model" ? "assistant" : "user",
          content: c.parts[0].text
        }))
      ];
      const out = await runWorkersAiText(env, llamaMessages, 0.35, 900);
      if (out?.text) {
        return jsonResponse(
          { reply: out.text, model: out.model, provider: "cloudflare-workers-ai", groundedWith },
          200,
          0
        );
      }
    } catch (cfErr) {
      return jsonResponse(
        { error: geminiError || cfErr?.message || "Workers AI unavailable locally (runs natively once deployed).", provider: "cloudflare-workers-ai" },
        502,
        0
      );
    }
  }

  return jsonResponse({ error: geminiError || "Empty response from AI model.", provider: geminiProvider }, geminiStatus, 0);
}

// =============================================================================
// MERCOR-STYLE AI INTERVIEWER & PRE-APPROVED TALENT POOL (MIT FoloUp-Adapted + D1)
// =============================================================================

const OPEN_INTERVIEW_BANK = {
  Engineering: [
    { topic: "Distributed Systems", question: "Walk through a high-traffic endpoint or worker you built and how you prevented bottlenecks or cache stampedes." },
    { topic: "Data & Transactions", question: "How do you guarantee idempotency and prevent race conditions on writes like payments or webhooks?" },
    { topic: "Production Debugging", question: "Describe the toughest production latency or memory bug you diagnosed and the exact signals that isolated it." },
    { topic: "API & Schema Design", question: "When designing a schema or REST API for multi-region users, what trade-offs guide indexing and pagination?" },
    { topic: "Remote Engineering", question: "How do you structure PRs, tests, and written RFCs so a US or EU team can review asynchronously?" }
  ],
  "AI & Data Annotation": [
    { topic: "Rubric Calibration", question: "How do you design inter-annotator agreement checks and resolve ambiguous edge cases in LLM evaluation rubrics?" },
    { topic: "RLHF Failure Modes", question: "Give an example where a model response looked fluent on the surface yet failed factual or reasoning verification." },
    { topic: "Coding / Domain Evals", question: "How do you structure preference ranking prompts when comparing subtle correctness vs style bugs across two outputs?" },
    { topic: "Data Quality Audits", question: "What automated checks or golden-set honeypots do you use to catch annotation drift at scale?" },
    { topic: "Async Reporting", question: "How do you document taxonomy edge cases so US/EU ML researchers can act on your findings quickly?" }
  ],
  "Finance & Tax": [
    { topic: "Revenue Recognition", question: "Explain how you handle multi-element SaaS or milestone contracts under ASC 606 or IFRS 15." },
    { topic: "Month-End Close", question: "Walk through your exact month-end close checklist, accruals, and bank/stripe reconciliation workflow." },
    { topic: "Cross-Border Compliance", question: "How do you track W-8BEN, GST LUT zero-rated service exports, and e-FIRA reconciliation cleanly?" },
    { topic: "Controls & Tooling", question: "Which error or variance checks do you automate inside NetSuite, Xero, QuickBooks, or Excel models?" },
    { topic: "Executive Reporting", question: "How do you present burn-rate, cohort margins, or audit adjustments clearly to a remote US founder?" }
  ],
  "Analytics & Ops": [
    { topic: "SQL & Data Modeling", question: "Describe a slow analytical query or dbt model you refactored and how partitioning or grain changes helped." },
    { topic: "Metric Definitions", question: "How do you resolve conflicting revenue or churn definitions across sales, billing, and product teams?" },
    { topic: "Pipeline Reliability", question: "What freshness, null-rate, and schema drift alerts do you ship before trusting a BI dashboard?" },
    { topic: "Experiment Analysis", question: "Walk through an A/B test or cohort analysis where initial averages were misleading." },
    { topic: "Stakeholder Async", question: "How do you turn an open-ended operations question into a clean self-serve executive view?" }
  ],
  "Design & Product": [
    { topic: "Design Systems", question: "How do you structure tokens, responsive states, and accessibility contrast across a multi-surface web app?" },
    { topic: "UX Trade-offs", question: "Share a complex workflow you simplified from multiple screens down to one high-converting flow." },
    { topic: "Handoff & QA", question: "How do you write specs and Figma annotations so remote engineers ship pixel-accurate builds without long calls?" },
    { topic: "User Research", question: "How do you validate whether a drop-off comes from confusing IA vs slow perceived performance?" },
    { topic: "Iteration Metrics", question: "Which quantitative activation or retention signals did you track after shipping your last redesign?" }
  ]
};

function buildOpenInterviewPlan(track, resumeText, skills) {
  const base = OPEN_INTERVIEW_BANK[track] || OPEN_INTERVIEW_BANK.Engineering;
  const hay = `${resumeText} ${(skills || []).join(" ")}`.toLowerCase();
  const questions = base.map((q, i) => ({ id: i + 1, topic: q.topic, question: q.question }));

  // Ground Q1 & Q2 directly in candidate's claimed skills when detected
  if (/\b(redis|cache|cloudflare|worker|edge)\b/.test(hay) && track === "Engineering") {
    questions[0] = {
      id: 1,
      topic: "Caching & Edge Scale",
      question: "Your background cites caching/edge work — how do you prevent cache stampedes and stale reads under a sudden 10x spike?"
    };
  }
  if (/\b(postgres|sql|d1|mysql|database|webhook|stripe|payment)\b/.test(hay) && track === "Engineering") {
    questions[1] = {
      id: 2,
      topic: "SQL & Idempotency",
      question: "With SQL/payment workflows on your resume, how do you enforce idempotency and ACID safety across retries?"
    };
  }
  if (/\b(asc 606|ifrs|gaap|netsuite|quickbooks|xero)\b/.test(hay) && track === "Finance & Tax") {
    questions[0] = {
      id: 1,
      topic: "GAAP / ASC 606 Close",
      question: "Walking from your NetSuite/GAAP background, how do you structure deferred revenue schedules under ASC 606?"
    };
  }

  return {
    brief: `5-question adaptive ${track} vetting interview (MIT FoloUp-structured rubric). Answer with concrete architecture, numbers, and trade-offs.`,
    headline: skills?.length ? `${track} (${skills.slice(0, 2).join(" / ")})` : `${track} Specialist`,
    questions
  };
}

function buildOpenFollowUpTurn(track, questionText, answerText) {
  const words = answerText.trim().split(/\s+/).filter(Boolean);
  const low = answerText.toLowerCase();
  const hasDepthMarkers = /\b(latency|throughput|index|lock|ttl|transaction|idempoten|retry|backoff|schema|metric|accuracy|kappa|cohen|asc 606|ifrs|reconcil|cohort|contrast|aria|wcag|benchmark|p95|ms|sec)\b/.test(low);
  if (words.length >= 22 && hasDepthMarkers) {
    return {
      askFollowUp: false,
      briefAck: "Clear technical breakdown noted — advancing.",
      followUpQuestion: ""
    };
  }
  const probeByTrack = {
    Engineering: "Can you name the exact failure mode, bottleneck, or metric before vs after your change?",
    "AI & Data Annotation": "What concrete edge-case rule or inter-annotator metric verified that quality improved?",
    "Finance & Tax": "Which exact accounting standard, reconciliation control, or variance threshold caught errors there?",
    "Analytics & Ops": "What specific SQL optimization, data-quality test, or lift metric proved the result?",
    "Design & Product": "Which measurable usability issue or conversion metric changed after shipping that design?"
  };
  return {
    askFollowUp: true,
    briefAck: "Thanks — let's dig one level deeper on specifics.",
    followUpQuestion: probeByTrack[track] || "What exact metric, constraint, or failure mode governed that decision?"
  };
}

function scoreOpenInterview(row, plan, transcript, skills, integrity) {
  const allAns = transcript.map((t) => String(t.answer || "")).join(" ");
  const words = allAns.trim().split(/\s+/).filter(Boolean);
  const avgWords = words.length / Math.max(1, transcript.length);

  const depthTerms = (allAns.match(/\b(ttl|jitter|coalesc|stale-while-revalidate|idempoten|hmac|transaction|acid|dead-letter|backoff|index|p95|latency|cache|lock|asc 606|ifrs|gaap|reconcil|accrual|gst|lut|e-fira|rlhf|kappa|rubric|honeypot|dbt|partition|cohort|wcag|token|aria)\b/gi) || []);
  const uniqueDepth = new Set(depthTerms.map((t) => t.toLowerCase())).size;
  const hasNumbers = /\d/.test(allAns);

  let domainDepth = Math.min(96, 48 + uniqueDepth * 8 + (hasNumbers ? 8 : 0) + Math.min(14, Math.floor(avgWords / 3)));
  let problemSolving = Math.min(95, 50 + Math.min(20, transcript.length * 6) + uniqueDepth * 5 + (hasNumbers ? 7 : 0));
  let communication = Math.min(95, avgWords >= 22 && avgWords <= 140 ? 84 + Math.min(10, transcript.length * 2) : avgWords >= 12 ? 72 : 52);
  let resumeConsistency = 78 + (skills.length ? Math.min(14, skills.filter((s) => allAns.toLowerCase().includes(s.toLowerCase().split(" ")[0])).length * 5) : 6);
  resumeConsistency = Math.min(96, resumeConsistency);

  const penalty = Math.min(12, (Number(integrity.tabSwitches || 0) * 3) + (Number(integrity.pasteEvents || 0) * 2));
  const rawScore = domainDepth * 0.4 + problemSolving * 0.25 + communication * 0.2 + resumeConsistency * 0.15 - penalty;
  const overallScore = Math.max(25, Math.min(96, Math.round(rawScore)));
  const commScore = Math.max(3, Math.min(10, Math.round(communication / 10)));

  const matchedVerified = skills.filter((s) => allAns.toLowerCase().includes(s.toLowerCase().split(" ")[0]));
  const verifiedSkills = Array.from(new Set([...matchedVerified, ...skills])).slice(0, 6);

  return {
    overallScore,
    commScore,
    rubric: {
      domainDepth: Math.round(domainDepth),
      problemSolving: Math.round(problemSolving),
      communication: Math.round(communication),
      resumeConsistency: Math.round(resumeConsistency)
    },
    headline: plan.headline || row.track,
    verifiedSkills: verifiedSkills.length ? verifiedSkills : [row.track],
    aiSummary: overallScore >= 75
      ? `Demonstrated practical ${row.track} execution across ${transcript.length} vetted turns (${uniqueDepth} core technical concepts verified) with concise async communication.`
      : `Provided high-level ${row.track} overview; stronger quantitative metrics, edge-case depth, and trade-offs are needed to clear the 75+ vetting bar.`,
    overallFeedback: overallScore >= 75
      ? "Strong practical engineering/domain depth with clear structure suitable for direct US & EU remote teams."
      : "Expand answers with concrete production examples, metrics, and failure-mode handling before retaking.",
    softSkillSummary: "Structured, concise technical explanation suitable for distributed US/EU collaboration.",
    strengths: [
      uniqueDepth >= 3 ? `Applied ${uniqueDepth} concrete domain/system mechanisms cleanly.` : "Clear direct answer structure.",
      hasNumbers ? "Grounded claims with specific operational constraints or thresholds." : "Stayed concise and focused on the prompt."
    ],
    improvements: [
      uniqueDepth < 4 ? "Include deeper trade-offs and edge-case failure modes per answer." : "Keep timing crisp under 60s per spoken answer.",
      !hasNumbers ? "Quantify latency, throughput, cost savings, or scale metrics where possible." : "Prepare one live code or workbook walkthrough link."
    ],
    questionSummaries: transcript.map((t) => ({
      question: t.question,
      summary: String(t.answer || "").slice(0, 180)
    }))
  };
}

// =============================================================================
// MERCOR-STYLE AI INTERVIEWER & PRE-APPROVED TALENT POOL (MIT FoloUp-Adapted + D1)
// =============================================================================

async function ensureTalentVettingTables(env) {
  if (!env?.DB) throw new Error("D1 database binding (DB) is unavailable.");
  await env.DB.batch([
    env.DB.prepare(
      `CREATE TABLE IF NOT EXISTS interview_sessions (
        id TEXT PRIMARY KEY,
        track TEXT NOT NULL,
        candidate_name TEXT NOT NULL,
        email TEXT NOT NULL,
        rate_usd INTEGER DEFAULT 3500,
        overlap TEXT DEFAULT '',
        resume_text TEXT DEFAULT '',
        skills_json TEXT DEFAULT '[]',
        plan_json TEXT DEFAULT '[]',
        transcript_json TEXT DEFAULT '[]',
        integrity_json TEXT DEFAULT '{}',
        status TEXT DEFAULT 'in_progress',
        overall_score INTEGER DEFAULT 0,
        rubric_json TEXT DEFAULT '{}',
        feedback_json TEXT DEFAULT '{}',
        created_at TEXT NOT NULL,
        completed_at TEXT DEFAULT ''
      )`
    ),
    env.DB.prepare(
      `CREATE TABLE IF NOT EXISTS verified_talent (
        badge_id TEXT PRIMARY KEY,
        session_id TEXT NOT NULL,
        display_name TEXT NOT NULL,
        track TEXT NOT NULL,
        headline TEXT NOT NULL,
        skills_json TEXT DEFAULT '[]',
        rate_usd INTEGER DEFAULT 3500,
        overlap TEXT DEFAULT '',
        overall_score INTEGER DEFAULT 0,
        comm_score INTEGER DEFAULT 0,
        rubric_json TEXT DEFAULT '{}',
        ai_summary TEXT DEFAULT '',
        highlights_json TEXT DEFAULT '[]',
        availability TEXT DEFAULT 'Immediate / 2 Weeks',
        approved_at TEXT NOT NULL,
        is_listed INTEGER DEFAULT 1
      )`
    ),
    env.DB.prepare(
      `CREATE TABLE IF NOT EXISTS talent_intro_requests (
        id TEXT PRIMARY KEY,
        badge_id TEXT NOT NULL,
        employer_name TEXT NOT NULL,
        employer_email TEXT NOT NULL,
        company TEXT NOT NULL,
        role_note TEXT DEFAULT '',
        created_at TEXT NOT NULL
      )`
    )
  ]);
}

async function callGeminiJson(env, systemPrompt, userPrompt, temperature = 0.25, maxOutputTokens = 1400) {
  const apiKey = env.VERTEX_API_KEY || env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY / VERTEX_API_KEY secret is not configured.");
  }
  const useVertex = env.AI_PROVIDER === "vertex" || Boolean(env.VERTEX_API_KEY) || apiKey.startsWith("AQ.");
  const provider = useVertex ? "vertex-ai" : "gemini-ai-studio";
  const model = env.GEMINI_MODEL || (useVertex ? "gemini-3-flash-preview" : "gemini-2.5-flash");
  const endpoint = useVertex
    ? `https://aiplatform.googleapis.com/v1/publishers/google/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`
    : `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const res = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemPrompt }] },
      contents: [{ role: "user", parts: [{ text: userPrompt }] }],
      generationConfig: {
        temperature,
        maxOutputTokens,
        responseMimeType: "application/json"
      }
    }),
    signal: AbortSignal.timeout(25000)
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    // Tier 2: Cloudflare Workers AI open-source Llama 3.3 / 4 fallback
    const out = await runWorkersAiText(
      env,
      [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt }
      ],
      temperature,
      maxOutputTokens
    ).catch(() => null);
    if (out?.text) {
      const s = out.text.indexOf("{");
      const e = out.text.lastIndexOf("}");
      if (s >= 0 && e > s) return JSON.parse(out.text.slice(s, e + 1));
    }
    throw new Error(data?.error?.message || `Upstream ${provider} error (HTTP ${res.status})`);
  }
  const rawText = (data?.candidates?.[0]?.content?.parts || []).map((p) => p.text || "").join("").trim();
  if (!rawText) throw new Error("Empty JSON response from AI interviewer model.");

  const cleaned = rawText.replace(/^```json\s*/i, "").replace(/```$/i, "").trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start >= 0 && end > start) {
      return JSON.parse(cleaned.slice(start, end + 1));
    }
    throw new Error("Could not parse AI interviewer JSON output.");
  }
}

function formatPublicDisplayName(fullName) {
  const parts = String(fullName || "Verified Specialist").trim().split(/\s+/).filter(Boolean);
  if (parts.length <= 1) return parts[0] || "Verified Specialist";
  return `${parts[0]} ${parts[parts.length - 1][0].toUpperCase()}.`;
}

async function handleInterviewStart(request, env) {
  if (request.method !== "POST") return jsonResponse({ error: "Use POST." }, 405, 0);
  await ensureTalentVettingTables(env);

  let body = {};
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: "Invalid JSON body." }, 400, 0);
  }

  const candidateName = cleanText(body.candidateName, 80);
  const email = cleanText(body.email, 120).toLowerCase();
  const track = cleanText(body.track || "Engineering", 60);
  const rateUsd = Math.max(400, Math.min(25000, Number(body.rateUsd) || 3500));
  const overlap = cleanText(body.overlap || "4–5h EST / 5–6h CET", 60);
  const availability = cleanText(body.availability || "Immediate / 2 Weeks", 40);
  const resumeText = String(body.resumeText || "").trim().slice(0, 4500);
  const skills = Array.isArray(body.skills) ? body.skills.slice(0, 14).map((s) => cleanText(s, 32)) : [];

  if (candidateName.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return jsonResponse({ error: "Enter your full name and a valid email address to start vetting." }, 400, 0);
  }

  // MIT FoloUp-adapted question blueprint prompt
  const systemPrompt =
    "You are an expert technical and domain hiring interviewer for global US/EU employers recruiting elite Indian talent. Output valid JSON only.";
  const userPrompt = `Design a 5-question adaptive vetting interview for a candidate applying to the "${track}" pre-approved talent pool.

Candidate Name: ${candidateName}
Target Rate: $${rateUsd}/mo · Timezone Overlap: ${overlap}
Declared Skills: ${skills.join(", ") || "Not listed"}
Resume / Background Context:
${resumeText || "No resume pasted — probe core production fundamentals for the selected track."}

Guidelines (FoloUp-style rigor):
- Focus 80% on deep technical/domain competence, real production edge cases, system trade-offs, and practical execution; 20% on async remote communication.
- Ground at least 2 questions directly in specific technologies, standards (e.g. US GAAP/IFRS/ASC 606, RLHF rubrics, Cloudflare/React/Python/SQL) mentioned in their resume/skills.
- Keep each question concise, unambiguous, and <= 30 words so it is crisp in voice/text.
- Also include a <= 45-word second-person 'brief' explaining what the interview covers.

Return strictly JSON:
{
  "brief": "string",
  "headline": "short 4-7 word role title inferred from background",
  "questions": [
    { "id": 1, "topic": "string", "question": "string" }
  ]
}`;

  let engine = "gemini";
  let plan;
  try {
    plan = await callGeminiJson(env, systemPrompt, userPrompt, 0.3, 1000);
  } catch {
    engine = "open-rubric";
    plan = buildOpenInterviewPlan(track, resumeText, skills);
  }
  const questions = Array.isArray(plan?.questions) && plan.questions.length
    ? plan.questions.slice(0, 5)
    : buildOpenInterviewPlan(track, resumeText, skills).questions;

  const sessionId = `ivs_${crypto.randomUUID()}`;
  const now = new Date().toISOString();
  await env.DB.prepare(
    `INSERT INTO interview_sessions
      (id, track, candidate_name, email, rate_usd, overlap, resume_text, skills_json, plan_json, transcript_json, integrity_json, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, '[]', ?, 'in_progress', ?)`
  )
    .bind(
      sessionId,
      track,
      candidateName,
      email,
      rateUsd,
      overlap,
      resumeText,
      JSON.stringify(skills),
      JSON.stringify({ brief: plan.brief || "", headline: plan.headline || track, availability, questions }),
      JSON.stringify({ tabSwitches: 0, pasteEvents: 0 }),
      now
    )
    .run();

  return jsonResponse(
    {
      sessionId,
      engine,
      track,
      brief: plan.brief || `5-question adaptive vetting interview for ${track}.`,
      headline: plan.headline || track,
      questions
    },
    200,
    0
  );
}

async function handleInterviewTurn(request, env) {
  if (request.method !== "POST") return jsonResponse({ error: "Use POST." }, 405, 0);
  await ensureTalentVettingTables(env);

  let body = {};
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: "Invalid JSON body." }, 400, 0);
  }

  const sessionId = cleanText(body.sessionId, 80);
  const questionText = cleanText(body.questionText, 400);
  const answerText = String(body.answerText || "").trim().slice(0, 3500);
  const isFollowUp = Boolean(body.isFollowUp);
  const durationSec = Math.max(0, Math.min(3600, Number(body.durationSec) || 0));
  const tabSwitches = Math.max(0, Number(body.tabSwitches) || 0);
  const pasteEvents = Math.max(0, Number(body.pasteEvents) || 0);

  if (!sessionId || !answerText) {
    return jsonResponse({ error: "sessionId and answerText are required." }, 400, 0);
  }

  const row = await env.DB.prepare("SELECT id, track, transcript_json, integrity_json FROM interview_sessions WHERE id = ?")
    .bind(sessionId)
    .first();
  if (!row) return jsonResponse({ error: "Interview session not found." }, 404, 0);

  let transcript = [];
  let integrity = { tabSwitches: 0, pasteEvents: 0 };
  try { transcript = JSON.parse(row.transcript_json || "[]"); } catch {}
  try { integrity = JSON.parse(row.integrity_json || "{}"); } catch {}

  transcript.push({
    question: questionText,
    answer: answerText,
    isFollowUp,
    durationSec,
    at: new Date().toISOString()
  });
  integrity.tabSwitches = Math.max(Number(integrity.tabSwitches || 0), tabSwitches);
  integrity.pasteEvents = Math.max(Number(integrity.pasteEvents || 0), pasteEvents);

  await env.DB.prepare("UPDATE interview_sessions SET transcript_json = ?, integrity_json = ? WHERE id = ?")
    .bind(JSON.stringify(transcript), JSON.stringify(integrity), sessionId)
    .run();

  if (isFollowUp || answerText.length < 12) {
    return jsonResponse({ askFollowUp: false, briefAck: "Recorded — moving to the next question.", followUpQuestion: "" }, 200, 0);
  }

  // MIT FoloUp-style adaptive probe turn
  const decision = await callGeminiJson(
    env,
    "You are a concise, perceptive technical interviewer conducting a 12-minute vetting screen. Output JSON only.",
    `Track: ${row.track}
Main Question: ${questionText}
Candidate Answer: ${answerText}

Decide whether to ask 1 crisp follow-up probe (<= 24 words) to verify real hands-on depth or uncover a trade-off/edge case the candidate glossed over, OR move on if their answer was already concrete and complete.
Return strictly JSON:
{
  "askFollowUp": boolean,
  "briefAck": "5-10 word neutral acknowledgment",
  "followUpQuestion": "string (empty if askFollowUp is false)"
}`,
    0.25,
    250
  ).catch(() => buildOpenFollowUpTurn(row.track, questionText, answerText));

  return jsonResponse(
    {
      askFollowUp: Boolean(decision.askFollowUp && decision.followUpQuestion),
      briefAck: String(decision.briefAck || "Noted."),
      followUpQuestion: String(decision.followUpQuestion || "")
    },
    200,
    0
  );
}

async function handleInterviewComplete(request, env) {
  if (request.method !== "POST") return jsonResponse({ error: "Use POST." }, 405, 0);
  await ensureTalentVettingTables(env);

  let body = {};
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: "Invalid JSON body." }, 400, 0);
  }

  const sessionId = cleanText(body.sessionId, 80);
  const row = await env.DB.prepare("SELECT * FROM interview_sessions WHERE id = ?").bind(sessionId).first();
  if (!row) return jsonResponse({ error: "Interview session not found." }, 404, 0);

  let plan = { questions: [], headline: row.track, availability: "Immediate / 2 Weeks" };
  let transcript = [];
  let skills = [];
  let integrity = { tabSwitches: 0, pasteEvents: 0 };
  try { plan = JSON.parse(row.plan_json || "{}"); } catch {}
  try { transcript = JSON.parse(row.transcript_json || "[]"); } catch {}
  try { skills = JSON.parse(row.skills_json || "[]"); } catch {}
  try { integrity = JSON.parse(row.integrity_json || "{}"); } catch {}

  if (!transcript.length) {
    return jsonResponse({ error: "Answer at least one question before completing the interview." }, 400, 0);
  }

  const transcriptFormatted = transcript
    .map((t, i) => `Q${i + 1}${t.isFollowUp ? " (Follow-up)" : ""}: ${t.question}\nA${i + 1} (${t.durationSec}s): ${t.answer}`)
    .join("\n\n");
  const mainQs = (plan.questions || []).map((q, i) => `${i + 1}. ${q.question}`).join("\n");

  // MIT FoloUp analytics + Mercor 4-axis rubric
  const evalPrompt = `Evaluate this candidate's interview transcript for the "${row.track}" pre-approved global remote talent pool.

Resume / Claimed Skills: ${skills.join(", ") || "None"}
Resume Excerpt: ${String(row.resume_text || "").slice(0, 1200) || "None provided"}
Integrity Signals: tabSwitches=${integrity.tabSwitches || 0}, pasteEvents=${integrity.pasteEvents || 0}

Main Questions:
${mainQs}

Transcript:
${transcriptFormatted}

Score strictly and objectively (do not inflate vague or shallow answers; concrete numbers, trade-offs, and debugging/standards specifics earn 75+):
1. overallScore (0-100) weighted across:
   - domainDepth (0-100, 40% weight)
   - problemSolving (0-100, 25% weight)
   - communication (0-100, 20% weight)
   - resumeConsistency (0-100, 15% weight)
2. commScore (0-10 integer, IELTS/FoloUp scale where 8-10 = fluent technical clarity)
3. Write a 45-word employer-ready 'aiSummary', 2-3 verified 'strengths' (with quote evidence), 2 'improvements', a 12-word 'softSkillSummary', and per-question 'questionSummaries'.

Return strictly valid JSON:
{
  "overallScore": number,
  "commScore": number,
  "rubric": {
    "domainDepth": number,
    "problemSolving": number,
    "communication": number,
    "resumeConsistency": number
  },
  "headline": "concise role title",
  "verifiedSkills": ["up to 6 verified skills demonstrated"],
  "aiSummary": "string",
  "overallFeedback": "string",
  "softSkillSummary": "string",
  "strengths": ["string"],
  "improvements": ["string"],
  "questionSummaries": [{ "question": "string", "summary": "string" }]
}`;

  let engine = "gemini";
  let analysis;
  try {
    analysis = await callGeminiJson(
      env,
      "You are an objective, strict principal hiring bar-raiser generating deterministic candidate dossiers. Return valid JSON only.",
      evalPrompt,
      0.2,
      1800
    );
  } catch {
    engine = "open-rubric";
    analysis = scoreOpenInterview(row, plan, transcript, skills, integrity);
  }

  const overallScore = Math.max(0, Math.min(100, Math.round(Number(analysis.overallScore) || 0)));
  const commScore = Math.max(0, Math.min(10, Math.round(Number(analysis.commScore) || 0)));
  const approved = overallScore >= 75;
  const status = approved ? "pre_approved" : "feedback";
  const now = new Date().toISOString();

  await env.DB.prepare(
    `UPDATE interview_sessions
     SET status = ?, overall_score = ?, rubric_json = ?, feedback_json = ?, completed_at = ?
     WHERE id = ?`
  )
    .bind(status, overallScore, JSON.stringify(analysis.rubric || {}), JSON.stringify(analysis), now, sessionId)
    .run();

  let badgeId = "";
  if (approved) {
    badgeId = `PX-V-${new Date().getFullYear()}-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
    const verifiedSkills = Array.isArray(analysis.verifiedSkills) && analysis.verifiedSkills.length
      ? analysis.verifiedSkills.slice(0, 6)
      : skills.slice(0, 6);

    await env.DB.prepare(
      `INSERT INTO verified_talent
        (badge_id, session_id, display_name, track, headline, skills_json, rate_usd, overlap, overall_score, comm_score, rubric_json, ai_summary, highlights_json, availability, approved_at, is_listed)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
    )
      .bind(
        badgeId,
        sessionId,
        formatPublicDisplayName(row.candidate_name),
        row.track,
        cleanText(analysis.headline || plan.headline || row.track, 80),
        JSON.stringify(verifiedSkills),
        Number(row.rate_usd) || 3500,
        row.overlap || "4–5h EST / 5–6h CET",
        overallScore,
        commScore,
        JSON.stringify(analysis.rubric || {}),
        String(analysis.aiSummary || analysis.overallFeedback || "").slice(0, 500),
        JSON.stringify(Array.isArray(analysis.strengths) ? analysis.strengths.slice(0, 4) : []),
        plan.availability || "Immediate / 2 Weeks",
        now
      )
      .run();
  }

  return jsonResponse(
    {
      sessionId,
      approved,
      threshold: 75,
      badgeId,
      displayName: formatPublicDisplayName(row.candidate_name),
      track: row.track,
      overallScore,
      commScore,
      rubric: analysis.rubric || {},
      headline: analysis.headline || plan.headline || row.track,
      verifiedSkills: analysis.verifiedSkills || skills,
      aiSummary: analysis.aiSummary || "",
      overallFeedback: analysis.overallFeedback || "",
      softSkillSummary: analysis.softSkillSummary || "",
      strengths: analysis.strengths || [],
      improvements: analysis.improvements || [],
      questionSummaries: analysis.questionSummaries || [],
      integrity
    },
    200,
    0
  );
}

async function handleTalentPool(url, request, env) {
  await ensureTalentVettingTables(env);

  if (request.method === "POST" && url.pathname === "/api/talent-pool/intro") {
    let body = {};
    try {
      body = await request.json();
    } catch {
      return jsonResponse({ error: "Invalid JSON body." }, 400, 0);
    }
    const badgeId = cleanText(body.badgeId, 40);
    const employerName = cleanText(body.employerName, 80);
    const employerEmail = cleanText(body.employerEmail, 120).toLowerCase();
    const company = cleanText(body.company, 80);
    const roleNote = cleanText(body.roleNote, 500);

    if (!badgeId || employerName.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(employerEmail) || company.length < 2) {
      return jsonResponse({ error: "Provide valid name, work email, company, and candidate badge ID." }, 400, 0);
    }

    const exists = await env.DB.prepare("SELECT badge_id, display_name FROM verified_talent WHERE badge_id = ?").bind(badgeId).first();
    if (!exists) return jsonResponse({ error: "Verified candidate badge not found." }, 404, 0);

    const id = `intro_${crypto.randomUUID()}`;
    await env.DB.prepare(
      `INSERT INTO talent_intro_requests (id, badge_id, employer_name, employer_email, company, role_note, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(id, badgeId, employerName, employerEmail, company, roleNote, new Date().toISOString())
      .run();

    return jsonResponse(
      {
        ok: true,
        requestId: id,
        message: `Direct intro request logged for ${exists.display_name} (${badgeId}). Zero agency fees — PrajnX routes your brief securely.`
      },
      200,
      0
    );
  }

  const track = cleanText(url.searchParams.get("track") || "All", 60);
  const minScore = Math.max(0, Math.min(100, Number(url.searchParams.get("minScore")) || 75));
  const maxRate = Math.max(0, Number(url.searchParams.get("maxRate")) || 0);

  const clauses = ["is_listed = 1", "overall_score >= ?"];
  const params = [minScore];
  if (track && track !== "All") {
    clauses.push("track = ?");
    params.push(track);
  }
  if (maxRate > 0) {
    clauses.push("rate_usd <= ?");
    params.push(maxRate);
  }

  const res = await env.DB.prepare(
    `SELECT badge_id, display_name, track, headline, skills_json, rate_usd, overlap, overall_score, comm_score, rubric_json, ai_summary, highlights_json, availability, approved_at
     FROM verified_talent
     WHERE ${clauses.join(" AND ")}
     ORDER BY overall_score DESC, approved_at DESC
     LIMIT 36`
  )
    .bind(...params)
    .all();

  const candidates = (res.results || []).map((r) => {
    let skills = [], rubric = {}, highlights = [];
    try { skills = JSON.parse(r.skills_json || "[]"); } catch {}
    try { rubric = JSON.parse(r.rubric_json || "{}"); } catch {}
    try { highlights = JSON.parse(r.highlights_json || "[]"); } catch {}
    return {
      badgeId: r.badge_id,
      displayName: r.display_name,
      track: r.track,
      headline: r.headline,
      skills,
      rateUsd: r.rate_usd,
      overlap: r.overlap,
      overallScore: r.overall_score,
      commScore: r.comm_score,
      rubric,
      aiSummary: r.ai_summary,
      highlights,
      availability: r.availability,
      approvedAt: r.approved_at
    };
  });

  return jsonResponse({ total: candidates.length, candidates }, 200, 0);
}

const INDEXNOW_KEY = "prajnx2026indexnowkey";

function wrapSvgLines(text, maxChars = 34, maxLines = 3) {
  const words = String(text || "").trim().split(/\s+/).filter(Boolean);
  const lines = [];
  let cur = "";
  for (const w of words) {
    if ((cur + " " + w).trim().length <= maxChars) {
      cur = (cur + " " + w).trim();
    } else {
      if (cur) lines.push(cur);
      cur = w;
      if (lines.length >= maxLines - 1) break;
    }
  }
  if (cur && lines.length < maxLines) lines.push(cur);
  if (!lines.length) lines.push("PRAJNX Trade & Global Talent");
  if (lines.length === maxLines && words.join(" ").length > lines.join(" ").length) {
    lines[maxLines - 1] = lines[maxLines - 1].slice(0, Math.max(4, maxChars - 1)) + "…";
  }
  return lines;
}

function handleDynamicOgSvg(url) {
  const tag = cleanText(url.searchParams.get("tag") || "PRAJNX INSIGHTS", 36).toUpperCase();
  const title = cleanText(url.searchParams.get("title") || "Global Trade & Cross-Border Talent Intelligence", 110);
  const sub = cleanText(url.searchParams.get("sub") || "GIFT City · Independent Technology Group · prajnx.com", 90);
  const lines = wrapSvgLines(title, 32, 3);
  const yStart = lines.length === 1 ? 280 : lines.length === 2 ? 250 : 225;
  const textEls = lines
    .map(
      (ln, idx) =>
        `<text x="72" y="${yStart + idx * 68}" fill="#ffffff" font-family="Inter, -apple-system, BlinkMacSystemFont, sans-serif" font-size="52" font-weight="700" letter-spacing="-1">${escHtml(ln)}</text>`
    )
    .join("");

  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#050d1a"/>
      <stop offset="55%" stop-color="#0a1930"/>
      <stop offset="100%" stop-color="#071321"/>
    </linearGradient>
    <linearGradient id="accent" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#38bdf8"/>
      <stop offset="100%" stop-color="#10b981"/>
    </linearGradient>
  </defs>
  <rect width="1200" height="630" fill="url(#bg)"/>
  <circle cx="1050" cy="120" r="240" fill="#38bdf8" opacity="0.08"/>
  <circle cx="180" cy="560" r="210" fill="#10b981" opacity="0.07"/>
  <rect x="32" y="32" width="1136" height="566" rx="22" fill="none" stroke="url(#accent)" stroke-opacity="0.35" stroke-width="2"/>
  <rect x="72" y="84" width="${Math.min(440, Math.max(150, tag.length * 14 + 48))}" height="38" rx="19" fill="#0ea5e9" fill-opacity="0.16" stroke="#38bdf8" stroke-opacity="0.45"/>
  <text x="96" y="109" fill="#7dd3fc" font-family="JetBrains Mono, monospace" font-size="16" font-weight="700" letter-spacing="2">${escHtml(tag)}</text>
  ${textEls}
  <text x="72" y="472" fill="#94a3b8" font-family="Inter, sans-serif" font-size="24" font-weight="400">${escHtml(sub)}</text>
  <line x1="72" y1="518" x2="1128" y2="518" stroke="#94a3b8" stroke-opacity="0.22"/>
  <text x="72" y="556" fill="#34d399" font-family="JetBrains Mono, monospace" font-size="20" font-weight="700" letter-spacing="3">PRAJNX</text>
  <text x="180" y="556" fill="#cbd5e1" font-family="Inter, sans-serif" font-size="18">prajnxport · prajnxtalent · insights · GIFT City</text>
</svg>`;

  return new Response(svg, {
    status: 200,
    headers: {
      "Content-Type": "image/svg+xml; charset=utf-8",
      "Cache-Control": "public, max-age=86400"
    }
  });
}

async function submitIndexNow(origin = "https://prajnx.com") {
  const base = origin.replace(/\/$/, "");
  const urls = [
    `${base}/`,
    `${base}/prajnxport`,
    `${base}/prajnxtalent`,
    `${base}/blog`,
    ...BLOG_POSTS.map((p) => `${base}/blog/${p.slug}`),
    ...["1006", "0910", "3004", "4202", "8708", "6109", "6907", "7113", "0409"].map((c) => `${base}/blog/hs/${c}`)
  ];
  try {
    const res = await fetch("https://api.indexnow.org/indexnow", {
      method: "POST",
      headers: { "Content-Type": "application/json; charset=utf-8" },
      body: JSON.stringify({
        host: new URL(base).hostname,
        key: INDEXNOW_KEY,
        keyLocation: `${base}/${INDEXNOW_KEY}.txt`,
        urlList: urls
      }),
      signal: AbortSignal.timeout(8000)
    });
    return { ok: res.ok || res.status === 202, status: res.status, submitted: urls.length };
  } catch (err) {
    return { ok: false, status: 0, submitted: urls.length, error: err?.message || "IndexNow request failed" };
  }
}

async function renderVerifiedDossierHtml(badgeId, env, requestUrl) {
  await ensureTalentVettingTables(env);
  const row = await env.DB.prepare(
    `SELECT badge_id, display_name, track, headline, skills_json, rate_usd, overlap, overall_score, comm_score, rubric_json, ai_summary, highlights_json, availability, approved_at
     FROM verified_talent WHERE badge_id = ? AND is_listed = 1`
  )
    .bind(badgeId)
    .first();

  if (!row) return null;

  let skills = [], rubric = {}, highlights = [];
  try { skills = JSON.parse(row.skills_json || "[]"); } catch {}
  try { rubric = JSON.parse(row.rubric_json || "{}"); } catch {}
  try { highlights = JSON.parse(row.highlights_json || "[]"); } catch {}

  const origin = new URL(requestUrl).origin;
  const canonicalUrl = `https://prajnx.com/talent/verified/${encodeURIComponent(row.badge_id)}`;
  const ogSvgUrl = `${origin}/api/og?tag=${encodeURIComponent(row.badge_id + " · " + row.overall_score + "/100")}&title=${encodeURIComponent(row.display_name + " — " + row.headline)}&sub=${encodeURIComponent(row.track + " · $" + row.rate_usd + "/mo · Verified by PrajnX Talent")}`;

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "ProfilePage",
    mainEntity: {
      "@type": "Person",
      name: row.display_name,
      jobTitle: row.headline,
      knowsAbout: skills
    }
  };

  const axisBar = (lbl, val) => {
    const n = Math.max(0, Math.min(100, Number(val) || 0));
    return `<div style="margin-bottom:0.65rem;">
      <div style="display:flex;justify-content:space-between;font-size:0.84rem;margin-bottom:0.2rem;"><span>${escHtml(lbl)}</span><strong>${n}/100</strong></div>
      <div style="height:8px;border-radius:999px;background:#e2e8f0;overflow:hidden;"><div style="height:100%;width:${n}%;background:linear-gradient(90deg,#0b5ed7,#059669);"></div></div>
    </div>`;
  };

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
  <title>${escHtml(row.display_name)} — ${escHtml(row.headline)} (${escHtml(row.badge_id)}) | PRAJNX Talent</title>
  <link rel="canonical" href="${canonicalUrl}" />
  <link rel="icon" type="image/png" href="/assets/prajnx-favicon.png" />
  <meta name="robots" content="index, follow, max-image-preview:large" />
  <meta name="description" content="${escHtml(row.ai_summary || `${row.headline} pre-approved via PrajnX AI Vetting (${row.overall_score}/100).`)}" />
  <meta property="og:type" content="profile" />
  <meta property="og:title" content="${escHtml(row.display_name)} — Verified ${escHtml(row.headline)} (${row.overall_score}/100)" />
  <meta property="og:description" content="${escHtml(row.ai_summary || "Pre-approved on PrajnX Talent.")}" />
  <meta property="og:image" content="https://prajnx.com/assets/earth-horizon.jpg" />
  <meta name="twitter:card" content="summary_large_image" />
  <script type="application/ld+json">${JSON.stringify(jsonLd)}</script>
  <link rel="stylesheet" href="/blog.css" />
</head>
<body class="blog-body">
  <header class="b-header">
    <div class="b-container b-header-inner">
      <a class="b-brand" href="/"><img src="/assets/prajnx-logo.png" alt="PRAJNX" width="666" height="93" /><span class="b-brand-sep">/</span><span class="b-brand-tag">VERIFIED TALENT</span></a>
      <nav class="b-nav"><a href="/prajnxtalent">← Talent Portal</a><a href="/prajnxtalent#ai-vetting">Browse Pool ↗</a></nav>
    </div>
  </header>
  <main class="b-container" style="padding:2rem 1rem 3.5rem;max-width:920px;">
    <section style="background:#071321;color:#fff;border-radius:16px;padding:1.6rem;margin-bottom:1.25rem;border:1px solid rgba(56,189,248,0.28);">
      <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:0.75rem;margin-bottom:0.6rem;">
        <span style="font-family:'JetBrains Mono',monospace;font-size:0.76rem;padding:0.25rem 0.65rem;border-radius:999px;background:rgba(16,185,129,0.2);color:#34d399;border:1px solid rgba(52,211,153,0.4);">PRE-APPROVED · ${escHtml(row.badge_id)}</span>
        <span style="font-family:'JetBrains Mono',monospace;font-size:0.84rem;color:#7dd3fc;">Score: <strong>${row.overall_score}/100</strong> · Comm: <strong>${row.comm_score}/10</strong></span>
      </div>
      <h1 style="margin:0 0 0.35rem;font-size:1.75rem;color:#fff;">${escHtml(row.display_name)} — ${escHtml(row.headline)}</h1>
      <p style="margin:0;color:#cbd5e1;font-size:0.95rem;">${escHtml(row.track)} · <strong>$${Number(row.rate_usd).toLocaleString("en-US")}/mo</strong> · Overlap: ${escHtml(row.overlap)} · Availability: ${escHtml(row.availability)}</p>
      <div style="display:flex;flex-wrap:wrap;gap:0.45rem;margin-top:0.85rem;">
        ${skills.map((s) => `<span style="font-size:0.75rem;padding:0.2rem 0.55rem;border-radius:5px;background:rgba(255,255,255,0.1);color:#f1f5f9;">${escHtml(s)}</span>`).join("")}
      </div>
    </section>

    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:1.15rem;margin-bottom:1.25rem;">
      <section style="background:#fff;border:1px solid #d7e0ec;border-radius:12px;padding:1.2rem;">
        <h2 style="font-size:1.05rem;margin:0 0 0.75rem;">AI Evaluation Rubric Breakdown</h2>
        ${axisBar("Core Domain Depth (40%)", rubric.domainDepth)}
        ${axisBar("Problem Solving & Trade-offs (25%)", rubric.problemSolving)}
        ${axisBar("Communication Clarity (20%)", rubric.communication)}
        ${axisBar("Resume Consistency (15%)", rubric.resumeConsistency)}
      </section>
      <section style="background:#fff;border:1px solid #d7e0ec;border-radius:12px;padding:1.2rem;">
        <h2 style="font-size:1.05rem;margin:0 0 0.65rem;">Verified Dossier Summary</h2>
        <p style="font-size:0.9rem;color:#334155;line-height:1.55;margin:0 0 0.75rem;">${escHtml(row.ai_summary)}</p>
        ${highlights.length ? `<ul style="margin:0;padding-left:1.15rem;font-size:0.85rem;color:#065f46;">${highlights.map((h) => `<li style="margin-bottom:0.35rem;">${escHtml(h)}</li>`).join("")}</ul>` : ""}
        <div style="margin-top:0.85rem;display:flex;gap:0.5rem;flex-wrap:wrap;">
          <a href="${escHtml(ogSvgUrl)}" target="_blank" rel="noopener noreferrer" style="font-size:0.8rem;color:#0b5ed7;font-weight:600;">View Verified Credential Card (SVG) ↗</a>
        </div>
      </section>
    </div>

    <section style="background:#fff;border:1px solid #0b5ed7;border-radius:12px;padding:1.25rem;">
      <h2 style="font-size:1.08rem;margin:0 0 0.3rem;">Request Zero-Commission Direct Intro</h2>
      <p style="font-size:0.85rem;color:#475569;margin:0 0 0.85rem;">US &amp; European hiring teams connect directly with zero staffing markup. Candidate email stays private until intro.</p>
      <form id="vd-intro-form" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:0.6rem;">
        <input id="vd-name" required placeholder="Your Name" style="padding:0.55rem 0.7rem;border:1px solid #b9c9de;border-radius:7px;" />
        <input id="vd-email" type="email" required placeholder="Work Email" style="padding:0.55rem 0.7rem;border:1px solid #b9c9de;border-radius:7px;" />
        <input id="vd-comp" required placeholder="Company Name" style="padding:0.55rem 0.7rem;border:1px solid #b9c9de;border-radius:7px;" />
        <input id="vd-note" placeholder="Role details & timeline (optional)" style="grid-column:1/-1;padding:0.55rem 0.7rem;border:1px solid #b9c9de;border-radius:7px;" />
        <button type="submit" style="grid-column:1/-1;padding:0.65rem 1rem;border:none;border-radius:8px;background:#0b5ed7;color:#fff;font-weight:600;cursor:pointer;">Request Intro w/ ${escHtml(row.display_name)} →</button>
      </form>
      <div id="vd-msg" style="margin-top:0.6rem;font-size:0.85rem;"></div>
    </section>
  </main>
  <script>
    document.getElementById("vd-intro-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const msg = document.getElementById("vd-msg");
      try {
        const res = await fetch("/api/talent-pool/intro", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            badgeId: ${JSON.stringify(row.badge_id)},
            employerName: document.getElementById("vd-name").value.trim(),
            employerEmail: document.getElementById("vd-email").value.trim(),
            company: document.getElementById("vd-comp").value.trim(),
            roleNote: document.getElementById("vd-note").value.trim()
          })
        });
        const d = await res.json();
        if (!res.ok) throw new Error(d.error || "Failed");
        msg.style.color = "#0a7b52";
        msg.textContent = d.message;
      } catch (err) {
        msg.style.color = "#b91c1c";
        msg.textContent = err.message;
      }
    });
  </script>
</body>
</html>`;
}

function buildHsPseoPost(rec) {
  const hs4 = String(rec.c).padStart(4, "0");
  const desc = String(rec.d || `HS ${hs4} Goods`).replace(/\s+/g, " ").trim();
  const shortDesc = desc.length > 72 ? `${desc.slice(0, 69).trim()}…` : desc;
  const ch = String(rec.ch || hs4.slice(0, 2)).padStart(2, "0");
  const bcd = rec.b !== undefined && rec.b !== "" ? `${rec.b}%` : "Check DGFT";
  const gst = rec.g !== undefined && rec.g !== "" ? `${rec.g}%` : "0% (LUT)";

  return {
    slug: `hs/${hs4}`,
    category: "Trade & Exports",
    cluster: `Chapter ${ch} · HS Code Guide`,
    tag: `HS ${hs4}`,
    title: `How to Export ${shortDesc} (HS ${hs4}) from India`,
    description: `Complete Indian export guide for HS ${hs4} (${shortDesc}): Chapter ${ch} classification, GST LUT, FOB/CIF quoting, corridor transit times, and buyer verification.`,
    readTime: "7 min read",
    published: "2026-12-21",
    ctaLabel: `Open HS ${hs4} Live Data in PrajnXport`,
    ctaHref: `/prajnxport?q=${hs4}`,
    highlights: [
      { label: "HS Code", value: hs4 },
      { label: "HS Chapter", value: `Chapter ${ch}` },
      { label: "India Import BCD", value: bcd },
      { label: "Domestic GST Ref", value: gst }
    ],
    callout: {
      tone: "green",
      label: "ZERO-RATED EXPORT RULE",
      text: `Under Indian GST law, qualifying exports of HS ${hs4} billed in convertible foreign exchange with an active annual LUT are zero-rated (0% IGST charged to your overseas buyer).`
    },
    charts: [
      {
        type: "bars",
        title: `Indicative Sea Transit Times for HS ${hs4} from West Coast India`,
        subtitle: "Approximate port-to-port sailing days from Mundra / Nhava Sheva.",
        items: [
          { label: "UAE · Jebel Ali (CEPA)", value: 5, display: "4–6 days", color: "#0a7b52" },
          { label: "Saudi Arabia · Jeddah (SABER)", value: 10, display: "8–12 days", color: "#0891b2" },
          { label: "Singapore · PSA", value: 12, display: "10–14 days", color: "#6366f1" },
          { label: "EU · Rotterdam", value: 26, display: "22–30 days", color: "#0b5ed7" },
          { label: "USA · Newark / NY", value: 33, display: "28–38 days", color: "#0c1829" }
        ]
      }
    ],
    comparisonTable: {
      headers: ["Export Step", "Key Portal / Authority", "Primary Output", "Best Practice"],
      rows: [
        ["1. Market Demand", "PrajnXport (UN Comtrade)", "Top buying countries & gap", "Target low India-share markets"],
        ["2. Buyer Verification", "GLEIF / INSEE / Brreg / ISED", "Active corporate record", "Check US B/L history before credit"],
        ["3. Price & Margin", "FOB / CIF Quote Calc", "Unit USD & INR Proforma", "Quote FOB for first 2–3 orders"],
        ["4. Customs & Origin", "DGFT / ICEGATE", "Shipping Bill + e-CoO", "File CEPA/ECTA origin early"],
        ["5. Payment Security", "Bank L/C / ECGC", "Protected receivables", "Never release B/L unpaid"]
      ]
    },
    sections: [
      {
        heading: `1. Classification & Overview of HS ${hs4}`,
        paragraphs: [
          `Harmonized System heading ${hs4} (Chapter ${ch}) covers: ${desc}. Accurate 4-digit and 8-digit HSN/HS classification determines export policy eligibility, RoDTEP incentive rates, destination import tariffs, and mandatory conformity inspections.`,
          `Reference domestic Indian rates currently list Basic Customs Duty (BCD) around ${bcd} for imports and GST reference slab ${gst}. Always confirm your exact 8-digit ITC-HS code on the DGFT portal before submitting your Shipping Bill.`
        ]
      },
      {
        heading: "2. Mandatory 7-Document Export Pack",
        paragraphs: [
          "Standardize this document checklist before dispatching cargo to Mundra, Nhava Sheva, Kandla, or Chennai to avoid port demurrage and customs holds."
        ],
        bullets: [
          { label: "DGFT IEC & AD Code", text: "Active Importer-Exporter Code linked with your bank AD Code on ICEGATE." },
          { label: "GST LUT", text: "Annual Letter of Undertaking enabling 0% zero-rated export invoicing." },
          { label: "Commercial Invoice & Packing List", text: `State HS ${hs4}, exact net/gross weights, carton/pallet counts, and Incoterm.` },
          { label: "Certificate of Origin (CoO)", text: "Issued via DGFT Common Digital Platform for CEPA (UAE) or ECTA (Australia) duty relief." },
          { label: "Quality / Inspection Certificate", text: "Third-party SGS/Intertek inspection or lab CoA matching buyer specifications." },
          { label: "Bill of Lading (B/L)", text: "Shipping line title document — release only after payment terms are fulfilled." }
        ],
        tip: `Click 'Open HS ${hs4} Live Data in PrajnXport' below to pull live UN Comtrade demand, real importers, and an instant FOB/CIF quote.`
      }
    ],
    faqs: [
      {
        q: `What does HS code ${hs4} cover?`,
        a: `HS ${hs4} (Chapter ${ch}) covers: ${desc}.`
      },
      {
        q: `Can I export HS ${hs4} from India with 0% GST?`,
        a: `Yes — qualifying exports shipped outside India under an active annual GST LUT are zero-rated supplies (0% IGST charged to foreign buyers).`
      }
    ]
  };
}

async function generateWeeklyDigest(env, baseUrl = "https://prajnx.com") {
  const jobsUrl = new URL("/api/jobs", baseUrl);
  const res = await fetchJsonSafe(jobsUrl.toString()).catch(() => null);
  const totalJobs = res?.total || 0;
  const indiaJobs = res?.indiaEligibleCount || 0;
  const topJobs = Array.isArray(res?.jobs) ? res.jobs.slice(0, 5) : [];
  const featuredGuides = BLOG_POSTS.slice(0, 4);
  const dateKey = new Date().toISOString().slice(0, 10);

  const html = `
    <div style="font-family:Inter,sans-serif;max-width:600px;margin:0 auto;background:#f3f6fb;padding:24px;">
      <div style="background:#071321;color:#fff;padding:24px;border-radius:10px 10px 0 0;">
        <p style="margin:0;color:#75d5ff;font-size:12px;letter-spacing:0.12em;">PRAJNX BRIEF · ${dateKey}</p>
        <h1 style="margin:8px 0 0;font-size:22px;">Weekly Trade &amp; Global Talent Dispatch</h1>
      </div>
      <div style="background:#fff;padding:24px;border:1px solid #d7e0ec;border-radius:0 0 10px 10px;">
        <h2 style="font-size:16px;margin:0 0 8px;">Live Global Remote Roles (${totalJobs} synced · ${indiaJobs} India-eligible)</h2>
        <ul style="padding-left:18px;font-size:14px;color:#3f5068;">
          ${topJobs.map((j) => `<li><strong>${escHtml(j.title)}</strong> — ${escHtml(j.company)} (${escHtml(j.region)})</li>`).join("") || "<li>Visit prajnx.com/prajnxtalent for live synced openings.</li>"}
        </ul>
        <h2 style="font-size:16px;margin:18px 0 8px;">Featured Export &amp; Career Playbooks</h2>
        <ul style="padding-left:18px;font-size:14px;">
          ${featuredGuides.map((g) => `<li><a href="https://prajnx.com/blog/${escHtml(g.slug)}">${escHtml(g.title)}</a></li>`).join("")}
        </ul>
        <p style="margin:20px 0 0;font-size:12px;color:#64748b;">Sent from PRAJNX · GIFT City · <a href="https://prajnx.com">prajnx.com</a></p>
      </div>
    </div>`;

  if (env.DB) {
    await env.DB.prepare(
      `CREATE TABLE IF NOT EXISTS newsletter_digests (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        week_key TEXT NOT NULL UNIQUE,
        subject TEXT NOT NULL,
        html TEXT NOT NULL,
        sent_count INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`
    ).run();
    const subject = `PrajnX Brief (${dateKey}) — ${indiaJobs} Global Jobs & Export Guides`;
    await env.DB.prepare(
      `INSERT OR REPLACE INTO newsletter_digests (week_key, subject, html, sent_count) VALUES (?, ?, ?, ?)`
    )
      .bind(dateKey, subject, html, 0)
      .run();

    // Optional live email delivery if RESEND_API_KEY secret is configured
    if (env.RESEND_API_KEY) {
      const subsRes = await env.DB.prepare("SELECT email FROM newsletter_subscribers").all().catch(() => ({ results: [] }));
      const emails = (subsRes.results || []).map((r) => r.email).filter(Boolean);
      let sent = 0;
      for (const to of emails.slice(0, 100)) {
        const r = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${env.RESEND_API_KEY}`,
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            from: env.NEWSLETTER_FROM || "PrajnX Brief <brief@prajnx.com>",
            to: [to],
            subject,
            html
          })
        }).catch(() => null);
        if (r && r.ok) sent++;
      }
      await env.DB.prepare("UPDATE newsletter_digests SET sent_count = ? WHERE week_key = ?").bind(sent, dateKey).run();
    }
  }

  return { dateKey, totalJobs, indiaJobs, html };
}

async function buildDynamicSitemap(env, requestUrl) {
  const today = new Date().toISOString().slice(0, 10);
  const urls = [
    { loc: "https://prajnx.com/", priority: "1.0", freq: "weekly" },
    { loc: "https://prajnx.com/prajnxport", priority: "0.9", freq: "weekly" },
    { loc: "https://prajnx.com/prajnxtalent", priority: "0.9", freq: "daily" },
    { loc: "https://prajnx.com/blog", priority: "0.85", freq: "weekly" }
  ];
  for (const p of BLOG_POSTS) {
    urls.push({ loc: `https://prajnx.com/blog/${p.slug}`, priority: "0.8", freq: "monthly" });
  }
  try {
    const catalog = await loadHsCatalog(env, requestUrl);
    // Include 150 evenly-distributed HS codes + popular priority codes for crawl-budget balance
    const priority = ["1006", "0910", "6109", "3004", "8708", "6907", "7418", "4202", "0804", "0409", "0901", "0902", "0904", "6205", "6403", "7113", "8471", "8517", "9018", "9403"];
    const added = new Set();
    for (const code of priority) {
      if (catalog.descMap.has(code) && !added.has(code)) {
        added.add(code);
        urls.push({ loc: `https://prajnx.com/blog/hs/${code}`, priority: "0.7", freq: "monthly" });
      }
    }
    const step = Math.max(1, Math.floor(catalog.items.length / 130));
    for (let i = 0; i < catalog.items.length && added.size < 150; i += step) {
      const code = String(catalog.items[i].c);
      if (!added.has(code)) {
        added.add(code);
        urls.push({ loc: `https://prajnx.com/blog/hs/${code}`, priority: "0.65", freq: "monthly" });
      }
    }
  } catch {
    // static URLs still emitted
  }

  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls
    .map(
      (u) => `  <url><loc>${u.loc}</loc><lastmod>${today}</lastmod><changefreq>${u.freq}</changefreq><priority>${u.priority}</priority></url>`
    )
    .join("\n")}\n</urlset>`;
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
        image: ["https://prajnx.com/assets/earth-horizon.jpg"],
        ...(Array.isArray(post.keywords) && post.keywords.length ? { keywords: post.keywords.join(", ") } : {}),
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

  const keywordsMeta =
    Array.isArray(post.keywords) && post.keywords.length
      ? `\n  <meta name="keywords" content="${escHtml(post.keywords.join(", "))}" />`
      : "";

  const internalLinksHtml =
    Array.isArray(post.internalLinks) && post.internalLinks.length
      ? `<section class="b-faq"><h2 style="font-size:1.12rem;margin:0 0 0.7rem;">Explore Related PrajnX Tools &amp; Guides</h2><ul class="b-article-list">${post.internalLinks
          .map((l) => `<li><a href="${escHtml(l.href)}" style="color:var(--b-accent);font-weight:600;text-decoration:none;">${escHtml(l.label)} →</a>${l.note ? ` — ${escHtml(l.note)}` : ""}</li>`)
          .join("")}</ul></section>`
      : "";

  const referencesHtml =
    Array.isArray(post.references) && post.references.length
      ? `<section class="b-faq"><h2 style="font-size:1.12rem;margin:0 0 0.7rem;">Official Sources &amp; Authority References</h2><ul class="b-article-list">${post.references
          .map((r) => `<li><a href="${escHtml(r.url)}" target="_blank" rel="noopener noreferrer" style="color:var(--b-accent);text-decoration:underline;">${escHtml(r.label)} ↗</a></li>`)
          .join("")}</ul></section>`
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
  <title>${escHtml(post.title)} | ${post.title.length > 48 ? "PRAJNX" : "PRAJNX Insights"}</title>
  <link rel="canonical" href="${canonicalUrl}" />
  <link rel="alternate" type="text/plain" href="https://prajnx.com/llms.txt" title="LLMs Context" />
  <link rel="icon" type="image/png" href="/assets/prajnx-favicon.png" />
  <meta name="theme-color" content="#071321" />
  <meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1" />
  <meta name="description" content="${escHtml(post.description)}" />${keywordsMeta}
  <meta property="og:type" content="article" />
  <meta property="og:site_name" content="PRAJNX" />
  <meta property="og:url" content="${canonicalUrl}" />
  <meta property="og:title" content="${escHtml(post.title)}" />
  <meta property="og:description" content="${escHtml(post.description)}" />
  <meta property="og:image" content="https://prajnx.com/assets/earth-horizon.jpg" />
  <meta property="article:published_time" content="${escHtml(post.published)}" />
  <meta property="article:section" content="${escHtml(post.category || post.tag || "Insights")}" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${escHtml(post.title)}" />
  <meta name="twitter:description" content="${escHtml(post.description)}" />
  <meta name="twitter:image" content="https://prajnx.com/assets/earth-horizon.jpg" />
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
        ${internalLinksHtml}
        ${referencesHtml}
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

    if (url.pathname === "/api/fx") {
      try {
        return await handleFx(url, request, ctx);
      } catch (err) {
        return jsonResponse({ error: err?.message || "FX rate lookup failed." }, 502, 0);
      }
    }

    if (url.pathname === "/api/sanctions") {
      try {
        return await handleSanctions(url, request, ctx);
      } catch (err) {
        return jsonResponse({ error: err?.message || "Sanctions screen failed." }, 502, 0);
      }
    }

    if (url.pathname === "/api/domain-check") {
      try {
        return await handleDomainCheck(url, request, ctx);
      } catch (err) {
        return jsonResponse({ error: err?.message || "Domain forensic check failed." }, 502, 0);
      }
    }

    if (url.pathname === "/api/tariff") {
      try {
        return await handleTariff(url, request, env, ctx);
      } catch (err) {
        return jsonResponse({ error: err?.message || "Tariff lookup failed." }, 502, 0);
      }
    }

    if (url.pathname === "/api/port-status") {
      try {
        return await handlePortStatus(url, request, ctx);
      } catch (err) {
        return jsonResponse({ error: err?.message || "Port telemetry lookup failed." }, 502, 0);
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
        return await handleAiChat(request, env, ctx);
      } catch (err) {
        return jsonResponse({ error: err?.message || "AI service temporarily unavailable." }, 502, 0);
      }
    }

    if (url.pathname === "/api/interview/start") {
      try {
        return await handleInterviewStart(request, env);
      } catch (err) {
        return jsonResponse({ error: err?.message || "Could not start AI interview." }, 502, 0);
      }
    }

    if (url.pathname === "/api/interview/turn") {
      try {
        return await handleInterviewTurn(request, env);
      } catch (err) {
        return jsonResponse({ error: err?.message || "Interview turn failed." }, 502, 0);
      }
    }

    if (url.pathname === "/api/interview/complete") {
      try {
        return await handleInterviewComplete(request, env);
      } catch (err) {
        return jsonResponse({ error: err?.message || "Interview scoring failed." }, 502, 0);
      }
    }

    if (url.pathname === "/api/talent-pool" || url.pathname === "/api/talent-pool/intro") {
      try {
        return await handleTalentPool(url, request, env);
      } catch (err) {
        return jsonResponse({ error: err?.message || "Talent pool query failed." }, 502, 0);
      }
    }

    if (url.pathname.startsWith("/talent/verified/")) {
      const badgeId = cleanText(decodeURIComponent(url.pathname.slice("/talent/verified/".length)), 40);
      if (badgeId) {
        try {
          const html = await renderVerifiedDossierHtml(badgeId, env, request.url);
          if (html) {
            return withSeoHeaders(
              new Response(html, {
                status: 200,
                headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" }
              }),
              url.pathname,
              true
            );
          }
        } catch {
          // fall through to 404
        }
      }
    }

    if (url.pathname === "/api/og") {
      return handleDynamicOgSvg(url);
    }

    if (url.pathname === `/${INDEXNOW_KEY}.txt`) {
      return new Response(INDEXNOW_KEY, {
        status: 200,
        headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=86400" }
      });
    }

    if (url.pathname === "/api/indexnow") {
      if (request.method !== "POST") return jsonResponse({ error: "Use POST." }, 405, 0);
      const out = await submitIndexNow(url.origin);
      return jsonResponse(out, out.ok ? 200 : 502, 0);
    }

    if (url.pathname === "/api/newsletter/preview") {
      try {
        const digest = await generateWeeklyDigest(env, url.origin);
        return new Response(digest.html, {
          status: 200,
          headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" }
        });
      } catch (err) {
        return jsonResponse({ error: err?.message || "Preview failed." }, 500, 0);
      }
    }

    if (url.pathname === "/sitemap.xml") {
      const xml = await buildDynamicSitemap(env, request.url);
      return withSeoHeaders(new Response(xml, { status: 200 }), "/sitemap.xml", false);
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

    if (url.pathname.startsWith("/blog/hs/")) {
      const hs4 = url.pathname.slice("/blog/hs/".length).replace(/\D/g, "").slice(0, 4);
      if (/^\d{4}$/.test(hs4)) {
        try {
          const catalog = await loadHsCatalog(env, request.url);
          const rec = catalog.items.find((x) => String(x.c) === hs4);
          if (rec) {
            const post = buildHsPseoPost(rec);
            const htmlRes = new Response(renderBlogArticleHtml(post), {
              status: 200,
              headers: {
                "Content-Type": "text/html; charset=utf-8",
                "Cache-Control": "public, max-age=3600"
              }
            });
            return withSeoHeaders(htmlRes, url.pathname, true);
          }
        } catch {
          // fall through to 404
        }
      }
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
  },

  async scheduled(event, env, ctx) {
    ctx.waitUntil(Promise.allSettled([generateWeeklyDigest(env, "https://prajnx.com"), submitIndexNow("https://prajnx.com")]));
  }
};
