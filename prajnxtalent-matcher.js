/**
 * PRAJNX TALENT — Private In-Browser PDF Resume-to-JD Skill Matcher
 *
 * Parses PDF resumes locally in the user's browser via Mozilla PDF.js (zero file upload),
 * or accepts pasted resume/skill text, then scores all live synced /api/jobs openings
 * by overlap and offers a 1-click AI tailored outreach pitch via /api/ai.
 */

(function () {
  "use strict";

  const SKILL_BANK = [
    // Engineering & Cloud
    "typescript", "javascript", "python", "golang", "go", "rust", "java", "c++", "react", "next.js",
    "node.js", "graphql", "sql", "postgresql", "postgres", "mongodb", "redis", "docker", "kubernetes",
    "aws", "gcp", "azure", "terraform", "cloudflare", "workers", "linux", "ci/cd", "microservices",
    "backend", "frontend", "full stack", "fullstack", "devops", "sre", "security", "qa", "ios", "android",
    // AI / ML / Data / RLHF
    "pytorch", "tensorflow", "llm", "rag", "rlhf", "annotation", "annotator", "evaluation", "evals",
    "prompt", "nlp", "computer vision", "mlops", "machine learning", "ai", "data engineer", "spark",
    "airflow", "dbt", "snowflake", "bigquery", "power bi", "tableau", "analytics", "pandas",
    // Finance, Accounting & Tax
    "accounting", "finance", "fp&a", "gaap", "us gaap", "ifrs", "asc 606", "cpa", "acca", "ca",
    "audit", "tax", "bookkeeping", "payroll", "treasury", "netsuite", "xero", "quickbooks", "sap",
    "tally", "reconciliation", "controller",
    // Design & Product
    "figma", "ui/ux", "design system", "product manager", "product design", "saas", "b2b", "fintech"
  ];

  const SAMPLES = {
    eng: "Senior Full-Stack & Cloud Engineer (6 yrs). Stack: TypeScript, React, Next.js, Node.js, Python, PostgreSQL, Redis, Docker, Kubernetes, AWS, Cloudflare Workers, GraphQL, microservices, CI/CD.",
    fin: "Chartered Accountant (CA) & US GAAP / IFRS Senior Accountant (5 yrs). Skilled in ASC 606 revenue recognition, NetSuite, Xero, QuickBooks, FP&A, monthly close, reconciliation, audit, tax compliance.",
    rlhf: "AI Data Annotator & RLHF Specialist (3 yrs). Python, SQL, LLM evaluation, prompt engineering, multimodal labeling, quality rubric evals, coding & finance reasoning trace grading."
  };

  let pdfJsPromise = null;
  function loadPdfJs() {
    if (!pdfJsPromise) {
      pdfJsPromise = import("https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.min.mjs").then((lib) => {
        if (lib?.GlobalWorkerOptions) {
          lib.GlobalWorkerOptions.workerSrc =
            "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.worker.min.mjs";
        }
        return lib;
      });
    }
    return pdfJsPromise;
  }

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
    if (document.getElementById("px-match-style")) return;
    const style = document.createElement("style");
    style.id = "px-match-style";
    style.textContent = `
      .px-m-card {
        background: var(--t-surface, #ffffff);
        border: 1px solid var(--t-border, #d7e0ec);
        border-radius: 12px;
        padding: 1.25rem;
        margin: 0 0 1.35rem;
        box-shadow: var(--t-shadow, 0 2px 10px rgba(0,0,0,0.04));
      }
      .px-m-head {
        display: flex;
        flex-wrap: wrap;
        justify-content: space-between;
        align-items: flex-end;
        gap: 0.75rem;
        margin-bottom: 0.85rem;
      }
      .px-m-grid {
        display: grid;
        grid-template-columns: minmax(0, 0.95fr) minmax(0, 1.05fr);
        gap: 1.15rem;
        align-items: start;
      }
      .px-m-drop {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 0.55rem;
        padding: 0.65rem 0.8rem;
        border: 1px dashed var(--t-border-strong, #94a3b8);
        border-radius: 8px;
        background: var(--t-surface-subtle, #f8fafd);
        margin-bottom: 0.6rem;
        font-size: 0.82rem;
      }
      .px-m-textarea {
        width: 100%;
        min-height: 92px;
        padding: 0.65rem 0.75rem;
        border: 1px solid var(--t-border-strong, #b9c9de);
        border-radius: 8px;
        background: var(--t-surface, #fff);
        color: var(--t-text, #0c1829);
        font-family: inherit;
        font-size: 0.86rem;
        resize: vertical;
      }
      .px-m-actions {
        display: flex;
        flex-wrap: wrap;
        gap: 0.45rem;
        margin-top: 0.6rem;
      }
      .px-m-skills {
        display: flex;
        flex-wrap: wrap;
        gap: 0.35rem;
        margin-top: 0.55rem;
      }
      .px-m-pill {
        font-family: var(--font-mono, "JetBrains Mono", monospace);
        font-size: 0.68rem;
        padding: 0.16rem 0.45rem;
        border-radius: 4px;
        background: rgba(11, 94, 215, 0.1);
        color: var(--t-accent-text, #0b5ed7);
      }
      .px-m-results {
        display: flex;
        flex-direction: column;
        gap: 0.55rem;
        max-height: 315px;
        overflow-y: auto;
      }
      .px-m-row {
        padding: 0.65rem 0.8rem;
        border: 1px solid var(--t-border, #d7e0ec);
        border-radius: 8px;
        background: var(--t-surface-subtle, #f8fafd);
        display: flex;
        justify-content: space-between;
        align-items: flex-start;
        gap: 0.65rem;
      }
      .px-m-score {
        font-family: var(--font-mono, "JetBrains Mono", monospace);
        font-size: 0.76rem;
        font-weight: 700;
        padding: 0.22rem 0.5rem;
        border-radius: 6px;
        background: #e7f6ef;
        color: #0a7b52;
        border: 1px solid #b6e3ce;
        white-space: nowrap;
      }
      @media (max-width: 860px) {
        .px-m-grid { grid-template-columns: 1fr; }
        .px-m-textarea { font-size: 16px; }
      }
    `;
    document.head.appendChild(style);
  }

  function extractSkills(text) {
    const low = ` ${String(text || "").toLowerCase()} `;
    const found = new Set();
    for (const sk of SKILL_BANK) {
      const escaped = sk.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const rx = sk.length <= 2 ? new RegExp(`\\b${escaped}\\b`, "i") : new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`, "i");
      if (rx.test(low)) found.add(sk);
    }
    return Array.from(found);
  }

  function scoreJob(job, resumeSkills, resumeWordsSet) {
    const jobText = `${job.title || ""} ${(job.skills || []).join(" ")} ${job.desc || ""} ${job.track || ""}`;
    const jobSkills = extractSkills(jobText);
    const matched = [];
    const missing = [];

    for (const js of jobSkills) {
      if (resumeSkills.includes(js)) matched.push(js);
      else missing.push(js);
    }

    let score = 0;
    if (jobSkills.length) {
      score = Math.round((matched.length / jobSkills.length) * 82);
    } else {
      const tokens = jobText.toLowerCase().split(/\W+/).filter((t) => t.length >= 4);
      const overlap = tokens.filter((t) => resumeWordsSet.has(t));
      score = Math.min(72, overlap.length * 14);
    }
    if (matched.length >= 3) score += 10;
    if (job.indiaEligible) score += 6;
    if (job.source === "Direct ATS") score += 4;
    return {
      job,
      score: Math.min(98, Math.max(matched.length ? 32 : 0, score)),
      matched: matched.slice(0, 5),
      missing: missing.slice(0, 3)
    };
  }

  function mount() {
    if (document.getElementById("px-resume-matcher")) return;
    const opps = document.getElementById("opportunities");
    const analytics = document.getElementById("live-analytics-grid");
    if (!opps || !analytics) return;

    const card = document.createElement("section");
    card.id = "px-resume-matcher";
    card.className = "px-m-card";
    card.setAttribute("aria-label", "Private In-Browser Resume Fit Matcher");
    card.innerHTML = `
      <div class="px-m-head">
        <div>
          <p class="t-section-kicker" style="margin:0 0 0.15rem;">100% PRIVATE IN-BROWSER · PDF.JS PARSER</p>
          <h3 class="t-chart-title" style="margin:0;">Resume-to-Job Fit Matcher (Zero Upload)</h3>
        </div>
        <span class="t-mono" id="px-m-status" style="color:var(--t-text-muted);font-size:0.78rem;">Drop a PDF resume or paste skills to rank live roles</span>
      </div>
      <div class="px-m-grid">
        <div>
          <div class="px-m-drop">
            <input type="file" id="px-m-pdf" accept="application/pdf,.pdf" style="max-width:240px;" aria-label="Select PDF resume" />
            <span style="color:var(--t-text-muted);">Parsed locally via PDF.js — never uploaded</span>
          </div>
          <textarea id="px-m-text" class="px-m-textarea" placeholder="Paste your resume summary, tech stack, certifications (CA/CPA/AWS), or target role…"></textarea>
          <div class="px-m-actions">
            <button type="button" class="t-btn t-btn-primary t-btn-sm" id="px-m-run">Score Live Jobs</button>
            <button type="button" class="t-btn t-btn-secondary t-btn-sm" data-m-sample="eng">Sample: Full-Stack</button>
            <button type="button" class="t-btn t-btn-secondary t-btn-sm" data-m-sample="fin">Sample: CA / Finance</button>
            <button type="button" class="t-btn t-btn-secondary t-btn-sm" data-m-sample="rlhf">Sample: AI RLHF</button>
          </div>
          <div class="px-m-skills" id="px-m-skills"></div>
        </div>
        <div>
          <div class="px-m-results" id="px-m-results">
            <p class="t-section-desc" style="margin:0.4rem 0;font-size:0.84rem;">Select a PDF resume or click a sample profile on the left to rank live synced openings by exact skill match.</p>
          </div>
          <div id="px-m-ai-out" style="margin-top:0.65rem;"></div>
        </div>
      </div>
    `;
    analytics.parentNode.insertBefore(card, analytics);
  }

  function runMatch() {
    const raw = (document.getElementById("px-m-text")?.value || "").trim();
    const skillsEl = document.getElementById("px-m-skills");
    const resEl = document.getElementById("px-m-results");
    const statusEl = document.getElementById("px-m-status");
    if (!resEl) return;

    const resumeSkills = extractSkills(raw);
    if (skillsEl) {
      skillsEl.innerHTML = resumeSkills.length
        ? resumeSkills.slice(0, 14).map((s) => `<span class="px-m-pill">${esc(s)}</span>`).join("")
        : `<span style="font-size:0.76rem;color:var(--t-text-muted);">No recognized skills extracted yet — add role/tool keywords.</span>`;
    }

    const jobs = window.PrajnXTalent?.getLiveJobs?.() || [];
    if (!raw) {
      resEl.innerHTML = `<p class="t-section-desc" style="margin:0.4rem 0;font-size:0.84rem;">Drop a PDF resume or paste your skills, then click <strong>Score Live Jobs</strong>.</p>`;
      return;
    }
    if (!jobs.length) {
      resEl.innerHTML = `<p class="t-section-desc" style="margin:0.4rem 0;font-size:0.84rem;">Waiting for live job feed sync… matches will appear automatically once loaded.</p>`;
      return;
    }

    const wordsSet = new Set(raw.toLowerCase().split(/\W+/).filter((w) => w.length >= 4));
    const ranked = jobs
      .map((j) => scoreJob(j, resumeSkills, wordsSet))
      .filter((r) => r.score >= 30)
      .sort((a, b) => b.score - a.score)
      .slice(0, 6);

    if (statusEl) {
      statusEl.textContent = `${resumeSkills.length} skills extracted · Scored ${jobs.length} live jobs`;
    }

    if (!ranked.length) {
      resEl.innerHTML = `<p class="t-section-desc" style="margin:0.4rem 0;font-size:0.84rem;">No strong keyword matches found in current batch. Try adding broader domain terms (e.g. Python, SQL, Accounting, React, Annotation).</p>`;
      return;
    }

    resEl.innerHTML = ranked
      .map((r, i) => `
        <div class="px-m-row">
          <div style="min-width:0;">
            <div style="display:flex;align-items:center;gap:0.45rem;flex-wrap:wrap;">
              <strong>${esc(r.job.title)}</strong>
              <span class="t-mono" style="font-size:0.72rem;color:var(--t-text-muted);">${esc(r.job.company)} · ${esc(r.job.source)}</span>
            </div>
            <div style="font-size:0.76rem;color:var(--t-text-muted);margin-top:0.2rem;">
              ${r.matched.length ? `<span style="color:#0a7b52;">Matched: ${esc(r.matched.join(", "))}</span>` : "Text overlap match"}
              ${r.missing.length ? ` · <span style="color:#b45309;">Add: ${esc(r.missing.join(", "))}</span>` : ""}
            </div>
            <div style="display:flex;gap:0.45rem;margin-top:0.4rem;flex-wrap:wrap;">
              <a class="t-btn t-btn-secondary t-btn-sm" href="${esc(r.job.url)}" target="_blank" rel="noopener noreferrer" style="padding:0.22rem 0.55rem;font-size:0.74rem;">Apply Direct ↗</a>
              <button type="button" class="t-btn t-btn-secondary t-btn-sm" data-m-ai="${i}" style="padding:0.22rem 0.55rem;font-size:0.74rem;">Tailor Pitch ✨</button>
            </div>
          </div>
          <span class="px-m-score">${r.score}% Fit</span>
        </div>
      `)
      .join("");

    resEl.querySelectorAll("[data-m-ai]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const item = ranked[Number(btn.getAttribute("data-m-ai"))];
        const out = document.getElementById("px-m-ai-out");
        if (!item || !out) return;
        btn.disabled = true;
        btn.textContent = "Drafting…";
        out.innerHTML = `<div style="font-size:0.8rem;padding:0.55rem 0.7rem;border-radius:7px;background:#eef5ff;color:#0c2f63;">Drafting tailored outreach note for <strong>${esc(item.job.company)}</strong>…</div>`;
        try {
          const res = await fetch("/api/ai", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              page: "/prajnxtalent#matcher",
              messages: [
                {
                  role: "user",
                  text: `Write a crisp 110-word cold outreach email from an Indian candidate to ${item.job.company} for "${item.job.title}" (${item.job.location}). Highlight matching strengths (${item.matched.join(", ") || "relevant experience"}) from this resume snippet and address timezone overlap:\n\n${raw.slice(0, 900)}`
                }
              ]
            })
          });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
          out.innerHTML = `<div style="font-size:0.8rem;padding:0.65rem 0.8rem;border-radius:8px;border-left:3px solid #0b5ed7;background:#eef5ff;color:#0c2f63;line-height:1.45;"><strong>Tailored Pitch (${esc(item.job.company)}):</strong><br>${esc(data.reply || "").replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>").replace(/\n/g, "<br>")}</div>`;
        } catch (err) {
          out.innerHTML = `<div style="font-size:0.8rem;padding:0.55rem 0.7rem;border-radius:7px;background:#fffbeb;color:#78350f;">AI Tailor unavailable: ${esc(err.message)}</div>`;
        } finally {
          btn.disabled = false;
          btn.textContent = "Tailor Pitch ✨";
        }
      });
    });
  }

  function init() {
    injectStyles();
    mount();
    if (!document.getElementById("px-resume-matcher")) return;

    document.getElementById("px-m-run")?.addEventListener("click", runMatch);
    document.querySelectorAll("[data-m-sample]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const key = btn.getAttribute("data-m-sample");
        const ta = document.getElementById("px-m-text");
        if (ta && SAMPLES[key]) {
          ta.value = SAMPLES[key];
          runMatch();
        }
      });
    });

    document.getElementById("px-m-pdf")?.addEventListener("change", async (e) => {
      const file = e.target.files?.[0];
      const statusEl = document.getElementById("px-m-status");
      const ta = document.getElementById("px-m-text");
      if (!file || !ta) return;
      if (statusEl) statusEl.textContent = `Reading ${file.name} locally in browser…`;
      try {
        const pdfjs = await loadPdfJs();
        const buf = await file.arrayBuffer();
        const pdf = await pdfjs.getDocument({ data: buf }).promise;
        let fullText = "";
        const maxPages = Math.min(pdf.numPages, 6);
        for (let p = 1; p <= maxPages; p++) {
          const page = await pdf.getPage(p);
          const content = await page.getTextContent();
          fullText += " " + content.items.map((it) => it.str || "").join(" ");
        }
        ta.value = fullText.replace(/\s+/g, " ").trim().slice(0, 6000);
        if (statusEl) statusEl.textContent = `Loaded ${file.name} (${maxPages}p) privately — scoring…`;
        runMatch();
      } catch (err) {
        if (statusEl) statusEl.textContent = `PDF parse error: ${err.message}. Try pasting resume text directly.`;
      }
    });

    document.addEventListener("prajnx:jobs-updated", () => {
      if ((document.getElementById("px-m-text")?.value || "").trim()) {
        runMatch();
      }
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
