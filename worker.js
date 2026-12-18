/**
 * PRAJNX / PRAJNXPORT — Cloudflare Worker Edge Router & Trade Intelligence API
 *
 * - Serves static assets via env.ASSETS (with clean /prajnxport -> /prajnxport.html rewrite)
 * - Proxies & edge-caches UN Comtrade bilateral export flows (/api/trade?hs=XXXX)
 * - Proxies & edge-caches UN Comtrade global market gap flows (/api/gap?hs=XXXX)
 * - Serves India Product Sourcing Atlas from D1 (/api/sourcing)
 * - Serves Indian Suppliers, Foreign Importers (D1), & Live Global Registries (/api/businesses)
 */

const COMTRADE_BASE = "https://comtradeapi.un.org/public/v1/preview/C/A/HS";
const TARGET_IMPORTERS = "842,826,276,784,682,702,528,124,392,36";
const CACHE_TTL_SECONDS = 86400; // 24h edge cache for UN Comtrade
const DIRECTORY_CACHE_SECONDS = 3600; // 1h edge cache for D1 & global registries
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

async function handleSourcing(url, request, env, ctx) {
  if (!env.DB) return jsonResponse({ error: "Directory database unavailable." }, 503, 0);

  const q = cleanText(url.searchParams.get("q"));
  const state = cleanText(url.searchParams.get("state"), 60);
  const sector = cleanText(url.searchParams.get("sector"), 60);
  const page = parsePage(url.searchParams.get("page"));
  const offset = (page - 1) * PAGE_SIZE;

  const cache = caches.default;
  const cacheKey = new Request(
    new URL(`/api/sourcing?q=${encodeURIComponent(q)}&state=${encodeURIComponent(state)}&sector=${encodeURIComponent(sector)}&page=${page}`, request.url).toString()
  );
  const cached = await cache.match(cacheKey);
  if (cached) return cached;

  const clauses = [];
  const params = [];

  if (q) {
    appendWordSearch(q, ["product", "district", "state", "sector", "category"], clauses, params);
  }
  if (state && state.toLowerCase() !== "all") {
    clauses.push("state = ?");
    params.push(state);
  }
  if (sector && sector.toLowerCase() !== "all") {
    clauses.push("sector = ?");
    params.push(sector);
  }

  const whereSql = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";

  const [countRes, itemsRes, statesRes, sectorsRes] = await env.DB.batch([
    env.DB.prepare(`SELECT COUNT(*) AS total FROM odop_products ${whereSql}`).bind(...params),
    env.DB.prepare(
      `SELECT id, state, district, product, category, sector, port FROM odop_products ${whereSql} ORDER BY state ASC, district ASC, product ASC LIMIT ? OFFSET ?`
    ).bind(...params, PAGE_SIZE, offset),
    env.DB.prepare("SELECT DISTINCT state FROM odop_products WHERE state != '' ORDER BY state ASC"),
    env.DB.prepare("SELECT DISTINCT sector FROM odop_products WHERE sector != '' ORDER BY sector ASC")
  ]);

  const total = Number(countRes.results?.[0]?.total || 0);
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
    headers: { Accept: "application/json", "User-Agent": "PrajnXport/1.0" }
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
      `/api/businesses?scope=${scope}&q=${encodeURIComponent(q)}&hs=${hs}&state=${encodeURIComponent(state)}&district=${encodeURIComponent(district)}&origin=${origin}&country=${country}&page=${page}`,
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
        source: "Live Registry Proxy · GLEIF (Global) & France INSEE Annuaire"
      },
      200,
      DIRECTORY_CACHE_SECONDS
    );
    ctx.waitUntil(cache.put(cacheKey, response.clone()));
    return response;
  }

  if (!env.DB) return jsonResponse({ error: "Directory database unavailable." }, 503, 0);

  if (scope === "foreign") {
    const clauses = [];
    const params = [];

    if (hs.length >= 4) {
      clauses.push("hs4 = ?");
      params.push(hs.slice(0, 4));
    }
    if (q) {
      appendWordSearch(q, ["company", "city", "region", "hs4", "hs6", "origin"], clauses, params);
    }

    const baseWhere = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
    const filteredClauses = [...clauses];
    const filteredParams = [...params];
    if (origin === "india") {
      filteredClauses.push("origin LIKE '%India%'");
    }
    const whereSql = filteredClauses.length ? `WHERE ${filteredClauses.join(" AND ")}` : "";

    const [totalRes, indiaCountRes, itemsRes] = await env.DB.batch([
      env.DB.prepare(`SELECT COUNT(*) AS total FROM foreign_importers ${whereSql}`).bind(...filteredParams),
      env.DB.prepare(
        `SELECT COUNT(*) AS cnt FROM foreign_importers ${baseWhere ? baseWhere + " AND " : "WHERE "}origin LIKE '%India%'`
      ).bind(...params),
      env.DB.prepare(
        `SELECT id, hs4, hs6, company, city, region, postal, origin FROM foreign_importers ${whereSql} ORDER BY CASE WHEN origin LIKE '%India%' THEN 0 ELSE 1 END, company ASC LIMIT ? OFFSET ?`
      ).bind(...filteredParams, PAGE_SIZE, offset)
    ]);

    const total = Number(totalRes.results?.[0]?.total || 0);
    const indiaOriginCount = Number(indiaCountRes.results?.[0]?.cnt || 0);
    const response = jsonResponse(
      {
        scope: "foreign",
        hs: hs.slice(0, 4),
        origin: origin === "india" ? "india" : "all",
        total,
        indiaOriginCount,
        page,
        pageSize: PAGE_SIZE,
        pages: Math.max(1, Math.ceil(total / PAGE_SIZE)),
        items: itemsRes.results || [],
        source: "Govt of Canada / ISED Importers Database (2024 · 20,409 Records)"
      },
      200,
      DIRECTORY_CACHE_SECONDS
    );
    ctx.waitUntil(cache.put(cacheKey, response.clone()));
    return response;
  }

  // scope === "india"
  const clauses = [];
  const params = [];
  if (q) {
    appendWordSearch(q, ["company", "seller", "product", "district", "state"], clauses, params);
  }
  if (state && state.toLowerCase() !== "all") {
    clauses.push("state = ?");
    params.push(state);
  }
  if (district && district.toLowerCase() !== "all") {
    clauses.push("district LIKE ?");
    params.push(`%${district}%`);
  }

  const whereSql = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
  const [countRes, itemsRes, statesRes] = await env.DB.batch([
    env.DB.prepare(`SELECT COUNT(*) AS total FROM indian_suppliers ${whereSql}`).bind(...params),
    env.DB.prepare(
      `SELECT id, company, seller, contact, product, state, district, source FROM indian_suppliers ${whereSql} ORDER BY state ASC, district ASC, company ASC LIMIT ? OFFSET ?`
    ).bind(...params, PAGE_SIZE, offset),
    env.DB.prepare("SELECT DISTINCT state FROM indian_suppliers WHERE state != '' ORDER BY state ASC")
  ]);

  const total = Number(countRes.results?.[0]?.total || 0);
  const response = jsonResponse(
    {
      scope: "india",
      total,
      page,
      pageSize: PAGE_SIZE,
      pages: Math.max(1, Math.ceil(total / PAGE_SIZE)),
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

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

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

    if (url.pathname === "/prajnxport" || url.pathname === "/prajnxport/") {
      const portalUrl = new URL("/prajnxport.html", url);
      return env.ASSETS.fetch(new Request(portalUrl.toString(), request));
    }

    return env.ASSETS.fetch(request);
  }
};
