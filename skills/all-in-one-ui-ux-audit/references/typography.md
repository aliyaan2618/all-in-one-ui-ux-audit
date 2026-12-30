# Typography

Script rules: `too-many-fonts`, `off-brand-font`, `type-scale`, `tiny-text`, `small-body-text`, `h1-count`.

- **TYP-01** One or two families, plus monospace for code. No stray family on any page or component (forms and buttons often fall back to the system font).
- **TYP-02** The intended web font actually loads. Check the network and the rendered glyphs: the script reads the declared family, so a silent fallback is only visible on screen.
- **TYP-03** Font loading uses `font-display: swap` or `optional`, with no large layout jump.
- **TYP-04** Sizes follow one scale; h1 > h2 > h3 > body is visible.
- **TYP-05** The same heading level looks the same on every page.
- **TYP-06** Three or four weights at most, used for the same purpose everywhere.
- **TYP-07** Line height and line length are within thresholds.
- **TYP-08** Truncated text offers the full value.
- **TYP-09** No long ALL CAPS passages. Uppercase labels have added letter spacing.
- **TYP-10** Numbers in tables line up (tabular figures, right aligned).
