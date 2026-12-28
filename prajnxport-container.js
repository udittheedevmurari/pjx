/**
 * PRAJNXPORT — 3D Container Load & Packing Planner (Step 3 Practical Workbench)
 *
 * Solves weight-out vs cube-out quoting mistakes for Indian exporters:
 * calculates exact cartons/bags per 20ft / 40ft / 40ft HC container with
 * 0° / 90° floor orientation optimization, interactive Three.js 3D WebGL
 * visualization (+ 2D isometric canvas fallback), and 1-click packing specs.
 */

(function () {
  "use strict";

  const CONTAINERS = {
    "20fcl": { name: "20ft Standard FCL", cbm: 33.2, maxMt: 28.0, effFactor: 0.86, dims: [590, 235, 239] },
    "40fcl": { name: "40ft Standard FCL", cbm: 67.7, maxMt: 26.7, effFactor: 0.86, dims: [1203, 235, 239] },
    "40hc":  { name: "40ft High Cube (HC)", cbm: 76.4, maxMt: 26.5, effFactor: 0.87, dims: [1203, 235, 269] },
    "lcl":   { name: "LCL Shared Container", cbm: 15.0, maxMt: 12.0, effFactor: 0.95, dims: [350, 235, 200] }
  };

  let threePromise = null;
  let threeState = null; // { THREE, renderer, scene, camera, boxGroup, rotY, rotX, zoom, autoSpin, resizeObs }
  let lastPlan = null;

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
    if (document.getElementById("px-cnt-style")) return;
    const style = document.createElement("style");
    style.id = "px-cnt-style";
    style.textContent = `
      .px-cnt-card {
        background: var(--p-surface, #ffffff);
        border: 1px solid var(--p-border, #d7e0ec);
        border-radius: 12px;
        padding: 1.35rem;
        margin: 1.25rem 0;
        box-shadow: var(--p-shadow, 0 2px 12px rgba(0,0,0,0.04));
      }
      .px-cnt-head {
        display: flex;
        flex-wrap: wrap;
        justify-content: space-between;
        align-items: flex-end;
        gap: 0.75rem;
        margin-bottom: 1rem;
      }
      .px-cnt-grid {
        display: grid;
        grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
        gap: 1.25rem;
        align-items: start;
      }
      .px-cnt-fields {
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: 0.7rem;
      }
      .px-cnt-span2 { grid-column: span 2; }
      .px-cnt-span3 { grid-column: 1 / -1; }
      .px-cnt-field label {
        display: block;
        font-size: 0.76rem;
        font-weight: 500;
        color: var(--p-text-secondary, #3f5068);
        margin-bottom: 0.25rem;
      }
      .px-cnt-field input,
      .px-cnt-field select {
        width: 100%;
        padding: 0.55rem 0.7rem;
        border: 1px solid var(--p-border-strong, #b9c9de);
        border-radius: 7px;
        background: var(--p-surface, #fff);
        color: var(--p-text, #0c1829);
        font-size: 0.9rem;
        font-family: inherit;
      }
      .px-cnt-status {
        display: inline-flex;
        align-items: center;
        padding: 0.28rem 0.65rem;
        border-radius: 999px;
        font-family: "JetBrains Mono", monospace;
        font-size: 0.72rem;
        font-weight: 600;
        letter-spacing: 0.04em;
      }
      .px-cnt-status--ok { background: #e7f6ef; color: #0a7b52; border: 1px solid #b6e3ce; }
      .px-cnt-status--warn { background: #fff6e5; color: #945d00; border: 1px solid #f3d293; }
      .px-cnt-status--over { background: #fef2f2; color: #b91c1c; border: 1px solid #fecaca; }
      .px-cnt-kpis {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 0.7rem;
        margin-bottom: 0.85rem;
      }
      .px-cnt-kpi {
        background: var(--p-surface-subtle, #f8fafd);
        border: 1px solid var(--p-border, #d7e0ec);
        border-radius: 8px;
        padding: 0.7rem 0.85rem;
      }
      .px-cnt-kpi strong {
        display: block;
        font-size: 1.15rem;
        color: var(--p-text, #0c1829);
        font-variant-numeric: tabular-nums;
      }
      .px-cnt-kpi span { font-size: 0.75rem; color: var(--p-text-muted, #52657f); }
      .px-cnt-bar-row { margin-bottom: 0.65rem; }
      .px-cnt-bar-meta {
        display: flex;
        justify-content: space-between;
        font-size: 0.8rem;
        margin-bottom: 0.22rem;
        color: var(--p-text, #0c1829);
      }
      .px-cnt-bar-track {
        height: 11px;
        background: var(--p-bar-bg, #e2e8f0);
        border-radius: 999px;
        overflow: hidden;
      }
      .px-cnt-bar-fill {
        height: 100%;
        border-radius: 999px;
        transition: width 0.25s ease;
      }
      .px-cnt-actions {
        display: flex;
        flex-wrap: wrap;
        gap: 0.55rem;
        margin-top: 0.85rem;
      }
      .px-cnt-3d-shell {
        margin-top: 1.1rem;
        border: 1px solid var(--p-border, #d7e0ec);
        border-radius: 10px;
        overflow: hidden;
        background: linear-gradient(160deg, #071321 0%, #0d1f36 100%);
        position: relative;
      }
      .px-cnt-3d-bar {
        display: flex;
        flex-wrap: wrap;
        justify-content: space-between;
        align-items: center;
        gap: 0.6rem;
        padding: 0.55rem 0.85rem;
        background: rgba(7, 19, 33, 0.88);
        border-bottom: 1px solid rgba(148, 163, 184, 0.18);
        color: #e2e8f0;
        font-size: 0.76rem;
      }
      .px-cnt-3d-controls {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 0.55rem;
      }
      .px-cnt-3d-controls button {
        background: rgba(255, 255, 255, 0.1);
        color: #f8fafc;
        border: 1px solid rgba(255, 255, 255, 0.18);
        border-radius: 5px;
        padding: 0.24rem 0.55rem;
        font-size: 0.72rem;
        cursor: pointer;
      }
      .px-cnt-3d-controls button:hover {
        background: rgba(255, 255, 255, 0.2);
      }
      #px-cnt-3d-canvas {
        display: block;
        width: 100%;
        height: 290px;
        cursor: grab;
        touch-action: none;
      }
      #px-cnt-3d-canvas:active { cursor: grabbing; }
      .px-cnt-3d-hud {
        display: flex;
        flex-wrap: wrap;
        justify-content: space-between;
        gap: 0.5rem;
        padding: 0.45rem 0.85rem;
        background: rgba(7, 19, 33, 0.86);
        border-top: 1px solid rgba(148, 163, 184, 0.16);
        color: #cbd5e1;
        font-family: "JetBrains Mono", monospace;
        font-size: 0.7rem;
      }
      @media (max-width: 860px) {
        .px-cnt-grid { grid-template-columns: 1fr; }
        .px-cnt-fields { grid-template-columns: repeat(2, minmax(0, 1fr)); }
        .px-cnt-span3 { grid-column: 1 / -1; }
        .px-cnt-field input, .px-cnt-field select { font-size: 16px; }
      }
      @media (max-width: 480px) {
        .px-cnt-fields, .px-cnt-kpis { grid-template-columns: 1fr; }
        .px-cnt-span2 { grid-column: span 1; }
        .px-cnt-actions button { width: 100%; min-height: 44px; }
        #px-cnt-3d-canvas { height: 240px; }
      }
    `;
    document.head.appendChild(style);
  }

  function mount() {
    if (document.getElementById("px-container-planner")) return;
    const pricingPanel = document.getElementById("mod-pricing");
    if (!pricingPanel) return;

    const anchor = document.getElementById("niche-workbench-mount") || pricingPanel.querySelector(".step-footer-nav");
    if (!anchor) return;

    const card = document.createElement("section");
    card.id = "px-container-planner";
    card.className = "px-cnt-card";
    card.setAttribute("aria-label", "3D Container Load & Packing List Planner");
    card.innerHTML = `
      <div class="px-cnt-head">
        <div>
          <span class="card-kicker" style="color:var(--p-accent-text);">PRACTICAL PACKING &amp; 3D LOAD PLANNER</span>
          <h3 class="card-title" style="margin:0.15rem 0 0.25rem;">3D Container Load &amp; CBM Calculator</h3>
          <p class="card-note" style="margin:0;">Inspect <strong>Weight-Out vs Cube-Out</strong> capacity and interactive 3D stacking geometry before quoting ocean or LCL freight.</p>
        </div>
        <span class="px-cnt-status px-cnt-status--ok" id="px-cnt-badge">OPTIMAL FIT</span>
      </div>

      <div class="px-cnt-grid">
        <div class="px-cnt-fields">
          <div class="px-cnt-field px-cnt-span3">
            <label for="cnt-type">Container Type</label>
            <select id="cnt-type">
              <option value="20fcl">20ft Standard FCL (33.2 CBM · 28.0 MT max)</option>
              <option value="40fcl">40ft Standard FCL (67.7 CBM · 26.7 MT max)</option>
              <option value="40hc">40ft High Cube HC (76.4 CBM · 26.5 MT max)</option>
              <option value="lcl">LCL Shared Load (target 15 CBM)</option>
            </select>
          </div>
          <div class="px-cnt-field">
            <label for="cnt-l">Length (cm)</label>
            <input id="cnt-l" type="number" min="5" step="1" value="60" />
          </div>
          <div class="px-cnt-field">
            <label for="cnt-w">Width (cm)</label>
            <input id="cnt-w" type="number" min="5" step="1" value="40" />
          </div>
          <div class="px-cnt-field">
            <label for="cnt-h">Height (cm)</label>
            <input id="cnt-h" type="number" min="5" step="1" value="30" />
          </div>
          <div class="px-cnt-field">
            <label for="cnt-kg">Gross Wt / Carton (kg)</label>
            <input id="cnt-kg" type="number" min="0.1" step="0.1" value="25" />
          </div>
          <div class="px-cnt-field">
            <label for="cnt-qty">Total Cartons / Bags</label>
            <input id="cnt-qty" type="number" min="1" step="1" value="420" />
          </div>
          <div class="px-cnt-field">
            <label for="cnt-freight">Freight Total (USD)</label>
            <input id="cnt-freight" type="number" min="0" step="50" value="1650" />
          </div>
          <div class="px-cnt-field px-cnt-span3">
            <label for="cnt-orient">Floor Orientation</label>
            <select id="cnt-orient">
              <option value="auto">Auto-Best Physical Floor Fit (0° vs 90°)</option>
              <option value="0">Lengthwise (0° — L along container)</option>
              <option value="90">Rotated (90° — W along container)</option>
            </select>
          </div>
        </div>

        <div>
          <div class="px-cnt-kpis" id="px-cnt-kpis"></div>
          <div id="px-cnt-bars"></div>
          <div class="px-cnt-actions">
            <button type="button" class="btn-quote-primary" id="cnt-copy-btn">Copy Packing Spec (WhatsApp / Email)</button>
            <button type="button" class="btn-quote-secondary" id="cnt-sync-btn">Sync Freight from Calc</button>
          </div>
        </div>
      </div>

      <div class="px-cnt-3d-shell" aria-label="Interactive 3D Container Stacking Preview">
        <div class="px-cnt-3d-bar">
          <span><strong style="color:#fff;">3D Cargo Space Preview</strong> · Drag to rotate, scroll to zoom</span>
          <div class="px-cnt-3d-controls">
            <label style="display:flex;align-items:center;gap:0.35rem;">
              Layers <input id="cnt-layer-slice" type="range" min="1" max="10" value="10" style="width:82px;accent-color:#38bdf8;" />
              <span id="cnt-layer-label">All</span>
            </label>
            <button type="button" id="cnt-spin-btn">Auto-Spin: Off</button>
            <button type="button" id="cnt-reset-cam">Reset View</button>
          </div>
        </div>
        <canvas id="px-cnt-3d-canvas"></canvas>
        <div class="px-cnt-3d-hud" id="px-cnt-3d-hud">Initializing 3D load geometry…</div>
      </div>
    `;

    pricingPanel.insertBefore(card, anchor);
  }

  function num(id, fallback = 0) {
    const v = parseFloat(document.getElementById(id)?.value);
    return Number.isFinite(v) ? Math.max(0, v) : fallback;
  }

  function getActiveHsLabel() {
    return (document.getElementById("active-hs-badge")?.textContent || "HS Code").trim();
  }

  function computePackingGeometry(cDims, l, w, h, orientMode) {
    const [CL, CW, CH] = cDims;
    const opt0 = {
      bx: l, bz: w, by: h,
      nx: Math.max(0, Math.floor(CL / l)),
      nz: Math.max(0, Math.floor(CW / w)),
      ny: Math.max(0, Math.floor(CH / h)),
      deg: 0
    };
    opt0.total = opt0.nx * opt0.nz * opt0.ny;

    const opt90 = {
      bx: w, bz: l, by: h,
      nx: Math.max(0, Math.floor(CL / w)),
      nz: Math.max(0, Math.floor(CW / l)),
      ny: Math.max(0, Math.floor(CH / h)),
      deg: 90
    };
    opt90.total = opt90.nx * opt90.nz * opt90.ny;

    if (orientMode === "0") return opt0;
    if (orientMode === "90") return opt90;
    return opt90.total > opt0.total ? opt90 : opt0;
  }

  function loadThree() {
    if (!threePromise) {
      threePromise = import("https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js");
    }
    return threePromise;
  }

  function draw2dFallback(plan) {
    const canvas = document.getElementById("px-cnt-3d-canvas");
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = canvas.clientWidth || 640;
    const h = canvas.clientHeight || 280;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    // Simple isometric cutaway fallback if WebGL is unavailable
    const padX = 44;
    const drawW = Math.min(w - padX * 2, 520);
    const drawH = 140;
    const x0 = (w - drawW) / 2;
    const y0 = (h - drawH) / 2 + 12;

    ctx.strokeStyle = "#38bdf8";
    ctx.lineWidth = 1.6;
    ctx.strokeRect(x0, y0, drawW, drawH);

    const fillPct = Math.min(1, plan.renderedCount / Math.max(1, plan.geom.total));
    ctx.fillStyle = plan.overloaded ? "rgba(239,68,68,0.45)" : "rgba(56,189,248,0.35)";
    ctx.fillRect(x0 + 2, y0 + 2, (drawW - 4) * fillPct, drawH - 4);

    ctx.fillStyle = "#e2e8f0";
    ctx.font = "12px JetBrains Mono, monospace";
    ctx.fillText(
      `2D Stack View · ${plan.geom.nx}×${plan.geom.nz}×${plan.geom.ny} grid (${plan.renderedCount}/${plan.qty} shown)`,
      x0,
      y0 - 12
    );
  }

  async function render3dScene(plan) {
    lastPlan = plan;
    const canvas = document.getElementById("px-cnt-3d-canvas");
    if (!canvas) return;

    let THREE;
    try {
      THREE = await loadThree();
    } catch {
      draw2dFallback(plan);
      return;
    }

    if (!threeState) {
      let renderer;
      try {
        renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
      } catch {
        draw2dFallback(plan);
        return;
      }
      renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(38, (canvas.clientWidth || 640) / (canvas.clientHeight || 280), 0.1, 100);

      const amb = new THREE.AmbientLight(0xffffff, 0.72);
      const dir1 = new THREE.DirectionalLight(0xe0f2fe, 1.05);
      dir1.position.set(8, 12, 9);
      const dir2 = new THREE.DirectionalLight(0x93c5fd, 0.45);
      dir2.position.set(-7, 5, -6);
      scene.add(amb, dir1, dir2);

      const boxGroup = new THREE.Group();
      scene.add(boxGroup);

      threeState = {
        THREE,
        renderer,
        scene,
        camera,
        boxGroup,
        rotY: -0.62,
        rotX: 0.42,
        zoom: 1.0,
        autoSpin: false,
        dragging: false,
        lastX: 0,
        lastY: 0,
        containerLenM: 5.9
      };

      const updateCam = () => {
        const s = threeState;
        const radius = Math.max(4.5, s.containerLenM * 1.18) * s.zoom;
        s.camera.position.set(
          Math.sin(s.rotY) * Math.cos(s.rotX) * radius,
          Math.sin(s.rotX) * radius + 0.4,
          Math.cos(s.rotY) * Math.cos(s.rotX) * radius
        );
        s.camera.lookAt(0, 0.35, 0);
      };

      const syncSize = () => {
        const w = canvas.clientWidth || 640;
        const h = canvas.clientHeight || 280;
        renderer.setSize(w, h, false);
        camera.aspect = w / Math.max(1, h);
        camera.updateProjectionMatrix();
      };
      syncSize();

      if (typeof ResizeObserver !== "undefined") {
        threeState.resizeObs = new ResizeObserver(() => {
          syncSize();
          if (threeState) renderer.render(scene, camera);
        });
        threeState.resizeObs.observe(canvas);
      }

      canvas.addEventListener("pointerdown", (e) => {
        threeState.dragging = true;
        threeState.lastX = e.clientX;
        threeState.lastY = e.clientY;
        canvas.setPointerCapture?.(e.pointerId);
      });
      window.addEventListener("pointermove", (e) => {
        if (!threeState || !threeState.dragging) return;
        const dx = e.clientX - threeState.lastX;
        const dy = e.clientY - threeState.lastY;
        threeState.lastX = e.clientX;
        threeState.lastY = e.clientY;
        threeState.rotY -= dx * 0.008;
        threeState.rotX = Math.max(0.08, Math.min(1.25, threeState.rotX + dy * 0.006));
        updateCam();
      });
      window.addEventListener("pointerup", () => {
        if (threeState) threeState.dragging = false;
      });
      canvas.addEventListener(
        "wheel",
        (e) => {
          e.preventDefault();
          threeState.zoom = Math.max(0.55, Math.min(1.85, threeState.zoom + e.deltaY * 0.0008));
          updateCam();
        },
        { passive: false }
      );

      document.getElementById("cnt-spin-btn")?.addEventListener("click", (e) => {
        threeState.autoSpin = !threeState.autoSpin;
        e.currentTarget.textContent = `Auto-Spin: ${threeState.autoSpin ? "On" : "Off"}`;
      });
      document.getElementById("cnt-reset-cam")?.addEventListener("click", () => {
        threeState.rotY = -0.62;
        threeState.rotX = 0.42;
        threeState.zoom = 1.0;
        updateCam();
      });

      const tick = () => {
        if (!threeState) return;
        if (threeState.autoSpin && !threeState.dragging) {
          threeState.rotY += 0.005;
          updateCam();
        }
        threeState.renderer.render(threeState.scene, threeState.camera);
        requestAnimationFrame(tick);
      };
      updateCam();
      requestAnimationFrame(tick);
    }

    const { boxGroup } = threeState;
    while (boxGroup.children.length) {
      const ch = boxGroup.children.pop();
      ch.geometry?.dispose?.();
      if (Array.isArray(ch.material)) ch.material.forEach((m) => m.dispose?.());
      else ch.material?.dispose?.();
    }

    // Dimensions in meters
    const [CLcm, CWcm, CHcm] = plan.containerDims;
    const CL = CLcm / 100;
    const CW = CWcm / 100;
    const CH = CHcm / 100;
    threeState.containerLenM = CL;

    // Container floor + wireframe shell
    const floorGeo = new THREE.BoxGeometry(CL, 0.04, CW);
    const floorMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.8 });
    const floorMesh = new THREE.Mesh(floorGeo, floorMat);
    floorMesh.position.set(0, -0.02, 0);
    boxGroup.add(floorMesh);

    const shellGeo = new THREE.BoxGeometry(CL, CH, CW);
    const edges = new THREE.EdgesGeometry(shellGeo);
    const lineMat = new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.78 });
    const shellWire = new THREE.LineSegments(edges, lineMat);
    shellWire.position.set(0, CH / 2, 0);
    shellGeo.dispose();
    boxGroup.add(shellWire);

    const g = plan.geom;
    const bx = g.bx / 100;
    const by = g.by / 100;
    const bz = g.bz / 100;
    const maxPhys = g.nx * g.nz * g.ny;
    const sliceLayers = Math.max(1, Math.min(g.ny || 1, plan.sliceLayers || g.ny || 1));
    const capBySlice = g.nx * g.nz * sliceLayers;
    const renderCount = Math.min(plan.qty, capBySlice, 2200);

    if (renderCount > 0 && bx > 0 && by > 0 && bz > 0) {
      const boxGeo = new THREE.BoxGeometry(bx * 0.96, by * 0.96, bz * 0.96);
      const boxMat = new THREE.MeshStandardMaterial({
        color: plan.overloaded ? 0xef4444 : plan.wtPct > 90 ? 0xf59e0b : 0x38bdf8,
        roughness: 0.45,
        metalness: 0.08
      });
      const inst = new THREE.InstancedMesh(boxGeo, boxMat, renderCount);
      const dummy = new THREE.Object3D();
      const color = new THREE.Color();

      const startX = -CL / 2 + bx / 2;
      const startZ = -CW / 2 + bz / 2;
      let idx = 0;
      for (let iy = 0; iy < sliceLayers && idx < renderCount; iy++) {
        const yPos = iy * by + by / 2;
        for (let ix = 0; ix < g.nx && idx < renderCount; ix++) {
          for (let iz = 0; iz < g.nz && idx < renderCount; iz++) {
            dummy.position.set(startX + ix * bx, yPos, startZ + iz * bz);
            dummy.updateMatrix();
            inst.setMatrixAt(idx, dummy.matrix);
            if (plan.overloaded) color.setHex(idx % 2 === 0 ? 0xef4444 : 0xdc2626);
            else color.setHSL(0.55 - (iy % 4) * 0.04, 0.72, 0.48 + (iy % 2) * 0.07);
            inst.setColorAt(idx, color);
            idx++;
          }
        }
      }
      inst.instanceMatrix.needsUpdate = true;
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      boxGroup.add(inst);
    }

    const radius = Math.max(4.5, CL * 1.18) * threeState.zoom;
    threeState.camera.position.set(
      Math.sin(threeState.rotY) * Math.cos(threeState.rotX) * radius,
      Math.sin(threeState.rotX) * radius + 0.4,
      Math.cos(threeState.rotY) * Math.cos(threeState.rotX) * radius
    );
    threeState.camera.lookAt(0, CH * 0.45, 0);
    threeState.renderer.render(threeState.scene, threeState.camera);
  }

  function render() {
    const typeKey = document.getElementById("cnt-type")?.value || "20fcl";
    const c = CONTAINERS[typeKey] || CONTAINERS["20fcl"];
    const l = Math.max(5, num("cnt-l", 60));
    const w = Math.max(5, num("cnt-w", 40));
    const h = Math.max(5, num("cnt-h", 30));
    const kg = Math.max(0.01, num("cnt-kg", 25));
    const qty = Math.max(1, Math.round(num("cnt-qty", 420)));
    const freightUsd = num("cnt-freight", 1650);
    const orientMode = document.getElementById("cnt-orient")?.value || "auto";

    const geom = computePackingGeometry(c.dims, l, w, h, orientMode);
    const slider = document.getElementById("cnt-layer-slice");
    const layerLbl = document.getElementById("cnt-layer-label");
    if (slider) {
      const maxLayers = Math.max(1, geom.ny || 1);
      const prevMax = Number(slider.max) || maxLayers;
      slider.max = String(maxLayers);
      if (Number(slider.value) >= prevMax) slider.value = String(maxLayers);
    }
    const sliceLayers = slider ? Math.max(1, Math.min(geom.ny || 1, Number(slider.value) || geom.ny || 1)) : (geom.ny || 1);
    if (layerLbl) layerLbl.textContent = sliceLayers >= (geom.ny || 1) ? "All" : `${sliceLayers}/${geom.ny}`;

    const cbmPerCarton = (l * w * h) / 1_000_000;
    const totalCbm = cbmPerCarton * qty;
    const totalMt = (kg * qty) / 1000;
    const usableCbm = c.cbm * c.effFactor;

    const maxByVol = geom.total > 0 ? geom.total : Math.floor(usableCbm / Math.max(0.0001, cbmPerCarton));
    const maxByWt = Math.floor((c.maxMt * 1000) / kg);
    const maxFit = Math.max(0, Math.min(maxByVol, maxByWt));

    const volPct = usableCbm > 0 ? (totalCbm / usableCbm) * 100 : 0;
    const wtPct = c.maxMt > 0 ? (totalMt / c.maxMt) * 100 : 0;
    const freightPerCarton = qty > 0 ? freightUsd / qty : 0;
    const overloaded = volPct > 100 || wtPct > 100 || qty > geom.total;

    const badge = document.getElementById("px-cnt-badge");
    if (badge) {
      if (wtPct > 100) {
        badge.className = "px-cnt-status px-cnt-status--over";
        badge.textContent = "OVERWEIGHT — REDUCE QTY";
      } else if (volPct > 100 || qty > geom.total) {
        badge.className = "px-cnt-status px-cnt-status--over";
        badge.textContent = "OVER VOLUME — NEEDS 40ft / 2× FCL";
      } else if (wtPct > volPct + 12) {
        badge.className = "px-cnt-status px-cnt-status--warn";
        badge.textContent = "WEIGHT-OUT CARGO";
      } else if (volPct > wtPct + 12) {
        badge.className = "px-cnt-status px-cnt-status--warn";
        badge.textContent = "CUBE-OUT CARGO";
      } else {
        badge.className = "px-cnt-status px-cnt-status--ok";
        badge.textContent = "OPTIMAL BALANCE";
      }
    }

    const kpis = document.getElementById("px-cnt-kpis");
    if (kpis) {
      kpis.innerHTML = `
        <div class="px-cnt-kpi"><strong>${maxFit.toLocaleString("en-US")}</strong><span>Max Physical Fit (${maxByVol < maxByWt ? "geometry limit" : "payload limit"})</span></div>
        <div class="px-cnt-kpi"><strong>$${freightPerCarton.toFixed(2)}</strong><span>Freight Cost / Carton</span></div>
        <div class="px-cnt-kpi"><strong>${totalCbm.toFixed(2)} CBM</strong><span>Total Volume (usable ${usableCbm.toFixed(1)})</span></div>
        <div class="px-cnt-kpi"><strong>${totalMt.toFixed(2)} MT</strong><span>Total Gross Wt (max ${c.maxMt.toFixed(1)})</span></div>
      `;
    }

    const bars = document.getElementById("px-cnt-bars");
    if (bars) {
      const volColor = volPct > 100 ? "#dc2626" : volPct > 88 ? "#0a7b52" : "#0b5ed7";
      const wtColor = wtPct > 100 ? "#dc2626" : wtPct > 88 ? "#0a7b52" : "#6366f1";
      bars.innerHTML = `
        <div class="px-cnt-bar-row">
          <div class="px-cnt-bar-meta"><span>Volume Utilization (CBM)</span><strong>${volPct.toFixed(1)}%</strong></div>
          <div class="px-cnt-bar-track"><div class="px-cnt-bar-fill" style="width:${Math.min(100, volPct).toFixed(1)}%;background:${volColor};"></div></div>
        </div>
        <div class="px-cnt-bar-row">
          <div class="px-cnt-bar-meta"><span>Payload Weight Utilization (MT)</span><strong>${wtPct.toFixed(1)}%</strong></div>
          <div class="px-cnt-bar-track"><div class="px-cnt-bar-fill" style="width:${Math.min(100, wtPct).toFixed(1)}%;background:${wtColor};"></div></div>
        </div>
      `;
    }

    const hud = document.getElementById("px-cnt-3d-hud");
    if (hud) {
      hud.innerHTML = `
        <span>Grid: <strong>${geom.nx} L × ${geom.nz} W × ${geom.ny} H</strong> (${geom.total} max boxes · ${geom.deg}° orient.)</span>
        <span>Rendering: <strong>${Math.min(qty, geom.nx * geom.nz * sliceLayers).toLocaleString()}</strong> / ${qty.toLocaleString()} cartons</span>
      `;
    }

    render3dScene({
      containerDims: c.dims,
      geom,
      qty,
      sliceLayers,
      wtPct,
      overloaded,
      renderedCount: Math.min(qty, geom.total)
    });
  }

  function init() {
    injectStyles();
    mount();
    if (!document.getElementById("px-container-planner")) return;
    render();

    document.getElementById("px-container-planner").addEventListener("input", render);
    document.getElementById("px-container-planner").addEventListener("change", render);

    document.getElementById("cnt-sync-btn")?.addEventListener("click", () => {
      const f = document.getElementById("calc-freight")?.value;
      if (f) document.getElementById("cnt-freight").value = f;
      render();
    });

    document.getElementById("cnt-copy-btn")?.addEventListener("click", async () => {
      const typeKey = document.getElementById("cnt-type")?.value || "20fcl";
      const c = CONTAINERS[typeKey] || CONTAINERS["20fcl"];
      const l = num("cnt-l", 60), w = num("cnt-w", 40), h = num("cnt-h", 30);
      const kg = num("cnt-kg", 25), qty = Math.round(num("cnt-qty", 420));
      const cbm = ((l * w * h) / 1_000_000) * qty;
      const mt = (kg * qty) / 1000;
      const freight = num("cnt-freight", 1650);
      const g = lastPlan?.geom || computePackingGeometry(c.dims, l, w, h, "auto");
      const msg = [
        `Packing & 3D Load Spec (${getActiveHsLabel()})`,
        `• Container: ${c.name}`,
        `• Carton/Bag: ${l}×${w}×${h} cm · ${kg} kg gross (${g.nx}×${g.nz}×${g.ny} max stack @ ${g.deg}°)`,
        `• Quantity: ${qty} cartons/bags`,
        `• Total Volume: ${cbm.toFixed(2)} CBM`,
        `• Total Gross Weight: ${mt.toFixed(2)} MT`,
        `• Est. Freight / Carton: $${(freight / Math.max(qty, 1)).toFixed(2)}`,
        `— Generated on PrajnXport (https://prajnx.com/prajnxport)`
      ].join("\n");
      try {
        await navigator.clipboard.writeText(msg);
        alert("Packing spec copied for WhatsApp / Email!");
      } catch {
        prompt("Copy packing spec:", msg);
      }
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
