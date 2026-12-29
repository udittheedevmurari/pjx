/**
 * PRAJNX — Unified Kinetic Motion & Aesthetic Micro-Interaction Engine
 *
 * Adds tasteful 60fps Apple/Stripe-tier visual motion across /, /prajnxport,
 * /prajnxtalent, and /blog without touching layout geometry or delaying first paint:
 *  - Hairline gradient top scroll-progress beam
 *  - Cursor-tracking subtle spotlight glow on cards
 *  - Below-the-fold staggered scroll reveals (IntersectionObserver)
 *  - Passive hero Earth parallax drift & tactile tab/button spring curves
 *  - Strict prefers-reduced-motion: reduce compliance
 */

(function () {
  "use strict";

  const REDUCED =
    typeof window !== "undefined" &&
    window.matchMedia &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const CARD_SELECTOR = [
    ".venture-card",
    ".portal-card",
    ".t-card",
    ".t-opp-card",
    ".t-process-item",
    ".b-card",
    ".dir-card",
    ".px-chart-card",
    ".px-cnt-card",
    ".px-sh-card",
    ".px-trf-card",
    ".px-lc-card",
    ".px-inco-card",
    ".px-sankey-card",
    ".px-iv-pool-card",
    ".px-m-card"
  ].join(", ");

  function injectStyles() {
    if (document.getElementById("px-motion-style")) return;
    const style = document.createElement("style");
    style.id = "px-motion-style";
    style.textContent = `
      /* Top Hairline Scroll Progress Beam */
      #px-scroll-beam {
        position: fixed;
        top: 0;
        left: 0;
        height: 2.5px;
        width: 100%;
        transform-origin: left center;
        transform: scaleX(0);
        background: linear-gradient(90deg, #38bdf8 0%, #10b981 55%, #6366f1 100%);
        z-index: 9999;
        pointer-events: none;
        opacity: 0.92;
      }

      /* Interactive Cursor Spotlight on Surfaces */
      @media (hover: hover) {
        .px-spot-card {
          position: relative;
          transition: transform 0.28s cubic-bezier(0.22, 1, 0.36, 1), box-shadow 0.28s ease, border-color 0.25s ease;
        }
        .px-spot-card::after {
          content: "";
          position: absolute;
          inset: 0;
          border-radius: inherit;
          pointer-events: none;
          opacity: 0;
          transition: opacity 0.28s ease;
          background: radial-gradient(
            420px circle at var(--px-mx, 50%) var(--px-my, 50%),
            rgba(56, 189, 248, 0.085),
            transparent 65%
          );
        }
        .px-spot-card:hover {
          transform: translateY(-2px);
        }
        .px-spot-card:hover::after {
          opacity: 1;
        }
      }

      /* Tactile Button Lift + Shimmer Sheen */
      .btn-quote-primary,
      .t-btn-primary,
      .b-nl-btn,
      .nav-portal {
        position: relative;
        overflow: hidden;
        transition: transform 0.2s cubic-bezier(0.22, 1, 0.36, 1), box-shadow 0.2s ease, background 0.2s ease;
      }
      .btn-quote-primary:hover,
      .t-btn-primary:hover,
      .b-nl-btn:hover {
        transform: translateY(-1.5px);
        box-shadow: 0 8px 20px rgba(11, 94, 215, 0.24);
      }
      .btn-quote-primary:active,
      .t-btn-primary:active,
      .b-nl-btn:active {
        transform: translateY(0) scale(0.985);
      }

      /* Step & Tab Panel Spring Entrance */
      @keyframes pxPanelSpring {
        from { opacity: 0; transform: translateY(10px); }
        to   { opacity: 1; transform: translateY(0); }
      }
      .module-panel.is-active,
      .px-iv-card:not([hidden]) {
        animation: pxPanelSpring 0.38s cubic-bezier(0.22, 1, 0.36, 1) both;
      }

      /* Scroll Reveal for Below-the-Fold Cards */
      .px-anim-wait {
        opacity: 0;
        transform: translateY(18px) scale(0.99);
      }
      .px-anim-in {
        opacity: 1;
        transform: none;
        transition: opacity 0.58s cubic-bezier(0.22, 1, 0.36, 1), transform 0.58s cubic-bezier(0.22, 1, 0.36, 1);
      }

      /* Gentle Floating Ambient Glow on Hero Eyebrow & Live Status Dots */
      @keyframes pxLiveGlow {
        0%, 100% { box-shadow: 0 0 0 0 rgba(16, 185, 129, 0.45); }
        60%      { box-shadow: 0 0 0 7px rgba(16, 185, 129, 0); }
      }
      .status-dot,
      .t-live-dot {
        animation: pxLiveGlow 2.4s ease-out infinite;
      }

      /* Smooth Parallax GPU Hint on Home Hero Earth */
      .hero-earth {
        will-change: transform;
        transition: transform 0.08s linear;
      }

      @media (prefers-reduced-motion: reduce) {
        #px-scroll-beam,
        .status-dot,
        .t-live-dot,
        .module-panel.is-active,
        .px-iv-card:not([hidden]) {
          animation: none !important;
        }
        .px-anim-wait,
        .px-anim-in,
        .px-spot-card {
          opacity: 1 !important;
          transform: none !important;
          transition: none !important;
        }
      }
    `;
    document.head.appendChild(style);
  }

  function setupScrollBeamAndParallax() {
    if (REDUCED) return;
    if (!document.getElementById("px-scroll-beam")) {
      const beam = document.createElement("div");
      beam.id = "px-scroll-beam";
      beam.setAttribute("aria-hidden", "true");
      document.body.appendChild(beam);
    }

    const earth = document.querySelector(".hero-earth");
    let ticking = false;

    const update = () => {
      ticking = false;
      const doc = document.documentElement;
      const maxScroll = Math.max(1, doc.scrollHeight - window.innerHeight);
      const ratio = Math.min(1, Math.max(0, window.scrollY / maxScroll));
      const beam = document.getElementById("px-scroll-beam");
      if (beam) beam.style.transform = `scaleX(${ratio.toFixed(4)})`;

      if (earth && window.scrollY < window.innerHeight * 1.3) {
        const y = window.scrollY * 0.14;
        const sc = 1 + Math.min(0.06, window.scrollY * 0.00008);
        earth.style.transform = `translate3d(0, ${y.toFixed(1)}px, 0) scale(${sc.toFixed(4)})`;
      }
    };

    window.addEventListener(
      "scroll",
      () => {
        if (!ticking) {
          ticking = true;
          requestAnimationFrame(update);
        }
      },
      { passive: true }
    );
    update();
  }

  let io = null;

  function attachMotionToCards(root = document) {
    const cards = Array.from(root.querySelectorAll(CARD_SELECTOR));
    let stagger = 0;

    cards.forEach((el) => {
      if (!el.classList.contains("px-spot-card")) {
        el.classList.add("px-spot-card");
      }

      if (REDUCED || el.dataset.pxRevealed) return;

      // Never hide elements already inside the initial viewport fold
      const rect = el.getBoundingClientRect();
      if (rect.top < window.innerHeight * 0.92) {
        el.dataset.pxRevealed = "1";
        return;
      }

      // Skip elements inside currently hidden panels until those tabs become visible
      if (el.closest("[hidden]")) return;

      el.dataset.pxRevealed = "1";
      el.classList.add("px-anim-wait");
      el.style.transitionDelay = `${(stagger++ % 5) * 55}ms`;
      if (io) io.observe(el);
    });
  }

  function setupSpotlight() {
    if (REDUCED) return;
    document.addEventListener(
      "pointermove",
      (e) => {
        const card = e.target?.closest?.(".px-spot-card");
        if (!card) return;
        const r = card.getBoundingClientRect();
        card.style.setProperty("--px-mx", `${(e.clientX - r.left).toFixed(1)}px`);
        card.style.setProperty("--px-my", `${(e.clientY - r.top).toFixed(1)}px`);
      },
      { passive: true }
    );
  }

  function init() {
    injectStyles();
    setupScrollBeamAndParallax();
    setupSpotlight();

    if (!REDUCED && typeof IntersectionObserver !== "undefined") {
      io = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) {
              entry.target.classList.remove("px-anim-wait");
              entry.target.classList.add("px-anim-in");
              io.unobserve(entry.target);
            }
          });
        },
        { threshold: 0.08, rootMargin: "0px 0px -30px 0px" }
      );
    }

    attachMotionToCards(document);

    // Observe newly mounted dynamic cards cleanly
    if (typeof MutationObserver !== "undefined") {
      let raf = 0;
      const obs = new MutationObserver(() => {
        if (raf) return;
        raf = requestAnimationFrame(() => {
          raf = 0;
          attachMotionToCards(document);
        });
      });
      obs.observe(document.body, { childList: true, subtree: true });
    }

    document.addEventListener("click", (e) => {
      if (e.target?.closest?.(".module-tab, [data-goto], [data-quick-nav], [data-iv-tab]")) {
        requestAnimationFrame(() => attachMotionToCards(document));
      }
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
