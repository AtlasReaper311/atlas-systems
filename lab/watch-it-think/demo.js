import { forward, normaliseDrawing, strongestContributions, unpack } from "./engine.js";

const AMBER = [245, 166, 35];
const BLUE = [90, 169, 255];
const MONO = '"IBM Plex Mono", ui-monospace, Menlo, Consolas, monospace';
const WEIGHTS_SHA256 = "e903c0f578b35c8f8da74d56fea5ff20ffbe103b051f8d04b9f37fbbaf4e3a78";

const root = document.querySelector("[data-wit-demo]");

if (root) {
  start(root).catch(() => {
    setStatus("The network could not be loaded. The film above and the notes below still work.", true);
  });
}

function setStatus(text, failed = false) {
  const status = document.querySelector("[data-wit-status]");
  if (!status) return;
  status.textContent = text;
  status.dataset.state = failed ? "failed" : "ok";
}

async function sha256Hex(buffer) {
  if (!globalThis.crypto?.subtle) return null;
  const digest = await crypto.subtle.digest("SHA-256", buffer);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function loadWeights(url) {
  const response = await fetch(url, { credentials: "same-origin" });
  if (!response.ok) throw new Error("weights unavailable");
  const buffer = await response.arrayBuffer();
  const digest = await sha256Hex(buffer);
  if (digest && digest !== WEIGHTS_SHA256) throw new Error("weights failed the integrity check");
  return unpack(new Float32Array(buffer));
}

function whenNear(element) {
  return new Promise((resolve) => {
    if (!("IntersectionObserver" in globalThis)) { resolve(); return; }
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) { observer.disconnect(); resolve(); }
    }, { rootMargin: "600px 0px" });
    observer.observe(element);
  });
}

async function start(container) {
  setStatus("The network loads when you scroll here (437 KB, from this site).");
  await whenNear(container);
  setStatus("Loading the network (437 KB)...");
  const net = await loadWeights(container.dataset.weights);
  setStatus("Ready. Draw a digit, or tap a real test digit below the pad.");
  run(container, net);
}

function run(container, net) {
  const reduceMotion = globalThis.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const pad = container.querySelector("[data-wit-pad]");
  const hint = container.querySelector("[data-wit-hint]");
  const canvas = container.querySelector("[data-wit-net]");
  const big = container.querySelector("[data-wit-big]");
  const verdict = container.querySelector("[data-wit-verdict]");
  const second = container.querySelector("[data-wit-second]");
  const strip = container.querySelector("[data-wit-strip]");
  const samples = container.querySelector("[data-wit-samples]");
  const pctx = pad.getContext("2d", { willReadFrequently: true });
  const ctx = canvas.getContext("2d");
  const PAD = pad.width;
  const STROKE = PAD * 0.088;

  let drawing = false;
  let last = null;
  let hasInk = false;
  let showingSample = false;
  let current = null;
  let liveQueued = false;
  let layout = null;
  let selected = -1;
  let reveal = 0;
  let sweepStart = 0;
  let sweeping = false;
  let sampleData = null;

  /* ---------- drawing pad ---------- */
  function clearPad() {
    pctx.fillStyle = "#000";
    pctx.fillRect(0, 0, PAD, PAD);
    hasInk = false;
    showingSample = false;
  }
  clearPad();
  pctx.lineCap = "round";
  pctx.lineJoin = "round";

  function padPoint(event) {
    const rect = pad.getBoundingClientRect();
    return { x: ((event.clientX - rect.left) / rect.width) * PAD, y: ((event.clientY - rect.top) / rect.height) * PAD };
  }
  function stroke(from, to) {
    pctx.strokeStyle = "#fff";
    pctx.lineWidth = STROKE;
    pctx.beginPath();
    pctx.moveTo(from.x, from.y);
    pctx.lineTo(to.x, to.y);
    pctx.stroke();
  }
  pad.addEventListener("pointerdown", (event) => {
    event.preventDefault();
    if (showingSample) clearPad();
    pad.setPointerCapture(event.pointerId);
    drawing = true;
    hasInk = true;
    hint.classList.add("is-gone");
    last = padPoint(event);
    stroke(last, { x: last.x + 0.01, y: last.y + 0.01 });
    scheduleLive();
  });
  pad.addEventListener("pointermove", (event) => {
    if (!drawing) return;
    event.preventDefault();
    const events = event.getCoalescedEvents ? event.getCoalescedEvents() : [event];
    for (const part of events.length ? events : [event]) {
      const point = padPoint(part);
      stroke(last, point);
      last = point;
    }
    scheduleLive();
  });
  function endStroke(event) {
    if (!drawing) return;
    drawing = false;
    try { pad.releasePointerCapture(event.pointerId); } catch { /* already released */ }
    analyse();
    startSweep();
  }
  pad.addEventListener("pointerup", endStroke);
  pad.addEventListener("pointercancel", endStroke);

  container.querySelector("[data-wit-clear]").addEventListener("click", () => {
    clearPad();
    hint.classList.remove("is-gone");
    current = null;
    selected = -1;
    reveal = 0;
    renderReadout();
    draw();
  });
  container.querySelector("[data-wit-replay]").addEventListener("click", () => { if (current) startSweep(); });

  /* ---------- analysis ---------- */
  function scheduleLive() {
    if (liveQueued) return;
    liveQueued = true;
    requestAnimationFrame(() => { liveQueued = false; analyse(); reveal = 4.3; draw(); });
  }
  function analyse() {
    if (showingSample) return;
    const data = pctx.getImageData(0, 0, PAD, PAD).data;
    const gray = new Float64Array(PAD * PAD);
    for (let index = 0; index < gray.length; index += 1) gray[index] = data[index * 4] / 255;
    const pixels = hasInk ? normaliseDrawing(gray, PAD, PAD) : null;
    if (!pixels) { current = null; renderReadout(); return; }
    think(pixels);
  }
  function think(pixels) {
    const result = forward(net, pixels);
    current = {
      result,
      links: [
        strongestContributions(net.layers[0], result.input, 150),
        strongestContributions(net.layers[1], result.hidden1, 110),
        strongestContributions(net.layers[2], result.hidden2, 36),
      ],
    };
    renderReadout();
  }

  /* ---------- real test digits, a keyboard-friendly way in ---------- */
  async function loadSamples() {
    if (sampleData) return sampleData;
    const response = await fetch(container.dataset.samples, { credentials: "same-origin" });
    if (!response.ok) throw new Error("samples unavailable");
    sampleData = (await response.json()).digits;
    return sampleData;
  }
  async function showSample(digit) {
    try {
      const all = await loadSamples();
      const item = all.find((entry) => entry.label === digit);
      if (!item) return;
      clearPad();
      showingSample = true;
      hint.classList.add("is-gone");
      const image = pctx.createImageData(28, 28);
      for (let index = 0; index < 784; index += 1) {
        const value = item.pixels[index];
        image.data[index * 4] = value;
        image.data[index * 4 + 1] = value;
        image.data[index * 4 + 2] = value;
        image.data[index * 4 + 3] = 255;
      }
      const tile = document.createElement("canvas");
      tile.width = 28;
      tile.height = 28;
      tile.getContext("2d").putImageData(image, 0, 0);
      pctx.imageSmoothingEnabled = false;
      pctx.drawImage(tile, 0, 0, PAD, PAD);
      think(Float64Array.from(item.pixels, (value) => value / 255));
      startSweep();
    } catch {
      setStatus("The sample digits could not be loaded.", true);
    }
  }
  if (samples) {
    for (let digit = 0; digit < 10; digit += 1) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "wit-chip";
      button.textContent = String(digit);
      button.setAttribute("aria-label", "Try a real test digit " + digit);
      button.addEventListener("click", () => showSample(digit));
      samples.appendChild(button);
    }
  }

  /* ---------- readout ---------- */
  const bars = [];
  for (let digit = 0; digit < 10; digit += 1) {
    const cell = document.createElement("div");
    cell.className = "wit-bar";
    cell.innerHTML = "<i><span></span></i><b></b>";
    cell.lastChild.textContent = String(digit);
    strip.appendChild(cell);
    bars.push(cell);
  }
  function renderReadout() {
    if (!current) {
      big.textContent = "?";
      big.classList.add("is-idle");
      verdict.textContent = "Waiting for a drawing.";
      second.textContent = "";
      bars.forEach((cell) => { cell.classList.remove("is-win"); cell.firstChild.firstChild.style.height = "0%"; });
      return;
    }
    const probabilities = current.result.probabilities;
    const order = Array.from(probabilities.keys()).sort((a, b) => probabilities[b] - probabilities[a]);
    const top = order[0];
    big.textContent = String(top);
    big.classList.remove("is-idle");
    verdict.textContent = "";
    verdict.append(probabilities[top] >= 0.6 ? "It reads this as " : "Not sure. Best guess ");
    const bold = document.createElement("b");
    bold.textContent = String(top);
    verdict.append(bold, " (" + (probabilities[top] * 100).toFixed(probabilities[top] > 0.995 ? 1 : 0) + "%)");
    second.textContent = "Next most likely: " + order[1] + " (" + (probabilities[order[1]] * 100).toFixed(0) + "%)";
    bars.forEach((cell, digit) => {
      cell.classList.toggle("is-win", digit === top);
      cell.firstChild.firstChild.style.height = (probabilities[digit] * 100).toFixed(1) + "%";
    });
  }

  /* ---------- network picture ---------- */
  function buildLayout(width, height) {
    const horizontal = width > height * 1.15;
    const layers = [];
    if (horizontal) {
      const padY = 26;
      const inputSide = Math.min(height * 0.46, width * 0.2);
      const cell = Math.min((height - padY * 2) / 16, (width * 0.19) / 8);
      const x1 = width * 0.41;
      const x2 = width * 0.63;
      const x0 = width * 0.12;
      const y0 = height * 0.1;
      layers.push({
        name: "INPUT 784", kind: "image", x: x0 - inputSide / 2, y: y0, side: inputSide,
        centre: (i) => ({ x: x0 - inputSide / 2 + ((i % 28) + 0.5) * (inputSide / 28), y: y0 + (Math.floor(i / 28) + 0.5) * (inputSide / 28) }),
        labelAt: { x: x0 - inputSide / 2, y: y0 - 8 },
      });
      const gridLayer = (name, cx, count, columns) => {
        const rows = count / columns;
        const left = cx - (columns * cell) / 2;
        const top = (height - rows * cell) / 2;
        return {
          name, kind: "grid", columns, rows, cell, left, top, count,
          centre: (i) => ({ x: left + ((i % columns) + 0.5) * cell, y: top + (Math.floor(i / columns) + 0.5) * cell }),
          labelAt: { x: left, y: top - 8 },
        };
      };
      layers.push(gridLayer("HIDDEN 128", x1, 128, 8));
      layers.push(gridLayer("HIDDEN 64", x2, 64, 8));
      const rowGap = (height - padY * 2) / 10;
      const barLeft = width * 0.86;
      const barMax = width * 0.085;
      layers.push({
        name: "OUTPUT 10", kind: "bars-h", barLeft, barMax, rowGap, top: padY, count: 10,
        centre: (i) => ({ x: barLeft - 14, y: padY + (i + 0.5) * rowGap }),
        labelAt: { x: barLeft - 24, y: padY - 12 },
      });
      return { horizontal, layers, lens: { x: x0 - inputSide / 2, y: y0 + inputSide + 34, side: inputSide * 0.72 } };
    }
    const inputSide = Math.min(width * 0.3, height * 0.19);
    const cell = Math.min((width * 0.92) / 16, (height * 0.235) / 8);
    const barsHeight = height * 0.11;
    const content = inputSide + 8 * cell + 4 * cell + barsHeight + 40;
    const gap = Math.max(14, (height - content - 12) / 3);
    let y = 8;
    const inputY = y + 14;
    y = inputY + inputSide + gap;
    const h1Top = y;
    y += 8 * cell + gap;
    const h2Top = y;
    y += 4 * cell + gap;
    const outTop = y;
    layers.push({
      name: "INPUT 784", kind: "image", x: width / 2 - inputSide / 2, y: inputY, side: inputSide,
      centre: (i) => ({ x: width / 2 - inputSide / 2 + ((i % 28) + 0.5) * (inputSide / 28), y: inputY + (Math.floor(i / 28) + 0.5) * (inputSide / 28) }),
      labelAt: { x: 6, y: inputY + 8 },
    });
    const gridLayer = (name, top, count, columns) => {
      const rows = count / columns;
      const left = (width - columns * cell) / 2;
      return {
        name, kind: "grid", columns, rows, cell, left, top, count,
        centre: (i) => ({ x: left + ((i % columns) + 0.5) * cell, y: top + (Math.floor(i / columns) + 0.5) * cell }),
        labelAt: { x: 6, y: top - 5 },
      };
    };
    layers.push(gridLayer("HIDDEN 128", h1Top, 128, 16));
    layers.push(gridLayer("HIDDEN 64", h2Top, 64, 16));
    const colWidth = (width * 0.92) / 10;
    const left = width * 0.04;
    layers.push({
      name: "OUTPUT 10", kind: "bars-v", left, colWidth, top: outTop, barsHeight, count: 10,
      centre: (i) => ({ x: left + (i + 0.5) * colWidth, y: outTop + 2 }),
      labelAt: { x: 6, y: outTop - 5 },
    });
    const lensSide = inputSide * 0.95;
    return { horizontal, layers, lens: { x: Math.min(width - lensSide - 6, width / 2 + inputSide / 2 + 14), y: inputY, side: lensSide } };
  }

  function resize() {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const ratio = Math.min(globalThis.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.round(rect.width * ratio));
    canvas.height = Math.max(1, Math.round(rect.height * ratio));
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    layout = buildLayout(rect.width, rect.height);
    layout.width = rect.width;
    layout.height = rect.height;
    draw();
  }
  new ResizeObserver(resize).observe(canvas);

  const clamp01 = (value) => Math.max(0, Math.min(1, value));
  const ease = (value) => 1 - Math.pow(1 - clamp01(value), 3);
  const mix = (colour, level, alpha) => "rgba(" + colour.map((c) => Math.round(c * level)).join(",") + "," + alpha + ")";

  function layerValues(index) {
    if (!current) return null;
    return [current.result.input, current.result.hidden1, current.result.hidden2, current.result.probabilities][index];
  }

  function draw() {
    if (!layout) return;
    const { width, height, layers, horizontal } = layout;
    ctx.clearRect(0, 0, width, height);
    ctx.globalCompositeOperation = "source-over";

    if (current) {
      ctx.lineCap = "round";
      for (let pair = 0; pair < 3; pair += 1) {
        const links = current.links[pair];
        if (!links.length) continue;
        const progress = ease((reveal - pair) / 0.8);
        if (progress <= 0) continue;
        const maximum = Math.abs(links[0].value) || 1;
        const from = layers[pair];
        const to = layers[pair + 1];
        ctx.globalCompositeOperation = "lighter";
        for (let index = links.length - 1; index >= 0; index -= 1) {
          const link = links[index];
          const strength = Math.pow(Math.abs(link.value) / maximum, 0.7);
          const a = from.centre(link.from);
          const b = to.centre(link.to);
          ctx.strokeStyle = mix(link.value >= 0 ? AMBER : BLUE, 1, (0.05 + 0.5 * strength) * progress);
          ctx.lineWidth = 0.5 + 1.6 * strength;
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          if (horizontal) {
            const mid = (a.x + b.x) / 2;
            ctx.bezierCurveTo(mid, a.y, mid, b.y, b.x, b.y);
          } else {
            const mid = (a.y + b.y) / 2;
            ctx.bezierCurveTo(a.x, mid, b.x, mid, b.x, b.y);
          }
          ctx.stroke();
        }
        ctx.globalCompositeOperation = "source-over";
      }
    }

    layers.forEach((layer, index) => {
      const lit = index === 0 ? 1 : ease(reveal - (index - 1) - 0.45);
      drawLayer(layer, index, layerValues(index), lit);
      ctx.font = "10px " + MONO;
      ctx.textBaseline = "alphabetic";
      ctx.textAlign = "left";
      ctx.lineWidth = 4;
      ctx.strokeStyle = "#0e0e15";
      ctx.strokeText(layer.name, layer.labelAt.x, layer.labelAt.y);
      ctx.fillStyle = "#8a8a92";
      ctx.fillText(layer.name, layer.labelAt.x, layer.labelAt.y);
    });
    drawLens();
  }

  function drawLayer(layer, index, values, lit) {
    if (layer.kind === "image") {
      const size = layer.side / 28;
      ctx.fillStyle = "#0b0b11";
      ctx.fillRect(layer.x - 1, layer.y - 1, layer.side + 2, layer.side + 2);
      if (values) {
        for (let i = 0; i < 784; i += 1) {
          const v = values[i];
          if (v <= 0.01) continue;
          const level = Math.round(255 * v);
          ctx.fillStyle = "rgb(" + level + "," + level + "," + Math.round(level * 0.92) + ")";
          ctx.fillRect(layer.x + (i % 28) * size, layer.y + Math.floor(i / 28) * size, size + 0.4, size + 0.4);
        }
      }
      ctx.strokeStyle = "#2c2c38";
      ctx.lineWidth = 1;
      ctx.strokeRect(layer.x - 0.5, layer.y - 0.5, layer.side + 1, layer.side + 1);
      return;
    }
    if (layer.kind === "grid") {
      let maximum = 0;
      if (values) for (let i = 0; i < layer.count; i += 1) if (values[i] > maximum) maximum = values[i];
      const inner = layer.cell * 0.78;
      const radius = Math.max(1.5, inner * 0.22);
      for (let i = 0; i < layer.count; i += 1) {
        const centre = layer.centre(i);
        const level = values && maximum > 0 ? Math.pow(values[i] / maximum, 0.75) * lit : 0;
        ctx.fillStyle = level > 0.02 ? mix(AMBER, 0.25 + 0.75 * level, 0.35 + 0.65 * level) : "#14141c";
        roundRect(centre.x - inner / 2, centre.y - inner / 2, inner, inner, radius);
        ctx.fill();
        if (level > 0.6) {
          ctx.globalCompositeOperation = "lighter";
          ctx.fillStyle = mix(AMBER, 1, (level - 0.6) * 0.35);
          roundRect(centre.x - inner, centre.y - inner, inner * 2, inner * 2, inner * 0.6);
          ctx.fill();
          ctx.globalCompositeOperation = "source-over";
        }
        if (index === 1 && i === selected) {
          ctx.strokeStyle = "#e8e8e0";
          ctx.lineWidth = 1.4;
          roundRect(centre.x - inner / 2 - 1, centre.y - inner / 2 - 1, inner + 2, inner + 2, radius);
          ctx.stroke();
        }
      }
      return;
    }
    const probabilities = values;
    let winner = -1;
    if (probabilities) {
      winner = 0;
      for (let i = 1; i < 10; i += 1) if (probabilities[i] > probabilities[winner]) winner = i;
    }
    ctx.textAlign = "center";
    for (let i = 0; i < 10; i += 1) {
      const p = probabilities ? probabilities[i] * lit : 0;
      const isWinner = i === winner && lit > 0.5;
      if (layer.kind === "bars-v") {
        const x = layer.left + i * layer.colWidth + layer.colWidth * 0.14;
        const w = layer.colWidth * 0.72;
        ctx.fillStyle = "#14141c";
        roundRect(x, layer.top, w, layer.barsHeight, 3);
        ctx.fill();
        if (p > 0.002) {
          const h = Math.max(2, layer.barsHeight * p);
          ctx.fillStyle = isWinner ? "rgb(245,166,35)" : "rgba(245,166,35,0.5)";
          roundRect(x, layer.top + layer.barsHeight - h, w, h, 3);
          ctx.fill();
        }
        ctx.fillStyle = isWinner ? "#e8e8e0" : "#7a7a82";
        ctx.font = (isWinner ? "600 " : "") + "13px " + MONO;
        ctx.textBaseline = "top";
        ctx.fillText(String(i), x + w / 2, layer.top + layer.barsHeight + 4);
        if (isWinner) {
          ctx.fillStyle = "#f5a623";
          ctx.font = "11px " + MONO;
          ctx.textBaseline = "bottom";
          ctx.fillText(Math.round(probabilities[i] * 100) + "%", x + w / 2, layer.top - 3);
        }
      } else {
        const y = layer.top + i * layer.rowGap;
        const h = layer.rowGap * 0.66;
        ctx.fillStyle = "#14141c";
        roundRect(layer.barLeft, y + (layer.rowGap - h) / 2, layer.barMax, h, 3);
        ctx.fill();
        if (p > 0.002) {
          ctx.fillStyle = isWinner ? "rgb(245,166,35)" : "rgba(245,166,35,0.5)";
          roundRect(layer.barLeft, y + (layer.rowGap - h) / 2, Math.max(2, layer.barMax * p), h, 3);
          ctx.fill();
        }
        ctx.fillStyle = isWinner ? "#e8e8e0" : "#7a7a82";
        ctx.font = (isWinner ? "600 " : "") + "14px " + MONO;
        ctx.textBaseline = "middle";
        ctx.textAlign = "right";
        ctx.fillText(String(i), layer.barLeft - 6, y + layer.rowGap / 2);
        if (isWinner) {
          ctx.textAlign = "left";
          ctx.fillStyle = "#f5a623";
          ctx.font = "11px " + MONO;
          ctx.fillText(Math.round(probabilities[i] * 100) + "%", layer.barLeft + layer.barMax + 6, y + layer.rowGap / 2);
        }
        ctx.textAlign = "center";
      }
    }
    ctx.textAlign = "left";
  }

  function drawLens() {
    const lens = layout.lens;
    if (selected < 0) return;
    const layer = net.layers[0];
    let maximum = 0;
    for (let i = 0; i < 784; i += 1) maximum = Math.max(maximum, Math.abs(layer.weights[i * layer.outputs + selected]));
    const size = lens.side / 28;
    ctx.fillStyle = "#0b0b11";
    ctx.fillRect(lens.x - 1, lens.y - 1, lens.side + 2, lens.side + 2);
    for (let i = 0; i < 784; i += 1) {
      const w = layer.weights[i * layer.outputs + selected] / maximum;
      const level = Math.pow(Math.abs(w), 0.8);
      ctx.fillStyle = mix(w >= 0 ? AMBER : BLUE, level, 1);
      ctx.fillRect(lens.x + (i % 28) * size, lens.y + Math.floor(i / 28) * size, size + 0.4, size + 0.4);
    }
    ctx.strokeStyle = "#e8e8e0";
    ctx.lineWidth = 1;
    ctx.strokeRect(lens.x - 0.5, lens.y - 0.5, lens.side + 1, lens.side + 1);
    ctx.fillStyle = "#a8a8a0";
    ctx.font = "10px " + MONO;
    ctx.textBaseline = "top";
    ctx.textAlign = "left";
    ctx.fillText("UNIT " + selected + " LOOKS FOR", lens.x, lens.y + lens.side + 5);
    ctx.fillStyle = "#f5a623";
    ctx.fillText("amber: ink here", lens.x, lens.y + lens.side + 18);
    ctx.fillStyle = "#5aa9ff";
    ctx.fillText("blue: no ink here", lens.x, lens.y + lens.side + 30);
  }

  function roundRect(x, y, w, h, r) {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
  }

  function startSweep() {
    if (!current) return;
    if (reduceMotion) { reveal = 4.3; draw(); return; }
    reveal = 0;
    sweepStart = performance.now();
    if (!sweeping) { sweeping = true; requestAnimationFrame(tick); }
  }
  function tick(now) {
    reveal = Math.min(4.3, ((now - sweepStart) / 2400) * 4.3);
    draw();
    if (reveal < 4.3 && !drawing) requestAnimationFrame(tick);
    else sweeping = false;
  }

  function pickUnit(event) {
    if (!layout) return;
    const rect = canvas.getBoundingClientRect();
    const layer = layout.layers[1];
    const column = Math.floor((event.clientX - rect.left - layer.left) / layer.cell);
    const row = Math.floor((event.clientY - rect.top - layer.top) / layer.cell);
    let next = -1;
    if (column >= 0 && column < layer.columns && row >= 0 && row < layer.rows) next = row * layer.columns + column;
    if (event.type === "pointermove" && next < 0) return;
    if (next !== selected) { selected = next; draw(); }
  }
  canvas.addEventListener("pointerdown", pickUnit);
  canvas.addEventListener("pointermove", (event) => { if (event.pointerType === "mouse") pickUnit(event); });

  renderReadout();
  resize();
  container.dataset.ready = "true";
}
