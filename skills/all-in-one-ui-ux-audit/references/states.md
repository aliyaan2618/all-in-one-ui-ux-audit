# States and feedback

Script rules: `no-focus-style`, `no-hover-style`, `bare-404`, `soft-404`, `motion-not-reduced`, `console-error`, `failed-request`, `broken-image`.

- **STA-01** Every main component has visible default, hover, focus, active and disabled states and, where relevant, loading and error states.
- **STA-02** Actions respond within 100ms; long work shows a spinner or skeleton shaped like the result.
- **STA-04** Submit buttons show progress. A double click or fast repeat, on any action, creates one result. **[test-site]**
- **STA-05** Empty lists and searches say what belongs here, why it is empty, and offer a next step.
- **STA-07** 404 is custom and has navigation. 403, 500, offline, timeout and expired session have readable messages with a way out, and no stack traces.
- **STA-08** Valid input succeeds. Success and loading messages name the thing, do not overlap and stay long enough to read.
- **STA-09** Modals open, close by button and Escape, trap focus, return it to the trigger, lock background scroll and stack correctly. Backdrop click closes only harmless ones.
- **STA-10** Dropdowns, menus, tooltips and hover popups close on Escape and outside click, stay open while hovered, stay on screen, and show on focus too.
- **STA-14** Animate only `transform` and `opacity`, never `transition: all`; an animation can be interrupted.
- **STA-13** Console warnings are reviewed and server version or stack details are not shown to users.
