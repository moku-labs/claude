import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { deflateSync } from "node:zlib";
import { fileURLToPath } from "node:url";

import { compareAll, compareRow, normalizeGradient, toPrototypePx } from "../../lib/fidelity/compare.mjs";
import { addDeviation, decide, readDeviations } from "../../lib/fidelity/deviations.mjs";
import { buildInventory, normalizeSpec } from "../../lib/fidelity/inventory.mjs";
import { boxDiff, decodePng } from "../../lib/fidelity/png.mjs";
import { buildMotionInventory, compareMotion, motionFromPrototype, sameMotionValue } from "../../lib/fidelity/motion.mjs";
import { pageProbe } from "../../lib/fidelity/probe.mjs";

const BIN = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "bin", "moku-fidelity");

const box = (extra = {}) => ({ present: true, x: 14, y: 350, w: 362, h: 72, drawn: ["fill", "stroke"], fill: "rgba(251, 243, 226, 0.3)", gradient: null, stroke: { width: 1, color: "rgba(255, 255, 255, 0.5)" }, radius: 20, shadow: "none", opacity: 0.6, ...extra });
const text = (extra = {}) => ({ ...box({ drawn: [], fill: "rgba(0, 0, 0, 0)", stroke: null, opacity: 1 }), text: "Claim", family: "Fredoka", weight: "700", size: 26, lineHeight: 31, letterSpacing: 0, color: "rgb(255, 255, 255)", ...extra });
const row = (el, prop) => ({ el, prop });

describe("the fixed inventory", () => {
  const spec = normalizeSpec({ sizes: [{ w: 390, h: 844, safe: { top: 47, bottom: 34 } }, { w: 768, h: 1024 }], states: [{ id: "default" }, { id: "misted", query: "?state=misted" }] });
  const values = Object.fromEntries(spec.sizes.map((size) => [size.id, { default: { title: text(), blank1: { present: false } }, misted: { title: text(), blank1: box() } }]));

  it("is element × property × size × state, decided by the prototype, the same on every build", () => {
    const rows = buildInventory(spec, values);
    assert.equal(rows.length, buildInventory(spec, structuredClone(values)).length);
    // title: 15 rows (box + text) × 4 cells; blank1: 1 (absent) + 9 × 2 sizes; page: 4 rules at the safe size, 3 at the other, × 2 states
    assert.equal(rows.length, 15 * 4 + (1 + 9) * 2 + (4 + 3) * 2);
    assert.ok(rows.some((item) => item.row === "blank1|drawn|390x844|misted"));
    assert.ok(rows.some((item) => item.row === "@page|inside-safe-area|390x844|default"));
    assert.ok(!rows.some((item) => item.row === "@page|inside-safe-area|768x1024|default"));
  });
});

describe("the comparison", () => {
  it("finds a shape drawn as a sprite although the boxes agree", () => {
    const sprite = box({ drawn: ["image"], fill: "rgba(0, 0, 0, 0)", stroke: null, image: "frost-row-locked.png" });
    const result = compareRow(row("blank1", "drawn"), { blank1: box() }, { blank1: sprite }, 1, { h: 844 });
    assert.equal(result.result, "fail");
    assert.match(result.note, /prototype paints fill\+stroke, the build image \(frost-row-locked\.png\)/);
    assert.equal(compareRow(row("blank1", "size"), { blank1: box() }, { blank1: sprite }, 1, { h: 844 }).result, "pass");
    assert.equal(compareRow(row("blank1", "stroke"), { blank1: box() }, { blank1: sprite }, 1, { h: 844 }).result, "covered", "inside the picture: the drawn row carries it");
  });

  it("is strict on type: a line height 1 px off on a 21 px face fails, 0.4 px passes", () => {
    const at = (lineHeight) => compareRow(row("t", "line-height"), { t: text({ size: 21, lineHeight: 24.78 }) }, { t: text({ size: 21, lineHeight }) }, 1, { h: 844 }).result;
    assert.equal(at(25.18), "pass");
    assert.equal(at(25.81), "fail");
  });

  it("fails a local shift and passes the same layout stretched to another device", () => {
    const page = { card: box({ x: 20, y: 100, w: 350, h: 300 }), title: text({ x: 36, y: 116, w: 200, h: 31, lineHeight: 31 }), price: text({ x: 36, y: 160, w: 120, h: 31, lineHeight: 31 }) };
    const stretch = (b, s) => ({ ...b, x: 195 + (b.x - 195) * s, w: b.w * s, y: b.y * s, h: b.h * s });
    const stretched = Object.fromEntries(Object.entries(page).map(([id, b]) => [id, stretch(b, 1.03)]));
    assert.equal(compareRow(row("price", "position"), page, stretched, 1, { h: 844 }).result, "pass");
    const shifted = { ...page, price: { ...page.price, y: page.price.y + 8 } };
    assert.equal(compareRow(row("price", "position"), page, shifted, 1, { h: 844 }).result, "fail");
    assert.equal(compareRow(row("price", "position"), page, { ...page, price: { ...page.price, y: page.price.y + 1.5 } }, 1, { h: 844 }).result, "pass", "device pixels and rounding never fail");
  });

  it("compares a one-line text box by its height: a game measures glyphs, a page the block", () => {
    const want = { count: text({ w: 268, h: 17, size: 13, lineHeight: 17 }) };
    assert.equal(compareRow(row("count", "size"), want, { count: text({ w: 77, h: 17, size: 13, lineHeight: 17 }) }, 1, { h: 844 }).result, "pass");
    assert.equal(compareRow(row("count", "size"), want, { count: text({ w: 77, h: 30, size: 13, lineHeight: 17 }) }, 1, { h: 844 }).result, "fail");
  });

  it("compares game units in prototype px with the exact factor of each frame", () => {
    const k = 1080 / 768;
    const game = toPrototypePx(text({ lineHeight: 38 * k + 1.1 * k, size: 32 * k }), k);
    assert.equal(compareRow(row("t", "line-height"), { t: text({ lineHeight: 38 }) }, { t: text({ lineHeight: 38 * k + 1.1 * k }) }, k, { h: 1024 }).result, "fail");
    assert.equal(compareRow(row("t", "line-height"), { t: text({ lineHeight: 38 }) }, { t: text({ lineHeight: 38 * k + 0.4 * k }) }, k, { h: 1024 }).result, "pass");
    assert.ok(Math.abs(game.size - 32) < 1e-9);
  });

  it("reads equal gradients written two ways as equal", () => {
    assert.equal(normalizeGradient("linear-gradient(rgb(1, 2, 3) 0%, rgb(4, 5, 6) 100%)"), normalizeGradient("linear-gradient(180deg, rgb(1, 2, 3), rgb(4, 5, 6))"));
    assert.notEqual(normalizeGradient("linear-gradient(90deg, rgb(1, 2, 3), rgb(4, 5, 6))"), normalizeGradient("linear-gradient(rgb(1, 2, 3), rgb(4, 5, 6))"));
  });

  it("keeps a deviation's rows open until the person decides, then by decision; PASS only with none waiting", () => {
    const spec = normalizeSpec({ sizes: [{ w: 390, h: 844 }] });
    const values = { "390x844": { default: { help: text({ weight: "800" }) } } };
    const expected = { spec, values, inventory: buildInventory(spec, values) };
    const actual = { values: { "390x844": { default: { help: text({ weight: "700" }), "@page": { scrollW: 390, innerW: 390, clipped: [] } } } } };
    const deviation = { id: "D1", element: "help", prop: "font", kind: "impossible", reason: "800 is not vendored", proposal: "700", decision: null };

    const pending = compareAll(expected, actual, [deviation]);
    assert.equal(pending.rows.find((item) => item.prop === "font").result, "open");
    assert.equal(pending.summary.verdict, "FAIL");

    const accepted = compareAll(expected, actual, [{ ...deviation, decision: { answer: "accept", words: "700 is fine" } }]);
    assert.equal(accepted.rows.find((item) => item.prop === "font").result, "decision");
    assert.equal(accepted.summary.verdict, "PASS");
  });

  it("counts an unmeasured target size against the verdict", () => {
    const spec = normalizeSpec({ sizes: [{ w: 390, h: 844 }, { w: 768, h: 1024 }] });
    const values = { "390x844": { default: { t: text() } }, "768x1024": { default: { t: text() } } };
    const { summary } = compareAll({ spec, values, inventory: buildInventory(spec, values) }, { values: { "390x844": values["390x844"] } });
    assert.deepEqual(summary.missingSizes, ["768x1024"]);
    assert.equal(summary.verdict, "FAIL");
  });
});

describe("deviations", () => {
  it("are raised with a time before any decision, and decided by the person", () => {
    const file = join(mkdtempSync(join(tmpdir(), "moku-dev-")), "deviations.json");
    const made = addDeviation(file, { element: "glow", prop: "shadow", kind: "impossible", reason: "the engine cannot blur", proposal: "a hard ring", by: "moku-builder" });
    assert.equal(made.id, "D1");
    assert.equal(made.decision, null);
    assert.ok(Date.parse(made.asked) > 0);
    assert.throws(() => addDeviation(file, { element: "x", kind: "guess", reason: "r", proposal: "p" }), /kind is one of/);

    decide(file, "D1", { answer: "accept", words: "rings are fine" });
    assert.equal(readDeviations(file)[0].decision.answer, "accept");
  });

  it("cover every element and property of one cause in one question", () => {
    const spec = normalizeSpec({ sizes: [{ w: 390, h: 844 }] });
    const values = { "390x844": { default: { a: box(), b: box() } } };
    const expected = { spec, values, inventory: buildInventory(spec, values) };
    const sprite = box({ drawn: ["image"], fill: "rgba(0, 0, 0, 0)", stroke: null, image: "frost" });
    const actual = { values: { "390x844": { default: { a: sprite, b: sprite, "@page": { scrollW: 390, innerW: 390, clipped: [] } } } } };
    const one = { id: "D1", element: ["a", "b"], prop: ["drawn", "fill", "stroke"], kind: "conflict", reason: "the kit draws rows as a sprite", proposal: "keep the sprite", decision: null };
    const rows = compareAll(expected, actual, [one]).rows.filter((item) => ["drawn", "fill", "stroke"].includes(item.prop));
    assert.equal(rows.length, 6);
    assert.ok(rows.filter((item) => item.prop === "drawn").every((item) => item.result === "open" && item.deviation === "D1"));
    assert.ok(rows.filter((item) => item.prop !== "drawn").every((item) => item.result === "covered"), "fill and stroke are inside the picture");
  });
});

describe("the per-element pixel diff", () => {
  it("decodes a browser PNG and gives the share of differing pixels in a box", () => {
    const a = decodePng(png(4, 2, (x) => (x < 2 ? [255, 0, 0] : [0, 0, 255])));
    const b = decodePng(png(4, 2, () => [255, 0, 0]));
    assert.equal(boxDiff(a, b, { x: 0, y: 0, w: 2, h: 2 }), 0);
    assert.equal(boxDiff(a, b, { x: 0, y: 0, w: 4, h: 2 }), 50);
  });

  it("reads every 8-bit colour type a shot may be written in as the same RGBA pixels", () => {
    // Bug it catches: the decoder written in place (R3a) mixing up channels of one colour type
    const pixels = (bytes) => [...decodePng(bytes).data];
    assert.deepEqual(pixels(png(2, 1, (x) => (x ? [1, 2, 3] : [4, 5, 6]))), [4, 5, 6, 255, 1, 2, 3, 255]);
    assert.deepEqual(pixels(png(2, 1, (x) => (x ? [1, 2, 3, 4] : [5, 6, 7, 8]), 6)), [5, 6, 7, 8, 1, 2, 3, 4]);
    assert.deepEqual(pixels(png(2, 1, (x) => (x ? [9] : [7]), 0)), [7, 7, 7, 255, 9, 9, 9, 255]);
    assert.deepEqual(pixels(png(2, 1, (x) => (x ? [9, 100] : [7, 50]), 4)), [7, 7, 7, 50, 9, 9, 9, 100]);
    const palette = [["PLTE", [10, 20, 30, 40, 50, 60]], ["tRNS", [128]]];
    assert.deepEqual(pixels(png(2, 1, (x) => [x], 3, palette)), [10, 20, 30, 128, 40, 50, 60, 255]);
  });
});

describe("moku-fidelity through the browser pane (probe → ingest → compare)", () => {
  it("captures a fixed inventory, compares, and writes the verdict line the rails read", () => {
    const dir = join(mkdtempSync(join(tmpdir(), "moku-fid-")), "cards");
    mkdirSync(dir, { recursive: true });
    const run = (...args) => spawnSync("node", [BIN, ...args], { encoding: "utf8" });
    const probe = (file, data) => {
      writeFileSync(file, JSON.stringify(JSON.stringify(data)));
      return file;
    };

    writeFileSync(join(dir, "spec.json"), JSON.stringify({ sizes: [{ w: 390, h: 844 }], states: [{ id: "misted", query: "?state=misted" }], animations: [REVEAL] }));
    const page = { "@page": { scrollW: 390, innerW: 390, clipped: [] } };
    assert.equal(run("ingest", dir, "--side", "expected", "--size", "390x844", "--state", "misted", "--file", probe(join(dir, "e.json"), { blank1: box(), ...page })).status, 0);
    const expected = JSON.parse(readFileSync(join(dir, "check", "expected.json"), "utf8"));
    // blank1's 9 rows, 3 page rules, the 8 columns of the one motion row
    assert.equal(expected.inventory.length, 9 + 3 + 8);

    run("ingest", dir, "--side", "actual", "--size", "390x844", "--state", "misted", "--file", probe(join(dir, "a.json"), { blank1: box({ drawn: ["image"], stroke: null, fill: "rgba(0, 0, 0, 0)" }), ...page }));
    const compared = run("compare", dir);
    assert.equal(compared.status, 1);
    assert.match(compared.stdout, /^Verdict: FAIL/m);
    assert.match(readFileSync(join(dir, "check", "design-check.md"), "utf8"), /^Verdict: FAIL {4}Rows: 20/m);

    const raised = run("deviate", dir, "--element", "blank1", "--kind", "conflict", "--reason", "today's row is a sprite", "--proposal", "keep the sprite");
    assert.match(raised.stdout, /D1 raised/);
    run("decide", dir, "D1", "--answer", "accept", "--words", "keep today's row");
    // The motion rows are unmeasured until the build's motion is recorded
    assert.equal(run("compare", dir).status, 1);
    const { id, element, state, ...columns } = REVEAL;
    assert.equal(run("motion", dir, "--id", id, ...Object.entries({ ...columns, duration: "330ms" }).flatMap(([key, value]) => [`--${key}`, value])).status, 0);
    assert.equal(run("compare", dir).status, 0);
    assert.match(readFileSync(join(dir, "check", "design-check.md"), "utf8"), /^## Motion \(8\/8 rows pass\)/m);
    assert.match(readFileSync(join(dir, "check", "design-check.md"), "utf8"), /^Verdict: PASS/m);
  });
});

describe("moku-fidelity compare on a unit with full-size shots (R3a)", () => {
  it("exits by itself, in seconds, after writing its report", () => {
    // Bug it catches: the pixel diff decoded both shots of every size × state, also where the unit has no element
    // to look at, so a unit run over a screen of many states ran for minutes and looked hung (Behind the Pact
    // killed it every time). Here the element shows in one state of 30.
    const dir = join(mkdtempSync(join(tmpdir(), "moku-fid-")), "room");
    const states = Array.from({ length: 30 }, (_, index) => `s${index}`);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "spec.json"), JSON.stringify({ sizes: [{ w: 1080, h: 2400 }], states: states.map((id) => ({ id })) }));
    const run = (...args) => spawnSync("node", [BIN, ...args], { encoding: "utf8", timeout: 12_000 });
    const page = { "@page": { scrollW: 1080, innerW: 1080, clipped: [] } };
    const probeOf = (state) => {
      const file = join(dir, `${state}.json`);
      writeFileSync(file, JSON.stringify(JSON.stringify({ blank1: state === "s0" ? box() : { present: false }, ...page })));
      return file;
    };
    const shot = pngOf(1080, 2400, Buffer.alloc(2400 * (1 + 1080 * 3), 90));
    for (const side of ["expected", "actual"]) {
      for (const state of states) {
        const ingested = run("ingest", dir, "--side", side, "--size", "1080x2400", "--state", state, "--file", probeOf(state));
        assert.equal(ingested.status, 0, ingested.stderr);
        mkdirSync(join(dir, "check", side, "1080x2400"), { recursive: true });
        writeFileSync(join(dir, "check", side, "1080x2400", `${state}.png`), shot);
      }
    }
    const started = Date.now();
    const compared = run("compare", dir);
    assert.notEqual(compared.signal, "SIGTERM", `compare still ran after 12 s (${Date.now() - started} ms)`);
    assert.ok(compared.status === 0 || compared.status === 1, `exit ${compared.status}: ${compared.stderr}`);
    assert.match(compared.stdout, /^Verdict: /m);
    assert.match(readFileSync(join(dir, "check", "design-check.md"), "utf8"), /^Verdict: /m);
  });
});

const REVEAL = { id: "reveal", element: "blank1", state: "misted", trigger: "state enters", duration: "320ms", delay: "0ms", curve: "cubic-bezier(.2,.8,.2,1)", keys: "opacity 0 → 1, y 12px → 0px", sequence: "after the title", sound: "none", reduced: "opacity only, 120ms" };

describe("motion rows", () => {
  const spec = normalizeSpec({ sizes: [{ w: 390, h: 844 }], animations: [REVEAL] });

  it("are each row of the motion table × its eight columns, and one failing row when there is no table", () => {
    assert.equal(buildMotionInventory(spec).length, 8);
    const none = buildMotionInventory(normalizeSpec({ sizes: [{ w: 390, h: 844 }] }));
    assert.deepEqual(none.map((item) => item.el), ["motion:table"]);
    assert.equal(compareMotion(none[0], spec, {}).result, "fail");
  });

  it("judge timing by 16 ms (a frame in a game), curves by their numbers, key values by px 1 and unitless 0.01", () => {
    assert.ok(sameMotionValue("duration", "320ms", "0.335s"));
    assert.ok(!sameMotionValue("duration", "320ms", "340ms"));
    assert.ok(sameMotionValue("delay", "0ms", "16.6ms", true));
    assert.ok(sameMotionValue("curve", "cubic-bezier(.2,.8,.2,1)", "cubic-bezier(0.2, 0.8, 0.2, 1)"));
    assert.ok(!sameMotionValue("curve", "cubic-bezier(.2,.8,.2,1)", "ease-out"));
    assert.ok(sameMotionValue("keys", "opacity 0 → 1, y 12px → 0px", "opacity 0.005 → 1, y 12.8px → 0px"));
    assert.ok(!sameMotionValue("keys", "scale 1 → 1.08", "scale 1 → 1.1"));
    assert.ok(sameMotionValue("sound", "none", " None."));
  });

  it("leave a row nobody measured unmeasured, and read the table from the prototype's block", () => {
    const [first] = buildMotionInventory(spec);
    assert.equal(compareMotion(first, spec, undefined).result, "unmeasured");
    const html = `<script type="application/json" id="moku-design">${JSON.stringify({ motion: [{ ...REVEAL, kind: "reveal" }] })}</script>`;
    assert.deepEqual(motionFromPrototype(html), [REVEAL]);
    assert.equal(motionFromPrototype("<html></html>"), undefined);
  });
});

/**
 * A tiny RGB PNG.
 *
 * @param {number} width
 * @param {number} height
 * @param {(x: number, y: number) => number[]} colour
 */
function png(width, height, colour, type = 2, extra = []) {
  const raw = [];
  for (let y = 0; y < height; y++) {
    raw.push(0);
    for (let x = 0; x < width; x++) raw.push(...colour(x, y));
  }
  return pngOf(width, height, Buffer.from(raw), type, extra);
}

/** A PNG of raw scanlines (each led by its filter byte), of a colour type, with extra chunks before the pixels. */
function pngOf(width, height, raw, type = 2, extra = []) {
  const chunk = (name, body) => {
    const head = Buffer.alloc(8);
    head.writeUInt32BE(body.length, 0);
    head.write(name, 4, "ascii");
    return Buffer.concat([head, body, Buffer.alloc(4)]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = type;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), ...extra.map(([name, body]) => chunk(name, Buffer.from(body))), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}

describe("the game probe", () => {
  it("gives a measured element the paint of its unmeasured keyed children", () => {
    const tree = { key: "root", rect: { x: 0, y: 0, w: 390, h: 844 }, children: [
      { key: "caseBlank:blank1", type: "box", rect: { x: 14, y: 350, w: 362, h: 72 }, style: {}, children: [
        { key: "caseBlank:blank1:body", type: "box", rect: { x: 14, y: 350, w: 362, h: 72 }, style: { nineSlice: "frost-row-locked" }, children: [] },
      ] },
      { key: "caseDock", type: "box", rect: { x: 0, y: 700, w: 390, h: 144 }, style: {}, children: [
        { key: "caseBlank:blank2", type: "box", rect: { x: 0, y: 0, w: 1, h: 1 }, style: { fill: 0xffffff }, children: [] },
      ] },
    ] };
    const saved = { doors: globalThis.doors, game: globalThis.game, document: globalThis.document, innerWidth: globalThis.innerWidth };
    globalThis.innerWidth = 390;
    globalThis.doors = { sources: { ui: "ui" }, read: () => tree };
    globalThis.game = {};
    globalThis.document = { querySelector: () => null, scrollingElement: null };
    try {
      const out = pageProbe({ elements: { blank1: { game: { key: "caseBlank:blank1" } }, blank2: { game: { key: "caseBlank:blank2" } }, dock: { game: { key: "caseDock" } } }, reference: 390 });
      assert.deepEqual(out.blank1.drawn, ["image"]);
      assert.equal(out.blank1.image, "frost-row-locked");
      assert.deepEqual(out.dock.drawn, [], "a measured child keeps its own paint");
    } finally {
      Object.assign(globalThis, saved);
    }
  });

  it("reads a game text's line height from its line box, not from the glyphs' natural height", () => {
    const tree = { key: "root", rect: { x: 0, y: 0, w: 390, h: 844 }, children: [{ key: "name", type: "text", content: "The Door from Inside", rect: { x: 61, y: 276, w: 268, h: 25 }, style: {}, children: [] }] };
    const glyphs = { text: "The Door from Inside", height: 25.8125, y: -0.51625, style: { fontFamily: "ui.fonts.alt-bold", fontSize: 21, fontWeight: "normal", lineHeight: 0, letterSpacing: 0, fill: 0xfbf3e2 } };
    const saved = { doors: globalThis.doors, game: globalThis.game, document: globalThis.document, innerWidth: globalThis.innerWidth };
    globalThis.innerWidth = 390;
    globalThis.doors = { sources: { ui: "ui" }, read: () => tree };
    globalThis.game = { ui: { find: () => 7 }, renderer: { sync: { displayOf: () => ({ children: [glyphs] }) } } };
    globalThis.document = { querySelector: () => null, scrollingElement: null };
    try {
      const out = pageProbe({ elements: { name: { game: { key: "name" } } }, reference: 390, fonts: { "ui.fonts.alt-bold": { family: "Montserrat Alternates", weight: "700" } } });
      assert.equal(out.name.lineHeight, 24.78);
      assert.equal(out.name.family, "Montserrat Alternates");
      assert.equal(out.name.weight, "700");
    } finally {
      Object.assign(globalThis, saved);
    }
  });
});
