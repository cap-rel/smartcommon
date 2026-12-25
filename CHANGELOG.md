# Changelog

All notable changes to `@cap-rel/smartcommon` are documented here.
Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
versioning follows [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

Consumer projects (smartInterventions, dolipocket, capTodo, ...) should
read this file when their pinned version differs from the latest, to
understand what may have changed at the API surface.

## [1.0.424] - 2026-12-25

Filter each DataTable column by its type, typed text like >100 or 10..20 (filterable)
Sort DataTable columns by type, and clear the sort with a third click (allowUnsort)
Filter and sort DataTable cards from a filters panel
Filter a server-side DataTable with query params ready for Dolibarr (filterMode)
Find DataTable filters, sort and columns as left on the next visit (storageKey)
Declare DataTable columns built at runtime once per family (columnFamilies)
Reuse DataTable column filters and sorting on any list (useColumnFilters)
Chart series with a trend line and an alert zone (TrendChart) (thanks to contrib from Stéphane)
Tell TrendChart series by shape, or read them in a table (thanks to contrib from Stéphane)
Compute the TrendChart trend line in the app (linearTrend) (thanks to contrib from Stéphane)
Get a phone-style agenda in one component (EventAgenda) (thanks to contrib from Stéphane)
Pick EventAgenda views from a menu, create from a + button (thanks to contrib from Stéphane)
Pick a day in a compact month beside an agenda (MiniCalendar) (thanks to contrib from Stéphane)
Open a menu on an EventCalendar event (onEventMenu) (thanks to contrib from Stéphane)
Spot the EventCalendar event a link leads to (highlighted) (thanks to contrib from Stéphane)
Change EventCalendar days by swiping a finger (swipeable) (thanks to contrib from Stéphane)
See the week number in the EventCalendar corner (weekNumbers) (thanks to contrib from Stéphane)
Drag an EventCalendar event to the next days (dragPageDelay) (thanks to contrib from Stéphane)
Use your own bar around EventCalendar (hideToolbar) (thanks to contrib from Stéphane)
Wrap EventCalendar month titles on phones (monthEventLines) (thanks to contrib from Stéphane)
Read the EventCalendar subtitle before the hours (thanks to contrib from Stéphane)
Give EventCalendar days more room with a narrower hour column (thanks to contrib from Stéphane)
Close a ContextMenu as soon as a finger presses outside it (thanks to contrib from Stéphane)

## [1.0.422] - 2026-12-18

See done and late events in EventCalendar (done, late) (thanks to contrib from Stéphane)
Show a second line under EventCalendar event hours (subtitle) (thanks to contrib from Stéphane)
See two weeks of EventCalendar events as a list (views: list) (thanks to contrib from Stéphane)
Drag an EventCalendar event to another day in the month view (thanks to contrib from Stéphane)
Drag an all-day EventCalendar event to another day (thanks to contrib from Stéphane)
Set the minutes an EventCalendar drag snaps to (dragStep) (thanks to contrib from Stéphane)

## [1.0.421] - 2026-12-15

Drag an EventCalendar event to hours out of view: the grid scrolls near its edges
Reach busy or fixed EventCalendar events with the keyboard to hear why they do not move
Keep the focus where the user put it after EventCalendar refused a keyboard move
End the EventCalendar grid at midnight whatever startHour and step
Start EventCalendar week and month views on the same day for any weekStartsOn
See in the console why EventCalendar ignores an event or a locale

## [1.0.420] - 2026-12-15

Show events on a day, three-day or week time grid with EventCalendar
See a whole month of events with the EventCalendar month view
Move or stretch an EventCalendar event by dragging it, long press on touch screens (editable)
Tell the user why an EventCalendar event cannot move (onEventMoveRefused)
Capture only what is inside a frame with FramedCamera, a live camera view
Read the barcodes on a photo with readImageBarcodes, native detector or zxing-wasm
Keep Page content clear of the Tabbar when it changes height after mount

## [1.0.419] - 2026-12-10

Type values below zero on NumericPad with its +/- key (signed prop)
Hear named SignaturePad buttons with a screen reader, without the inert validate button

## [1.0.418] - 2026-12-10

Queue offline business writes and replay them to the module's own routes with useOutbox / registerOutboxSender: idempotency key per record, oldest first, stops on network loss, 401 and 403, records rejected by the server kept in error, records waiting for their photos sent once useUploadQueue has uploaded them (doc: docs/outbox.md)
Count the unsent outbox records on logout and erase them with the account data
Replay to the onResolved listeners the uploads acknowledged just before the app was closed, instead of dropping them; onUploadResolved and hydrateUploadQueue exported for listeners that live outside a component

## [1.0.417] - 2026-12-10

Tell why a QR login is refused (device still signed in to the account, QR code cancelled or expired on the computer) instead of always saying the QR code was already used
Let a QR code scanned right after the session was revoked on the server reach it, instead of failing to claim the pairing for 30 seconds
Read the whole JSON body of a refused API call on error.apiBody, next to apiCode and apiMessage
Subscribe to push notifications through a module's own routes and client: usePushNotifications({ paths, request }), or pushOptions on NotificationToggle

## [1.0.416] - 2026-12-10

Type over a pre-filled NumericPad value (prefilled prop): the first digit replaces the total shown selected, no need to clear it first

## [1.0.415] - 2026-12-06

Use i18next 25 to 27 and react-i18next 16 to 18 alongside smartcommon
Get the DOMPurify and lodash security fixes, now required by smartcommon
Install smartcommon without the unused react-md-editor package
Use i18next-http-backend 4 alongside smartcommon

## [1.0.413] - 2026-12-06

Place PhotoAnnotator markers on the photo itself, so they stay put on any screen and in PDFs

## [1.0.412] - 2026-11-30

Keep a barcode scan whole when the page re-renders while the scanner types it
Stop the next account on a shared device from receiving the notifications of the previous one
Revoke the tokens of a login cancelled to keep another account's unsent work
Stay signed in when the access token expires, with one token rotation instead of two

## [1.0.406] - 2026-11-25

Navigate with a query string through useNavigation: nav.query({ page: 2 }).to("/list")
Set the same global state value again without a new storage write or re-render
Click the overlay of a Popup that must be answered without crashing the page
See long TabbarItem labels cut with an ellipsis instead of pushing the tab bar off screen
Keep the Navbar right buttons on the right when there is no left button and no title
Set the Sidebar slide speed with duration, in milliseconds
Disable some Select options or give each its own attributes ({ value, label, disabled, props })
Read the Editor markdown preview with styled headings, lists and links
Step an Input with a string step, within min and max, without float drift
Save several positions with Gps multiple, and locate at once without a stuck spinner
Close the AddressInput suggestions outside or with Escape, and pick one with the keyboard
Pick a preset color in one tap with the ColorPicker swatches
Get the capture location on recorded audios and videos instead of empty coordinates
Pick the same file again or replace one in FilesUploader, with translated texts
Override a default font weight with a font-* class, and use font-app-medium
Search lists by Dolibarr real and pricecy fields, with searchall 0 and empty fields handled
Stop waiting forever for a location when the browser never answers or has no geolocation
Hear every Editor change through onValueChange, also when the editor keeps the text itself
See the current Sidebar link highlighted under a HashRouter too

## [1.0.405] - 2026-11-24

Logging out erases the account data left on the device, after asking when work is still unsent (registerLogoutPurge, docs/logout.md)
Show photos from their thumbnail and download the full image only when opened (loadSrc)
Keep the app settings after a QR code login, as after a password login (onLoginPersist)
Warn users when someone else adds a device to their account (Provider deviceNotices)

## [1.0.404] - 2026-11-20

Log in by opening the QR code address with the phone camera, through LoginComponent initialQrCode

## [1.0.403] - 2026-11-19

See one device screen after login: the device picker no longer leads to DeviceIdentificationComponent
Pick the app layout of a new device in the login device picker, applied and stored with it
Get the layout stored with the existing device you pick at login
Pick your device after a QR code login too, the picker no longer closes before showing
Stop setting api.deviceIdentificationPage: removed, the picker is now the only device screen
Scroll a tall page on a landscape tablet: Page follows the ViewportProvider, not the width

## [1.0.402] - 2026-11-19

See one device screen after login with api.deviceIdentificationPage on your own device page

## [1.0.401] - 2026-11-18

Pick your device after login: the login page no longer closes before the device picker shows
Get the feedback form in the language the app sets once on the Provider
Find errors in the log extract of a feedback report even when LOG_LEVEL silences the console
Get desktop and the browser language from navigatorInfo instead of always mobile and en
Read correct timestamps, durations, distances and colours from the date and format helpers
Format durations as durations with DurationFormatter, even where Intl.DurationFormat is missing
Replace every token of a formatDate pattern, and read 12 at midnight in 12-hour hours
See entities cached with the sync upsert refreshed by the next pull
Keep updatedAt current on database updates and stop database logs from piling up
Activate a focused button with Enter while the barcode scanner hook listens
Stop usePWAUpdate from adding service worker listeners when its callbacks change
Get print errors a retry cannot fix at once, the missing WebUSB one translated
Read the visited locations from useNavigation().history
Seed global states with initialStates, store updater results and unset only the given path
Send the calculator result only to the screen that opened it
Log form state changes when useForm debug is on
Turn off the network errors joined to feedback reports with config.feedback.networkErrors
Dictate feedback with the system keyboard: the feedback form dictation button is gone
Lock AddressInput with disabled or readOnly and see the required star on Array
Read the SearchableSelect, List and Editor texts in the app language
Style the required star of FilesUploader and Array through starProps
Style the SearchableSelect field box with selectContainerProps, containerProps as on Select
Import the DataTable labels as DATATABLE_DEFAULT_LABELS, the bare DEFAULT_LABELS export is gone
Stop importing SearchBar, mergeProps, mergePropsPlus, position and the user slice: removed
Override app-* spacing and radius classes through className on mergeClassName
Read a synced entity with getEntity(table, 1) even when it was stored under the id '1'
See the server values next to yours in ConflictResolver right after a push conflict
Resolve sync conflicts in a styled, translated ConflictResolver (English by default)
Browse every hook, util, service module, guide and desktop component in the documentation site
Move the caret with Home and End in the documentation site search field
See a whole photo in its popup on any screen, with delete next to save

## [1.0.400] - 2026-11-13

Tick a Boolean by tapping its label, like a native check box
Read the install invitation in dark mode, close it with Escape and hear its title
Show a DesktopHeader title that is not the h1 of a screen which already has one
Offer the app installation only from a settings entry with InstallPrompt autoOffer
Translate every component once on the Provider, prompts and providers included
Override one label of a component without losing the translation of the others
Disable a single Checker option and give it its own data-testid or aria attributes
See the update prompt in the app colours, heard by screen readers, in dark mode too
Read the About window in dark mode, with the app success colour on its update button
Find smartcommon errors and warnings in the log extract joined to a feedback report
Close the full screen barcode scanner with Escape and hear its title and close button
Use the Calculator in eight languages, from the keyboard or a screen reader, in dark mode
Keep the keyboard inside the PhotoEditor and hear its title, Escape keeps your edits
Close the annotation type picker with Escape without closing a list open in an editor
Cancel a QR pairing wait with Escape and read login errors in dark mode, in any language
See keypads, steppers, scanners and forms in the app's own primary and error colours

## [1.0.399] - 2026-11-13

Put data-testid and aria-* directly on Button, Input, Select, Textarea, FAB or TabbarItem
Reach Tabbar tabs with the keyboard and hear which one is the current page
Pick RadioBar options with the keyboard and a screen reader; a required choice stays filled
A required Select that holds a value no longer offers an empty choice
Show the install prompt and its browser steps in fr, de, es, it, nl, pl and pt via locales
Get confirm dialogs that follow dark mode, take keyboard focus, close on Escape, translated
Keep Tabbar visible on scroll and ask PinPad for 4 digits by default, as documented
Get a console warning when useStates receives initial values outside initialStates
Reach Navbar bottom items with the keyboard and hear which one is the current page
Check Checker options with the keyboard and a screen reader; a required choice stays filled
Toggle a Boolean field with the keyboard and hear it as a switch or checkbox
Read in the viewport doc that ViewportProvider is mounted by hand under Provider
See Tag colours in every app, with danger, info, neutral and status names, and tag data-*
Hear which ChipBar filter is active, and which ones are disabled
Call logger.warn() like logger.warning() instead of hitting a TypeError in a catch block
Name the PinPad erase and validate keys in fr, de, es, it, nl, pl and pt via locales.PinPad
Hear field errors on Input, Textarea and Select, and translate the password and step buttons
Use Modal, Popup and Panel as real dialogs: focus kept inside, Escape, dark mode for Modal
Jump between Block sections by heading (titleAs, h2 by default); no card shadow on desktop
Make ListItem a keyboard button (onClick) or a real link (href); its icon only when asked
Open DataTable rows with Enter or Space, tag rows via rowProps(row, index), auto by viewport
See the badge of the last Tabbar tab in full on a phone: it sits on the icon, inside the tab
Open kebab and user menus with Dropdown, driven by mouse or arrow keys, closed by Escape
Act on a row by right click with ContextMenu and useContextMenu, keyboard friendly
Bind desktop shortcuts with useHotkeys ("mod+k", "/", "escape") without eating typed text
Reach settings and logout from a translated UserMenu in the top-right corner of desktop pages
Give every desktop page the same top bar with DesktopHeader: title, back, search, actions
Show a list and its detail side by side on desktop with DesktopSplit
Navigate desktop apps from a DesktopSidebar whose collapsed state survives a reload

## [1.0.396] - 2026-10-29

Animate a leaving page with its own content in RoutingAnimationLayout, not the incoming one
Show the default error screen in English, or translated with locales.fr.ErrorBoundary
Pass the texts of the root error screen to Provider with errorLabels

## [1.0.395] - 2026-10-29

Show Buttons as outline, ghost, danger, primary or secondary when a module passes that variant
Show a counter badge on a Button, hidden at 0 and capped at 99+
Show the same counter badge on top navbar items, tabbar tabs and Sidebar links
Show the Sidebar links, which never rendered, as router links or buttons
Open and close the Sidebar with its toggle button, which did nothing on click
Hide the Sidebar toggle button while scrolling down with hideButtonOnScroll
Add a raised central action button to the Tabbar with centralButton
Keep the Sidebar menu button on screen when closed, named "Open menu" or "Close menu"

## [1.0.394] - 2026-10-28

Take several photos in one field and annotate each one, with the new AnnotatedPhotosUploader
Stop taking photos once a field holds its maximum, and pick several at once from the gallery
Keep a photo title edited in a controlled PhotosUploader instead of dropping it
Add the other gallery photos when one cannot be read, and name the skipped one
Give an id to a saved photo as soon as it is annotated, so its notes stay attached to it
Add FeedbackButton and useFeedback to report a problem from a PWA, with offline queue
Attach a screenshot, the app context, logs and network errors to a feedback report
Filter secrets out of the log excerpt attached to a feedback report
Turn the feedback log buffer off with the libConfig feedback.logBuffer option
Send queued feedback reports as soon as the app reopens online
Keep a queued feedback report when the relay answers 401, 408, 429, 502 or 503
Localize the redaction editor of the feedback form with the photoEditorLabels prop
Return focus to the menu item that opened the feedback form when it closes
Add a redact tool to PhotoEditor, backed by a new redact operation in the image editor pipeline
Clear the redact masks when the image geometry changes, so nothing stays unmasked
Draw redact rectangles with the keyboard in PhotoEditor
Let an inner component handle Escape without closing the Modal underneath it

## [1.0.393] - 2026-10-23

Keep photo annotation editors out of the page form, so a note no longer loses its text
Report every edit through onChange, including fields bound to a Form

## [1.0.392] - 2026-10-21

Make every app update mandatory: the update prompt drops its Later button

## [1.0.391] - 2026-10-20

Check that the server answers through the SmartAuth health route, by default

## [1.0.390] - 2026-10-20

Let users postpone an app update with a Later button in banner and modal prompts
Show the new version number and release notes in the app update prompt
Sync offline edits again with smartauth: useSyncClient follows the current sync API

## [1.0.388] - 2026-10-20

Write a photo's title, caption and tags into the file itself (XMP, JPEG/WebP/PNG)

## [1.0.387] - 2026-10-20

Guide users of every browser through installing the app, and open the guide on demand

## [1.0.386] - 2026-10-20

Keep the server error status on requests the circuit breaker blocks right after it

## [1.0.385] - 2026-10-19

Let a photo upload survive a slow mobile network: 120 s timeout and one retry
Shrink phone photos under the server limit before sending them, even on Safari
Tell users why an upload failed: too large, too slow, HTTP status or network

## [1.0.383] - 2026-10-19

Stop a named field rendered outside a Form from crashing the page
Let a field without value or Form keep what the user types, seeded by defaultValue
Remove the React warning about null values in Gps hidden inputs

## [1.0.382] - 2026-10-18

Show form error messages, inside a Form or with formSubmitted on a standalone page
Accept valid numbers, dates, ratings and option values in required form fields
Show a caller-provided message under a field with the error prop
Give a Page a compact header with title, icon, actions and a translated back button
Pass the full coordinates and position to the Gps onLocate callback, as documented
Stop adding a stray "false" class to elements when a style condition is off
Translate field error messages and search placeholders through labels, English by default
Treat a cleared number, date or time field as empty instead of 0
Treat a Gps point with blank coordinates as not located
Navigate with LazyLink, after an optional delay, instead of rendering nothing
Show datetime-local inputs at the typed hour instead of shifting them by the timezone
Enforce Input min, max, length and pattern props, with translated messages

## [1.0.381] - 2026-10-12

Stay logged in when a token refresh fails on a network error or a temporary server fault

Let an installed app notice a new version as soon as it opens, not one interval later

Focus a Textarea by clicking its label, which also gives the field an accessible name

## [1.0.380] - 2026-09-21

Apply variants named in a string, an object, a theme or the Provider config, all ignored before

## [1.0.379] - 2026-09-20

Offer to install the PWA with the new InstallPrompt component and useInstallPrompt hook

Tell the server whether the app runs installed or in a tab with api.setDeviceInstallState

## [1.0.378] - 2026-09-18

Show the current state in components reading useStates get() in render (broken in 1.0.373)

## [1.0.376] - 2026-09-15

### Fixed
- `Input`, `Select`, `ColorPicker` and `Range` now forward their
  `disabled` / `readOnly` / `name` / `onBlur` / `onFocus` quick props to
  the element they render. `mergeQuickProps` was called with the key list
  as its FIRST argument while the signature is `(props, keys)`, so it got
  no key at all and returned `{}`: a field declared `<Input disabled />`
  rendered as an enabled control. The components did ignore the
  keystrokes, so the value itself was never altered, but the field looked
  editable, missed its `:disabled` styling and exposed nothing to
  assistive technologies.
- `mergeQuickProps` no longer emits entries that resolve to `undefined`.
  Its result is spread AFTER the element props, so an absent quick prop
  used to erase a value the consumer passed through `inputProps` /
  `selectProps` (typically `inputProps={{ disabled: true }}`), and any
  unset quick key (`onClick`, `name`, ...) silently overrode the element
  props with `undefined`.

Give the Select an accessible name, so clicking its label focuses it

## [1.0.374] - 2026-09-14

Recover from an invalid stored device id instead of failing every login with an error 500

## [1.0.373] - 2026-09-08

Turn a Blob, a File or a URL into an image src with the new useImageUrl hook

Stop waiting forever on an unanswered server health check: it gives up after 5 seconds

Read the online status defaults from the newly exported ONLINE_STATUS_DEFAULTS

Keep a replace() from leaking into the next navigation calls of the same render

See a dragged PhotoAnnotator marker follow the finger every time

Stop relying on activations from the local useEffect hook: it was always stale and is removed

## [1.0.372] - 2026-09-03

Keep the session when two refreshes overlap, instead of replaying a used token and losing it

Get working dark mode and dark: utilities: the library now ships its real stylesheet

Type a PIN on a physical keyboard: PinPad listens on the whole page unless keyboard says not

### Changed
- `PlainCalendar`: tapping a day of the neighbouring month (the leading /
  trailing cells padding the first and last week of the grid) now moves
  the grid onto that month and selects the day. It used to be silently
  ignored, which read as a broken calendar: those cells look like any
  other day and can carry an `items` badge, so a user tapping "the 31st,
  2 entries" got no feedback at all. `onChange` / `onMonthChange` /
  `onYearChange` fire exactly as for any other selection. Consumers that
  relied on those cells being inert must now filter on
  `data-outside-month="true"` themselves.

## [1.0.371] - 2026-07-03

Use FAB, now with a speed-dial (actions, direction, isOpen), in place of the removed Fab

Keep PinPad keys square whatever the layout around the pad

## [1.0.337] - 2026-05-27

### Added
- `BarcodeScanner` exposes `qrbox`, `fps`, `videoConstraints`,
  `experimentalFeatures` props for consumers to tune the html5-qrcode
  engine. Defaults are unchanged.
- `BarcodeScanner` accepts an `embedded` prop. When true, the scanner
  renders inline without the fullscreen overlay (no `fixed inset-0`,
  no title bar, no close button). The parent component provides its
  own chrome. Useful for embedding the scanner inside a modal or
  panel.

### Changed
- `BarcodeScanner` now activates
  `experimentalFeatures.useBarCodeDetectorIfSupported: true` by
  default, delegating to the browser's native `BarcodeDetector` when
  available (Chrome Android, Edge, iOS 17+). Significantly improves
  detection of 1D barcodes (EAN13, CODE_128, UPC). Override via the
  new `experimentalFeatures` prop if needed.

## [1.0.336] - 2026-05-27

### Added
- `Timer` accepts an optional `showSeconds` prop (default `true`). When
  set to `false`, the "Seconds" input is hidden, useful for forms where
  minute-precision is enough (intervention duration, prestation
  duration, etc.). The internal value remains stored in seconds;
  pre-existing sub-minute values are preserved on mount but get rounded
  to the minute on the next user edit.

## [1.0.335] - 2026-05-26

### Changed (BREAKING)
- `viewport` from `useViewport()` is now strictly one of
  `"mobile" | "tablet" | "desktop"`. The `desktop` bucket no longer
  contains tablets: `isDesktop` is true ONLY for pointer:fine devices
  (mouse / trackpad). Consumers doing `isDesktop ? D : M` will render
  the mobile branch on tablets going forward; add a `tablet` branch
  (or rely on `DualShell`'s fallback) for the intended layout.
- `DESKTOP_MEDIA_QUERY` value changed from `(min-width: 768px)` to
  `(pointer: fine)`. The new semantic matches UI usage (target size,
  hover) instead of an arbitrary CSS width that misclassifies iPhone
  in landscape and iPad mini in portrait. Consumers importing this
  constant for tests or helpers must update their expectations.

### Added
- 3-tier viewport auto-detection: pointer-primary (pointer:fine ->
  desktop ; pointer:coarse + short side >= 600 px -> tablet ;
  otherwise mobile). The short side is read from `screen.width` /
  `screen.height` so it survives orientation changes and is not
  fooled by an iPhone in landscape.
- `isTablet` boolean exposed on `useViewport()`.
- `"tablet"` accepted in `setPreference()` and added to
  `VALID_PREFERENCES`.
- `setPreference(value, { silent: true })` to skip the confirm dialog
  (used internally by `DeviceIdentificationComponent` to apply a
  per-device viewport choice without bothering the user again).
- `detectAutoViewport()` exported helper so callers can preselect a
  UI control using the same heuristic the provider uses internally.
- `TABLET_MEDIA_QUERY` exported
  (`(pointer: coarse) and (min-width: 600px)`).
- `MOBILE_MEDIA_QUERY` exported
  (`(pointer: coarse) and (max-width: 599.98px)`).
- `MOBILE_MAX_SHORT_SIDE_PX = 600` exported (frozen threshold).
  Foldables like Galaxy Fold (~673 px short side when unfolded)
  classify as tablet by design.
- `DualShell` accepts an optional `tablet` prop. When the viewport is
  tablet but `tablet` is absent, falls back to `desktop ?? mobile ??
  null` -- a SAFETY NET against a blank screen, NOT a design
  endorsement. Tablet ergonomics differ fundamentally from desktop;
  pass a real `tablet` prop as soon as the page warrants it.
- `DeviceIdentificationComponent` gains a "Device type" radio
  (Auto / Smartphone / Tablet / Desktop) on the new-device path,
  pre-selected via `detectAutoViewport()`. New props
  `enableViewportMode` (default true), `defaultViewportMode`,
  `viewportModeCheckerProps`. After identification, if the chosen
  mode differs from the current `preference`, the component calls
  `setPreference(value, { silent: true })` to reload with the
  effective viewport.
- `useApi.identifyDevice` accepts an optional `viewport_mode` in the
  body and forwards it to the smartAuth `POST /device` endpoint
  (which propagates the value to the logical user_device).
- `useApi.setDeviceViewportMode(id, mode)` calls the new
  `POST /account/user-devices/{id}/viewport-mode` endpoint. Pass
  `null` to clear the stored mode back to NULL.
- `existingUserDevices` (login response) carries `viewport_mode` per
  entry. `DeviceIdentificationComponent` joins it to the legacy
  `deviceOptions` picker by label so picking a known device auto-
  applies its stored mode.
- 7 new locale strings (`viewportModeLabel`, `viewportModeHelp`,
  `viewportModeOption{Auto,Mobile,Tablet,Desktop}`) translated in
  fr / de / es / it / pl / nl / pt.

### Notes
- Graceful degradation: if the smartAuth backend has not been
  updated to expose `viewport_mode`, every viewport_mode field is
  treated as `undefined` and the feature silently no-ops. Backend
  support requires smartAuth >= 2.0.21.
- `DualShell` keeps the same "throws when used outside a
  ViewportProvider" contract, with the same error message
  ("DualShell must be used inside <ViewportProvider>"). Tests rely
  on that exact wording.

## [1.0.334] - 2026-05-26

### Added
- `Db` class (`lib/utils/class/Db`) gains a multi-version mode via the
  new `versions: [...]` constructor option. Each entry is
  `{ version, stores, upgrade? }` and lets consumers chain
  `db.version(N).stores(...).upgrade(tx => ...)` calls Dexie-style,
  so existing offline rows can be migrated (column renames, data
  reshape) instead of being silently stranded with `undefined` keys
  on the next user-facing version bump.
- `LOGS_INDEXES` constant is now exported and explicitly marked
  FROZEN in the source. A snapshot test
  (`Db/index.test.js`, "LOGS_INDEXES is frozen") fails on any
  modification, to force the conversation before a change that would
  break every consumer's existing IndexedDB.

### Changed
- `Db` constructor performs defensive validation on its arguments:
  `versions` must be a non-empty array of plain objects with
  strictly increasing `version` numbers, non-empty `stores`, and an
  optional `upgrade` that must be a function. Explicit error
  messages point at the offending entry.
- Passing both `versions` and a non-default `version`/`stores` logs
  a `log.warning` (`versions` wins) instead of failing silently. The
  legacy single-version API (`{ version, stores }` and the bare
  `new Db({ name })` logs-only default) is preserved unchanged.

## [1.0.333] - 2026-05-26

### Added
- `ViewportProvider`, `useViewport`, `DualShell` -- viewport-aware
  rendering primitives promoted from smartInterventions and
  dolipocket. Frozen-for-session detection (mobile vs desktop) via
  `localStorage` + `matchMedia('(min-width: 768px)')`. Optional
  async `onPreferenceChange` callback before reload.
- `DESKTOP_MEDIA_QUERY`, `VIEWPORT_PREFERENCE_KEY` -- public
  constants for consumers that need to align their CSS or tests.
- `ViewportProvider` locale bundle in all 8 languages (en, fr, de,
  es, it, pl, nl, pt).

## [1.0.332] - 2026-05-25

### Added
- `data-testid` hooks on `PhotosUploader` and `SignaturePad` to make
  Playwright/E2E selectors stable.

## [1.0.331] - 2026-05-25

### Added
- Locale keys completed across `de`, `es`, `it`, `nl`, `pl`, `pt`
  bundles to bring them on par with `en`/`fr`.

### Fixed
- `PhotoAnnotator` decorator import path.

## [1.0.330] - 2026-05-21

### Added
- `src/lib/locales/` with 8 locale bundles (en, fr, de, es, it, pl,
  nl, pt) exposed via top-level `locales` namespace. `en` is the
  source of truth, re-imported from each component's `DEFAULT_LABELS`.
- Structural integrity test `locales.test.js` (key shape + ASCII
  punctuation audit) running in CI.
- `labels` prop wired across `UpdatePrompt`, `AboutModal`,
  `BarcodeScanner`, `DataTable`, `DeviceIdentificationComponent`,
  `DevicePicker`, `LoginComponent`, `Map`, `PhotoAnnotator`,
  `ProductCategoryBrowser`, `Stepper`, and form primitives
  (`AudiosUploader`, `Boolean`, `Checker`, `Gps`, `PhotosUploader`,
  `PlainCalendar`, `RadioBar`, `Select`, `SignaturePad`,
  `VideosUploader`, `Files` format).

### Changed
- `DEFAULT_LABELS` of every i18n-aware component switched to English
  as the canonical source of truth (was a mix of French defaults).
  Consumers relying on French fallback strings must now spread
  `locales.fr.<Component>` (or override via `labels`).

## [1.0.328] - 2026-05-21

### Added
- `labels` prop on form primitives (`AudiosUploader`, `Boolean`,
  `Checker`, `Gps`, `PhotosUploader`, `RadioBar`, `Select`,
  `SignaturePad`, `VideosUploader`) and on `Map`, allowing consumers
  to override every user-facing string.

## [1.0.326] - 2026-05-21

### Added
- `useNavigation` now exposes `useParams` from react-router-dom (ported
  from smartInterventions usage).

## [1.0.324] - 2026-05-21

### Added
- `SignaturePad` gains a hidden/popup mode for signing inside a modal
  without disturbing the surrounding layout.

## [1.0.323] - 2026-05-19

### Added
- New `formats/Array` component with default story, plus a `Files`
  format variant.

## [1.0.322] - 2026-05-19

### Added
- `useApi.login` callback `onLoginPersist` (consumer hook on
  `libConfig.api`) -- awaited before writing the user to gst, lets
  the consumer enrich the minimal `baseUser` with persisted
  `settings`/`config`/`versions` before `<RouteGuard>` sees it.
- Sequencing tests for the login flow and an end-to-end build-bundle
  smoke test.

### Fixed
- `Boolean` form component: avoid self-shadowed-global recursive call
  that crashed inside the first hook. Also adds the
  `globalShadowing.test.jsx` static + render guard to prevent the
  regression project-wide.

## [1.0.321] - 2026-05-13

### Added
- New `PlainCalendar` form component (full month grid, controlled).
- `docs/provider.md` and component docs under `docs/` (`about-modal`,
  `address-input`, `array`, `barcode-scanner`, `calculator`,
  `calendar`, `data-table`, `device-identification-component`,
  `device-picker`, `editor`, `fab`, `files-uploader`, `form`,
  `formats`, `gps`, `login-component`, `modal`, `navigation`,
  `offline`, `page`, `panel`, `photo-annotator`, `popup`,
  `product-category-browser`, `route-guard`, ...).

## [1.0.320] - 2026-05-12

### Added
- Print engine (`lib/print/`): `TicketBuilder` (ESC/POS fluent
  builder), `WebUSBPrinter`, `browserPrint` (iframe + window.print),
  `PrintService` (queue + retry, template registry), `usePrintService`
  React binding, plus English `DEFAULT_LABELS`.
- `NumericPad` tactile keypad form component (integer/decimal modes,
  controlled, optional confirm button).
- `useBarcodeScanner` local hook (USB scanner emulating a keyboard,
  Enter-terminated, inter-key < 50ms heuristic).
- `PhotosUploader`: integration test suite.

### Fixed
- `Boolean` form component: render and prop wiring.
- ESLint sweep on stories/tests/decorators across `app/RouteGuard`,
  `others/DebugWarnings`, `others/LoginComponent`, `others/Modal`,
  `others/PhotoAnnotator`, `others/ProductCategoryBrowser`.

## [1.0.319] - 2026-05-12

### Added
- New `SignaturePad` form component (canvas-based, controlled, with
  test suite).
- New `DevicePicker` component for choosing among existing devices.
- `RouteGuard` nested-router test coverage.
- Smoke tests for the built bundle, barrel-export coverage, and
  category-folder layout (`bundleExternals.test.js`,
  `barrelExports.test.jsx`, `categoryFolders.test.jsx`).
- `PhotosUploader`: new prop wiring (4 props added).

### Changed
- Rollup `external`-isation rules tightened in `vite.config.js` so
  the published bundle no longer ships React/Redux/peer deps.

### Removed
- Empty placeholder components from `little/Icon`, `main/Carousel`,
  `main/CarouselItem`, `others/Chart` and others -- they shipped no
  implementation and were noise in the barrels.

## [1.0.317] - 2026-05-08

### Fixed
- `LoginComponent`: persisted-credentials behaviour when
  `sharedDevice` is unchecked (`rememberMe` now propagated correctly
  to `api.login`).

## [1.0.316] - 2026-05-08

### Changed
- `LoginComponent`: opt-out semantics reversed -- the checkbox now
  reads "shared device" (ticked = do NOT remember me, untrusted
  access). Default is unchecked, so the historical "remember me"
  behaviour is preserved for first-time consumers. Payload field
  becomes `rememberMe: !sharedDevice`.

### Added
- `formats/Datetime`, `formats/Duration`, `formats/Files`,
  `formats/Icon`, `formats/Number`, `formats/Signature`: real
  implementations replacing the previous stub modules. Plus
  `formats/index.test.jsx` smoke coverage.
- `little/Button`: extended prop wiring.

## [1.0.315] - 2026-05-08

### Added
- `RoutingAnimationLayout` component (animated route transitions
  using `AnimatePresence`).
- `I18nextProvider` re-exported from the app barrel.

### Fixed
- `RouteGuard`: typo on a route name (was a reversed string), which
  caused the wrong redirect target in some configurations.

## [1.0.314] - 2026-05-08

### Added
- `PhotoAnnotator` component (generic, ported from offlinepropale):
  place markers on a photo, each linked to a consumer-defined
  domain object via a `annotationTypes` registry. Long-press,
  drag, pinch/zoom, list sidebar, read-only mode.
- `PhotoAnnotator`: event-based mode (`onCreate`/`onUpdate`/`onMove`/
  `onDelete` + `initialAnnotations`) alongside the controlled mode;
  optimistic create with rollback on rejection.
- `PhotoAnnotator`: `headlessEditor` flag for types that mount their
  editor without modal chrome (file picker, sub-photo capture, ...).

## [1.0.313] - 2026-05-08

### Added
- `ProductCategoryBrowser` component: fullscreen modal to browse a
  product catalog by category. Modes `select`, `quantity`,
  `quantity-discount`. `multiple` mode with footer cart.
- `createDexieProductCategoryAdapters` helper (Dexie-backed adapters
  matching the offlinepropale schema, with `for_sale`/`tosell`/
  `status_sell` filtering and bulk image join).
- `prefillProduct` prop on `ProductCategoryBrowser` to open directly
  on the confirm step when editing an existing line.

## [1.0.312] - 2026-05-08

### Added
- `RouteGuard`: integrated device-identification flow with the new
  `DeviceIdentificationComponent`. New modes
  `requireDeviceIdentification` and `requireDeviceIdentified`. Device
  modes imply `requireAuth`.
- `DeviceIdentificationComponent`: standalone component for
  associating a physical device via smartAuth's `device` endpoint
  (radio picker of existing devices when `user.deviceOptions` is
  populated, label-only input otherwise).

## [1.0.311] - 2026-05-08

### Fixed
- `LoginComponent` and `useApi.login` / QR pairing path: minor fixes
  on the login button feedback and pairing context propagation
  (commit `d47dadf`, no further detail in the message).

## [1.0.310] - 2026-05-07

### Changed
- `BarcodeScanner` is now wrapped in `ErrorBoundary` to keep scanner
  crashes (camera permission denied, lazy-load failure) from taking
  down the surrounding page.

### Fixed
- `BarcodeScanner`: misc robustness around tear-down on error.

## [1.0.309] - 2026-05-07

### Changed
- `LoginComponent`: scan feedback content moved outside the
  `BarcodeScanner` overlay so the user keeps seeing the form context
  during claim/poll.

## [1.0.308] - 2026-05-07

### Added
- `LoginComponent` props refactor: helper `handleQrScan` is now
  exposed as part of the component contract, with new props to
  customise the claim/poll feedback. Adds idempotence guard against
  double-claim (Android autofocus 409 race).

## [1.0.307] - 2026-05-07

### Added
- `RouteGuard` component: replaces per-project `Public/Private`
  layout wrappers. Modes `requireAuth` / `requireGuest`. Works as a
  router element or wrapping children.

## [1.0.306] - 2026-05-07

### Added
- `LoginComponent`: dedicated "Scan QR" button slot (`scanQrButtonProps`)
  to open the pairing overlay independently of the form submit.

## [1.0.304] - 2026-05-07

### Added
- `LoginComponent`: full Dolibarr-style login form (email + password,
  optional entity Select, "remember me" checkbox) with built-in
  smartAuth QR pairing flow (claim + poll loop, global timeout).
  Ships its own English `DEFAULT_LABELS` and styling slots
  (`containerProps`, `formProps`, `inputProps`, `errorAlertProps`,
  ...).
- `BarcodeScanner` component (fullscreen, lazy-loads `html5-qrcode`,
  manual entry fallback on permission denial, `continuous` mode,
  `formats` filter).
- `useApi` exports for the QR pairing flow: `claimQrPair`,
  `pollQrPair`. On `consumed` status, the user is persisted to
  `gst.local` automatically (trusted-device semantics).
- `LibConfigProvider` `config.app` slot for app-level style/settings
  props.

### Changed
- All "high-level" components (`LoginComponent`, ...) now merge
  consumer-provided `className` with their defaults via `twMerge`,
  to avoid Tailwind conflicts (`gap-4` vs `gap-6`).

## [1.0.302] - 2026-05-07

### Added
- `AboutModal` component: shows app name + version + custom fields
  in a modal, with a manual service-worker update check button.
- Provider-stack integration tests (`ApiProvider`, `ConfirmProvider`,
  `ErrorBoundary`, `GlobalStatesProvider`, `LibConfigProvider`,
  `NavigationProvider`, `Provider`, `ReduxProvider`, `UpdatePrompt`)
  and stories for `SearchableSelect` and `Calculator`.

## [1.0.301] - 2026-04-30

### Fixed
- `form/Form`: rapid repeated clicks on the submit button were
  swallowed; clicks now go through to the underlying handler each
  time.

[Unreleased]: https://gitlab.com/cap-rel/smartcommon/compare/v1.0.333...HEAD
[1.0.333]: https://gitlab.com/cap-rel/smartcommon/compare/v1.0.332...v1.0.333
[1.0.332]: https://gitlab.com/cap-rel/smartcommon/compare/v1.0.331...v1.0.332
[1.0.331]: https://gitlab.com/cap-rel/smartcommon/compare/v1.0.330...v1.0.331
[1.0.330]: https://gitlab.com/cap-rel/smartcommon/compare/v1.0.328...v1.0.330
[1.0.328]: https://gitlab.com/cap-rel/smartcommon/compare/v1.0.326...v1.0.328
[1.0.326]: https://gitlab.com/cap-rel/smartcommon/compare/v1.0.324...v1.0.326
[1.0.324]: https://gitlab.com/cap-rel/smartcommon/compare/v1.0.323...v1.0.324
[1.0.323]: https://gitlab.com/cap-rel/smartcommon/compare/v1.0.322...v1.0.323
[1.0.322]: https://gitlab.com/cap-rel/smartcommon/compare/v1.0.321...v1.0.322
[1.0.321]: https://gitlab.com/cap-rel/smartcommon/compare/v1.0.320...v1.0.321
[1.0.320]: https://gitlab.com/cap-rel/smartcommon/compare/v1.0.319...v1.0.320
[1.0.319]: https://gitlab.com/cap-rel/smartcommon/compare/v1.0.317...v1.0.319
[1.0.317]: https://gitlab.com/cap-rel/smartcommon/compare/v1.0.316...v1.0.317
[1.0.316]: https://gitlab.com/cap-rel/smartcommon/compare/v1.0.315...v1.0.316
[1.0.315]: https://gitlab.com/cap-rel/smartcommon/compare/v1.0.314...v1.0.315
[1.0.314]: https://gitlab.com/cap-rel/smartcommon/compare/v1.0.313...v1.0.314
[1.0.313]: https://gitlab.com/cap-rel/smartcommon/compare/v1.0.312...v1.0.313
[1.0.312]: https://gitlab.com/cap-rel/smartcommon/compare/v1.0.311...v1.0.312
[1.0.311]: https://gitlab.com/cap-rel/smartcommon/compare/v1.0.310...v1.0.311
[1.0.310]: https://gitlab.com/cap-rel/smartcommon/compare/v1.0.309...v1.0.310
[1.0.309]: https://gitlab.com/cap-rel/smartcommon/compare/v1.0.308...v1.0.309
[1.0.308]: https://gitlab.com/cap-rel/smartcommon/compare/v1.0.307...v1.0.308
[1.0.307]: https://gitlab.com/cap-rel/smartcommon/compare/v1.0.306...v1.0.307
[1.0.306]: https://gitlab.com/cap-rel/smartcommon/compare/v1.0.304...v1.0.306
[1.0.304]: https://gitlab.com/cap-rel/smartcommon/compare/v1.0.302...v1.0.304
[1.0.302]: https://gitlab.com/cap-rel/smartcommon/compare/v1.0.301...v1.0.302
[1.0.301]: https://gitlab.com/cap-rel/smartcommon/compare/v1.0.299...v1.0.301
