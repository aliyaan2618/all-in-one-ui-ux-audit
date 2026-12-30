# Accessibility beyond the web-quality skill

Script rules: `axe-*`, `keyboard-trap`, `no-focus-style`, `no-lang`, `duplicate-id`, `heading-skip`, `zoom-blocked`. Review axe `incomplete` results by hand (`pages[].axe.incomplete` in `styles.json`). Re-check a surprising contrast result before reporting it. Do not report WCAG 4.1.1; it was removed in 2.2.

Manual:

- **A11-01** Keyboard pass: skip link, full Tab and Shift+Tab, every control, menus with arrows and Escape, dialogs, focus order matching the screen, no hidden element focused.
- **A11-02** Focus is not hidden by sticky headers, banners or chat widgets.
- **A11-03** Text spacing overrides (line 1.5, letter 0.12em, word 0.16em, paragraph 2em) lose nothing.
- **A11-04** Hover or focus popups can be dismissed, hovered and stay open.
- **A11-05** Motion over 5s can be paused; nothing flashes more than 3 times a second.
- **A11-06** Single-key shortcuts can be turned off; gestures, drag and shake have a simple alternative; actions fire on release.
- **A11-07** Visible label text is part of the accessible name. Instructions do not rely on shape, position or sound.
- **A11-08** Both orientations work. No change of context on focus or input.
- **A11-09** Time limits can be extended. Legal, money and deletion submissions can be reviewed or undone.
- **A11-10** Status messages are announced without moving focus. Custom widgets expose role, name and state.
- **A11-11** Screen reader pass where possible (NVDA, VoiceOver, TalkBack); otherwise list it as not tested.
- **A11-12** Media has captions, transcripts or audio description. Images of text are avoided.

Source scan, when the code is available. Search for:

- **SRC-01** `img` without `alt`; alt that is a file name or starts "image of".
- **SRC-02** Buttons, links and iframes without an accessible name; fields without a label or `autocomplete`.
- **SRC-03** Click handlers on non-interactive elements; `javascript:` hrefs; positive `tabindex`; stray `autofocus`.
- **SRC-04** `outline: none` with no replacement; `aria-hidden` on focusable elements; invalid ARIA names or roles.
- **SRC-05** `video` without captions; viewport blocking zoom; missing `lang` or `title`; heading jumps; vague link text.

Report `file:line`. If the code cannot tell, do not report.
