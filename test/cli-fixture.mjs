import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

/** A two-box diagram with an edge and an edge label, rendered by the browser tests. */
export const HELLO_DRAWIO = `<mxfile>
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

/** This checkout's CLI entry point, run with the current node. */
export const cli = join(dirname(dirname(fileURLToPath(import.meta.url))), "src", "cli.js");

/** Runs the CLI, asserts it exits 0, and hands back its streams. */
export function runCli(args) {
  const result = spawnSync(process.execPath, [cli, ...args], { encoding: "utf8" });
  assert.equal(
    result.status,
    0,
    `drawio-cli ${args.join(" ")} exited ${result.status}\n${result.stderr}`,
  );
  return result;
}
