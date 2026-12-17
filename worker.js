/**
 * PRAJNX / PRAJNXPORT — Cloudflare Worker Edge Router & Trade Intelligence API
 *
 * - Serves static assets via env.ASSETS (with clean /prajnxport -> /prajnxport.html rewrite)
 * - Proxies & edge-caches UN Comtrade bilateral export flows (/api/trade?hs=XXXX)
 * - Proxies & edge-caches UN Comtrade global market gap flows (/api/gap?hs=XXXX)
 */

const COMTRADE_BASE = "https://comtradeapi.un.org/public/v1/preview/C/A/HS";
const TARGET_IMPORTERS = "842,826,276,784,682,702,528,124,392,36";
const CACHE_TTL_SECONDS = 86400; // 24h edge cache

function jsonResponse(data, status = 200, cacheSeconds = CACHE_TTL_SECONDS) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": status === 200 ? `public, max-age=${cacheSeconds}` : "no-store"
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

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    if (url.pathname === "/api/trade" || url.pathname === "/api/gap") {
      const hs = (url.searchParams.get("hs") || "").replace(/\D/g, "");
      if (!/^\d{4}(\d{2})?$/.test(hs)) {
        return jsonResponse({ error: "Provide a valid 4- or 6-digit HS code (?hs=1006)." }, 400);
      }
      try {
        return url.pathname === "/api/trade"
          ? await handleTrade(hs, request, ctx)
          : await handleGap(hs, request, ctx);
      } catch (err) {
        return jsonResponse(
          { error: err?.message || "Upstream trade registry temporarily unavailable." },
          502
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
