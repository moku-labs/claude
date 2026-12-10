/**
 * The in-page probe of the design check: one function that runs inside the page (the prototype or the build)
 * and returns the measurement of every inventory element, plus the page facts the adaptation rules need.
 *
 * It is serialized with `toString()`, so it uses nothing from this module's scope. Three sources, in order:
 * 1. A moku game page (`globalThis.doors` and `globalThis.game`): the `game.ui` tree, by key; views by
 *    `{ projection, key }` through `game.locate`. Lengths in reference units.
 * 2. `window.__layout` (the stand-in door of the research harness): `{ id: { x, y, w, h, drawn, fill, stroke, … } }`
 *    in game units.
 * 3. The DOM: `getBoundingClientRect()` and `getComputedStyle()`; CSS px.
 *
 * The same function runs through playwright (`moku-fidelity measure`) or pasted into the browser pane
 * (`moku-fidelity probe`), so the two measure the same way.
 */

/**
 * Runs in the page.
 *
 * @param {{ elements?: Record<string, { selector?: string, game?: { key?: string, projection?: string } }> | null, reference?: number, origin?: string, fonts?: Record<string, { family: string, weight?: string }> }} input
 *   `origin`: a selector whose top-left corner is 0,0 (a frame inside a gallery page); `{origin}` in an element's
 *   selector stands for it, so one selector serves every frame (`{origin} .head h2`)
 * @returns {Record<string, any>}
 */
export function pageProbe(input) {
  const out = {};
  const wanted = input?.elements ?? null;
  const reference = Number(input?.reference ?? 1080);
  const originBox = input?.origin ? document.querySelector(input.origin)?.getBoundingClientRect() : undefined;
  const ox = originBox?.x ?? 0;
  const oy = originBox?.y ?? 0;

  const round = (value) => Math.round(value * 100) / 100;
  const css = (value) => (value === "normal" || value === "" || value === undefined ? undefined : Number.parseFloat(value));
  const firstFamily = (family) => String(family ?? "").split(",")[0].trim().replace(/^["']|["']$/g, "");
  const rgba = (num, a = 1) => (typeof num === "number" ? (a === 1 ? `rgb(${(num >> 16) & 255}, ${(num >> 8) & 255}, ${num & 255})` : `rgba(${(num >> 16) & 255}, ${(num >> 8) & 255}, ${num & 255}, ${a})`) : num);
  const alphaOf = (colour) => {
    const m = /rgba?\(([^)]*)\)/.exec(String(colour ?? ""));
    if (!m) return colour === "transparent" ? 0 : 1;
    const parts = m[1].split(/[\s,/]+/).filter(Boolean);
    return parts[3] === undefined ? 1 : Number.parseFloat(parts[3]);
  };

  // 1. a moku game page
  const doors = globalThis.doors;
  const game = globalThis.game;
  if (doors && game && doors.sources?.ui) {
    const tree = doors.read(game, doors.sources.ui);
    const byKey = new Map();
    const walk = (node) => {
      if (!node) return;
      if (node.key) byKey.set(node.key, node);
      for (const child of node.children ?? []) walk(child);
    };
    walk(tree);

    // The keys the inventory measures. Paint of any other descendant (a keyed nine-slice body, a sprite
    // child) belongs to the nearest measured ancestor: a row drawn as a sprite child is drawn as an image.
    const measured = new Set(wanted ? Object.entries(wanted).flatMap(([id, el]) => [el?.game?.key ?? id].flat()) : byKey.keys());

    // What draws a ui element is also in the components of its entity and of its descendants up to the
    // next measured element: Sprite and NineSlice are images, Shape is a fill and a stroke. Best effort: a
    // door that answers otherwise leaves the style as the only source.
    const parts = new Map();
    try {
      const snapshot = doors.read(game, doors.sources.entities, {});
      const rows = Array.isArray(snapshot) ? snapshot : (snapshot?.entities ?? []);
      const comps = (row) => (Array.isArray(row.components) ? Object.fromEntries(row.components.map((c) => [c.name ?? c.type, c.value ?? c.data ?? c])) : (row.components ?? {}));
      const keyed = new Set([...measured].map((key) => game.ui?.find?.(key)).filter((id) => id !== undefined));
      const children = new Map();
      for (const row of rows) {
        const parent = comps(row).Parent?.entity;
        if (parent !== undefined) children.set(parent, [...(children.get(parent) ?? []), row]);
      }
      const byId = new Map(rows.map((row) => [row.id, row]));
      for (const key of byKey.keys()) {
        const id = game.ui?.find?.(key);
        if (id === undefined || !byId.has(id)) continue;
        const own = [byId.get(id)];
        for (let i = 0; i < own.length; i++) for (const row of children.get(own[i].id) ?? []) if (!keyed.has(row.id)) own.push(row);
        const found = { drawn: new Set(), fill: undefined, stroke: undefined, image: undefined };
        for (const row of own) {
          const c = comps(row);
          if (c.Sprite && c.Sprite.texture) {
            found.drawn.add("image");
            found.image ??= String(c.Sprite.texture);
          }
          if (c.NineSlice) {
            found.drawn.add("image");
            found.image ??= String(c.NineSlice.texture ?? c.NineSlice.key ?? "nine-slice");
          }
          if (c.Shape && c.Shape.kind !== "arc" && (c.Shape.fillAlpha ?? 1) > 0 && (c.Shape.alpha ?? 1) > 0 && !c.Text) {
            found.drawn.add("fill");
            found.fill ??= rgba(c.Shape.fill, round((c.Shape.fillAlpha ?? 1) * 100) / 100);
          }
          if (c.Shape && (c.Shape.strokeWidth ?? 0) > 0) {
            found.drawn.add("stroke");
            found.stroke ??= { width: c.Shape.strokeWidth, color: rgba(c.Shape.stroke) };
          }
        }
        parts.set(key, found);
      }
    } catch {
      /* the style alone */
    }

    const canvas = document.querySelector("canvas");
    const box = canvas?.getBoundingClientRect();
    const toRef = box ? reference / box.width : 1;
    const ids = wanted ? Object.keys(wanted) : [...byKey.keys()];
    const shownAt = new Map(); // id → its rect, and its ui node or, for a world view, its `draw` (E22)
    for (const id of ids) {
      // A key may be a list: the first one on screen (one element shown under another key in another state).
      const given = wanted?.[id]?.game ?? { key: id };
      const ref = Array.isArray(given.key) ? { ...given, key: given.key.find((key) => byKey.has(key)) ?? given.key[0] } : given;
      if (ref.projection) {
        const rect = doors.read(game, doors.sources.locate, { target: { projection: ref.projection, key: ref.key } });
        out[id] = rect && box ? { present: true, x: (rect.x - box.x) * toRef, y: (rect.y - box.y) * toRef, w: rect.w * toRef, h: rect.h * toRef, drawn: ref.drawn ?? [], source: "locate" } : { present: false };
        // An engine with E22 says where the view draws among the roots: then a window over it can cover it
        if (rect && box && typeof rect.draw === "number") shownAt.set(id, { rect: out[id], draw: rect.draw });
        continue;
      }

      const node = byKey.get(ref.key ?? id);
      if (!node) {
        out[id] = { present: false };
        continue;
      }

      const style = { ...(node.style ?? {}) };
      const a = style.alpha ?? 1;
      const drawn = [];
      if (node.type === "image" || node.type === "icon" || style.nineSlice) drawn.push("image");
      if (typeof style.fill === "number" && !style.nineSlice && node.type !== "text") drawn.push("fill");
      if ((style.strokeWidth ?? 0) > 0 && typeof style.stroke === "number" && !style.nineSlice) drawn.push("stroke");
      const fromParts = parts.get(ref.key ?? id);
      for (const kind of fromParts?.drawn ?? []) if (!drawn.includes(kind)) drawn.push(kind);
      let childImage;
      const paintOf = (child) => {
        const cs = child.style ?? {};
        if (child.type === "image" || child.type === "icon" || cs.nineSlice) {
          if (!drawn.includes("image")) drawn.push("image");
          childImage ??= cs.nineSlice ?? child.local?.texture;
        }
        if (child.type !== "text" && typeof cs.fill === "number" && !cs.nineSlice && !drawn.includes("fill")) drawn.push("fill");
        if ((cs.strokeWidth ?? 0) > 0 && typeof cs.stroke === "number" && !cs.nineSlice && !drawn.includes("stroke")) drawn.push("stroke");
        for (const next of child.children ?? []) if (!(next.key && measured.has(next.key))) paintOf(next);
      };
      for (const child of node.children ?? []) if (!(child.key && measured.has(child.key))) paintOf(child);
      const element = {
        present: true,
        x: node.rect.x,
        y: node.rect.y,
        w: node.rect.w,
        h: node.rect.h,
        drawn,
        fill: typeof style.fill === "number" && drawn.includes("fill") && node.type !== "text" ? rgba(style.fill) : (fromParts?.fill ?? "rgba(0, 0, 0, 0)"),
        gradient: null,
        stroke: (style.strokeWidth ?? 0) > 0 && typeof style.stroke === "number" ? { width: style.strokeWidth, color: rgba(style.stroke) } : (fromParts?.stroke ?? null),
        radius: style.radius ?? 0,
        shadow: style.shadow ? `${style.shadow.x ?? 0}px ${style.shadow.y ?? 0}px ${style.shadow.blur ?? 0}px 0px ${rgba(style.shadow.color ?? 0, style.shadow.alpha ?? 1)}` : "none",
        opacity: a,
        image: style.nineSlice ?? fromParts?.image ?? node.local?.texture ?? childImage ?? undefined,
        source: "game.ui",
      };
      if (node.type === "text" && node.content !== undefined) {
        // The ui door names a text style; the drawn object (renderer.sync.displayOf) holds its numbers. Its
        // face is an asset key: `build.fonts` of the spec names the face and weight behind each key.
        let drawnText;
        let shown;
        try {
          shown = game.renderer?.sync?.displayOf?.(game.ui?.find?.(ref.key ?? id));
          drawnText = [shown, ...(shown?.children ?? [])].find((part) => typeof part?.style?.fontSize === "number");
        } catch {
          /* the style alone */
        }
        if (drawnText) {
          const ts = drawnText.style;
          const face = input?.fonts?.[ts.fontFamily];
          const lines = Math.max(1, String(drawnText.text ?? node.content).split("\n").length);
          Object.assign(style, {
            fontFamily: face?.family ?? ts.fontFamily,
            fontWeight: face?.weight ?? ts.fontWeight,
            fontSize: ts.fontSize,
            // With no line height of its own the glyphs are the face's natural height, centred in the line
            // box the style sets: the box is the glyphs' height less twice their offset inside the element.
            lineHeight: ts.lineHeight > 0 ? ts.lineHeight : round((drawnText.height + (drawnText !== shown ? 2 * (drawnText.y ?? 0) : 0)) / lines),
            letterSpacing: ts.letterSpacing ?? 0,
            fill: typeof ts.fill === "number" ? ts.fill : style.fill,
          });
        }
        Object.assign(element, {
          text: String(node.content).replace(/\s+/g, " ").trim(),
          family: style.fontFamily ?? style.font,
          weight: String(style.fontWeight ?? style.weight ?? ""),
          size: style.fontSize ?? style.size,
          lineHeight: style.lineHeight,
          letterSpacing: style.letterSpacing ?? 0,
          color: rgba(style.fill ?? style.color),
          textStyle: node.textStyle,
        });
      }
      out[id] = element;
      shownAt.set(id, { rect: node.rect, node });
    }

    // Under a solid rectangle drawn above it, a measured element is not on screen (a sheet over the hud of one
    // screen, a full-screen window over the room). Inside one root, draw order is the tree's: children by zIndex,
    // then child order. Across roots only by the engine's `draw` number on every root node (E22, higher is on
    // top): the tree lists popups first, then screens bottom-first, which is not the draw order. Two roots with
    // the same number (a root laid out in another's slot) never cover each other. A world view is covered only by
    // a root whose `draw` is greater than the view's own (`game.locate` answers it): inside its own root a view
    // may be hosted under a ui element and draw above its fill. An engine without `draw` keeps the rule inside
    // one root and never covers a view. Never a picture or a nine-slice: a full-screen one is usually a
    // see-through overlay. Solid: a filled rectangle at full alpha, no blend, holding the whole box.
    const holds = (o, r) => o.x <= r.x + 0.5 && o.y <= r.y + 0.5 && o.x + o.w >= r.x + r.w - 0.5 && o.y + o.h >= r.y + r.h - 0.5;
    const solid = ({ node, alpha }) => {
      const s = node.style ?? {};
      if (!node.rect || alpha < 0.99 || s.blend || s.nineSlice || s.hollow) return false;
      return node.type === "box" && typeof s.fill === "number" && (s.shape ?? "rect") === "rect";
    };
    const entryOf = new Map();
    const roots = tree.type === "screen" ? (tree.children ?? []) : [tree];
    const ranked = roots.length > 0 && roots.every((root) => typeof root.draw === "number");
    const everyEntry = [];
    for (const root of roots) {
      const drawOrder = [];
      const draw = ranked ? root.draw : undefined;
      const flatten = (node, alpha) => {
        const entry = { node, alpha: alpha * (node.style?.alpha ?? 1), end: drawOrder.length, drawOrder, draw };
        drawOrder.push(entry);
        everyEntry.push(entry);
        entryOf.set(node, entry);
        const kids = (node.children ?? []).map((child, index) => [child, index]).sort((p, q) => (p[0].style?.zIndex ?? 0) - (q[0].style?.zIndex ?? 0) || p[1] - q[1]);
        for (const [child] of kids) flatten(child, entry.alpha);
        entry.end = drawOrder.length - 1;
      };
      flatten(root, 1);
    }
    const covers = (other, rect) => {
      if (!solid(other)) return false;
      const r = other.node.rect;
      const inset = 0.3 * Math.min(Number(other.node.style?.radius ?? 0), r.w / 2, r.h / 2);
      return holds({ x: r.x + inset, y: r.y + inset, w: r.w - 2 * inset, h: r.h - 2 * inset }, rect);
    };
    const above = (draw) => (ranked ? everyEntry.filter((other) => other.draw > draw) : []);
    for (const [id, { rect, node, draw }] of shownAt) {
      const entry = node ? entryOf.get(node) : undefined;
      if (node && !entry) continue;
      const later = entry ? [...entry.drawOrder.slice(entry.end + 1), ...above(entry.draw)] : above(draw);
      const cover = later.find((other) => covers(other, rect));
      if (cover) out[id] = { present: false, occludedBy: String(cover.node.key ?? cover.node.type) };
    }

    out["@page"] = { scrollW: document.scrollingElement?.scrollWidth ?? 0, innerW: innerWidth, clipped: [] };
    return out;
  }

  // 2. the research harness's stand-in door
  const layout = globalThis.__layout;
  if (layout && typeof layout === "object") {
    const ids = wanted ? Object.keys(wanted) : Object.keys(layout);
    for (const id of ids) {
      const g = layout[id];
      if (!g) {
        out[id] = { present: false };
        continue;
      }

      const gradient = /gradient/.test(String(g.bg ?? g.fill ?? "")) ? String(g.bg ?? g.fill) : g.gradient ?? null;
      const fill = gradient ? "rgba(0, 0, 0, 0)" : (g.fill ?? g.bg ?? "rgba(0, 0, 0, 0)");
      const drawn = Array.isArray(g.drawn) ? g.drawn : [gradient ? "gradient" : alphaOf(fill) > 0 ? "fill" : "", g.image ? "image" : "", (g.stroke?.width ?? 0) > 0 ? "stroke" : ""].filter(Boolean);
      const element = { present: true, x: g.x, y: g.y, w: g.w, h: g.h, drawn, fill, gradient, stroke: g.stroke ?? null, radius: Number(g.radius ?? 0), shadow: g.shadow ?? "none", opacity: g.opacity ?? 1, image: g.image, source: "__layout" };
      if (g.text !== undefined) {
        Object.assign(element, { text: String(g.text).replace(/\s+/g, " ").trim(), family: g.family, weight: String(g.weight), size: Number(g.size), lineHeight: g.lineHeight === undefined ? undefined : Number(g.lineHeight), letterSpacing: Number(g.letterSpacing ?? 0), color: g.color, fontLoaded: [...document.fonts].some((face) => face.family.replace(/["']/g, "") === g.family && face.status === "loaded") });
      }
      out[id] = element;
    }

    out["@page"] = { scrollW: document.scrollingElement?.scrollWidth ?? 0, innerW: innerWidth, clipped: [] };
    return out;
  }

  // 3. the DOM
  const nodes = wanted
    ? Object.entries(wanted).map(([id, def]) => [id, document.querySelector((def.selector ?? `[data-check="${CSS.escape(id)}"]`).replaceAll("{origin}", input?.origin ?? ""))])
    : [...document.querySelectorAll("[data-check]")].map((el) => [el.getAttribute("data-check"), el]);

  const effectiveOpacity = (el) => {
    let value = 1;
    for (let node = el; node && node.nodeType === 1; node = node.parentElement) value *= Number.parseFloat(getComputedStyle(node).opacity || "1");
    return round(value);
  };
  const ownText = (el) => [...el.childNodes].filter((node) => node.nodeType === 3).map((node) => node.textContent).join("").replace(/\s+/g, " ").trim();
  // `normal` is the face's own line height: measured on a hidden block with the same font, never guessed as 1.2 em
  const lineHeightOf = (cs) => {
    const value = css(cs.lineHeight);
    if (value !== undefined) return value;
    const probe = document.createElement("span");
    probe.textContent = "Hg";
    probe.style.cssText = `position:absolute;visibility:hidden;display:block;white-space:nowrap;left:-9999px;top:0;font-family:${cs.fontFamily};font-size:${cs.fontSize};font-weight:${cs.fontWeight};font-style:${cs.fontStyle};font-stretch:${cs.fontStretch};line-height:normal`;
    document.body.appendChild(probe);
    const height = probe.getBoundingClientRect().height;
    probe.remove();
    return round(height);
  };
  const strokeOf = (cs) => {
    const sides = ["Top", "Right", "Bottom", "Left"].map((side) => ({ width: css(cs[`border${side}Width`]) ?? 0, style: cs[`border${side}Style`], color: cs[`border${side}Color`] }));
    const drawnSides = sides.filter((side) => side.width > 0 && side.style !== "none" && side.style !== "hidden" && alphaOf(side.color) > 0);
    if (drawnSides.length === 0) {
      const outline = css(cs.outlineWidth) ?? 0;
      return outline > 0 && cs.outlineStyle !== "none" && alphaOf(cs.outlineColor) > 0 ? { width: outline, color: cs.outlineColor, style: `outline ${cs.outlineStyle}` } : null;
    }
    const widest = drawnSides.sort((p, q) => q.width - p.width)[0];
    return { width: widest.width, color: widest.color, style: drawnSides.length === 4 ? widest.style : `${widest.style} (${drawnSides.length} sides)` };
  };

  // Under an opaque element drawn above it, a node is not on screen (a full-screen sheet over the page). The
  // hit test at the node's centre and four points 2 px in from its corners, inside the viewport: at every
  // point the top element is not the node, inside it or holding it, and it or one of its ancestors that does
  // not hold the node paints an opaque fill over that point (a solid background colour at full opacity; never a
  // picture, which is usually a see-through overlay). A node the hit test cannot see (pointer-events: none)
  // is left present.
  const describe = (el) => `${String(el.tagName).toLowerCase()}${el.id ? `#${el.id}` : ""}${[...(el.classList ?? [])].map((name) => `.${name}`).join("")}`;
  const opaqueAt = (el, x, y) => {
    const r = el.getBoundingClientRect();
    if (x < r.x || x > r.x + r.width || y < r.y || y > r.y + r.height) return false;
    const cs = getComputedStyle(el);
    if (cs.visibility === "hidden" || effectiveOpacity(el) < 0.99) return false;
    return alphaOf(cs.backgroundColor) >= 0.99;
  };
  const coverOf = (el, rect) => {
    if (typeof document.elementFromPoint !== "function" || getComputedStyle(el).pointerEvents === "none") return undefined;
    const left = Math.max(rect.x, 0);
    const top = Math.max(rect.y, 0);
    const right = Math.min(rect.x + rect.width, innerWidth);
    const bottom = Math.min(rect.y + rect.height, innerHeight);
    if (right - left < 1 || bottom - top < 1) return undefined;
    const ix = Math.min(2, (right - left) / 4);
    const iy = Math.min(2, (bottom - top) / 4);
    const points = [[(left + right) / 2, (top + bottom) / 2], [left + ix, top + iy], [right - ix, top + iy], [left + ix, bottom - iy], [right - ix, bottom - iy]];
    let cover;
    for (const [x, y] of points) {
      const hit = document.elementFromPoint(x, y);
      if (!hit || el.contains(hit) || hit.contains(el)) return undefined;
      let found;
      for (let at = hit; at && at.nodeType === 1 && !at.contains(el); at = at.parentElement) {
        if (opaqueAt(at, x, y)) {
          found = at;
          break;
        }
      }
      if (!found) return undefined;
      cover ??= found;
    }
    return cover;
  };

  for (const [id, el] of nodes) {
    if (!id) continue;
    if (!el) {
      out[id] = { present: false };
      continue;
    }

    const rect = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    const visible = rect.width > 0 && rect.height > 0 && cs.visibility !== "hidden" && cs.display !== "none" && effectiveOpacity(el) > 0;
    if (!visible) {
      out[id] = { present: false };
      continue;
    }
    const cover = coverOf(el, rect);
    if (cover) {
      out[id] = { present: false, occludedBy: describe(cover) };
      continue;
    }

    const bgImage = cs.backgroundImage && cs.backgroundImage !== "none" ? cs.backgroundImage : "";
    const urlImage = /url\(/.test(bgImage);
    const gradient = /gradient\(/.test(bgImage) ? bgImage.replace(/url\([^)]*\),?\s*/g, "").trim() || null : null;
    const replaced = /^(IMG|SVG|CANVAS|VIDEO|PICTURE)$/i.test(el.tagName);
    const stroke = strokeOf(cs);
    const drawn = [];
    if (replaced || urlImage || (cs.maskImage && cs.maskImage !== "none")) drawn.push("image");
    if (alphaOf(cs.backgroundColor) > 0) drawn.push("fill");
    if (gradient) drawn.push("gradient");
    if (stroke) drawn.push("stroke");

    const imageSrc = el.currentSrc || el.getAttribute?.("src") || (/url\(["']?([^"')]+)/.exec(bgImage)?.[1] ?? "");
    const element = {
      present: true,
      x: round(rect.x - ox),
      y: round(rect.y - oy),
      w: round(rect.width),
      h: round(rect.height),
      drawn,
      fill: cs.backgroundColor,
      gradient,
      stroke,
      radius: css(cs.borderTopLeftRadius.endsWith("%") ? `${(Number.parseFloat(cs.borderTopLeftRadius) / 100) * Math.min(rect.width, rect.height)}` : cs.borderTopLeftRadius) ?? 0,
      shadow: cs.boxShadow,
      opacity: effectiveOpacity(el),
      image: imageSrc ? imageSrc.split("/").pop() : undefined,
    };

    const text = ownText(el);
    if (text) {
      const family = firstFamily(cs.fontFamily);
      Object.assign(element, {
        text,
        family,
        weight: cs.fontWeight,
        size: css(cs.fontSize),
        lineHeight: lineHeightOf(cs),
        letterSpacing: css(cs.letterSpacing) ?? 0,
        color: cs.color,
        textShadow: cs.textShadow,
        fontLoaded: document.fonts.check(`${cs.fontWeight} ${cs.fontSize} "${family}"`) && [...document.fonts].some((face) => face.family.replace(/["']/g, "") === family && face.status === "loaded"),
      });
      if (!element.fontLoaded && ![...document.fonts].some((face) => face.family.replace(/["']/g, "") === family)) element.fontLoaded = undefined;
    }
    out[id] = element;
  }

  const clipped = nodes.filter(([, el]) => el && ownText(el) && el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflowX !== "visible").map(([id]) => id);
  out["@page"] = { scrollW: document.scrollingElement?.scrollWidth ?? 0, innerW: innerWidth, clipped };
  return out;
}

/**
 * Runs in the page before the probe: waits until every picture the page shows has arrived, so an element a
 * state has just given a picture is not read absent. `<img>` elements with a source that are not complete
 * (a lazy one outside the viewport is not waited for) and the `url()` background images of every element
 * (loaded once more through `Image`, which the cache answers). Quiet means two looks 100 ms apart with
 * nothing loading, so a picture set right after the first look is caught. Never longer than `timeoutMs`.
 *
 * @param {number} [timeoutMs]
 * @returns {Promise<{ pending: number }>} how many pictures were still loading when it returned
 */
export async function waitForImages(timeoutMs = 5000) {
  const deadline = Date.now() + timeoutMs;
  const sleep = (ms) => new Promise((ok) => setTimeout(ok, Math.max(0, ms)));
  const backgrounds = new Map(); // url → { done, promise }
  const offscreen = (img) => {
    const r = img.getBoundingClientRect?.();
    return Boolean(r) && (r.bottom < 0 || r.right < 0 || r.top > innerHeight || r.left > innerWidth);
  };
  // No layout box (display: none on it or an ancestor): nothing shows it, so nothing waits for it
  const rendered = (img) => typeof img.getClientRects !== "function" || img.getClientRects().length > 0;
  const arrived = (img) => (typeof img.decode === "function" ? img.decode().catch(() => {}) : new Promise((ok) => {
    img.addEventListener?.("load", ok, { once: true });
    img.addEventListener?.("error", ok, { once: true });
  }));
  const loading = () => {
    const waits = [...(document.images ?? [])].filter((img) => (img.currentSrc || img.src) && !img.complete && rendered(img) && !(img.loading === "lazy" && offscreen(img))).map(arrived);
    if (typeof Image === "function") {
      for (const el of document.querySelectorAll?.("*") ?? []) {
        for (const match of String(getComputedStyle(el).backgroundImage ?? "").matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/g)) {
          if (backgrounds.has(match[1])) continue;
          const picture = new Image();
          const entry = { done: false };
          entry.promise = new Promise((ok) => {
            picture.onload = picture.onerror = () => ok((entry.done = true));
          });
          picture.src = match[1];
          backgrounds.set(match[1], entry);
        }
      }
    }
    for (const entry of backgrounds.values()) if (!entry.done) waits.push(entry.promise);
    return waits;
  };

  let quiet = 0;
  for (;;) {
    const waits = loading();
    const left = deadline - Date.now();
    if (waits.length > 0 && left <= 0) return { pending: waits.length };
    if (waits.length > 0) {
      quiet = 0;
      await Promise.race([Promise.all(waits), sleep(left)]);
      continue;
    }
    if (++quiet >= 2 || left <= 0) return { pending: 0 };
    await sleep(Math.min(100, left));
  }
}

/**
 * Runs in a moku game page: waits until the scene's textures are on the GPU, so a view whose picture has not
 * arrived yet is not read absent (R3b). The engine's `game.warming` door says what a warm still owes: bundles
 * `loading` (fetch and decode, real time), bundles `uploading` and a `posting` wait (both done on drawn frames).
 * A fetch is waited for. A running game draws its own frames, so they are waited for. A paused game draws none:
 * with `step` (before a state's `step` command) it is given one frame at a time, each followed by one browser
 * frame so the upload it started can finish, as the engine's own visual runner does (F248), and the state's own
 * frames then count from a scene that exists; without `step` (before the probe, where a frame more would move
 * the game past the state) it returns at once, the upload named. Never longer than `timeoutMs`, and never more
 * than `maxFrames` stepped frames: a warm that never ends (a preload of another scene, a stuck upload) must not
 * move a paused game seconds past the state it was paused for. A page with no warming door (an older engine, a
 * release build that answers nothing waits) returns at once.
 *
 * @param {{ timeoutMs?: number, deltaMs?: number, step?: boolean, maxFrames?: number }} [options]
 * @returns {Promise<{ owed: string[], paused: boolean, frames: number }>} what was still owed when it returned,
 *   whether the game was paused, and how many frames were stepped
 */
export async function waitForTextures({ timeoutMs = 5000, deltaMs = 16, step = false, maxFrames = 30 } = {}) {
  const doors = globalThis.doors;
  const game = globalThis.game;
  if (!doors?.sources?.warming || !game) return { owed: [], paused: false, frames: 0 };

  const deadline = Date.now() + timeoutMs;
  const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
  const paused = () => Boolean(game.time?.isPaused?.());
  const nextFrame = () => (typeof requestAnimationFrame === "function" ? new Promise((ok) => requestAnimationFrame(() => ok())) : sleep(16));
  const canStep = step && Boolean(doors.commands?.step);
  const owedNow = () => {
    let warming;
    try {
      warming = doors.read(game, doors.sources.warming);
    } catch {
      return { owed: [], loading: false };
    }
    const loading = warming?.loading ?? [];
    const owed = [...loading, ...(warming?.uploading ?? []), ...(warming?.posting ? ["the warm view"] : [])];
    return { owed, loading: loading.length > 0 };
  };

  let frames = 0;
  for (;;) {
    const { owed, loading } = owedNow();
    if (owed.length === 0 || Date.now() >= deadline) return { owed, paused: paused(), frames };
    if (loading) await sleep(50);
    else if (!paused()) await nextFrame();
    else if (!canStep || frames >= maxFrames) return { owed, paused: true, frames };
    else {
      await doors.run(game, doors.commands.step, { frames: 1, deltaMs });
      frames += 1;
      await nextFrame();
    }
  }
}

/**
 * The probe as one expression to paste into the browser pane's `javascript_tool`; it evaluates to the JSON text.
 *
 * @param {Record<string, any> | null} elements
 * @param {number} [reference]
 * @param {string} [origin]
 * @returns {string}
 */
export function probeExpression(elements, reference = 1080, origin = undefined, fonts = undefined) {
  return `JSON.stringify((${pageProbe.toString()})(${JSON.stringify({ elements, reference, origin, fonts })}))`;
}
