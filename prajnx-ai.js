/**
 * PRAJNX AI — Expert Advisor for Indian Exports & India ↔ US/EU Remote Careers
 * Zero hardcoded keys. Proxies securely through POST /api/ai (Cloudflare Worker secret).
 */

(function () {
  "use strict";

  const STARTER_PROMPTS = [
    "Quote 24 MT Basmati rice FOB Mundra to UAE",
    "EU CBAM 2026 checklist for steel exporters",
    "How to negotiate $4,500/mo US remote role",
    "W-8BEN, GST LUT & e-FIRA step-by-step"
  ];

  function esc(str) {
    return String(str ?? "").replace(/[&<>"']/g, (c) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    }[c]));
  }

  function renderMarkdownLite(text) {
    let html = esc(text);
    html = html.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
    html = html.replace(/`([^`]+)`/g, "<code>$1</code>");
    html = html.replace(/^###\s+(.+)$/gm, "<h4>$1</h4>");
    html = html.replace(/^##\s+(.+)$/gm, "<h4>$1</h4>");
    html = html.replace(/^[-*]\s+(.+)$/gm, "<li>$1</li>");
    html = html.replace(/(<li>[\s\S]*?<\/li>)/g, "<ul>$1</ul>");
    html = html.replace(/<\/ul>\s*<ul>/g, "");
    html = html.replace(/\n{2,}/g, "<br><br>");
    html = html.replace(/\n/g, "<br>");
    return html;
  }

  function injectStyles() {
    if (document.getElementById("px-ai-style")) return;
    const style = document.createElement("style");
    style.id = "px-ai-style";
    style.textContent = `
      .px-ai-fab {
        position: fixed;
        right: 1.15rem;
        bottom: 1.15rem;
        z-index: 160;
        display: inline-flex;
        align-items: center;
        gap: 0.45rem;
        padding: 0.72rem 1.08rem;
        border-radius: 999px;
        border: 1px solid rgba(117, 213, 255, 0.5);
        background: #071321;
        color: #f3f7fc;
        font-family: "Inter", sans-serif;
        font-size: 0.86rem;
        font-weight: 600;
        box-shadow: 0 12px 30px rgba(0, 0, 0, 0.35);
        cursor: pointer;
        transition: transform 0.15s ease, border-color 0.15s ease;
      }
      .px-ai-fab:hover {
        transform: translateY(-2px);
        border-color: #75d5ff;
      }
      .px-ai-dot {
        width: 8px;
        height: 8px;
        border-radius: 999px;
        background: #34d399;
      }
      .px-ai-panel {
        position: fixed;
        right: 1.15rem;
        bottom: 4.5rem;
        z-index: 165;
        width: min(410px, calc(100vw - 1.5rem));
        height: min(560px, calc(100svh - 6.5rem));
        display: flex;
        flex-direction: column;
        background: #ffffff;
        color: #0c1829;
        border: 1px solid #cbd5e1;
        border-radius: 14px;
        box-shadow: 0 24px 60px rgba(5, 11, 20, 0.32);
        overflow: hidden;
      }
      .px-ai-panel[hidden] {
        display: none;
      }
      .px-ai-head {
        background: #071321;
        color: #f3f7fc;
        padding: 0.85rem 1rem;
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 0.75rem;
      }
      .px-ai-head strong {
        display: block;
        font-size: 0.94rem;
      }
      .px-ai-head small {
        display: block;
        font-size: 0.72rem;
        color: #75d5ff;
      }
      .px-ai-close {
        appearance: none;
        background: rgba(255, 255, 255, 0.1);
        border: 1px solid rgba(117, 213, 255, 0.25);
        color: #fff;
        width: 32px;
        height: 32px;
        border-radius: 7px;
        cursor: pointer;
      }
      .px-ai-msgs {
        flex: 1;
        overflow-y: auto;
        padding: 0.9rem;
        display: flex;
        flex-direction: column;
        gap: 0.65rem;
        background: #f3f6fb;
        -webkit-overflow-scrolling: touch;
      }
      .px-ai-msg {
        max-width: 90%;
        padding: 0.65rem 0.85rem;
        border-radius: 10px;
        font-size: 0.86rem;
        line-height: 1.5;
        word-break: break-word;
      }
      .px-ai-msg--bot {
        align-self: flex-start;
        background: #ffffff;
        border: 1px solid #d7e0ec;
        color: #0c1829;
      }
      .px-ai-msg--bot h4 {
        margin: 0.5rem 0 0.2rem;
        font-size: 0.86rem;
        color: #0b5ed7;
      }
      .px-ai-msg--bot ul {
        margin: 0.35rem 0;
        padding-left: 1.15rem;
      }
      .px-ai-msg--bot code {
        background: #eef5ff;
        padding: 0.08rem 0.32rem;
        border-radius: 4px;
        font-size: 0.8rem;
      }
      .px-ai-msg--user {
        align-self: flex-end;
        background: #0b5ed7;
        color: #ffffff;
      }
      .px-ai-chips {
        display: flex;
        flex-wrap: wrap;
        gap: 0.35rem;
        padding: 0.5rem 0.75rem 0;
        background: #f3f6fb;
      }
      .px-ai-chip {
        appearance: none;
        background: #ffffff;
        border: 1px solid #b9c9de;
        color: #0d3a7a;
        font-size: 0.74rem;
        padding: 0.28rem 0.58rem;
        border-radius: 999px;
        cursor: pointer;
      }
      .px-ai-chip:hover {
        border-color: #0b5ed7;
        background: #eef5ff;
      }
      .px-ai-form {
        display: flex;
        gap: 0.45rem;
        padding: 0.65rem 0.75rem calc(0.65rem + env(safe-area-inset-bottom));
        background: #ffffff;
        border-top: 1px solid #d7e0ec;
      }
      .px-ai-input {
        flex: 1;
        border: 1px solid #b9c9de;
        border-radius: 7px;
        padding: 0.55rem 0.72rem;
        font-size: 16px;
        font-family: inherit;
        color: #0c1829;
        outline: none;
      }
      .px-ai-input:focus {
        border-color: #0b5ed7;
      }
      .px-ai-send {
        appearance: none;
        background: #071321;
        color: #75d5ff;
        border: 0;
        border-radius: 7px;
        padding: 0 0.9rem;
        font-size: 0.85rem;
        font-weight: 600;
        cursor: pointer;
      }
      .px-ai-send:disabled {
        opacity: 0.55;
      }
      @media (max-width: 768px) {
        .px-ai-fab {
          bottom: calc(76px + env(safe-area-inset-bottom));
          right: 0.9rem;
          padding: 0.64rem 0.92rem;
          font-size: 0.82rem;
        }
        .px-ai-panel {
          right: 0;
          left: 0;
          bottom: 0;
          width: 100%;
          height: 82svh;
          border-radius: 16px 16px 0 0;
        }
      }
    `;
    document.head.appendChild(style);
  }

  function init() {
    if (document.getElementById("px-ai-fab")) return;
    injectStyles();

    const history = [];

    const fab = document.createElement("button");
    fab.type = "button";
    fab.id = "px-ai-fab";
    fab.className = "px-ai-fab";
    fab.setAttribute("aria-label", "Open PrajnX AI Advisor");
    fab.innerHTML = `<span class="px-ai-dot" aria-hidden="true"></span><span>Ask PrajnX AI</span>`;

    const panel = document.createElement("aside");
    panel.id = "px-ai-panel";
    panel.className = "px-ai-panel";
    panel.hidden = true;
    panel.setAttribute("aria-label", "PrajnX AI Trade & Talent Advisor");
    panel.innerHTML = `
      <div class="px-ai-head">
        <div>
          <strong>PrajnX AI Advisor</strong>
          <small>Indian Exports · India ↔ US / EU Careers</small>
        </div>
        <button type="button" class="px-ai-close" id="px-ai-close" aria-label="Close AI Advisor">✕</button>
      </div>
      <div class="px-ai-msgs" id="px-ai-msgs">
        <div class="px-ai-msg px-ai-msg--bot">
          Hi — I'm the <strong>PrajnX AI Advisor</strong>, specialized in:<br>
          • <strong>Indian Exports</strong> (HS codes, FOB/CIF quotes, CEPA/ECTA, EU CBAM 2026, US FDA, buyer verification)<br>
          • <strong>India ↔ US/EU Remote Jobs</strong> (rate benchmarks, direct contracting, W-8BEN, GST LUT, e-FIRA, AI/RLHF &amp; finance roles)<br><br>
          Ask any practical question below.
        </div>
      </div>
      <div class="px-ai-chips" id="px-ai-chips">
        ${STARTER_PROMPTS.map((p) => `<button type="button" class="px-ai-chip" data-q="${esc(p)}">${esc(p)}</button>`).join("")}
      </div>
      <form class="px-ai-form" id="px-ai-form">
        <input type="text" id="px-ai-input" class="px-ai-input" placeholder="Ask about exports, HS codes, or US/EU jobs…" autocomplete="off" />
        <button type="submit" id="px-ai-send" class="px-ai-send">Send</button>
      </form>
    `;

    document.body.appendChild(fab);
    document.body.appendChild(panel);

    const msgsEl = document.getElementById("px-ai-msgs");
    const inputEl = document.getElementById("px-ai-input");
    const sendBtn = document.getElementById("px-ai-send");
    const chipsEl = document.getElementById("px-ai-chips");

    function appendMsg(role, content) {
      const div = document.createElement("div");
      div.className = `px-ai-msg ${role === "user" ? "px-ai-msg--user" : "px-ai-msg--bot"}`;
      div.innerHTML = role === "user" ? esc(content) : renderMarkdownLite(content);
      msgsEl.appendChild(div);
      msgsEl.scrollTop = msgsEl.scrollHeight;
      return div;
    }

    async function ask(text) {
      const q = String(text || "").trim();
      if (!q || sendBtn.disabled) return;
      if (chipsEl) chipsEl.hidden = true;
      inputEl.value = "";
      sendBtn.disabled = true;
      appendMsg("user", q);
      history.push({ role: "user", text: q });

      const pending = appendMsg("bot", "Thinking…");
      try {
        const res = await fetch("/api/ai", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            messages: history.slice(-10),
            page: window.location.pathname
          })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
        const reply = data.reply || "I couldn't generate a response. Please rephrase.";
        pending.innerHTML = renderMarkdownLite(reply);
        history.push({ role: "model", text: reply });
      } catch (err) {
        pending.innerHTML = renderMarkdownLite(
          `**Unavailable:** ${err.message || "Could not reach PrajnX AI right now."}`
        );
      } finally {
        sendBtn.disabled = false;
        msgsEl.scrollTop = msgsEl.scrollHeight;
      }
    }

    fab.addEventListener("click", () => {
      panel.hidden = !panel.hidden;
      if (!panel.hidden) inputEl.focus();
    });
    document.getElementById("px-ai-close").addEventListener("click", () => {
      panel.hidden = true;
    });
    document.getElementById("px-ai-form").addEventListener("submit", (e) => {
      e.preventDefault();
      ask(inputEl.value);
    });
    panel.querySelectorAll("[data-q]").forEach((btn) => {
      btn.addEventListener("click", () => ask(btn.getAttribute("data-q")));
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !panel.hidden) panel.hidden = true;
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
