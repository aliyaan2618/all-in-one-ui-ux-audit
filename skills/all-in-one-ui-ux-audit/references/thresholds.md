# Thresholds and severity

This is the only place numbers are defined.

| Measure | Fail | Warn |
|---|---|---|
| Touch target (under 768px wide) | under 24x24px | under 44x44px |
| Text contrast, normal | under 4.5:1 | |
| Text contrast, large (24px, or 18.66px bold) and UI parts | under 3:1 | |
| Font size | under 12px | body under 16px on mobile |
| Line length | over 90 characters | outside 45-75 |
| Line height | body under 1.3 | body outside 1.5-1.7, headings outside 1.1-1.3 |
| Font families | | more than 3 |
| Font sizes in use | | more than 10 |
| Distinct colors | | more than 15 |
| Spacing | | over 15% off the 4px scale |
| LCP | over 4.0s | over 2.5s |
| INP | over 500ms | over 200ms |
| CLS | over 0.25 | over 0.1 |
| Gap between targets | | under 8px |
| Animation duration | | over 500ms for UI feedback |

Widths: 320, 375, 768, 1024, 1280, 1440, 1920, 2560. In Firefox and WebKit: 375, 768, 1440. Standard: WCAG 2.2 AA.

| Severity | Meaning |
|---|---|
| Critical | A task cannot be completed, data is lost, or focus is trapped |
| High | Visibly broken, content hidden, or a WCAG AA failure that gets in someone's way |
| Medium | Inconsistent or confusing but usable |
| Low | Polish |
