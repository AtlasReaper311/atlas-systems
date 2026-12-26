"use strict";

// Keeps each toy's iframe exactly as tall as the toy inside it, so the page
// scrolls once, as one page, instead of showing a scroll box inside a page.
(() => {
  const frames = document.querySelectorAll("iframe[data-ai-frame]");

  function fit(frame) {
    let doc = null;
    try {
      doc = frame.contentDocument;
    } catch {
      return;
    }
    if (!doc || !doc.documentElement) return;
    const body = doc.body || doc.documentElement;
    const style = doc.defaultView.getComputedStyle(body);
    const margins = (parseFloat(style.marginTop) || 0) + (parseFloat(style.marginBottom) || 0);
    const height = Math.ceil(body.getBoundingClientRect().height + margins);
    if (height > 0 && Math.abs(frame.offsetHeight - height) > 1) frame.style.height = `${height}px`;
  }

  for (const frame of frames) {
    const attach = () => {
      fit(frame);
      let doc = null;
      try {
        doc = frame.contentDocument;
      } catch {
        return;
      }
      if (!doc || !doc.documentElement) return;
      if ("ResizeObserver" in window) {
        new ResizeObserver(() => fit(frame)).observe(doc.body || doc.documentElement);
      }
      doc.addEventListener("load", () => fit(frame), true);
    };
    frame.addEventListener("load", attach);
    if (frame.contentDocument && frame.contentDocument.readyState === "complete") attach();
  }
  window.addEventListener("resize", () => frames.forEach(fit));
})();
