import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { decodePng } from "../src/png.js";
import { extractMxfile } from "../src/extract.js";
import { HELLO_DRAWIO, runCli } from "./cli-fixture.mjs";

// Runs every case, or the one case named as the first argument.
const cases = {
  "default": () => {
    const png = render("hello.drawio", HELLO_DRAWIO, []);
    for (const [x, y] of PROBES) {
      assert.deepEqual(
        png.at(x, y),
        [255, 255, 255, 255],
        `a plain render must be opaque white at (${x}, ${y}), got ${png.at(x, y).join(",")}`,
      );
    }
  },

  "transparent": () => {
    const opaque = render("hello.drawio", HELLO_DRAWIO, []);
    const clear = render("hello.drawio", HELLO_DRAWIO, ["--transparent"]);
    assertClear(clear, "render --transparent");
    assert.equal(
      `${clear.width}x${clear.height}`,
      `${opaque.width}x${opaque.height}`,
      "--transparent must not change the pixel size of the render",
    );
  },

  "config": () => {
    // Without the opaque control, a render that ignored the key would pass on a transparent default.
    assert.deepEqual(render("hello.drawio", HELLO_DRAWIO, []).at(0, 0), [255, 255, 255, 255], "the control render without the config must be opaque white");
    const png = render("hello.drawio", HELLO_DRAWIO, [], {
      "drawio.config.json": JSON.stringify({ render: { transparent: true } }),
    });
    assertClear(png, "render under render.transparent=true");
  },

  "own-background": () => {
    const yellow = HELLO_DRAWIO.replace("<mxGraphModel ", '<mxGraphModel background="#ffcc00" ');
    const opaque = render("yellow.drawio", yellow, []);
    assert.deepEqual(
      opaque.at(0, 0),
      [255, 204, 0, 255],
      `a diagram's own background must survive a plain render, got ${opaque.at(0, 0).join(",")}`,
    );
    assertClear(render("yellow.drawio", yellow, ["--transparent"]), "render --transparent of a diagram with its own background");
  },

  "embedded-model": () => {
    const opaque = extractMxfile(renderRaw("hello.drawio", HELLO_DRAWIO, []));
    const clear = extractMxfile(renderRaw("hello.drawio", HELLO_DRAWIO, ["--transparent"]));
    assert.equal(clear, opaque, "--transparent must not change the model embedded in the PNG");
  },
};

// The corner, and a pixel inside the export border's margin, which no cell of the fixture reaches.
const PROBES = [[0, 0], [10, 10]];

/** Renders `xml` as `name` in a fresh folder holding `siblings`, and returns the PNG's bytes. */
function renderRaw(name, xml, args, siblings = {}) {
  const dir = mkdtempSync(join(tmpdir(), "drawio-cli-background-"));
  try {
    const source = join(dir, name);
    writeFileSync(source, xml);
    for (const [file, content] of Object.entries(siblings)) writeFileSync(join(dir, file), content);
    runCli(["render", source, "--png", ...args]);
    return readFileSync(`${source}.png`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function render(name, xml, args, siblings) {
  return decodePng(renderRaw(name, xml, args, siblings));
}

function assertClear(png, what) {
  for (const [x, y] of PROBES) {
    assert.equal(png.at(x, y)[3], 0, `${what} must leave (${x}, ${y}) transparent, got ${png.at(x, y).join(",")}`);
  }
}

const wanted = process.argv.slice(2);
for (const name of wanted) {
  if (!Object.hasOwn(cases, name)) {
    throw new Error(`unknown case "${name}": the cases are ${Object.keys(cases).join(", ")}`);
  }
}
for (const name of wanted.length > 0 ? wanted : Object.keys(cases)) {
  cases[name]();
  console.log(`render-background: ${name} ok`);
}
