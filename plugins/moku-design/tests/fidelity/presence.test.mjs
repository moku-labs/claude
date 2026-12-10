import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { compareAll } from "../../lib/fidelity/compare.mjs";
import { buildInventory, normalizeSpec } from "../../lib/fidelity/inventory.mjs";
import { pageProbe, waitForImages, waitForTextures } from "../../lib/fidelity/probe.mjs";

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
    const fill = (key, rect, style = {}, children = []) => ({ key, type: "box", rect, style: { fill: 0x223344, ...style }, children });
    const FULL = { x: 0, y: 0, w: 390, h: 844 };
    const probe = (shown, located = { x: 100, y: 400, w: 50, h: 50 }) => withGlobals({
      innerWidth: 390,
      doors: { sources: { ui: "ui", locate: "locate" }, read: (_game, source) => (source === "ui" ? shown : located) },
      game: {},
      document: { querySelector: (selector) => (selector === "canvas" ? { getBoundingClientRect: () => ({ x: 0, y: 0, width: 390, height: 844 }) } : null), scrollingElement: null },
    }, () => pageProbe({ elements: Object.fromEntries(["hud.coins", "sheet.title", "close", "confirm.yes", "board.cell"].map((key) => [key, { game: key === "board.cell" ? { projection: "board", key: "cell" } : { key } }])), reference: 390 }));

    // One root: the hud, then a full-screen solid sheet with its title, then a close button over the sheet
    const board = fill("board", FULL, { fill: undefined }, [
      fill("hud", { x: 0, y: 0, w: 390, h: 80 }, {}, [fill("hud.coins", { x: 10, y: 10, w: 60, h: 40 })]),
      fill("sheet", FULL, { fill: 0xfaf0dc }, [fill("sheet.title", { x: 40, y: 100, w: 300, h: 40 })]),
      fill("close", { x: 330, y: 20, w: 40, h: 40 }),
    ]);

    it("reads a node under a solid rectangle drawn later in the same root absent, naming it", () => {
      const out = probe(board);
      assert.equal(out["hud.coins"].present, false);
      assert.equal(out["hud.coins"].occludedBy, "sheet");
    });

    it("keeps what is inside the cover, drawn after it, or only under a see-through dim", () => {
      const out = probe(board);
      assert.equal(out["sheet.title"].present, true);
      assert.equal(out.close.present, true);
      const dimmed = { ...board, children: [board.children[0], fill("dim", FULL, { fill: 0, alpha: 0.5 })] };
      assert.equal(probe(dimmed)["hud.coins"].present, true);
    });

    it("never compares across roots: the read order of roots is not their draw order (popups come first)", () => {
      const confirm = fill("confirm", { x: 40, y: 300, w: 310, h: 200 }, {}, [fill("confirm.yes", { x: 60, y: 420, w: 120, h: 50 })]);
      assert.equal(probe({ key: undefined, type: "screen", rect: FULL, children: [confirm, fill("roomBg", FULL)] })["confirm.yes"].present, true);
      assert.equal(probe({ key: undefined, type: "screen", rect: FULL, children: [confirm, fill("settings", FULL, { fill: 0xffffff })] })["confirm.yes"].present, true);
    });

    it("never covers a world view: a view can be hosted under a ui element and draw above its fill", () => {
      const frame = { key: undefined, type: "screen", rect: FULL, children: [fill("boardFrame", { x: 0, y: 200, w: 390, h: 500 })] };
      assert.equal(probe(frame)["board.cell"].present, true);
    });

    describe("across roots, by the engine's draw number (E22)", () => {
      // Memory Missing D63/D64: the full-screen settings window over the room. The tree lists the popup first.
      const roomHud = fill("room", FULL, { fill: undefined }, [fill("room.coins", { x: 10, y: 10, w: 60, h: 40 })]);
      const settings = fill("settings", FULL, { fill: 0xffffff }, [fill("settings.title", { x: 40, y: 100, w: 300, h: 40 })]);
      const screen = (...children) => ({ key: undefined, type: "screen", rect: FULL, children });
      const probeKeys = (shown, located) => withGlobals({
        innerWidth: 390,
        doors: { sources: { ui: "ui", locate: "locate" }, read: (_game, source) => (source === "ui" ? shown : located) },
        game: {},
        document: { querySelector: (selector) => (selector === "canvas" ? { getBoundingClientRect: () => ({ x: 0, y: 0, width: 390, height: 844 }) } : null), scrollingElement: null },
      }, () => pageProbe({ elements: { "room.coins": { game: { key: "room.coins" } }, "settings.title": { game: { key: "settings.title" } }, "board.cell": { game: { projection: "board", key: "cell" } } }, reference: 390 }));

      it("reads an element of a lower root under a solid window of a higher root absent, naming the window", () => {
        const out = probeKeys(screen({ ...settings, draw: 2 }, { ...roomHud, draw: 1 }), { x: 100, y: 400, w: 50, h: 50, draw: 0.5 });
        assert.equal(out["room.coins"].present, false);
        assert.equal(out["room.coins"].occludedBy, "settings");
        assert.equal(out["settings.title"].present, true, "the window's own content draws over its fill");
      });

      it("follows the number, not the tree's order: a window drawn under the room covers nothing of it", () => {
        const out = probeKeys(screen({ ...settings, draw: 1 }, { ...roomHud, draw: 2 }), undefined);
        assert.equal(out["room.coins"].present, true);
      });

      it("covers a world view only by a root drawn above it", () => {
        assert.equal(probeKeys(screen({ ...settings, draw: 2 }, { ...roomHud, draw: 1 }), { x: 100, y: 400, w: 50, h: 50, draw: 1.5 })["board.cell"].occludedBy, "settings");
        assert.equal(probeKeys(screen({ ...settings, draw: 2 }, { ...roomHud, draw: 1 }), { x: 100, y: 400, w: 50, h: 50, draw: 2.5 })["board.cell"].present, true);
        // Hosted in the window's own root (the same number): its fill is under the view
        assert.equal(probeKeys(screen({ ...settings, draw: 2 }, { ...roomHud, draw: 1 }), { x: 100, y: 400, w: 50, h: 50, draw: 2 })["board.cell"].present, true);
      });

      it("never covers between two roots with the same number (a root laid out in another's slot)", () => {
        assert.equal(probeKeys(screen({ ...settings, draw: 1 }, { ...roomHud, draw: 1 }), undefined)["room.coins"].present, true);
      });

      it("keeps the old rule on an engine without draw: nothing across roots, no view covered", () => {
        const out = probeKeys(screen(settings, roomHud), { x: 100, y: 400, w: 50, h: 50 });
        assert.equal(out["room.coins"].present, true);
        assert.equal(out["board.cell"].present, true);
        // One root without the number among numbered ones: the tree is not ranked, nothing across
        assert.equal(probeKeys(screen({ ...settings, draw: 2 }, roomHud), undefined)["room.coins"].present, true);
      });
    });

    it("never takes a picture or a nine-slice as a cover, even one that fills the screen", () => {
      const rays = { ...board, children: [board.children[0], { key: "rays", type: "image", rect: FULL, style: {}, local: { texture: "rays" }, children: [] }] };
      assert.equal(probe(rays)["hud.coins"].present, true, "a full-screen picture is usually a see-through overlay");
      const window = { ...board, children: [board.children[0], { key: "book", type: "box", rect: FULL, style: { nineSlice: "book-window" }, children: [] }] };
      assert.equal(probe(window)["hud.coins"].present, true);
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

    it("never takes a picture as a cover, even one that fills the viewport (a vignette, rays, confetti)", () => {
      const vignette = node("IMG", { x: 0, y: 0, w: 390, h: 844 }, {}, body);
      const canvas = node("CANVAS", { x: 0, y: 0, w: 390, h: 844 }, {}, body);
      const rays = node("DIV", { x: 0, y: 0, w: 390, h: 844 }, { backgroundImage: "url(rays.png)" }, body);
      for (const overlay of [vignette, canvas, rays]) assert.equal(probe([overlay, point, room, body]).point.present, true, overlay.tagName);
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

describe("a game scene's textures before a step and before the probe (R3b)", () => {
  // A game whose warm owes an upload for `owed` drawn frames; `paused` and whether frames are drawn by themselves
  const game = ({ owed = 2, paused = true, loadingMs = 0, forever = false } = {}) => {
    const s = { owed, steps: 0, loadingUntil: Date.now() + loadingMs };
    const draw = () => {
      if (!forever && s.owed > 0) s.owed -= 1;
    };
    const globals = {
      game: { time: { isPaused: () => paused } },
      doors: {
        sources: { warming: "warming" },
        commands: { step: "step" },
        read: () => ({ loading: Date.now() < s.loadingUntil ? ["scene"] : [], uploading: s.owed > 0 ? ["scene"] : [], posting: false }),
        run: async (_game, command) => {
          if (command === "step") {
            s.steps += 1;
            draw();
          }
        },
      },
      // A running game draws a frame each browser frame
      requestAnimationFrame: (ok) => setTimeout(() => {
        if (!paused) draw();
        ok();
      }, 5),
    };
    return { s, globals };
  };

  it("before a step, gives a paused game one frame at a time until its upload is done", async () => {
    const { s, globals } = game({ owed: 3 });
    const out = await withGlobals(globals, () => waitForTextures({ timeoutMs: 2000, step: true }));
    assert.deepEqual(out, { owed: [], paused: true, frames: 3 });
    assert.equal(s.steps, 3);
  });

  it("before the probe, never steps a paused game: a frame more would move it past its state", async () => {
    const { s, globals } = game({ owed: 3 });
    const out = await withGlobals(globals, () => waitForTextures({ timeoutMs: 2000 }));
    assert.deepEqual(out, { owed: ["scene"], paused: true, frames: 0 });
    assert.equal(s.steps, 0);
  });

  it("waits out a fetch in real time before any frame, and lets a running game draw its own", async () => {
    const { s, globals } = game({ owed: 2, paused: false, loadingMs: 150 });
    const started = Date.now();
    const out = await withGlobals(globals, () => waitForTextures({ timeoutMs: 2000, step: true }));
    assert.ok(Date.now() - started >= 140, `${Date.now() - started} ms`);
    assert.deepEqual(out, { owed: [], paused: false, frames: 0 });
    assert.equal(s.steps, 0);
  });

  it("steps no more than its frame bound when a warm never ends, so a paused state is not moved seconds on", async () => {
    // Bug caught: a stuck upload or a preload of another scene stepped ~300 frames (5 s) before a `step {frames: 3}`
    const { s, globals } = game({ forever: true });
    const out = await withGlobals(globals, () => waitForTextures({ timeoutMs: 5000, step: true, maxFrames: 4 }));
    assert.deepEqual(out, { owed: ["scene"], paused: true, frames: 4 });
    assert.equal(s.steps, 4);
  });

  it("never waits longer than its bound, and returns at once without a warming door", async () => {
    const stuck = game({ forever: true });
    const started = Date.now();
    const out = await withGlobals(stuck.globals, () => waitForTextures({ timeoutMs: 200, step: true }));
    assert.ok(Date.now() - started < 1000, `${Date.now() - started} ms`);
    assert.deepEqual(out.owed, ["scene"]);
    assert.deepEqual(await withGlobals({ doors: { sources: { ui: "ui" } }, game: {} }, () => waitForTextures({ step: true })), { owed: [], paused: false, frames: 0 });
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

  it("does not wait for an image that is not rendered (inside a display: none box)", async () => {
    const hidden = { complete: false, loading: "lazy", currentSrc: "later.png", src: "later.png", getClientRects: () => [], decode: () => new Promise(() => {}) };
    const started = Date.now();
    const result = await withGlobals({ document: { images: [hidden], querySelectorAll: () => [] }, getComputedStyle: () => ({ backgroundImage: "none" }) }, () => waitForImages(2000));
    assert.ok(Date.now() - started < 1000, `${Date.now() - started} ms`);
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
