/**
 * PRAJNX — Institutional Homepage Interactions
 * Subtle header elevation, orbital Earth scroll & pointer parallax,
 * and intersection-driven editorial reveals.
 */

(() => {
  const header = document.getElementById("site-header");
  const heroMedia = document.querySelector(".hero-media");
  const revealNodes = document.querySelectorAll("[data-reveal]");

  const prefersReducedMotion = window.matchMedia(
    "(prefers-reduced-motion: reduce)"
  ).matches;

  // 1. Subtle frosted navy header + smooth scroll & pointer parallax on Earth
  let targetX = 0;
  let targetY = 0;
  let currentX = 0;
  let currentY = 0;
  let scrollShift = 0;
  let parallaxRaf = null;

  const updateHeroMediaTransform = () => {
    parallaxRaf = null;
    if (!heroMedia || prefersReducedMotion) return;

    currentX += (targetX - currentX) * 0.08;
    currentY += (targetY - currentY) * 0.08;
    heroMedia.style.transform = `translate3d(${currentX.toFixed(2)}px, ${(scrollShift + currentY).toFixed(2)}px, 0)`;

    if (Math.abs(targetX - currentX) > 0.1 || Math.abs(targetY - currentY) > 0.1) {
      parallaxRaf = window.requestAnimationFrame(updateHeroMediaTransform);
    }
  };

  const requestParallax = () => {
    if (!parallaxRaf && !prefersReducedMotion) {
      parallaxRaf = window.requestAnimationFrame(updateHeroMediaTransform);
    }
  };

  const syncScrollEffects = () => {
    const scrollY = window.scrollY;
    if (header) {
      header.classList.toggle("is-scrolled", scrollY > 24);
    }
    if (heroMedia && !prefersReducedMotion && scrollY < window.innerHeight * 1.2) {
      scrollShift = Math.min(scrollY * 0.18, 120);
      requestParallax();
    }
  };

  window.addEventListener("scroll", syncScrollEffects, { passive: true });
  window.addEventListener(
    "pointermove",
    (event) => {
      if (
        prefersReducedMotion ||
        event.pointerType === "touch" ||
        window.scrollY > window.innerHeight
      ) {
        return;
      }
      const nx = event.clientX / Math.max(window.innerWidth, 1) - 0.5;
      const ny = event.clientY / Math.max(window.innerHeight, 1) - 0.5;
      targetX = -nx * 18;
      targetY = -ny * 10;
      requestParallax();
    },
    { passive: true }
  );
  syncScrollEffects();

  // 2. Restrained scroll reveal via IntersectionObserver
  if (prefersReducedMotion || !("IntersectionObserver" in window)) {
    revealNodes.forEach((node) => node.classList.add("is-visible"));
  } else {
    const observer = new IntersectionObserver(
      (entries, obs) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          entry.target.classList.add("is-visible");
          obs.unobserve(entry.target);
        });
      },
      { threshold: 0.12, rootMargin: "0px 0px -32px 0px" }
    );

    revealNodes.forEach((node) => observer.observe(node));
  }
})();
