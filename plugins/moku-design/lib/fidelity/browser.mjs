/**
 * The headless side of the design check: a Chromium driven by the project's own playwright, a static server
 * for a folder, and one pass over every size × state of the spec.
 *
 * The check never installs anything. Playwright comes from `MOKU_PLAYWRIGHT` (a path to the module) or from
 * the project's `node_modules` (`playwright-core`, `playwright`, `@playwright/test`). Without it the CLI says so
 * and the checker runs the same probe in the browser pane (`moku-fidelity probe`), then `ingest`s the result.
 */

import { spawn } from "node:child_process";
import { createReadStream, existsSync, mkdirSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { extname, join, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";

import { pageProbe, waitForImages, waitForTextures } from "./probe.mjs";

/** Exit code when no headless browser can run here. */
export const NO_BROWSER = 3;

/**
 * Playwright's `chromium`, from the project, or undefined.
 *
 * @param {string} cwd
 * @returns {Promise<any | undefined>}
 */
export async function loadChromium(cwd) {
  const candidates = [];
  if (process.env.MOKU_PLAYWRIGHT) candidates.push(process.env.MOKU_PLAYWRIGHT);
  const require = createRequire(join(resolve(cwd), "package.json"));
  for (const name of ["playwright-core", "playwright", "@playwright/test"]) {
    try {
      candidates.push(require.resolve(name));
    } catch {
      /* not in this project */
    }
  }

  for (const candidate of candidates) {
    try {
      const mod = await import(candidate.startsWith("/") ? pathToFileURL(candidate).href : candidate);
      const chromium = mod.chromium ?? mod.default?.chromium;
      if (chromium) return chromium;
    } catch {
      /* try the next */
    }
  }

  return undefined;
}

/**
 * Serve a folder on 127.0.0.1, so fonts and ES modules load as they would in the app.
 *
 * @param {string} root
 * @returns {Promise<{ url: string, close: () => void }>}
 */
export function serveFolder(root) {
  const base = resolve(root);
  const types = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".woff2": "font/woff2", ".woff": "font/woff", ".ttf": "font/ttf", ".otf": "font/otf", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".svg": "image/svg+xml", ".json": "application/json" };
  const server = createServer((req, res) => {
    const path = decodeURIComponent(new URL(req.url ?? "/", "http://x").pathname);
    let file = join(base, path);
    if (existsSync(file) && statSync(file).isDirectory()) file = join(file, "index.html");
    if ((file !== base && !file.startsWith(base + sep)) || !existsSync(file)) {
      res.writeHead(404);
      res.end();
      return;
    }
    res.writeHead(200, { "content-type": types[extname(file)] ?? "application/octet-stream", "cache-control": "no-store" });
    createReadStream(file).pipe(res);
  });

  return new Promise((ok) => server.listen(0, "127.0.0.1", () => ok({ url: `http://127.0.0.1:${server.address().port}`, close: () => server.close() })));
}

/**
 * Start a dev command and wait until a URL answers. The process is killed by `stop()`.
 *
 * @param {string} command one shell command, such as `bun run dev`
 * @param {string} url
 * @param {string} cwd
 * @param {number} [timeoutMs]
 * @returns {Promise<{ stop: () => void }>}
 */
export async function startCommand(command, url, cwd, timeoutMs = 60_000) {
  const taken = await fetch(url).then(() => true, () => false);
  if (taken) throw new Error(`something already answers at ${url}, before "${command}" started: that would be measured instead of this build. Give the command a free port and --url that port.`);

  const child = spawn(command, { cwd, shell: true, detached: true, stdio: "ignore" });
  const stop = () => {
    try {
      process.kill(-child.pid, "SIGTERM");
    } catch {
      /* already gone */
    }
  };

  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.status < 500) return { stop };
    } catch {
      /* not up yet */
    }
    await new Promise((ok) => setTimeout(ok, 500));
  }

  stop();
  throw new Error(`nothing answered at ${url} within ${Math.round(timeoutMs / 1000)} s after "${command}"`);
}

/**
 * Measure one page at every size × state of the spec: one probe and one shot each.
 *
 * @param {any} chromium
 * @param {{ url: string, spec: any, elements: Record<string, any> | null, shots: string, side: "expected" | "actual", origin?: string }} options
 * @returns {Promise<Record<string, Record<string, Record<string, any>>>>} size id → state id → measurement
 */
export async function measureAll(chromium, { url, spec, elements, shots, side, origin }) {
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
  const values = {};
  try {
    for (const size of spec.sizes) {
      const page = await browser.newPage({ viewport: { width: size.w, height: size.h }, deviceScaleFactor: 1 });
      const network = trackRequests(page);
      values[size.id] = {};
      for (const state of spec.states) {
        const query = side === "actual" ? (state.build?.query ?? state.query ?? "") : (state.query ?? "");
        await page.goto(joinQuery(url, query), { waitUntil: "load" });
        await settle(page, side === "actual" ? state.build?.run : undefined, network);
        const frame = side === "expected" ? (state.origin ?? origin) : state.build?.origin;
        values[size.id][state.id] = await page.evaluate(pageProbe, { elements, reference: spec.conversion.reference ?? 1080, origin: frame, fonts: side === "actual" ? spec.build?.fonts : undefined });
        mkdirSync(join(shots, size.id), { recursive: true });
        const shot = join(shots, size.id, `${state.id}.png`);
        if (frame) await page.locator(frame).first().screenshot({ path: shot });
        else await page.screenshot({ path: shot, clip: { x: 0, y: 0, width: size.w, height: size.h } });
      }
      await page.close();
    }
  } finally {
    await browser.close();
  }

  return values;
}

/**
 * Freeze motion, wait for fonts and a canvas page's ready flag, then run the state's door commands (a game),
 * and wait for the page's pictures (at most 5 s), so a picture a state has just set is not read absent. A game
 * waits for its boot before the state's door commands run; before each `step` its scene's fetch is waited for and
 * a paused game is given the frames its textures upload on, so the step's own frames count from a scene that
 * exists; before the probe a running game is given the frames its textures upload on (at most 5 s each,
 * `waitForTextures`).
 * A game page is measured only once its doors answer and its ui tree has stopped changing: a screen that
 * mounts late, or a command that reloads the page, is waited for instead of read empty.
 *
 * Before each `step` command and before the probe, the page's requests in flight are waited for (at most 5 s):
 * a paused game fetches its scene's bundle in real time, and the frames a `step` runs before it arrived upload
 * nothing, so the scene is read empty (R3b, Behind the Pact's loading screen).
 *
 * @param {any} page
 * @param {{ command: string, input?: any, wait?: number }[] | undefined} run  `wait`: ms to let pass before the command
 * @param {{ quiet: (timeoutMs: number) => Promise<number> }} [network] the page's requests in flight (`trackRequests`)
 */
async function settle(page, run, network) {
  const freeze = () => page.addStyleTag({ content: "*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}" }).catch(() => {});
  await freeze();
  await page.evaluate(() => document.fonts.ready).catch(() => {});
  await page.waitForFunction(() => !document.querySelector("canvas") || document.body.dataset.ready === "1" || globalThis.doors !== undefined, null, { timeout: 8000 }).catch(() => {});
  const isGame = await page.evaluate(() => Boolean(globalThis.doors && globalThis.game)).catch(() => false);
  if (!isGame && !run?.length) {
    await page.waitForTimeout(200);
    await page.evaluate(waitForImages, IMAGES_MS).catch(() => {});
    return;
  }

  await waitForDoors(page);
  // The door commands of a state are written for a game that stands at its first node: run during the boot,
  // a `pause` and a `step` spend their frames before the scene exists (R3b, Behind the Pact's loading screen)
  await waitForGraph(page);
  for (const step of run ?? []) {
    if (Number(step.wait) > 0) await page.waitForTimeout(Number(step.wait));
    if (step.command === "step") {
      // The frames of a step count from a scene whose textures are on the GPU (R3b): see `waitForTextures`
      await network?.quiet(NETWORK_MS);
      const textures = await page
        .evaluate(waitForTextures, { timeoutMs: TEXTURES_MS, deltaMs: Number(step.input?.deltaMs ?? 16), step: true, maxFrames: TEXTURE_FRAMES })
        .catch(() => undefined);
      // Said, never silent: frames stepped before the state's own, or textures still owed when the wait gave up
      if (textures?.owed.length > 0) console.warn(`moku-fidelity: ${textures.frames} frame(s) stepped before a "step" and still owed: ${textures.owed.join(", ")}`);
    }
    try {
      await page.evaluate(runDoorStep, step);
    } catch (error) {
      // The command navigated: the page is waited for below. Any other refusal is the state's mapping.
      if (!/context was destroyed|navigat/i.test(String(error))) throw new Error(`the door command "${step.command}" of a state failed: ${String(error).split("\n")[0]}`);
    }
    await page.waitForLoadState("load").catch(() => {});
    await waitForDoors(page);
    await waitForStableUi(page);
  }
  await freeze();
  await network?.quiet(NETWORK_MS);
  await waitForStableUi(page);
  // A running game's scene textures upload on the frames it draws: give it them before the probe (R3b). A paused
  // game is not stepped here: a frame more would move it past the state its steps reached.
  const textures = await page.evaluate(waitForTextures, { timeoutMs: TEXTURES_MS }).catch(() => ({ owed: [], frames: 0 }));
  if (textures.owed.length === 0) await waitForStableUi(page);
  await page.evaluate(waitForImages, IMAGES_MS).catch(() => {});
}

/** How long the measurement waits for a page's pictures before it probes anyway. */
const IMAGES_MS = 5000;

/** How long the measurement waits for a game scene's textures before it probes anyway. */
const TEXTURES_MS = 5000;

/** How many frames a paused game is stepped at most for its textures before a state's `step` (half a second). */
const TEXTURE_FRAMES = 30;

/** How long a step or the probe waits for the page's requests in flight before it goes on anyway. */
const NETWORK_MS = 5000;

/**
 * Counts a page's HTTP requests in flight (a WebSocket, such as the dev server's hot reload, is not one).
 * `quiet` resolves once none has been in flight for 150 ms, or after `timeoutMs`, with how many still were.
 *
 * @param {{ on: (event: string, listener: (request: any) => void) => void }} page
 * @returns {{ quiet: (timeoutMs: number) => Promise<number>, inFlight: () => number }}
 */
export function trackRequests(page) {
  const open = new Set();
  let changed = Date.now();
  page.on("request", (request) => {
    open.add(request);
    changed = Date.now();
  });
  for (const event of ["requestfinished", "requestfailed"]) {
    page.on(event, (request) => {
      open.delete(request);
      changed = Date.now();
    });
  }

  const quiet = async (timeoutMs) => {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      if (open.size === 0 && Date.now() - changed >= 150) return 0;
      await new Promise((ok) => setTimeout(ok, 25));
    }
    return open.size;
  };

  return { quiet, inFlight: () => open.size };
}

/**
 * One door command, run in the page. A game that is not resting at a node yet refuses commands, so a
 * refusal is retried for up to 10 s. `{ "command": "restore", "input": { "bookmark": { "$patch": {…} } } }`
 * restores the live bookmark with the patch merged in, so a state is reached without a hand-made bookmark.
 *
 * @param {{ command: string, input?: any }} step
 */
async function runDoorStep({ command, input }) {
  const doors = globalThis.doors;
  const game = globalThis.game;
  const merge = (base, patch) => {
    if (patch === null || typeof patch !== "object" || Array.isArray(patch) || base === null || typeof base !== "object") return patch;
    const out = { ...base };
    for (const key of Object.keys(patch)) out[key] = merge(base[key], patch[key]);
    return out;
  };
  const once = async () => {
    let value = input;
    const patch = input?.bookmark?.$patch;
    if (patch) {
      const live = await doors.run(game, doors.commands.bookmark, {});
      value = { ...input, bookmark: merge(live?.value ?? live, patch) };
    }
    return doors.run(game, doors.commands[command], value);
  };

  // A node still entering answers `{ value: false }` instead of throwing: that is a refusal too.
  const deadline = Date.now() + 10_000;
  for (;;) {
    try {
      const out = await once();
      if (out?.value !== false) return out;
      if (Date.now() > deadline) throw new Error(`the game refused "${command}" for 10 s (it answered false)`);
    } catch (error) {
      if (Date.now() > deadline) throw error;
    }
    await new Promise((ok) => setTimeout(ok, 250));
  }
}

/** @param {any} page */
async function waitForDoors(page) {
  await page.waitForFunction(() => Boolean(globalThis.doors?.sources?.ui && globalThis.game), null, { timeout: 15_000 }).catch(() => {});
}

/**
 * Until the game's graph stands at a node: its boot (the first bundles, the restore of the save) takes real time,
 * and a door command run before it acts on a game with no scene yet (at most 15 s). A page whose game has no
 * readable flow state is not waited for.
 *
 * @param {any} page
 */
async function waitForGraph(page) {
  await page.waitForFunction(() => {
    try {
      return globalThis.game.flow.state().path !== "";
    } catch {
      return true;
    }
  }, null, { timeout: GRAPH_MS }).catch(() => {});
}

/** How long a state waits for the game's boot before its door commands run anyway. */
const GRAPH_MS = 15_000;

/**
 * Until two reads of the ui tree 300 ms apart are the same (at most 8 s).
 *
 * @param {any} page
 */
async function waitForStableUi(page) {
  const read = () => page.evaluate(() => {
    try {
      return JSON.stringify(globalThis.doors.read(globalThis.game, globalThis.doors.sources.ui));
    } catch {
      return "";
    }
  }).catch(() => "");
  let last = await read();
  const deadline = Date.now() + 8000;
  while (Date.now() < deadline) {
    await page.waitForTimeout(300);
    const now = await read();
    if (now && now === last) return;
    last = now;
  }
}

/**
 * @param {string} url
 * @param {string} query `?state=x` or `state=x` or empty
 */
function joinQuery(url, query) {
  if (!query) return url;
  const clean = query.replace(/^[?&]/, "");
  return `${url}${url.includes("?") ? "&" : "?"}${clean}`;
}
