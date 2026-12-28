/**
 * PRAJNX TALENT — Mercor-Style AI Vetting Interviewer & Pre-Approved Talent Pool
 *
 * Combines MIT FoloUp-adapted dynamic questioning & evidence-based rubric scoring
 * with browser Web Speech API / Web Audio API voice room, tab-switch & paste
 * integrity tracking, and Cloudflare D1-backed Pre-Approved Employer Pool.
 */

(function () {
  "use strict";

  const state = {
    mode: "interview", // "interview" | "pool"
    phase: "setup",    // "setup" | "room" | "scorecard"
    sessionId: "",
    track: "Engineering",
    brief: "",
    questions: [],
    qIndex: 0,
    isFollowUp: false,
    currentQuestion: "",
    turns: [],
    qStartMs: 0,
    tabSwitches: 0,
    pasteEvents: 0,
    voiceOut: false,
    recognizing: false,
    recognition: null,
    audioCtx: null,
    micStream: null,
    meterRaf: 0,
    timerInterval: 0,
    scorecard: null,
    pool: []
  };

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
    if (document.getElementById("px-iv-style")) return;
    const style = document.createElement("style");
    style.id = "px-iv-style";
    style.textContent = `
      .px-iv-section { padding: 3rem 0; border-top: 1px solid var(--t-border, #d7e0ec); }
      .px-iv-tabs { display: flex; flex-wrap: wrap; gap: 0.5rem; margin-bottom: 1.15rem; }
      .px-iv-card {
        background: var(--t-surface, #ffffff);
        border: 1px solid var(--t-border, #d7e0ec);
        border-radius: 14px;
        padding: 1.4rem;
        box-shadow: var(--t-shadow, 0 4px 18px rgba(0,0,0,0.05));
      }
      .px-iv-form-grid {
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: 0.85rem;
      }
      .px-iv-full { grid-column: 1 / -1; }
      .px-iv-room-head {
        display: flex;
        flex-wrap: wrap;
        justify-content: space-between;
        align-items: center;
        gap: 0.75rem;
        padding-bottom: 0.9rem;
        border-bottom: 1px solid var(--t-border, #d7e0ec);
        margin-bottom: 1rem;
      }
      .px-iv-prog-track {
        height: 8px;
        background: var(--t-bar-bg, #e2e8f0);
        border-radius: 999px;
        overflow: hidden;
        margin-bottom: 1rem;
      }
      .px-iv-prog-fill {
        height: 100%;
        background: linear-gradient(90deg, #0b5ed7, #059669);
        transition: width 0.3s ease;
      }
      .px-iv-qbox {
        background: linear-gradient(135deg, #071321 0%, #0d223d 100%);
        color: #f8fafc;
        border-radius: 12px;
        padding: 1.2rem 1.3rem;
        margin-bottom: 1rem;
      }
      .px-iv-qbox-tag {
        font-family: var(--font-mono, "JetBrains Mono", monospace);
        font-size: 0.7rem;
        letter-spacing: 0.1em;
        text-transform: uppercase;
        color: #7dd3fc;
        display: block;
        margin-bottom: 0.35rem;
      }
      .px-iv-qbox h3 { margin: 0; font-size: 1.15rem; line-height: 1.45; color: #fff; }
      .px-iv-ack {
        margin-top: 0.6rem;
        padding: 0.55rem 0.75rem;
        border-radius: 8px;
        background: rgba(56, 189, 248, 0.14);
        border-left: 3px solid #38bdf8;
        font-size: 0.85rem;
        color: #e0f2fe;
      }
      .px-iv-voice-bar {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 0.65rem;
        margin-bottom: 0.75rem;
      }
      .px-iv-meter {
        flex: 1 1 140px;
        height: 10px;
        border-radius: 999px;
        background: var(--t-bar-bg, #e2e8f0);
        overflow: hidden;
      }
      .px-iv-meter-fill {
        height: 100%;
        width: 0%;
        background: linear-gradient(90deg, #059669, #38bdf8);
        transition: width 0.08s linear;
      }
      .px-iv-ans {
        width: 100%;
        min-height: 135px;
        padding: 0.8rem 0.9rem;
        border: 1px solid var(--t-border-strong, #b9c9de);
        border-radius: 10px;
        background: var(--t-surface-subtle, #f8fafd);
        color: var(--t-text, #0c1829);
        font-family: inherit;
        font-size: 0.94rem;
        line-height: 1.5;
        resize: vertical;
      }
      .px-iv-score-grid {
        display: grid;
        grid-template-columns: minmax(0, 0.9fr) minmax(0, 1.1fr);
        gap: 1.25rem;
        align-items: start;
      }
      .px-iv-badge-box {
        padding: 1.1rem;
        border-radius: 12px;
        border: 1px solid #b6e3ce;
        background: #ecfdf5;
        color: #064e3b;
        text-align: center;
      }
      .px-iv-badge-box.is-pending {
        border-color: #fde68a;
        background: #fffbeb;
        color: #78350f;
      }
      .px-iv-pool-grid {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 1rem;
        margin-top: 1rem;
      }
      .px-iv-pool-card {
        border: 1px solid var(--t-border, #d7e0ec);
        border-radius: 12px;
        padding: 1.1rem;
        background: var(--t-surface-subtle, #f8fafd);
        display: flex;
        flex-direction: column;
        justify-content: space-between;
        gap: 0.7rem;
      }
      .px-iv-pill {
        font-family: var(--font-mono, "JetBrains Mono", monospace);
        font-size: 0.68rem;
        padding: 0.16rem 0.45rem;
        border-radius: 5px;
        background: #e7f6ef;
        color: #0a7b52;
        border: 1px solid #b6e3ce;
      }
      @media (max-width: 860px) {
        .px-iv-form-grid, .px-iv-score-grid, .px-iv-pool-grid { grid-template-columns: 1fr; }
        .px-iv-ans { font-size: 16px; }
      }
    `;
    document.head.appendChild(style);
  }

  function mount() {
    if (document.getElementById("ai-vetting")) return;
    const calc = document.getElementById("calculator");
    if (!calc || !calc.parentNode) return;

    const sec = document.createElement("section");
    sec.id = "ai-vetting";
    sec.className = "px-iv-section t-section";
    sec.setAttribute("aria-label", "AI Vetting Interviewer and Pre-Approved Talent Pool");
    sec.innerHTML = `
      <div class="t-container">
        <div class="t-section-head">
          <div>
            <p class="t-section-kicker">STEP 02.5 · MERCOR-STYLE AI VETTING ENGINE (OPEN-SOURCE STACK)</p>
            <h2 class="t-section-title">AI Technical &amp; Domain Interviewer + Pre-Approved Pool</h2>
            <p class="t-section-desc">
              Complete a 5-question adaptive voice/text AI interview grounded in your resume to earn a verifiable <strong>PX-V Badge (Score ≥ 75)</strong> and unlock direct zero-commission US/EU employer intros.
            </p>
          </div>
          <span class="t-mono" id="px-iv-pool-stat" style="color:var(--t-text-muted);">Pool live on Cloudflare D1</span>
        </div>

        <div class="px-iv-tabs" role="tablist">
          <button type="button" class="t-btn t-btn-primary t-btn-sm" data-iv-tab="interview">1. Take AI Vetting Interview</button>
          <button type="button" class="t-btn t-btn-secondary t-btn-sm" data-iv-tab="pool">2. Browse Pre-Approved Pool (Employers)</button>
        </div>

        <div id="px-iv-panel-interview" class="px-iv-card"></div>
        <div id="px-iv-panel-pool" class="px-iv-card" hidden></div>
      </div>
    `;
    calc.parentNode.insertBefore(sec, calc);
  }

  function speakText(text) {
    if (!state.voiceOut || typeof window.speechSynthesis === "undefined") return;
    try {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.rate = 1.02;
      window.speechSynthesis.speak(u);
    } catch {
      // ignore
    }
  }

  function stopMic() {
    state.recognizing = false;
    if (state.recognition) {
      try { state.recognition.stop(); } catch {}
      state.recognition = null;
    }
    if (state.meterRaf) cancelAnimationFrame(state.meterRaf);
    state.meterRaf = 0;
    if (state.micStream) {
      state.micStream.getTracks().forEach((t) => t.stop());
      state.micStream = null;
    }
    if (state.audioCtx) {
      try { state.audioCtx.close(); } catch {}
      state.audioCtx = null;
    }
    const meter = document.getElementById("px-iv-meter-fill");
    if (meter) meter.style.width = "0%";
    const btn = document.getElementById("px-iv-mic-btn");
    if (btn) btn.textContent = "🎙 Start Voice Answer";
  }

  async function toggleMic() {
    if (state.recognizing) {
      stopMic();
      return;
    }
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) {
      alert("Browser Speech Recognition isn't supported in this browser — type or paste your answer cleanly below.");
      return;
    }
    const ansEl = document.getElementById("px-iv-ans");
    const btn = document.getElementById("px-iv-mic-btn");
    const meter = document.getElementById("px-iv-meter-fill");

    try {
      if (navigator.mediaDevices?.getUserMedia) {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        state.micStream = stream;
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) {
          state.audioCtx = new AudioCtx();
          const src = state.audioCtx.createMediaStreamSource(stream);
          const analyser = state.audioCtx.createAnalyser();
          analyser.fftSize = 256;
          src.connect(analyser);
          const dataArr = new Uint8Array(analyser.frequencyBinCount);
          const drawMeter = () => {
            if (!state.recognizing || !state.audioCtx) return;
            analyser.getByteFrequencyData(dataArr);
            let sum = 0;
            for (let i = 0; i < dataArr.length; i++) sum += dataArr[i];
            const avg = sum / dataArr.length;
            if (meter) meter.style.width = `${Math.min(100, Math.round(avg * 1.9))}%`;
            state.meterRaf = requestAnimationFrame(drawMeter);
          };
          state.meterRaf = requestAnimationFrame(drawMeter);
        }
      }

      const rec = new SpeechRec();
      rec.lang = "en-IN";
      rec.continuous = true;
      rec.interimResults = true;
      let baseText = ansEl ? ansEl.value.trim() : "";
      if (baseText) baseText += " ";

      rec.onresult = (ev) => {
        let finalSeg = "";
        let interimSeg = "";
        for (let i = ev.resultIndex; i < ev.results.length; i++) {
          const t = ev.results[i][0].transcript;
          if (ev.results[i].isFinal) finalSeg += t + " ";
          else interimSeg += t;
        }
        if (finalSeg) baseText += finalSeg;
        if (ansEl) ansEl.value = (baseText + interimSeg).trim();
      };
      rec.onerror = () => stopMic();
      rec.onend = () => {
        if (state.recognizing) stopMic();
      };

      state.recognition = rec;
      state.recognizing = true;
      rec.start();
      if (btn) btn.textContent = "⏹ Stop Mic";
    } catch (err) {
      stopMic();
      alert(`Microphone access failed (${err.message}). Type your response cleanly below.`);
    }
  }

  function renderInterviewPanel() {
    const panel = document.getElementById("px-iv-panel-interview");
    if (!panel) return;

    if (state.phase === "setup") {
      const matchedResume = (document.getElementById("px-m-text")?.value || "").trim();
      panel.innerHTML = `
        <form id="px-iv-start-form">
          <div class="px-iv-form-grid">
            <div class="t-field">
              <label for="iv-name">Full Name *</label>
              <input id="iv-name" class="t-input" required placeholder="e.g. Aarav Mehta" />
            </div>
            <div class="t-field">
              <label for="iv-email">Email Address (Kept Private) *</label>
              <input id="iv-email" type="email" class="t-input" required placeholder="you@domain.com" />
            </div>
            <div class="t-field">
              <label for="iv-track">Specialist Track *</label>
              <select id="iv-track" class="t-select">
                <option value="Engineering">Engineering (Full-Stack / AI / Cloud)</option>
                <option value="AI & Data Annotation">AI &amp; Data Annotation / RLHF Evals</option>
                <option value="Finance & Tax">Finance &amp; Tax (CA / CPA / US GAAP)</option>
                <option value="Analytics & Ops">Analytics &amp; Ops (SQL / dbt / BI)</option>
                <option value="Design & Product">Design &amp; Product (Figma / SaaS)</option>
              </select>
            </div>
            <div class="t-field">
              <label for="iv-rate">Expected Monthly Rate (USD)</label>
              <input id="iv-rate" type="number" class="t-input" value="3800" min="500" max="25000" step="100" />
            </div>
            <div class="t-field">
              <label for="iv-overlap">Timezone Overlap</label>
              <input id="iv-overlap" class="t-input" value="4–5h EST / 6h CET" />
            </div>
            <div class="t-field">
              <label for="iv-avail">Availability</label>
              <select id="iv-avail" class="t-select">
                <option value="Immediate">Immediate</option>
                <option value="2 Weeks">2 Weeks Notice</option>
                <option value="30 Days">30 Days</option>
              </select>
            </div>
            <div class="t-field px-iv-full">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:0.5rem;flex-wrap:wrap;margin-bottom:0.25rem;">
                <label for="iv-resume" style="margin:0;">Resume / Project Context (Grounds adaptive follow-up questions)</label>
                ${matchedResume ? `<button type="button" class="t-btn t-btn-secondary t-btn-sm" id="iv-import-resume" style="padding:0.2rem 0.55rem;font-size:0.74rem;">Import from Step 02 Matcher</button>` : ""}
              </div>
              <textarea id="iv-resume" class="px-iv-ans" style="min-height:95px;" placeholder="Paste your resume highlights, production systems, accounting standards (ASC 606/IFRS), or AI eval work…">${esc(matchedResume.slice(0, 3500))}</textarea>
            </div>
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:0.65rem;align-items:center;margin-top:1rem;">
            <button type="submit" class="t-btn t-btn-primary" id="iv-begin-btn">Start 10-Min AI Vetting Interview →</button>
            <span class="t-section-desc" style="margin:0;font-size:0.82rem;">Supports Voice (Web Speech + Waveform) or Typed/Code answers · Score ≥ 75 auto-lists badge</span>
          </div>
          <div id="px-iv-setup-err" style="margin-top:0.6rem;"></div>
        </form>
      `;

      document.getElementById("iv-import-resume")?.addEventListener("click", () => {
        const txt = document.getElementById("px-m-text")?.value || "";
        const r = document.getElementById("iv-resume");
        if (r && txt) r.value = txt.slice(0, 3500);
      });

      document.getElementById("px-iv-start-form")?.addEventListener("submit", async (e) => {
        e.preventDefault();
        const btn = document.getElementById("iv-begin-btn");
        const errEl = document.getElementById("px-iv-setup-err");
        if (btn) { btn.disabled = true; btn.textContent = "Generating bespoke interview plan…"; }
        if (errEl) errEl.innerHTML = "";
        try {
          const resumeText = document.getElementById("iv-resume").value.trim();
          const skillPills = Array.from(document.querySelectorAll("#px-m-skills .px-m-pill")).map((x) => x.textContent.trim());
          const res = await fetch("/api/interview/start", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              candidateName: document.getElementById("iv-name").value.trim(),
              email: document.getElementById("iv-email").value.trim(),
              track: document.getElementById("iv-track").value,
              rateUsd: Number(document.getElementById("iv-rate").value || 3500),
              overlap: document.getElementById("iv-overlap").value.trim(),
              availability: document.getElementById("iv-avail").value,
              resumeText,
              skills: skillPills
            })
          });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);

          state.sessionId = data.sessionId;
          state.track = data.track;
          state.brief = data.brief;
          state.questions = data.questions || [];
          state.qIndex = 0;
          state.isFollowUp = false;
          state.currentQuestion = state.questions[0]?.question || "";
          state.turns = [];
          state.tabSwitches = 0;
          state.pasteEvents = 0;
          state.qStartMs = Date.now();
          state.phase = "room";
          renderInterviewPanel();
          speakText(state.currentQuestion);
        } catch (err) {
          if (errEl) errEl.innerHTML = `<div style="color:#b91c1c;font-size:0.86rem;">${esc(err.message)}</div>`;
        } finally {
          if (btn) { btn.disabled = false; btn.textContent = "Start 10-Min AI Vetting Interview →"; }
        }
      });
      return;
    }

    if (state.phase === "room") {
      const total = Math.max(1, state.questions.length);
      const pct = Math.round(((state.qIndex + (state.isFollowUp ? 0.5 : 0)) / total) * 100);
      const qObj = state.questions[state.qIndex] || {};

      panel.innerHTML = `
        <div class="px-iv-room-head">
          <div>
            <strong>${esc(state.track)} Vetting Session</strong>
            <div style="font-size:0.8rem;color:var(--t-text-muted);">${esc(state.brief)}</div>
          </div>
          <div style="display:flex;gap:0.5rem;align-items:center;flex-wrap:wrap;">
            <span class="t-mono" id="px-iv-timer">00:00</span>
            <span class="px-iv-pill" id="px-iv-integrity">Integrity: ${state.tabSwitches} switches · ${state.pasteEvents} pastes</span>
            <button type="button" class="t-btn t-btn-secondary t-btn-sm" id="px-iv-tts-toggle">${state.voiceOut ? "🔊 AI Voice On" : "🔇 AI Voice Off"}</button>
          </div>
        </div>

        <div class="px-iv-prog-track"><div class="px-iv-prog-fill" style="width:${Math.max(8, pct)}%;"></div></div>

        <div class="px-iv-qbox">
          <span class="px-iv-qbox-tag">${state.isFollowUp ? `FOLLOW-UP PROBE (Q${state.qIndex + 1})` : `QUESTION ${state.qIndex + 1} OF ${total}${qObj.topic ? ` · ${esc(qObj.topic)}` : ""}`}</span>
          <h3>${esc(state.currentQuestion)}</h3>
          <div id="px-iv-ack-box"></div>
        </div>

        <div class="px-iv-voice-bar">
          <button type="button" class="t-btn t-btn-secondary t-btn-sm" id="px-iv-mic-btn">🎙 Start Voice Answer</button>
          <div class="px-iv-meter" aria-hidden="true"><div class="px-iv-meter-fill" id="px-iv-meter-fill"></div></div>
          <span style="font-size:0.76rem;color:var(--t-text-muted);">Speak naturally or type/paste code below</span>
        </div>

        <textarea id="px-iv-ans" class="px-iv-ans" placeholder="Explain concrete steps, trade-offs, metrics, or edge cases you handled…"></textarea>

        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;gap:0.65rem;margin-top:0.85rem;">
          <div style="display:flex;gap:0.5rem;flex-wrap:wrap;">
            <button type="button" class="t-btn t-btn-primary" id="px-iv-submit-btn">Submit Answer →</button>
            ${state.turns.length >= 2 ? `<button type="button" class="t-btn t-btn-secondary" id="px-iv-finish-early">Finish &amp; Grade Now</button>` : ""}
          </div>
          <button type="button" class="t-btn t-btn-secondary t-btn-sm" id="px-iv-abort">Reset Session</button>
        </div>
        <div id="px-iv-room-err" style="margin-top:0.55rem;"></div>
      `;

      clearInterval(state.timerInterval);
      state.timerInterval = setInterval(() => {
        const el = document.getElementById("px-iv-timer");
        if (!el || state.phase !== "room") return;
        const sec = Math.floor((Date.now() - state.qStartMs) / 1000);
        const mm = String(Math.floor(sec / 60)).padStart(2, "0");
        const ss = String(sec % 60).padStart(2, "0");
        el.textContent = `${mm}:${ss}`;
      }, 1000);

      document.getElementById("px-iv-tts-toggle")?.addEventListener("click", (e) => {
        state.voiceOut = !state.voiceOut;
        e.currentTarget.textContent = state.voiceOut ? "🔊 AI Voice On" : "🔇 AI Voice Off";
        if (state.voiceOut) speakText(state.currentQuestion);
      });
      document.getElementById("px-iv-mic-btn")?.addEventListener("click", toggleMic);
      document.getElementById("px-iv-ans")?.addEventListener("paste", () => {
        state.pasteEvents++;
        const intEl = document.getElementById("px-iv-integrity");
        if (intEl) intEl.textContent = `Integrity: ${state.tabSwitches} switches · ${state.pasteEvents} pastes`;
      });
      document.getElementById("px-iv-abort")?.addEventListener("click", () => {
        stopMic();
        clearInterval(state.timerInterval);
        state.phase = "setup";
        renderInterviewPanel();
      });

      const completeNow = async () => {
        stopMic();
        clearInterval(state.timerInterval);
        const btn = document.getElementById("px-iv-submit-btn");
        const errEl = document.getElementById("px-iv-room-err");
        if (btn) { btn.disabled = true; btn.textContent = "Scoring Rubric & Issuing Dossier…"; }
        try {
          const res = await fetch("/api/interview/complete", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ sessionId: state.sessionId })
          });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
          state.scorecard = data;
          state.phase = "scorecard";
          renderInterviewPanel();
          loadPool();
        } catch (err) {
          if (errEl) errEl.innerHTML = `<div style="color:#b91c1c;font-size:0.86rem;">${esc(err.message)}</div>`;
          if (btn) { btn.disabled = false; btn.textContent = "Submit Answer →"; }
        }
      };

      document.getElementById("px-iv-finish-early")?.addEventListener("click", completeNow);

      document.getElementById("px-iv-submit-btn")?.addEventListener("click", async () => {
        const ans = (document.getElementById("px-iv-ans")?.value || "").trim();
        const errEl = document.getElementById("px-iv-room-err");
        const btn = document.getElementById("px-iv-submit-btn");
        if (ans.length < 15) {
          if (errEl) errEl.innerHTML = `<div style="color:#b45309;font-size:0.84rem;">Please share at least a sentence or two with concrete details before continuing.</div>`;
          return;
        }
        stopMic();
        if (btn) { btn.disabled = true; btn.textContent = "Evaluating answer…"; }
        if (errEl) errEl.innerHTML = "";
        const dur = Math.max(1, Math.round((Date.now() - state.qStartMs) / 1000));

        try {
          const res = await fetch("/api/interview/turn", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              sessionId: state.sessionId,
              questionIndex: state.qIndex,
              questionText: state.currentQuestion,
              answerText: ans,
              durationSec: dur,
              isFollowUp: state.isFollowUp,
              tabSwitches: state.tabSwitches,
              pasteEvents: state.pasteEvents
            })
          });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);

          state.turns.push({ q: state.currentQuestion, a: ans });

          if (data.askFollowUp && data.followUpQuestion) {
            state.isFollowUp = true;
            state.currentQuestion = data.followUpQuestion;
            state.qStartMs = Date.now();
            renderInterviewPanel();
            const ackBox = document.getElementById("px-iv-ack-box");
            if (ackBox && data.briefAck) {
              ackBox.innerHTML = `<div class="px-iv-ack">${esc(data.briefAck)}</div>`;
            }
            speakText(state.currentQuestion);
            return;
          }

          if (state.qIndex + 1 < state.questions.length) {
            state.qIndex++;
            state.isFollowUp = false;
            state.currentQuestion = state.questions[state.qIndex].question;
            state.qStartMs = Date.now();
            renderInterviewPanel();
            speakText(state.currentQuestion);
          } else {
            await completeNow();
          }
        } catch (err) {
          if (errEl) errEl.innerHTML = `<div style="color:#b91c1c;font-size:0.86rem;">${esc(err.message)}</div>`;
          if (btn) { btn.disabled = false; btn.textContent = "Submit Answer →"; }
        }
      });
      return;
    }

    // Scorecard
    const sc = state.scorecard || {};
    const rub = sc.rubric || {};
    const approved = Boolean(sc.approved);
    const barRow = (lbl, val) => {
      const n = Math.max(0, Math.min(100, Number(val) || 0));
      return `<div style="margin-bottom:0.55rem;">
        <div style="display:flex;justify-content:space-between;font-size:0.82rem;margin-bottom:0.18rem;"><span>${esc(lbl)}</span><strong>${n}/100</strong></div>
        <div class="px-iv-prog-track" style="height:8px;margin:0;"><div class="px-iv-prog-fill" style="width:${n}%;"></div></div>
      </div>`;
    };

    panel.innerHTML = `
      <div class="px-iv-score-grid">
        <div class="px-iv-badge-box ${approved ? "" : "is-pending"}">
          <span class="t-mono" style="font-size:0.74rem;letter-spacing:0.08em;">${approved ? "PRE-APPROVED TALENT POOL" : "SCORE BELOW 75 THRESHOLD"}</span>
          <div style="font-size:2.7rem;font-weight:800;line-height:1.1;margin:0.4rem 0;">${sc.overallScore}<span style="font-size:1.1rem;font-weight:500;">/100</span></div>
          ${approved ? `<div class="t-mono" style="font-size:0.85rem;font-weight:700;margin-bottom:0.35rem;">Badge ID: ${esc(sc.badgeId)}</div>` : ""}
          <p style="margin:0.25rem 0 0;font-size:0.86rem;">
            <strong>${esc(sc.headline)}</strong> · Comm Score: <strong>${sc.commScore}/10</strong><br>
            ${approved ? "Published cleanly to the Pre-Approved Employer Pool (email remains private)." : "Review gap notes on the right and retake anytime."}
          </p>
          <div style="display:flex;gap:0.5rem;justify-content:center;flex-wrap:wrap;margin-top:0.85rem;">
            ${approved ? `<a class="t-btn t-btn-primary t-btn-sm" href="/talent/verified/${esc(sc.badgeId)}" target="_blank" rel="noopener noreferrer">Open Dossier ↗</a>` : ""}
            ${approved ? `<button type="button" class="t-btn t-btn-secondary t-btn-sm" id="px-iv-copy-link">Copy Share Link</button>` : ""}
            ${approved ? `<button type="button" class="t-btn t-btn-secondary t-btn-sm" id="px-iv-view-pool">View in Pool →</button>` : ""}
            <button type="button" class="t-btn t-btn-secondary t-btn-sm" id="px-iv-retake">Take Another Interview</button>
          </div>
        </div>

        <div>
          ${barRow("Core Domain Depth (40%)", rub.domainDepth)}
          ${barRow("Problem Solving & Trade-offs (25%)", rub.problemSolving)}
          ${barRow("Communication Clarity (20%)", rub.communication)}
          ${barRow("Resume Consistency (15%)", rub.resumeConsistency)}
          <p style="font-size:0.86rem;margin:0.75rem 0 0.45rem;"><strong>AI Assessment:</strong> ${esc(sc.aiSummary || sc.overallFeedback)}</p>
          ${Array.isArray(sc.strengths) && sc.strengths.length ? `<div style="font-size:0.82rem;color:#065f46;margin-bottom:0.35rem;"><strong>Strengths:</strong> ${sc.strengths.map(esc).join(" · ")}</div>` : ""}
          ${Array.isArray(sc.improvements) && sc.improvements.length ? `<div style="font-size:0.82rem;color:#92400e;"><strong>Growth Areas:</strong> ${sc.improvements.map(esc).join(" · ")}</div>` : ""}
        </div>
      </div>
    `;

    document.getElementById("px-iv-retake")?.addEventListener("click", () => {
      state.phase = "setup";
      renderInterviewPanel();
    });
    document.getElementById("px-iv-copy-link")?.addEventListener("click", async () => {
      const shareUrl = `${window.location.origin}/talent/verified/${encodeURIComponent(sc.badgeId)}`;
      try {
        await navigator.clipboard.writeText(shareUrl);
        alert(`Copied Verified Dossier link:\n${shareUrl}`);
      } catch {
        prompt("Copy Verified Dossier URL:", shareUrl);
      }
    });
    document.getElementById("px-iv-view-pool")?.addEventListener("click", () => switchTab("pool"));
  }

  async function loadPool() {
    const track = document.getElementById("pool-filter-track")?.value || "All";
    const minScore = document.getElementById("pool-filter-score")?.value || "75";
    const maxRate = document.getElementById("pool-filter-rate")?.value || "";
    const grid = document.getElementById("px-iv-pool-grid");
    const stat = document.getElementById("px-iv-pool-stat");

    try {
      const qs = new URLSearchParams({ track, minScore });
      if (maxRate) qs.set("maxRate", maxRate);
      const res = await fetch(`/api/talent-pool?${qs.toString()}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      state.pool = data.candidates || [];
      if (stat) stat.textContent = `${state.pool.length} pre-approved specialist(s) ready`;
      if (!grid) return;

      if (!state.pool.length) {
        grid.innerHTML = `<div style="grid-column:1/-1;padding:1.25rem;text-align:center;color:var(--t-text-muted);font-size:0.9rem;">No pre-approved candidates match those filters yet. Candidates who score ≥ 75 in Step 02.5 appear here live!</div>`;
        return;
      }

      grid.innerHTML = state.pool
        .map(
          (c) => `
          <div class="px-iv-pool-card">
            <div>
              <div style="display:flex;justify-content:space-between;align-items:center;gap:0.4rem;flex-wrap:wrap;margin-bottom:0.4rem;">
                <span class="px-iv-pill">${esc(c.badgeId)} · ${c.overallScore}/100</span>
                <span class="t-mono" style="font-size:0.74rem;color:var(--t-text-muted);">${esc(c.track)} · Comm ${c.commScore}/10</span>
              </div>
              <h4 style="margin:0 0 0.2rem;font-size:1.02rem;">${esc(c.displayName)} — ${esc(c.headline)}</h4>
              <div style="font-size:0.8rem;color:var(--t-accent-text,#0b5ed7);font-weight:600;margin-bottom:0.4rem;">$${Number(c.rateUsd).toLocaleString("en-US")}/mo · ${esc(c.overlap)} · ${esc(c.availability)}</div>
              <p style="font-size:0.83rem;color:var(--t-text-secondary);margin:0 0 0.55rem;line-height:1.45;">${esc(c.aiSummary)}</p>
              <div style="display:flex;flex-wrap:wrap;gap:0.35rem;">
                ${(c.skills || []).slice(0, 6).map((s) => `<span class="t-badge">${esc(s)}</span>`).join("")}
              </div>
            </div>
            <div style="display:flex;justify-content:space-between;align-items:center;gap:0.45rem;flex-wrap:wrap;padding-top:0.55rem;border-top:1px solid var(--t-border,#d7e0ec);">
              <div style="display:flex;gap:0.4rem;flex-wrap:wrap;">
                <button type="button" class="t-btn t-btn-primary t-btn-sm" data-intro-badge="${esc(c.badgeId)}" data-intro-name="${esc(c.displayName)}">Request Intro →</button>
                <a class="t-btn t-btn-secondary t-btn-sm" href="/talent/verified/${esc(c.badgeId)}" target="_blank" rel="noopener noreferrer">Dossier ↗</a>
              </div>
              <span style="font-size:0.74rem;color:var(--t-text-muted);">0% Agency Fee</span>
            </div>
          </div>`
        )
        .join("");

      grid.querySelectorAll("[data-intro-badge]").forEach((btn) => {
        btn.addEventListener("click", () => openIntroForm(btn.getAttribute("data-intro-badge"), btn.getAttribute("data-intro-name")));
      });
    } catch (err) {
      if (grid) grid.innerHTML = `<div style="grid-column:1/-1;color:#b91c1c;">${esc(err.message)}</div>`;
    }
  }

  function openIntroForm(badgeId, displayName) {
    const box = document.getElementById("px-iv-intro-box");
    if (!box) return;
    box.hidden = false;
    box.innerHTML = `
      <form id="px-iv-intro-form" style="padding:1rem;border:1px solid var(--t-accent-text,#0b5ed7);border-radius:10px;background:rgba(11,94,215,0.05);margin-top:0.9rem;">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:0.6rem;">
          <strong>Request Direct Intro — ${esc(displayName)} (${esc(badgeId)})</strong>
          <button type="button" class="t-close-btn" id="px-iv-intro-close">✕</button>
        </div>
        <div class="px-iv-form-grid">
          <input id="intro-emp-name" class="t-input" required placeholder="Your Name" />
          <input id="intro-emp-email" type="email" class="t-input" required placeholder="Work Email" />
          <input id="intro-company" class="t-input" required placeholder="Company Name (US/EU)" />
          <input id="intro-note" class="t-input px-iv-full" placeholder="Brief role & rate note (optional)" />
        </div>
        <div style="margin-top:0.65rem;display:flex;gap:0.6rem;align-items:center;flex-wrap:wrap;">
          <button type="submit" class="t-btn t-btn-primary t-btn-sm" id="intro-submit">Send Intro Request</button>
          <span id="intro-msg" style="font-size:0.82rem;"></span>
        </div>
      </form>
    `;
    box.scrollIntoView({ behavior: "smooth", block: "nearest" });
    document.getElementById("px-iv-intro-close")?.addEventListener("click", () => { box.hidden = true; });
    document.getElementById("px-iv-intro-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const msgEl = document.getElementById("intro-msg");
      const subBtn = document.getElementById("intro-submit");
      if (subBtn) subBtn.disabled = true;
      try {
        const res = await fetch("/api/talent-pool/intro", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            badgeId,
            employerName: document.getElementById("intro-emp-name").value.trim(),
            employerEmail: document.getElementById("intro-emp-email").value.trim(),
            company: document.getElementById("intro-company").value.trim(),
            roleNote: document.getElementById("intro-note").value.trim()
          })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
        if (msgEl) { msgEl.style.color = "#0a7b52"; msgEl.textContent = data.message; }
      } catch (err) {
        if (msgEl) { msgEl.style.color = "#b91c1c"; msgEl.textContent = err.message; }
      } finally {
        if (subBtn) subBtn.disabled = false;
      }
    });
  }

  function renderPoolShell() {
    const panel = document.getElementById("px-iv-panel-pool");
    if (!panel || panel.dataset.mounted) return;
    panel.dataset.mounted = "1";
    panel.innerHTML = `
      <div style="display:flex;flex-wrap:wrap;gap:0.6rem;align-items:center;justify-content:space-between;">
        <div style="display:flex;flex-wrap:wrap;gap:0.55rem;flex:1;">
          <select id="pool-filter-track" class="t-select" style="max-width:210px;">
            <option value="All">All Tracks</option>
            <option value="Engineering">Engineering</option>
            <option value="AI & Data Annotation">AI &amp; Data Annotation</option>
            <option value="Finance & Tax">Finance &amp; Tax</option>
            <option value="Analytics & Ops">Analytics &amp; Ops</option>
            <option value="Design & Product">Design &amp; Product</option>
          </select>
          <select id="pool-filter-score" class="t-select" style="max-width:170px;">
            <option value="75">Score ≥ 75 (Verified)</option>
            <option value="85">Score ≥ 85 (Top Tier)</option>
          </select>
          <input id="pool-filter-rate" type="number" class="t-input" style="max-width:175px;" placeholder="Max Rate ($/mo)" min="500" step="250" />
        </div>
        <button type="button" class="t-btn t-btn-secondary t-btn-sm" id="pool-refresh-btn">↻ Refresh Pool</button>
      </div>
      <div id="px-iv-intro-box" hidden></div>
      <div class="px-iv-pool-grid" id="px-iv-pool-grid"><p style="color:var(--t-text-muted);">Loading vetted candidates…</p></div>
    `;

    ["pool-filter-track", "pool-filter-score"].forEach((id) =>
      document.getElementById(id)?.addEventListener("change", loadPool)
    );
    document.getElementById("pool-filter-rate")?.addEventListener("input", loadPool);
    document.getElementById("pool-refresh-btn")?.addEventListener("click", loadPool);
  }

  function switchTab(next) {
    state.mode = next === "pool" ? "pool" : "interview";
    document.querySelectorAll("[data-iv-tab]").forEach((b) => {
      const active = b.getAttribute("data-iv-tab") === state.mode;
      b.className = `t-btn ${active ? "t-btn-primary" : "t-btn-secondary"} t-btn-sm`;
    });
    const ivPanel = document.getElementById("px-iv-panel-interview");
    const poolPanel = document.getElementById("px-iv-panel-pool");
    if (ivPanel) ivPanel.hidden = state.mode !== "interview";
    if (poolPanel) poolPanel.hidden = state.mode !== "pool";
    if (state.mode === "pool") loadPool();
  }

  function init() {
    injectStyles();
    mount();
    if (!document.getElementById("ai-vetting")) return;

    renderInterviewPanel();
    renderPoolShell();
    loadPool();

    document.querySelectorAll("[data-iv-tab]").forEach((btn) => {
      btn.addEventListener("click", () => switchTab(btn.getAttribute("data-iv-tab")));
    });

    // FoloUp-style tab switch prevention counter during active room
    document.addEventListener("visibilitychange", () => {
      if (document.hidden && state.phase === "room") {
        state.tabSwitches++;
        const intEl = document.getElementById("px-iv-integrity");
        if (intEl) intEl.textContent = `Integrity: ${state.tabSwitches} switches · ${state.pasteEvents} pastes`;
      }
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
