# draw-io-cli

Extract, edit and render draw.io diagrams from the command line, with Claude Code
and Codex integration. Rendering runs local draw.io webapp assets in headless
Chromium. Assets can come from a standalone installation or an installed
[hediet.vscode-drawio](https://marketplace.visualstudio.com/items?itemName=hediet.vscode-drawio)
extension for VS Code or Cursor. After installation, rendering works offline.

![CLI, standalone and editor asset routes, browser and editable outputs](docs/architecture.drawio.png)

[Editable architecture source](docs/architecture.drawio) · [SVG export](docs/architecture.drawio.svg)

The decisions behind the tool's behaviour, each with its reason, are in
[DECISIONS.md](DECISIONS.md).

## Install

Run these commands from the checkout root. Node >= 20, a Playwright-compatible
Chromium executable and its OS libraries are prerequisites. On a managed Linux
server, the administrator supplies the runtime and browser, including
`PLAYWRIGHT_BROWSERS_PATH` when the browser is in a managed location. The standalone
asset installer also requires `unzip`. It does not install browsers or OS packages.

```
npm ci --ignore-scripts --cache .task-evidence/npm-cache
node src/cli.js install-assets
node src/cli.js doctor
node src/cli.js render docs/architecture.drawio --png --svg
```

The CLI dependencies, npm cache and webapp assets remain in this checkout.
`doctor` checks assets, the Playwright package and the browser executable's
presence. The render command actually launches the browser and exports a diagram.
Report missing managed prerequisites to the administrator with the failing output.

For a laptop with the editor extension already installed, omit `install-assets`
to use extension discovery. The editor remains separate from the headless CLI.
The Linux extension-asset route is tested, but an interactive laptop/editor
session has not been validated.

For an optional project-local command link, run once from the checkout root:

```
mkdir -p .task-evidence/cli-prefix/bin
ln -s ../../../src/cli.js .task-evidence/cli-prefix/bin/drawio-cli
.task-evidence/cli-prefix/bin/drawio-cli doctor
```

The link points at this checkout, so the CLI finds its own dependencies and assets.
Add that `bin` directory to your shell's PATH if you want to invoke `drawio-cli`
without the relative prefix. No system-wide or user-level installation is needed.

### Asset selection and recovery

Both `render` and `doctor` select assets in this order:

1. The explicit `--webapp` directory.
2. The `DRAWIO_WEBAPP` environment variable.
3. This checkout's `.drawio-assets/extension/drawio/src/main/webapp` directory.
4. Installed VS Code/Cursor extensions, comparing their version suffixes numerically.
   Equal versions use the full path as a deterministic tie-breaker.

Explicit paths must name the webapp directory, not the archive or extension root.
An empty or invalid explicit selection fails without fallback. A selected payload
with missing scripts or an incompatible bootstrap API also fails. To select an
editor webapp when standalone assets are present, supply its webapp directory
explicitly. Rendering and diagnostics use the same resolver.

`install-assets` pins extension 1.9.0 and draw.io 26.0.2, verifies SHA-256 before
extraction and retains upstream licences. Repeating installation replaces a
recognised installation through a staging directory. Failed downloads, integrity
checks, missing prerequisites and extraction failures preserve the preceding
installation. An unrecognised destination is refused. See
[asset provenance and recovery](docs/assets-provenance.md) for the digest,
verification method, licence inventory and interrupted-installation handling.

For offline installation, save the pinned, HTTP-decoded VSIX at
`.task-evidence/drawio-decoded.vsix`, then run:

```
node src/cli.js install-assets --archive .task-evidence/drawio-decoded.vsix --directory .task-evidence/assets
```

This custom destination requires explicit selection of its
`extension/drawio/src/main/webapp` subdirectory through `--webapp` or `DRAWIO_WEBAPP`.

## Commands

### extract

Pulls the embedded draw.io model out of a `.drawio.png` (PNG `tEXt` chunk) or
`.drawio.svg` (root `content` attribute) and writes it as fully uncompressed `.drawio` XML.

```
node src/cli.js extract diagram.drawio.png
```

Writes `diagram.drawio` next to the input, refusing when that file already exists:
extracted XML is the webapp's re-serialisation of the model, not the original bytes,
so landing it on a pair's source is destructive. Use `-o <path>` to choose the
output, or `--force` to overwrite deliberately.

### render

Renders a `.drawio` file (or a `.drawio.png`/`.drawio.svg`, extracted first) to
`--png` (a PNG with the model embedded, reopenable by the extension) and/or `--svg`
(self-contained, model embedded, images inlined). With neither flag `--png` is assumed.

```
node src/cli.js render diagram.drawio --svg
```

Each flag takes an optional output path. Further options: `--page <name|index>` selects
one page of a multi-page file, `--scale <n>` and `--border <n>` shape the export.
Render outputs are derived artifacts, so existing outputs are overwritten.

Scale and border resolve in precedence order: the explicit flag, then the nearest
`drawio.config.json` searched upward from the input file, then the built-in defaults
(scale 3, border 10). A repository commits render settings once as, for example:

```json
{ "render": { "scale": 3, "border": 10 } }
```

Scale is the resolution lever: pixel dimensions grow linearly with it and file size
roughly with its square. Raise it when a diagram looks soft, lower it when files
get heavy.

The PNG's background is opaque white by default, border padding included, at the pixel
size a transparent export of the same model has. A diagram that carries its own
`background` colour on its model keeps that colour, and `background="none"` reads as no
background and gets white. `--transparent` writes a transparent PNG, and so does
`render.transparent`, a boolean that is false when absent:

```json
{ "render": { "transparent": true } }
```

It resolves like scale and border: the flag, then the nearest `drawio.config.json`, then
false. Either one empties the background of every diagram, a diagram's own colour
included. The setting is the PNG's: the SVG is transparent unless the diagram carries its
own background, whatever the setting says, and `render --svg --transparent` with no PNG
output is refused. The model embedded in the PNG is the same under either setting, and
`check-pair` reads no background, so a white PNG and a transparent one of the same model
are both fresh.

The exporter clamps the long side of a PNG to its 16384 pixel canvas limit and says
nothing, so `render` predicts the export's size from the model bounds first and refuses
a model that would be clamped, naming the predicted size and the largest `render.scale`
that fits. A PNG that comes back sitting on the limit is refused the same way, and
`check-pair` reads such a sibling as clamped rather than fresh.

Rendering opens the diagram's markup in a headless browser, so every request the page
makes is intercepted and aborted unless it addresses the render's own localhost server.
A diagram that reaches for a remote resource (an `html=1` label embedding a remote image,
for example) renders without it, and each blocked URL is named on stderr. Embedded
`data:` URI images are not requests, so they still render.

### lint

Statically verifies a diagram's routing from the XML alone: every edge attached, no
diagonal segments, no near-straight stutters, no segment cutting through a shape, nearby
parallel runs exactly aligned, edge `strokeWidth` at least 2, no webapp-poisonous cell ids.
Two elements sharing one cell id is an error naming that id: duplicate ids break the
webapp's model, and only the last holder of the id reaches the checks above.
Verification requires edges to pin their connection points (`exitX`/`exitY`/`entryX`/`entryY`)
and declare jogs as explicit waypoints: edges with floating connections are reported as
warnings, since their rendered route is the router's guess. Errors exit 1, `--strict`
makes warnings fail too.

A cell value carrying editor-injected inline CSS is a warning: the webapp writes
`scrollbar-color`, `light-dark(...)` and stray `color:` / `background-color:` declarations
into a value the moment it is edited in place, and they survive into the committed file as
styling nobody chose. The one sanctioned inline CSS is a code cell's Menlo `font-family`
scaffold together with the plain single-colour spans nested inside it, which is how a
contract-member row carries its keyword colour.

Advisory `note:` lines never fail a run: estimated label boxes crossed by another edge's
run, overlapping label boxes, stacked runs out of column, code boxes not hugging their
text, and the three edge-label golden rules. A riding label must straddle its own edge's
nearest run through its centre band, or sit clear alongside with the run on its LEFT (a
vertical run) or its top or bottom (a horizontal one): a vertical run on the label's right
is always a strike. Its `align` token must be `left` when the run crosses it horizontally
and `center` when the run is vertical or the label sits alongside (a missing token counts
as the webapp default, `center`). Its first rendered line must be bold and
colon-terminated over a capitalised body, unless the whole text is a call expression (an
identifier immediately followed by parentheses), which is a code label and exempt.

An edge whose two endpoints are both degenerate specimen points (each 4 units or smaller)
demonstrates a style rather than connecting two shapes, so its label is a legend caption
naming the swatch: it has no acting party and no reading axis, and the alignment and
format rules skip it. Seating still holds, since a caption riding its swatch crookedly is
a defect on a copy-source card.

A check whose input set is empty says so rather than pass quietly: a diagram with no edge
labels reports the label checks as vacuous, not green, and so does one whose labels are
all legend captions, with the exempted count named.

```
node src/cli.js lint diagram.drawio
```

A `.drawio` saved by the desktop app stores each page deflated rather than as XML, and
`lint` expands such a page before checking it, so a compressed file is linted on its real
model instead of passing green with nothing inspected. The same holds for the `cells`
table and `styles`.

A `.drawio` whose bytes are an SVG or PNG export (a render saved under the source's
name) is refused by `lint`, `cells`, `styles` and the editing verbs, naming the real
format and the fix: such a file holds no stored XML, and a reader that inspected it as
source would find zero cells and pass. `extract` still recovers its embedded model.

`lint` takes several inputs, printing a `== <file>` header and a summary per file and
aggregating the exit code, so one invocation gates a whole repository.

The nearest `drawio.config.json` above each input supplies the repository's vocabulary
through its `lint` section, announced on stderr as `config: <path>` when found:

```json
{
  "lint": {
    "labelFormat": "strict",
    "verbs": ["Reads", "Posts"],
    "subjects": ["MPC", "dApp/relayer"],
    "palette": "docs/diagram-palette.drawio"
  }
}
```

`labelFormat` is `strict` (the default) or `off`, which skips the format check and
says so in a note. `verbs` and `subjects` are lists a well-formed label's body verb
and first line must come from (error tier). `codeLabels` is `call` (the default: a
whole-text call expression is exempt from the format check) or `identifier` (a bare
identifier or type name is exempt too). `palette` names the copy-source card,
relative to the config file: every styled cell's style family (its style with
placement and routing tokens stripped, image payloads elided, tokens sorted) must
appear on the card, or the cell warns as hand-styled. A list that is absent is not
checked, and a configured check that reaches no cell says so as vacuous.

One repository often holds diagrams of different kinds, so `lint.files` carries
per-file vocabulary: a list of entries whose `match` is a glob relative to the config
file (`*` one segment, `**` any depth), each able to set `labelFormat`, `verbs`,
`subjects` and `codeLabels`. The first matching entry overrides the top-level values
for that diagram, and lint announces which entry applied:

```json
{
  "lint": {
    "verbs": ["Stores", "Records"],
    "files": [
      { "match": "docs/*-state-machine.drawio", "subjects": ["recordProof", "expireTransaction"] },
      { "match": "docs/*-flow.drawio", "codeLabels": "identifier", "labelFormat": "off" }
    ]
  }
}
```

`--config <path>` applies one file in place of the upward search, `--no-config` runs
the universal checks alone, and `--palette <path>` checks style families against
that file for one run (the config's `palette` path resolves against the config file,
so a trial copy elsewhere needs this to be checked against itself). The rules
themselves are the [style guide](docs/style-guide.md).

Three more checks guard geometry the webapp never recomputes. A `stackLayout`
container whose rows are not contiguous from its `startSize`, or whose height is not
its last row's bottom plus `marginBottom`, warns naming the row (warning tier). A
crossing of two different-colour edges where neither carries `jumpStyle` warns, since
the crossing reads as a junction, and the hop renders on whichever of the two edges
the file declares later. And three advisory notes: a line estimated wider than its
box when the box has no room for another line (a wrapped last line hides under
`overflow=hidden`), a coloured edge carrying no label, and content past the
1300 by 800 unit working-size budget.

### cells

Prints the diagram as a readable table: one line per cell with kind, absolute geometry,
label and style summary, and for edges the endpoints, pinned anchors and waypoints. An
edge label's line (`ELBL`) shows its owning edge, relative position and offset point
instead of a meaningless absolute origin. Embedded images are elided to their byte size.
The fast way to read a diagram without scripting XML dumps. `--full` prints untruncated
style strings (image payloads stay elided), so exact styles never need a raw XML grep.

```
node src/cli.js cells diagram.drawio --full
```

`--xml <id>` switches to a different report: the exact source bytes of one cell's element,
`<mxCell ...>` through its close with its child `<mxGeometry>`/`<Array>` included, sliced out
of the file with nothing re-serialised. That is the form to copy from when patching a diagram
by string surgery. The cells table and `extract` both print the webapp's spelling of the model,
whose attribute order and `/>` spacing differ from the file's, so a substring lifted from them
matches nothing. An id carried by an `<object>`/`<UserObject>` wrapper slices the wrapper whole.
An id nothing carries fails, and so does an id two elements carry, which is never resolved by
printing the first one silently. `--elide-images` replaces an embedded image payload with the
same size marker `extract --elide-images` writes: the one deliberate departure from verbatim,
and what keeps a cell carrying a 32KB base64 style readable.

```
node src/cli.js cells diagram.drawio --xml some-node --elide-images
```

A compressed page holds no source bytes to slice, so `--xml` refuses a file the desktop
app saved deflated and names `extract` as the way forward: extract it to uncompressed XML
first, then slice that file. The cells table itself reads a compressed page fine.

### measure

Measures cells of a rendered `.drawio.png` against its embedded model: pixel ink extents
and per-side padding in model units, calibrated from the model bounds plus the render
config (the report opens with the calibration residual as its error bar, and a large
residual names its suspects: estimated edge-label boxes hanging past the model bounds,
or failing that the cells that set each bound). A container or group cell reports each
vertex child too, so box-hug questions are answerable directly. An edge label resolves
its anchor from the parent edge's pinned polyline and measures ink inside its estimated
box: the box is a character-count estimate, and the ink includes anything else inside it,
the edge's own stroke included, which is exactly what makes a line touching its label
visible in numbers.

```
node src/cli.js measure diagram.drawio.png --cell some-node --cell some-edge-label
```

`--fit <id>` measures that cell and adds the box its measured text ink implies under the
uniform padding rule (8 units left and right, 6 top and bottom), plus the delta against the
box the cell declares. Sizing a box after a text change is then one measurement instead of a
render, measure and adjust loop. A fit id is measured whether or not `--cell` also names it,
and an edge label, which declares no box of its own, says there is nothing to fit.

`--affine` prints the mapping from model units to PNG pixels that this same calibration
implies, per axis and in both directions. It stands on its own: with no cell named it
prints the mapping and measures nothing. `crop` applies the mapping for you.

### crop

Crops a region of a rendered PNG given in model units, mapped to pixels through the same
calibration `measure` uses, and writes the crop beside the input (or at `-o`). The one
refusal is a calibration residual larger than the region itself, which could put the crop
off its target entirely. A smaller residual is named on stderr as the crop's error bar.

```
node src/cli.js crop diagram.drawio.png --region 40,1200,196,284
```

### fit-box

Sizes a box to its rendered text under the uniform padding rule: it reads the fresh
rendered sibling, computes the box `measure --fit` reports for the cell, and writes that
width and height into the source with the geometry editor. A missing or stale sibling is
refused, since the ink is measured on it. Re-render the pair afterwards.

```
node src/cli.js fit-box diagram.drawio some-node
```

### seat-label

Seats an edge label on the midpoint of one pinned segment of its edge, in place. A
label's geometry `x` is its position along the edge's arc length mapped to -1..1, and
its offset point shifts the anchor. `align=left` hangs the text to the right of the
anchor and `align=right` to the left, so the verb writes minus or plus half the
estimated text width as the offset (`align=center` gets none), and a label without
`verticalAlign=middle` gets the vertical shift that centres it. After seating, re-render
and lint: the seating check accepts a label whose run passes through its centre.

```
node src/cli.js seat-label diagram.drawio some-label --segment 2
```

```
node src/cli.js measure diagram.drawio.png --fit some-node --affine
```

The residual quiets down when it has nothing left to teach. The predicted bounds fold in
the estimated boxes of edge labels and of captions rendered above or below image cells,
the two things the export frames beyond the geometry. A residual no wider than the
render border's own pixel slack and sitting on an axis whose bound is an edge (the webapp
pads an edge's bounds) or an estimated box demotes to a one-line note naming the cell. A
residual past that width, or one whose bounds are plain shapes, stays a `WARNING`.
`--quiet-calibration` drops the calibration line and that note entirely, and never the
warning: the warning is the error bar on every number printed under it. Under a live
warning `--affine` still prints the mapping, with the residual named as the error bar
a pixel read through it may carry.

### styles

Digests a palette file into a named style catalogue: each labelled cell's copyable style
string, image payloads elided. A page stored compressed is expanded first, as it is for
`lint` and the `cells` table.

```
node src/cli.js styles diagram.drawio
```

### curate

Marks a `.drawio` as hand-tidied, in place, by inserting an inert marker cell
(id `curated`, no geometry, renders nothing, survives editor and render round-trips
into the PNG's embedded model). Agents recognise the marker and change only what a
task names: layout decisions they were not asked to touch are the curator's, never
defects to fix. Marking is idempotent, `--off` removes the marker, and both print the
resulting state. Re-render the pair afterwards so the PNG carries the same state.
`cells` and `lint` print a CURATED banner whenever the marker is present.

```
drawio-cli curate diagram.drawio
drawio-cli curate diagram.drawio --off
```

### guard-diff

Verifies an edit stayed inside its mandate. Given the file as it was before the edit
and the file after, it reports every cell whose value, style, parent, geometry,
waypoints or label offset changed, and every cell added or removed. Ids passed with
`--allow` may change freely, anything else that changed is a violation and fails the
run. With no `--allow` at all it is a strict nothing-may-change check.

```
drawio-cli guard-diff baseline.drawio edited.drawio --allow box-a --allow wire-3
```

### check-pair

Verifies that each `.drawio`'s rendered `.drawio.png` sibling still carries the
source's model: every cell's value, style, parent, geometry, waypoints and label offset
match, and no cell exists on one side only. Values are compared decoded to a fixpoint,
since the webapp re-spells entities (an apostrophe comes back as `&#39;`) without
changing what renders, and geometry is rounded to a thousandth with a missing
coordinate reading as zero. A stale or missing sibling exits 1 naming the cells that
differ. The PNG's background is no part of the comparison: a transparent sibling and a
white one of the same model are both fresh.

```
node src/cli.js check-pair docs/architecture.drawio
```

### check-project

Verifies a directory tree follows the diagram project layout the style guide defines:
a `drawio.config.json` at or above it that parses, a `docs/diagramming.md` beside that
config, a `lint.palette` that exists and lints with no errors, and for every `.drawio`
under the tree a lint under the vocabulary its path gets (failing on errors, counts
shown) and a rendered sibling that `check-pair` accepts, clamped siblings included.
One line per assertion, `ok` or `FAIL`, exit 1 on any failure.

```
node src/cli.js check-project docs
```

### diff-cells --subset

The copy proof: `diff-cells <copy> <source> --subset` holds that every cell of the copy
was copied from the source unchanged in value and style. Ids only in the source are
expected (a copy keeps a subset), ids only in the copy and shared ids that differ are
violations, and the exit code follows them. A flow diagram copied from a library or an
actor map proves its membership this way.

```
node src/cli.js diff-cells docs/deposit-flow.drawio docs/diagram-library.drawio --subset
```

### doctor

Checks the render path: the extension webapp, the playwright package and its Chromium
build. Exits 0 when all are found, otherwise names the missing piece and its fix.

```
node src/cli.js doctor
```

Playwright is loaded only when a render actually starts, so every other verb (`extract`,
`lint`, `cells`, `styles`, `measure`, `diff-cells` and the editing verbs) works on a
checkout that has never installed it. Without it `doctor` names the missing package and
`render` fails with the same fix.

## Style guide and project layout

Every rule a diagram follows, with the verb and tier that enforces each mechanical one,
is the [style guide](docs/style-guide.md). Its "Project layout" section names the
files a consuming repository commits: a root `drawio.config.json` with the `lint`
section above, a `docs/diagramming.md` holding only that project's vocabulary, a
palette card named by `lint.palette`, an icon bank, and a rendered sibling beside
every source. `check-project` verifies the layout.

A new project starts its palette from the base card at
[templates/diagram-palette.drawio](templates/diagram-palette.drawio), rendered as
[templates/diagram-palette.drawio.png](templates/diagram-palette.drawio.png). It
carries the generic constructions (edge swatches, the strict-format edge label seated
on a horizontal and on a vertical run, the actor box with its embedded icon, the node
box, the note, the step circle, the lane header unit, the actor cluster and the code
cell) with no project colours or icons. From the consuming repository's root, with
`<repo-root>` the absolute path of this checkout:

```
mkdir -p docs
cp <repo-root>/templates/diagram-palette.drawio docs/diagram-palette.drawio
```

Then extend the copy with the project's own entries and render it.

## Test

```
npm test
```

Checks asset selection, installation, lint, arguments, hooks, icon gaps, curation,
pair and project checks, calibration and the measuring verbs, rendering, and the PNG's
background. The project and measure suites (`test/project.mjs`, `test/measure.mjs`)
build synthetic rendered pairs, so they need no browser. The lint-violations suite
(`test/lint-violations.mjs`) plants a violation for every lint check and asserts it
fires, with a clean control beside it that must stay quiet. The argument-parsing suite
(`test/args.mjs`) covers every verb's flags, positionals and refusals, and re-runs the
static verbs with playwright made unresolvable to prove they never need it.

The render-background suite (`test/render-background.mjs`) renders a small diagram and
reads the PNG's pixels: the corner and a pixel inside the border's margin are opaque
white by default, and fully transparent under `--transparent` and under
`render.transparent`, at the same pixel size. A diagram with its own background keeps
its colour by default and loses it under `--transparent`, and the model embedded in the
PNG is the same under both. Each case runs alone when named, as in
`node test/render-background.mjs transparent`: the cases are `default`, `transparent`,
`config`, `own-background` and `embedded-model`.

The smoke suite (`test/smoke.mjs`) renders a small diagram to PNG and SVG, extracts the
PNG back, and asserts the round trip.
Each run also leaves its rendered exports in `test/` as gitignored artifacts named
`smoke-<timestamp>-test-result.drawio.png` / `.drawio.svg`, so you can open the hello world
the test checked and see the renderer working with your own eyes.

## Codex and Claude Code skills

Codex discovers the regular file `.agents/skills/drawio-diagrams/SKILL.md`, whose
relative link loads the shared workflow at `skills/drawio-diagrams/SKILL.md`.
Start Codex in this checkout and ask it to use the
`drawio-diagrams` skill to inspect, edit or render a diagram. The skill tells
Codex how to locate the CLI, diagnose prerequisites, edit files and verify exports.
This follows [Codex repository skill discovery](https://learn.chatgpt.com/docs/build-skills).
Discovery and CLI execution were exercised in a native Codex worker using
gpt-6-astra with medium reasoning effort.

Codex follows the skill's file-to-file editing instructions. The PreToolUse hook
below is specific to Claude Code and does not enforce those instructions in Codex.

The repository carries a skill at `skills/drawio-diagrams` that teaches Claude Code to drive this
CLI (extract, edit, render, verify) whenever a task touches draw.io files. To enable it globally
while keeping it version controlled here, symlink it into your personal skills directory. From
the root of this checkout:

```
ln -sfn "$(pwd)/skills/drawio-diagrams" ~/.claude/skills/drawio-diagrams
```

A `git pull` in this checkout then updates the skill everywhere, with nothing copied.

## Claude Code hook: no Write/Edit on draw.io files

Diagram files carry embedded base64 icon payloads, so an agent that composes a
`.drawio` file's content in its own output can exceed the per-response output-token
cap and die mid-edit. The repository ships a PreToolUse hook,
`hooks/deny-drawio-write.js`, that blocks any `Write`, `Edit` or `MultiEdit` tool call
targeting a `.drawio`, `.drawio.png` or `.drawio.svg` file (exit code 2, with guidance
pointing at the CLI's editing verbs and file-to-file scripts). Everything else passes
through untouched, and malformed hook input fails open.

Register it in `~/.claude/settings.json` so it protects every session, replacing
`<repo-root>` with the absolute path of this repository checkout on your disc:

```json
{
  "hooks": {
    "PreToolUse": [
      {
        "matcher": "Write|Edit",
        "hooks": [
          {
            "type": "command",
            "command": "node <repo-root>/hooks/deny-drawio-write.js"
          }
        ]
      }
    ]
  }
}
```

The matcher also catches `MultiEdit` by substring. Hook configuration is captured at
session start, so a newly registered hook applies from the next session. The guard's
case table lives in `test/deny-drawio-write.mjs`, which `npm test` runs.
