/**
 * PRAJNX — Unified Mobile App Hamburger Menu
 * Works seamlessly across Home (/), PrajnXport (/prajnxport),
 * PrajnX Talent (/prajnxtalent), and Insights (/blog & /blog/:slug).
 * Places "Insights" right beside "Explore PrajnXport" in the scroll-down drawer.
 */

(function () {
  "use strict";

  function injectStyles() {
    if (document.getElementById("px-mnav-style")) return;
    const style = document.createElement("style");
    style.id = "px-mnav-style";
    style.textContent = `
      .px-burger {
        display: none;
        appearance: none;
        background: rgba(255, 255, 255, 0.08);
        border: 1px solid rgba(117, 213, 255, 0.28);
        color: #f3f7fc;
        width: 40px;
        height: 40px;
        border-radius: 8px;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        flex-shrink: 0;
        transition: background 0.15s ease, border-color 0.15s ease;
      }
      .px-burger:hover,
      .px-burger[aria-expanded="true"] {
        background: rgba(117, 213, 255, 0.18);
        border-color: rgba(117, 213, 255, 0.55);
      }
      .px-burger-bars {
        width: 18px;
        height: 14px;
        display: flex;
        flex-direction: column;
        justify-content: space-between;
      }
      .px-burger-bars span {
        display: block;
        width: 100%;
        height: 2px;
        background: currentColor;
        border-radius: 2px;
        transition: transform 0.2s ease, opacity 0.2s ease;
        transform-origin: center;
      }
      .px-burger[aria-expanded="true"] .px-burger-bars span:nth-child(1) {
        transform: translateY(6px) rotate(45deg);
      }
      .px-burger[aria-expanded="true"] .px-burger-bars span:nth-child(2) {
        opacity: 0;
      }
      .px-burger[aria-expanded="true"] .px-burger-bars span:nth-child(3) {
        transform: translateY(-6px) rotate(-45deg);
      }

      .px-drawer-backdrop {
        position: fixed;
        inset: 0;
        z-index: 190;
        background: rgba(3, 8, 16, 0.62);
        backdrop-filter: blur(4px);
        -webkit-backdrop-filter: blur(4px);
        opacity: 0;
        pointer-events: none;
        transition: opacity 0.2s ease;
      }
      .px-drawer-backdrop.is-open {
        opacity: 1;
        pointer-events: auto;
      }

      .px-drawer {
        position: fixed;
        top: 0;
        left: 0;
        right: 0;
        z-index: 200;
        background: #071321;
        color: #f3f7fc;
        border-bottom: 1px solid rgba(117, 213, 255, 0.24);
        box-shadow: 0 24px 60px rgba(0, 0, 0, 0.55);
        transform: translateY(-104%);
        transition: transform 0.26s cubic-bezier(0.22, 1, 0.36, 1);
        max-height: 88svh;
        overflow-y: auto;
        -webkit-overflow-scrolling: touch;
        padding: calc(1rem + env(safe-area-inset-top)) 1.15rem calc(1.35rem + env(safe-area-inset-bottom));
      }
      .px-drawer.is-open {
        transform: translateY(0);
      }

      .px-drawer-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding-bottom: 0.9rem;
        margin-bottom: 0.9rem;
        border-bottom: 1px solid rgba(117, 213, 255, 0.16);
      }
      .px-drawer-brand {
        display: inline-flex;
        align-items: center;
        gap: 0.55rem;
        text-decoration: none;
        color: #75d5ff;
        font-family: "JetBrains Mono", monospace;
        font-size: 0.78rem;
        letter-spacing: 0.14em;
        text-transform: uppercase;
      }
      .px-drawer-brand img {
        height: 16px;
        width: auto;
      }
      .px-drawer-close {
        appearance: none;
        background: rgba(255, 255, 255, 0.08);
        border: 1px solid rgba(117, 213, 255, 0.25);
        color: #f3f7fc;
        width: 38px;
        height: 38px;
        border-radius: 8px;
        font-size: 1.05rem;
        cursor: pointer;
      }

      .px-drawer-label {
        font-family: "JetBrains Mono", monospace;
        font-size: 0.67rem;
        letter-spacing: 0.12em;
        text-transform: uppercase;
        color: #7f9bb8;
        margin: 0.65rem 0 0.45rem;
      }

      .px-drawer-primary {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 0.55rem;
        margin-bottom: 0.6rem;
      }

      .px-drawer-tile {
        display: flex;
        flex-direction: column;
        justify-content: center;
        gap: 0.15rem;
        min-height: 62px;
        padding: 0.7rem 0.85rem;
        border-radius: 10px;
        background: rgba(117, 213, 255, 0.08);
        border: 1px solid rgba(117, 213, 255, 0.22);
        color: #ffffff;
        text-decoration: none;
        font-size: 0.88rem;
        font-weight: 600;
        transition: background 0.14s ease, border-color 0.14s ease;
      }
      .px-drawer-tile span {
        font-size: 0.72rem;
        font-weight: 400;
        color: #a9c2dc;
      }
      .px-drawer-tile:hover,
      .px-drawer-tile.is-current {
        background: rgba(117, 213, 255, 0.18);
        border-color: #75d5ff;
      }

      .px-drawer-list {
        display: flex;
        flex-direction: column;
        gap: 0.25rem;
      }
      .px-drawer-link {
        display: flex;
        align-items: center;
        justify-content: space-between;
        min-height: 46px;
        padding: 0 0.8rem;
        border-radius: 8px;
        color: #dce9f7;
        text-decoration: none;
        font-size: 0.94rem;
        font-weight: 500;
        border: 1px solid transparent;
      }
      .px-drawer-link:hover,
      .px-drawer-link:active,
      .px-drawer-link.is-current {
        background: rgba(255, 255, 255, 0.07);
        border-color: rgba(117, 213, 255, 0.2);
        color: #ffffff;
      }
      .px-drawer-link small {
        font-family: "JetBrains Mono", monospace;
        font-size: 0.72rem;
        color: #75d5ff;
      }

      @media (max-width: 960px) {
        .px-burger {
          display: inline-flex;
        }
        /* Hide cramped desktop nav links when hamburger is active */
        .site-nav,
        .portal-nav,
        .t-header-nav,
        .b-nav {
          display: none !important;
        }
      }
    `;
    document.head.appendChild(style);
  }

  function getPageSections() {
    const path = window.location.pathname;
    if (path.startsWith("/prajnxtalent")) {
      return {
        label: "On PrajnX Talent",
        items: [
          { href: "#benchmarks", text: "01 · Roles & Rate Benchmarks" },
          { href: "#opportunities", text: "02 · Live Opportunities" },
          { href: "#calculator", text: "03 · Net Pay & Cost Calculator" },
          { href: "#compliance", text: "04 · Compliance Checklist" },
          { href: "#invoice-generator", text: "05 · Export Invoice & e-FIRA" }
        ]
      };
    }
    if (path.startsWith("/prajnxport")) {
      return {
        label: "On PrajnXport",
        items: [
          { href: "#portal-steps", text: "01 · Where to Sell & Gap Chart" },
          { href: "#tab-buyers", text: "02 · Find Real Buyers" },
          { href: "#tab-pricing", text: "03 · FOB / CIF Calculator" },
          { href: "#tab-origin", text: "04 · Hubs & Paperwork" },
          { href: "#tab-atlas", text: "05 · India Sourcing Atlas" }
        ]
      };
    }
    if (path.startsWith("/blog")) {
      return {
        label: "On Insights",
        items: [
          { href: "/blog", text: "All Playbooks & Guides" },
          { href: "#newsletter", text: "Subscribe to PrajnX Brief" }
        ]
      };
    }
    return {
      label: "On PrajnX Home",
      items: [
        { href: "#ventures", text: "Active Ventures" },
        { href: "#approach", text: "Our Approach" },
        { href: "#about", text: "About PrajnX" }
      ]
    };
  }

  function init() {
    const headerInner =
      document.querySelector(".header-inner") ||
      document.querySelector(".portal-header-inner") ||
      document.querySelector(".t-header-inner") ||
      document.querySelector(".b-header-inner");
    if (!headerInner || document.getElementById("px-burger-btn")) return;

    injectStyles();

    const burger = document.createElement("button");
    burger.type = "button";
    burger.id = "px-burger-btn";
    burger.className = "px-burger";
    burger.setAttribute("aria-label", "Open navigation menu");
    burger.setAttribute("aria-expanded", "false");
    burger.innerHTML = `<span class="px-burger-bars" aria-hidden="true"><span></span><span></span><span></span></span>`;

    // Place inside existing right-side controls group if present, else append to headerInner
    const rightGroup = headerInner.querySelector(".t-header-controls") || headerInner.querySelector(".portal-controls");
    if (rightGroup) {
      rightGroup.appendChild(burger);
    } else {
      headerInner.appendChild(burger);
    }

    const path = window.location.pathname;
    const isPort = path.startsWith("/prajnxport");
    const isBlog = path.startsWith("/blog");
    const isTalent = path.startsWith("/prajnxtalent");
    const isHome = path === "/" || path === "/index.html";
    const sectionGroup = getPageSections();

    const backdrop = document.createElement("div");
    backdrop.className = "px-drawer-backdrop";
    backdrop.id = "px-drawer-backdrop";

    const drawer = document.createElement("nav");
    drawer.className = "px-drawer";
    drawer.id = "px-drawer";
    drawer.setAttribute("aria-label", "Mobile menu");
    drawer.innerHTML = `
      <div class="px-drawer-head">
        <a href="/" class="px-drawer-brand">
          <img src="/assets/prajnx-logo.png" alt="PRAJNX" />
          <span>MENU</span>
        </a>
        <button type="button" class="px-drawer-close" id="px-drawer-close" aria-label="Close navigation menu">✕</button>
      </div>

      <p class="px-drawer-label">Explore</p>
      <div class="px-drawer-primary">
        <a href="/prajnxport" class="px-drawer-tile ${isPort ? "is-current" : ""}">
          Explore PrajnXport ↗
          <span>Global trade &amp; buyers</span>
        </a>
        <a href="/blog" class="px-drawer-tile ${isBlog ? "is-current" : ""}">
          Insights &amp; Guides ↗
          <span>Playbooks &amp; newsletter</span>
        </a>
      </div>

      <div class="px-drawer-list">
        <a href="/prajnxtalent" class="px-drawer-link ${isTalent ? "is-current" : ""}">
          <span>PrajnX Talent</span>
          <small>LIVE JOBS ↗</small>
        </a>
        <a href="/" class="px-drawer-link ${isHome ? "is-current" : ""}">
          <span>PRAJNX Group Home</span>
          <small>HOME</small>
        </a>
        <a href="/#about" class="px-drawer-link">
          <span>About PrajnX</span>
          <small>GROUP</small>
        </a>
      </div>

      <p class="px-drawer-label">${sectionGroup.label}</p>
      <div class="px-drawer-list">
        ${sectionGroup.items
          .map(
            (item) => `<a href="${item.href}" class="px-drawer-link"><span>${item.text}</span><small>→</small></a>`
          )
          .join("")}
      </div>
    `;

    document.body.appendChild(backdrop);
    document.body.appendChild(drawer);

    function setOpen(open) {
      drawer.classList.toggle("is-open", open);
      backdrop.classList.toggle("is-open", open);
      burger.setAttribute("aria-expanded", String(open));
      document.body.style.overflow = open ? "hidden" : "";
    }

    burger.addEventListener("click", () => setOpen(!drawer.classList.contains("is-open")));
    backdrop.addEventListener("click", () => setOpen(false));
    document.getElementById("px-drawer-close").addEventListener("click", () => setOpen(false));
    drawer.querySelectorAll("a").forEach((a) => {
      a.addEventListener("click", () => {
        setOpen(false);
        const href = a.getAttribute("href") || "";
        // If linking to a PrajnXport step tab button, trigger it smoothly
        if (href.startsWith("#tab-")) {
          const btn = document.getElementById(href.slice(1));
          if (btn) btn.click();
        }
      });
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && drawer.classList.contains("is-open")) setOpen(false);
    });

    ["/prajnx-search.js", "/prajnx-motion.js"].forEach((src) => {
      if (!document.querySelector(`script[src="${src}"]`)) {
        const s = document.createElement("script");
        s.src = src;
        s.async = true;
        document.body.appendChild(s);
      }
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
