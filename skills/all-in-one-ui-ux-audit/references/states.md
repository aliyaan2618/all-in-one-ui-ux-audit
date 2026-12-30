# States and feedback

Script rules: `no-focus-style`, `no-hover-style`, `bare-404`, `soft-404`, `motion-not-reduced`, `console-error`, `failed-request`, `broken-image`.

- **STA-01** Every control has visible hover, focus, active and disabled states.
- **STA-02** Actions respond within 100ms; long work shows a spinner or skeleton shaped like the result.
- **STA-03** No flash of unstyled content and no layout jump while loading.
- **STA-04** Submit buttons show progress and block a second press. **[test-site]**
- **STA-05** Empty lists and searches explain why and offer a next step.
- **STA-06** Partial failure still shows what succeeded.
- **STA-07** 404 is custom and has navigation. 403, 500, offline, timeout and expired session have readable messages with a way out, and no stack traces.
- **STA-08** Success is confirmed. Toasts do not overlap and stay long enough to read.
- **STA-09** Modals open, close by button and Escape, trap focus, return it to the trigger, lock background scroll and stack correctly. Backdrop click closes only harmless ones.
- **STA-10** Dropdowns, menus and tooltips close on Escape and outside click, stay on screen, and tooltips show on focus too.
- **STA-11** Optimistic updates roll back with a message when the request fails. **[test-site]**
- **STA-12** `prefers-reduced-motion` stops non-essential animation.
- **STA-14** Animate only `transform` and `opacity`, never `transition: all`; an animation can be interrupted.
- **STA-15** Dark themes set `color-scheme: dark`, so scrollbars and native controls match.
- **STA-13** Console warnings are reviewed and server version or stack details are not shown to users.
