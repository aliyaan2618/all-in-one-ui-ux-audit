# Responsive

Script rules: `overflow-x`, `clipped-text`, `vertical-text`, `target-size`, `target-comfort`, `no-viewport-meta`, `zoom-blocked`, `distorted-image`.

Check in screenshots or a browser:

- **RSP-01** No sideways scroll at any width. Usual causes: fixed widths, 100vw, negative margins, large media.
- **RSP-02** No overlap, mid-word truncation, or headings, prices and buttons hidden by ellipsis.
- **RSP-03** Navigation switches to a menu at a sensible width, opens, closes, scrolls, and marks the current page.
- **RSP-04** Columns stack in reading order.
- **RSP-05** Images, video and iframes fit and keep their aspect ratio.
- **RSP-06** Tables scroll or stack.
- **RSP-07** Modals, sheets and drawers fit the viewport and can be dismissed.
- **RSP-08** Sticky and fixed elements cover at most 20% of the viewport and never hide the main action.
- **RSP-09** The main action is visible without scrolling at each width.
- **RSP-10** Wide screens keep a content max-width; no stretched text or large empty areas.
- **RSP-11** Layout transitions: between two widths that differ, capture every 80px and report the exact range where the layout changes or breaks.
- **RSP-12** Sweep mode, when asked: every 160px from 320 to 2560.
- **RSP-13** Apps with panels: try all open, two, one and default at 1920, 1440, 1280, 1024, 768 and 375. Main content stays at least 200px wide.
- **RSP-14** Landscape phone (667x375): no overlap, actions reachable.
- **RSP-15** 200% text size (text only, not browser zoom) and 400% page zoom (320 CSS px): content reflows without two-direction scrolling or overlap.
- **RSP-16** Print preview: content visible, navigation hidden, no cut-off.
- **RSP-17** Forced colors: controls and focus rings stay visible.
- **RSP-18** Long strings: 50+ character words and German-length labels do not break layout.
- **RSP-19** `dir="rtl"`: layout and directional icons mirror. CJK text has enough line height and a fallback font.
- **RSP-21** Full-bleed layouts respect notch safe areas (`env(safe-area-inset-*)`); modals use `overscroll-behavior: contain`.
- **RSP-22** Lists over about 50 items are virtualized or paged; images have width and height.
- **RSP-20** Compare Firefox and WebKit with Chromium (`--cross-browser`): layout, fonts, native date and color inputs, scroll snap and animations behave the same. Real Safari and real devices are not covered; say so.
