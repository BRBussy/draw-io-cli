# Decisions

The decisions behind draw-io-cli's behaviour, each with the reason it was taken. The
README and the style guide say what the tool does. This file says why.

## The PNG's background

### A rendered PNG is opaque white by default, and `--transparent` and `render.transparent` turn that off

`render` writes a PNG with an opaque white background, border padding included. The flag
`--transparent` and the config key `render.transparent` (a boolean, false when absent)
write a transparent one. They resolve like scale and border: the flag, then the nearest
`drawio.config.json` searched upward from the input file, then false. There is no flag
that turns a config's `true` back off.

Why: the key carries the name of the flag and of the field the webapp's export message
takes. A colour-valued `render.background` was rejected: a background colour is a
property of one diagram and already has its place on the model, and nobody has asked for
a colour. A flag that overrides a project's `render.transparent: true` for one render
has no user, so none exists.

### A diagram's own background wins over the white default

A diagram that carries a `background` colour on its model keeps that colour in a default
render. `background="none"` on the model reads as no background, and gets white.

Why: it is what the webapp's exporter does once it is told not to be transparent, and a
diagram that names a colour means it.

### `--transparent` and `render.transparent` win over a diagram's own background

Under either one, the PNG is transparent whatever the diagram carries, its own
background colour included.

Why: the flag then does what its name says.

### The white comes from the export call, and the model is not touched

The export message that the host page's `exportAs` posts to the webapp (`src/webapp.js`)
carries `transparent: false` by default and `transparent: true` when asked. The model
handed to the webapp is the same under either setting.

Why: the model embedded in the PNG stays byte-identical, so the PNG opens and edits in
the VS Code draw.io extension under either setting. The webapp's own exporter does the
fill at the size it already computes, so a white PNG has the pixel size of a transparent
one.

### The setting is the PNG's, and the SVG is left as it is

The SVG that `render --svg` writes is transparent unless the diagram carries its own
background, whatever `--transparent` or `render.transparent` say.
`render --svg --transparent` with no PNG output is refused with a message that names the
PNG.

Why: the webapp ignores `transparent` on its SVG path. The one way to whiten an SVG is
the export message's `background`, which overrides a diagram's own background there and
which the webapp writes as `light-dark(#ffffff, #121212)`, so the SVG would turn dark in
a dark viewer anyway. READMEs embed the PNG, never the SVG.

### `check-pair` and `check-project` read no background

Freshness compares the model's cells and the PNG's pixel size, and nothing of the
background. A transparent PNG and a white one of the same model are both fresh, so a
committed transparent PNG is not stale: it turns white at its next render.

Why: making the background part of freshness would turn every committed transparent PNG
stale at once, and would need a rule for diagrams with their own background and for a
border of 0, all to guard against a regression that only a CLI older than the white
default can cause.
