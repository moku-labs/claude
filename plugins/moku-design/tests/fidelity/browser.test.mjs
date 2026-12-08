/**
 * The headless measurement in a real Chromium. Runs only where playwright is found (`MOKU_PLAYWRIGHT`, a path
 * to playwright-core's index.js, or the repo's node_modules); skipped otherwise, so CI without a browser
 * stays green.
 */

import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { crc32, deflateSync } from "node:zlib";

import { loadChromium, measureAll } from "../../lib/fidelity/browser.mjs";
import { normalizeSpec } from "../../lib/fidelity/inventory.mjs";
import { pageProbe } from "../../lib/fidelity/probe.mjs";

const chromium = await loadChromium(process.cwd());

/** A 40×40 opaque PNG a browser decodes (real CRCs). */
function png() {
  const size = 40;
  const raw = [];
  for (let y = 0; y < size; y++) {
    raw.push(0);
    for (let x = 0; x < size; x++) raw.push(200, 60, 60);
  }
  const chunk = (type, body) => {
    const head = Buffer.alloc(8);
    head.writeUInt32BE(body.length, 0);
    head.write(type, 4, "ascii");
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(Buffer.concat([Buffer.from(type, "ascii"), body])), 0);
    return Buffer.concat([head, body, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(Buffer.from(raw))), chunk("IEND", Buffer.alloc(0))]);
}

// A state script sets Anna's picture on load; the picture takes 900 ms to arrive (a large art file)
const STORY = `<!doctype html><html><body style="margin:0">
<img id="anna" alt="">
<div id="bg" style="width:40px;height:40px"></div>
<script>addEventListener("load", () => { document.getElementById("anna").src = "/anna.png"; document.getElementById("bg").style.backgroundImage = "url(/bg.png)"; });</script>
</body></html>`;

// The room's point under a full-screen book window; the window's own title inside it
const BOOK = `<!doctype html><html><body style="margin:0">
<div id="room" style="position:absolute;inset:0;background:#c8b496"><div id="point" style="position:absolute;left:100px;top:400px;width:50px;height:50px;background:red"></div></div>
<div id="book" style="position:absolute;inset:0;background:#faf0dc"><h2 id="title" style="margin:0;position:absolute;left:40px;top:100px;width:300px;height:40px">Book</h2></div>
<div id="dim" style="position:absolute;left:0;top:600px;width:390px;height:244px;background:rgba(0,0,0,.4)"><div id="tip" style="position:absolute;left:10px;top:10px;width:60px;height:30px;background:#fff;pointer-events:none"></div></div>
</body></html>`;

describe("the headless measurement in Chromium", { skip: chromium ? false : "no playwright here (set MOKU_PLAYWRIGHT)" }, () => {
  let server;
  let url;
  before(async () => {
    server = createServer((req, res) => {
      if (req.url === "/anna.png" || req.url === "/bg.png") {
        setTimeout(() => {
          res.writeHead(200, { "content-type": "image/png", "cache-control": "no-store" });
          res.end(png());
        }, 900);
        return;
      }
      res.writeHead(200, { "content-type": "text/html" });
      res.end(req.url?.startsWith("/book") ? BOOK : STORY);
    });
    await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
    url = `http://127.0.0.1:${server.address().port}`;
  });
  after(() => server?.close());

  it("measures a picture a state sets on load once it has arrived (N3b)", async () => {
    const spec = normalizeSpec({ sizes: [{ w: 390, h: 844 }] });
    const values = await measureAll(chromium, { url: `${url}/story`, spec, elements: { anna: { selector: "#anna" }, bg: { selector: "#bg" } }, shots: mkdtempSync(join(tmpdir(), "moku-fid-shots-")), side: "expected" });
    const anna = values["390x844"].default.anna;
    assert.equal(anna.present, true, JSON.stringify(anna));
    assert.equal(anna.w, 40);
  });

  it("reads a node under an opaque full-screen window absent and the window's own nodes present (N3c)", async () => {
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
      await page.goto(`${url}/book`);
      const out = await page.evaluate(pageProbe, { elements: { point: { selector: "#point" }, title: { selector: "#title" }, tip: { selector: "#tip" }, book: { selector: "#book" } } });
      assert.equal(out.point.present, false);
      assert.match(out.point.occludedBy, /#book/);
      assert.equal(out.title.present, true);
      assert.equal(out.book.present, true);
      assert.equal(out.tip.present, true, "under a see-through dim, and invisible to the hit test");
    } finally {
      await browser.close();
    }
  });
});
