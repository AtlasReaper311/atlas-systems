import "../shared/shell.js";

/* The Hear and Read panel listens for the deck's incident announcement,
   so it loads first. */
await import("./incident-listen.js?v=20261217-arc-iii-listen-v2");
await import("../blackbox-timeline.js?v=20261217-arc-iii-listen-v2");
