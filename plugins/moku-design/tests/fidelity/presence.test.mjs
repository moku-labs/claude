import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { compareAll } from "../../lib/fidelity/compare.mjs";
import { buildInventory, normalizeSpec } from "../../lib/fidelity/inventory.mjs";
import { pageProbe, waitForImages } from "../../lib/fidelity/probe.mjs";

const PAGE = { "@page": { scrollW: 390, innerW: 390, clipped: [] } };
const box = (extra = {}) => ({ present: true, x: 14, y: 350, w: 362, h: 72, drawn: ["fill"], fill: "rgb(10, 20, 30)", gradient: null, stroke: null, radius: 0, shadow: "none", opacity: 1, ...extra });
const text = (extra = {}) => ({ ...box({ drawn: [], fill: "rgba(0, 0, 0, 0)" }), text: "Mia", family: "Fredoka", weight: "700", size: 26, lineHeight: 31, letterSpacing: 0, color: "rgb(255, 255, 255)", ...extra });
const accept = { answer: "accept", words: "yes" };

/**
 * One size, the given states; the prototype's and the build's elements per state.
 *
 * @param {Record<string, Record<string, any>>} proto state → elements
 * @param {Record<string, Record<string, any>>} build state → elements
 */
function fixture(proto, build) {
  const spec = normalizeSpec({ sizes: [{ w: 390, h: 844 }], states: Object.keys(proto).map((id) => ({ id })) });
  const values = { "390x844": Object.fromEntries(Object.entries(proto).map(([state, els]) => [state, { ...els, ...PAGE }])) };
  const actual = { values: { "390x844": Object.fromEntries(Object.entries(build).map(([state, els]) => [state, { ...els, ...PAGE }])) } };
  return { expected: { spec, values, inventory: buildInventory(spec, values) }, actual };
}

describe("an element absent by an accepted deviation (N2)", () => {
  // Behind the Pact, D36: the order cards show no names; the build has no board.order1.name at all
  const { expected, actual } = fixture({ default: { "board.order1.name": text(), card: box() } }, { default: { card: box() } });
  const D36 = { id: "D36", element: "board.order1.name", prop: "present", sizes: null, states: null, kind: "by-design-context", reason: "no names on order cards", proposal: "no name", decision: accept };
  const nameRows = (rows) => rows.filter((row) => row.el === "board.order1.name");

  it("decides every row of the element, naming the deviation, and the check can pass", () => {
    const { rows, summary } = compareAll(expected, actual, [D36]);
    assert.equal(nameRows(rows).length, 15);
    assert.ok(nameRows(rows).every((row) => row.result === "decision" && row.deviation === "D36"), JSON.stringify(nameRows(rows).filter((row) => row.result !== "decision").map((row) => [row.prop, row.result])));
    assert.match(nameRows(rows).find((row) => row.prop === "font").note, /absent by decision D36/);
    assert.equal(summary.unmeasured, 0);
    assert.equal(summary.verdict, "PASS");
  });

  it("keeps them open while the deviation waits, and as measured when it was rejected", () => {
    const pending = compareAll(expected, actual, [{ ...D36, decision: null }]).rows;
    assert.ok(nameRows(pending).every((row) => row.result === "open" && row.deviation === "D36"));
    const rejected = compareAll(expected, actual, [{ ...D36, decision: { answer: "reject" } }]).rows;
    assert.equal(nameRows(rejected).find((row) => row.prop === "present").result, "fail");
    assert.equal(nameRows(rejected).find((row) => row.prop === "font").result, "unmeasured");
  });

  it("leaves a genuinely missing element unmeasured: no deviation, or one on another property", () => {
    const none = compareAll(expected, actual, []);
    assert.equal(nameRows(none.rows).find((row) => row.prop === "font").result, "unmeasured");
    assert.equal(none.summary.verdict, "FAIL");
    const other = compareAll(expected, actual, [{ ...D36, prop: "font" }]);
    assert.equal(nameRows(other.rows).find((row) => row.prop === "size").result, "unmeasured");
    assert.equal(nameRows(other.rows).find((row) => row.prop === "present").result, "fail");
  });

  it("covers only the sizes and states the deviation names", () => {
    const two = fixture({ a: { "board.order1.name": text() }, b: { "board.order1.name": text() } }, { a: {}, b: {} });
    const rows = compareAll(two.expected, two.actual, [{ ...D36, states: ["a"] }]).rows;
    assert.ok(rows.filter((row) => row.el === "board.order1.name" && row.state === "a").every((row) => row.result === "decision"));
    assert.equal(rows.find((row) => row.el === "board.order1.name" && row.state === "b" && row.prop === "size").result, "unmeasured");
  });
});

describe("the most specific deviation wins (N3a)", () => {
  // Behind the Pact: D49 (hint/present, every state, "other") was found before D60 (hint/present, three states, accepted)
  const { expected, actual } = fixture({ "story.t2.open": { hint: text() }, "story.t9": { hint: text() } }, { "story.t2.open": {}, "story.t9": {} });
  const row = (rows, state) => rows.find((item) => item.el === "hint" && item.prop === "present" && item.state === state);
  const D49 = { id: "D49", element: "hint", prop: "present", sizes: null, states: null, kind: "conflict", reason: "r", proposal: "p", decision: { answer: "other", words: "later" } };
  const D60 = { id: "D60", element: "hint", prop: "present", sizes: null, states: ["story.t2.open", "story.t3.open"], kind: "conflict", reason: "r", proposal: "p", decision: accept };
  const D55 = { id: "D55", element: ["dlg.anna", "hint"], prop: "present", sizes: null, states: null, kind: "conflict", reason: "r", proposal: "p", decision: { answer: "other" } };

  it("a deviation naming states beats an earlier one for every state", () => {
    const rows = compareAll(expected, actual, [D49, D60]).rows;
    assert.equal(row(rows, "story.t2.open").result, "decision");
    assert.equal(row(rows, "story.t2.open").deviation, "D60");
    assert.equal(row(rows, "story.t9").result, "fail", "the broad 'other' still holds where nothing narrower names the row");
    assert.equal(row(rows, "story.t9").deviation, "D49");
  });

  it("an element named alone beats the same element in a list", () => {
    const exact = { ...D60, id: "D62", states: null };
    const rows = compareAll(expected, actual, [D55, exact]).rows;
    assert.equal(row(rows, "story.t9").deviation, "D62");
    assert.equal(row(rows, "story.t9").result, "decision");
  });

  it("between equally specific ones an accepted answer wins, then the file order", () => {
    const rejected = { ...D60, id: "D70", decision: { answer: "reject" } };
    assert.equal(row(compareAll(expected, actual, [rejected, D60]).rows, "story.t2.open").deviation, "D60");
    const twin = { ...D60, id: "D71" };
    assert.equal(row(compareAll(expected, actual, [D60, twin]).rows, "story.t2.open").deviation, "D60");
    assert.equal(row(compareAll(expected, actual, [twin, D60]).rows, "story.t2.open").deviation, "D71");
  });
});

/**
 * Run the probe against fake page globals and put them back (after the promise, for an async run).
 *
 * @param {Record<string, any>} globals
 * @param {() => any} run
 */
function withGlobals(globals, run) {
  const saved = Object.fromEntries(Object.keys(globals).map((key) => [key, globalThis[key]]));
  Object.assign(globalThis, globals);
  const restore = () => Object.assign(globalThis, saved);
  let out;
  try {
    out = run();
  } catch (error) {
    restore();
    throw error;
  }
  if (typeof out?.then === "function") return out.finally(restore);
  restore();
  return out;
}

describe("a node under a full-screen sheet (N3c)", () => {
  describe("in a game", () => {
    const tree = { key: "screen", rect: { x: 0, y: 0, w: 390, h: 844 }, children: [
      { key: "hud", type: "box", rect: { x: 0, y: 0, w: 390, h: 80 }, style: { fill: 0x223344 }, children: [
        { key: "hud.coins", type: "box", rect: { x: 10, y: 10, w: 60, h: 40 }, style: { fill: 0x445566 }, children: [] },
      ] },
      { key: "book", type: "box", rect: { x: 0, y: 0, w: 390, h: 844 }, style: { nineSlice: "book-window" }, children: [
        { key: "book.title", type: "box", rect: { x: 40, y: 100, w: 300, h: 40 }, style: { fill: 0x112233 }, children: [] },
      ] },
      { key: "close", type: "box", rect: { x: 330, y: 20, w: 40, h: 40 }, style: { fill: 0x998877 }, children: [] },
      { key: "dim", type: "box", rect: { x: 0, y: 0, w: 390, h: 844 }, style: { fill: 0x000000, alpha: 0.5 }, children: [] },
    ] };
    const probe = (shown) => withGlobals({
      innerWidth: 390,
      doors: { sources: { ui: "ui", locate: "locate" }, read: (_game, source) => (source === "ui" ? shown : { x: 100, y: 400, w: 50, h: 50 }) },
      game: {},
      document: { querySelector: (selector) => (selector === "canvas" ? { getBoundingClientRect: () => ({ x: 0, y: 0, width: 390, height: 844 }) } : null), scrollingElement: null },
    }, () => pageProbe({ elements: { "room.point": { game: { projection: "room", key: "point" } }, "hud.coins": { game: { key: "hud.coins" } }, "book.title": { game: { key: "book.title" } }, close: { game: { key: "close" } } }, reference: 390 }));

    it("reads a world view and a ui node under the window absent, naming the window", () => {
      const out = probe(tree);
      assert.equal(out["room.point"].present, false);
      assert.equal(out["room.point"].occludedBy, "book");
      assert.equal(out["hud.coins"].present, false);
      assert.equal(out["hud.coins"].occludedBy, "book");
    });

    it("keeps what is inside the window, drawn after it, or only under a see-through dim", () => {
      const out = probe(tree);
      assert.equal(out["book.title"].present, true);
      assert.equal(out.close.present, true);
      const open = probe({ ...tree, children: tree.children.filter((child) => child.key !== "book") });
      assert.equal(open["room.point"].present, true, "the half-transparent dim hides nothing");
      assert.equal(open["hud.coins"].present, true);
    });

    it("counts a picture as a cover only when it fills the screen; a solid shape covers what it holds", () => {
      const small = { ...tree, children: [tree.children[0], { key: "badge", type: "image", rect: { x: 0, y: 0, w: 100, h: 100 }, style: {}, local: { texture: "star" }, children: [] }] };
      assert.equal(probe(small)["hud.coins"].present, true, "a sprite may be transparent around its art");
      const panel = { ...tree, children: [tree.children[0], { key: "panel", type: "box", rect: { x: 0, y: 0, w: 200, h: 120 }, style: { fill: 0xffffff }, children: [] }] };
      assert.equal(probe(panel)["hud.coins"].occludedBy, "panel");
    });
  });

  describe("on a page", () => {
    /**
     * A fake element.
     *
     * @param {string} tag
     * @param {{ x: number, y: number, w: number, h: number }} rect
     * @param {Record<string, string>} style
     * @param {any} [parent]
     */
    const node = (tag, rect, style = {}, parent = undefined) => {
      const el = { nodeType: 1, tagName: tag, id: "", classList: [], childNodes: [], parentElement: parent, style: { opacity: "1", visibility: "visible", display: "block", pointerEvents: "auto", backgroundColor: "rgba(0, 0, 0, 0)", backgroundImage: "none", maskImage: "none", borderTopLeftRadius: "0px", boxShadow: "none", outlineWidth: "0px", outlineStyle: "none", outlineColor: "rgb(0, 0, 0)", ...Object.fromEntries(["Top", "Right", "Bottom", "Left"].flatMap((side) => [[`border${side}Width`, "0px"], [`border${side}Style`, "none"], [`border${side}Color`, "rgb(0, 0, 0)"]])), ...style } };
      el.getBoundingClientRect = () => ({ x: rect.x, y: rect.y, width: rect.w, height: rect.h, left: rect.x, top: rect.y, right: rect.x + rect.w, bottom: rect.y + rect.h });
      el.contains = (other) => {
        for (let at = other; at; at = at.parentElement) if (at === el) return true;
        return false;
      };
      el.getAttribute = () => null;
      return el;
    };
    const body = node("BODY", { x: 0, y: 0, w: 390, h: 844 });
    const room = node("DIV", { x: 0, y: 0, w: 390, h: 844 }, { backgroundColor: "rgb(200, 180, 150)" }, body);
    const point = node("DIV", { x: 100, y: 400, w: 50, h: 50 }, { backgroundColor: "rgb(255, 0, 0)" }, room);
    const sheet = node("DIV", { x: 0, y: 0, w: 390, h: 844 }, { backgroundColor: "rgb(250, 240, 220)" }, body);
    sheet.id = "book";
    const title = node("H2", { x: 40, y: 100, w: 300, h: 40 }, { backgroundColor: "rgb(0, 0, 0)" }, sheet);
    const words = node("SPAN", { x: 100, y: 400, w: 200, h: 60 }, {}, sheet);
    const inside = (r, x, y) => x >= r.x && x <= r.x + r.width && y >= r.y && y <= r.y + r.height;

    const probe = (stack) => withGlobals({
      innerWidth: 390,
      innerHeight: 844,
      doors: undefined,
      __layout: undefined,
      getComputedStyle: (el) => el.style,
      document: {
        querySelector: (selector) => ({ "#point": point, "#title": title }[selector] ?? null),
        querySelectorAll: () => [],
        elementFromPoint: (x, y) => stack.find((el) => inside(el.getBoundingClientRect(), x, y)) ?? null,
        scrollingElement: { scrollWidth: 390 },
        fonts: [],
      },
    }, () => pageProbe({ elements: { point: { selector: "#point" }, title: { selector: "#title" } } }));

    it("reads a node under an opaque sheet absent, and a node inside the sheet present", () => {
      const out = probe([title, words, sheet, point, room, body]);
      assert.equal(out.point.present, false);
      assert.match(out.point.occludedBy, /book/);
      assert.equal(out.title.present, true);
    });

    it("keeps a node present when the sheet is see-through or covers only part of it", () => {
      sheet.style.backgroundColor = "rgba(0, 0, 0, 0.5)";
      try {
        assert.equal(probe([title, sheet, point, room, body]).point.present, true);
      } finally {
        sheet.style.backgroundColor = "rgb(250, 240, 220)";
      }
      const half = node("DIV", { x: 0, y: 0, w: 120, h: 844 }, { backgroundColor: "rgb(1, 2, 3)" }, body);
      assert.equal(probe([half, point, room, body]).point.present, true, "the right half of the node still shows");
    });

    it("keeps a node the hit test cannot see (pointer-events: none) present", () => {
      point.style.pointerEvents = "none";
      try {
        assert.equal(probe([room, body]).point.present, true);
      } finally {
        point.style.pointerEvents = "auto";
      }
    });
  });
});

describe("images before the probe (N3b)", () => {
  it("waits for an image that is still loading, then returns", async () => {
    let done = false;
    const img = { get complete() { return done; }, currentSrc: "anna.png", src: "anna.png", decode: () => new Promise((ok) => setTimeout(() => { done = true; ok(); }, 120)) };
    const result = await withGlobals({ document: { images: [img], querySelectorAll: () => [] }, getComputedStyle: () => ({ backgroundImage: "none" }) }, () => waitForImages(2000));
    assert.equal(done, true);
    assert.equal(result.pending, 0);
  });

  it("never hangs on an image that never loads", async () => {
    const img = { complete: false, currentSrc: "never.png", src: "never.png", decode: () => new Promise(() => {}) };
    const started = Date.now();
    const result = await withGlobals({ document: { images: [img], querySelectorAll: () => [] }, getComputedStyle: () => ({ backgroundImage: "none" }) }, () => waitForImages(300));
    assert.ok(Date.now() - started < 1500);
    assert.equal(result.pending, 1);
  });
});
