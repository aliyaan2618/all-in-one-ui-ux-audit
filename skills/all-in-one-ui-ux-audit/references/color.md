# Color

Script rules: `off-primary-button`, `palette-size`, `near-duplicate-colors`, `axe-color-contrast` (with a suggested passing color).

- **CLR-01** One primary color drives primary actions, active states and links on every page. Get the brand value from the user or config.
- **CLR-02** The primary color is not used for decoration or non-actions so often that actions stop standing out.
- **CLR-03** Every color traces to a token. Search the source for hardcoded hex, rgb and utility color classes.
- **CLR-04** Grays come from one neutral ramp of about 5-7 steps.
- **CLR-05** Status colors are consistent: green success, amber warning, red error. Each color means one thing.
- **CLR-06** Color is never the only signal for links, errors, selected or required states, or chart series.
- **CLR-07** Contrast also holds for placeholder, hover, visited, disabled, focus rings, borders, icons and text over images.
- **CLR-08** Dark mode: capture with `--color-scheme dark`. Check parity, contrast, invisible icons and images, and that a theme choice survives reload.
- **CLR-09** Page backgrounds are the same across pages unless the difference is deliberate.
