import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { decodePng } from "../src/png.js";
import { extractMxfile } from "../src/extract.js";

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

const testDir = dirname(fileURLToPath(import.meta.url));
const cli = join(dirname(testDir), "src", "cli.js");

// The corner, and a pixel inside the export border's margin, which no cell of the fixture reaches.
const PROBES = [[0, 0], [10, 10]];

// A copy of the fixture in smoke.mjs, kept until a shared test fixture module exists to import it from.
const HELLO_DRAWIO = `<mxfile>
  <diagram name="Page-1" id="smoke-test">
    <mxGraphModel dx="800" dy="600" grid="0" page="1" pageWidth="850" pageHeight="1100">
      <root>
        <mxCell id="0" />
        <mxCell id="1" parent="0" />
        <mxCell id="2" value="Hello" style="rounded=0;whiteSpace=wrap;html=1;" vertex="1" parent="1">
          <mxGeometry x="40" y="40" width="120" height="60" as="geometry" />
        </mxCell>
        <mxCell id="3" value="World" style="rounded=1;whiteSpace=wrap;html=1;" vertex="1" parent="1">
          <mxGeometry x="240" y="40" width="120" height="60" as="geometry" />
        </mxCell>
        <mxCell id="4" style="edgeStyle=orthogonalEdgeStyle;html=1;exitX=1;exitY=0.5;entryX=0;entryY=0.5;" edge="1" parent="1" source="2" target="3">
          <mxGeometry relative="1" as="geometry" />
        </mxCell>
        <mxCell id="4l" value="hop label" style="edgeLabel;html=1;align=center;verticalAlign=middle;labelBackgroundColor=none;fontSize=12;fontColor=#333333;spacing=2;" vertex="1" connectable="0" parent="4">
          <mxGeometry x="0" relative="1" as="geometry">
            <mxPoint x="12" y="-8" as="offset" />
          </mxGeometry>
        </mxCell>
      </root>
    </mxGraphModel>
  </diagram>
</mxfile>
`;

/** Renders `xml` as `name` in a fresh folder holding `siblings`, and returns the PNG's bytes. */
function renderRaw(name, xml, args, siblings = {}) {
  const dir = mkdtempSync(join(tmpdir(), "drawio-cli-background-"));
  try {
    const source = join(dir, name);
    writeFileSync(source, xml);
    for (const [file, content] of Object.entries(siblings)) writeFileSync(join(dir, file), content);
    const all = ["render", source, "--png", ...args];
    const result = spawnSync(process.execPath, [cli, ...all], { encoding: "utf8" });
    assert.equal(result.status, 0, `drawio-cli ${all.join(" ")} exited ${result.status}\n${result.stderr}`);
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
