# Changelog

All notable changes to this kit. Versions follow [Semantic Versioning](https://semver.org/); template names and variables are the public API.

## [Unreleased]

### Added (cards)
- `kit-chat-card` (`cards/kit-chat-card.js`): full-page glass chat with Home Assistant Assist (pipeline with streamed replies, or a conversation agent), conversation id kept across turns, suggestions, New chat. First JavaScript card in the kit; plain ES2017, no dependencies.

### Added (kit-chat-card 0.2.0)
- Mic button (voice turns through the pipeline's STT and TTS; the reply is also spoken; option `voice: false` hides it).
- 0.2.1: the mic always shows with a pipeline. Without an in-page microphone (not a secure context, e.g. the iOS app on `http://` LAN), it opens HA's own Assist (`assist` action, that pipeline, `start_listening`), which the mobile apps record natively.

### Fixed
- `kit_schedule` editor: taps on touch screens (iPhone/iPad) did nothing because button-card cancels `touchend`; the editor now keeps touch events to itself.

### Added
- `kit_expander`: header row of a collapsible group (count line such as "2 of 3 on", chevron); open state in an `input_boolean`, group cards use per-card visibility.
- `kit_reminder_row`: one reminder as a row (text, next time · repeat · speaker, trash icon); tap deletes it after a confirm. Row 0 shows a placeholder when the list is empty.
- `kit_refresh`: "Refresh now" row that runs a script, spins while it runs and shows the last update time.
- `kit_schedule`: `edit` variable, a pencil that turns the tile into a schedule editor (time pickers, − / + per range, add / delete, other times; autosave through a configurable action; overlap check).
- `kit_schedule`: weekly heating schedule tile (period pills, active highlighted, base temperature, optional manual / schedule status line).
- `kit_heat_room`: `status` variable, a status text sensor shown on the label line instead of "Next: …" (orange when its `mode` is `manual`).
- `kit_youtube_header`, `kit_youtube_row`: YouTube search status line and result rows for a speaker pop-up (tap plays the audio on that speaker; needs the `yt_audio` integration and a Music Assistant player).
- `kit_toggle`: on/off control as a row (light, switch, input_boolean), for pop-ups.
- `kit_setpoint`: number setting with − / + as a row (`number.*`, `input_number.*`), for pop-ups.
- `kit_appliance`: `popup` (tap opens a bubble-card pop-up instead of the history graph), `toggle` / `toggle_icon` / `toggle_color` (round quick button, e.g. oven light), `alert` / `alert_text` (red status pill driven by a helper), progress bar while active.
- `kit_banner`: coloured pop-up header with big numbers side by side.
- `kit_value`: square info tile (icon, name, big value), two per row in pop-ups.
- `kit_toggle`: `square: true` for a square tile with a big On/Off, matching `kit_value` height.
- Theme: icon colours for HA's own pages in both modes (sidebar icons, area and tile icons, summary colours); dark mode no longer keeps HA's light-mode icon tokens (navy icons on navy).

### Changed
- `kit_appliance` layout: status pill top right, quick button beside the value; binary sensors on the label line use HA's wording (Open / Closed instead of on / off). Existing configs keep working.
- `kit_appliance`: fixed grid rows, icon top left, label line and progress bar always reserve their space, so appliance tiles in one row are the same height.

### Fixed
- `kit_appliance`: `alert_text` default is now empty, so the `Alert` fallback for `alert_states` shows (it was always `Done`).

## [0.1.0] - 2026-11-07
First public release.

### Added
- Theme `glass` with dark and light modes; all design tokens as `--kit-*` variables, plus HA variables so core cards, top bar, sidebar and bubble-card footer match.
- Templates: `kit_tile` (base), `kit_button`, `kit_spacer`, `kit_heat_room`, `kit_sensor_room`, `kit_heat_overview`, `kit_appliance`, `kit_weather`, `kit_media`, `kit_stats`.
- `tools/build_ui.py`: inlines the templates into one dashboard for UI mode.
- Examples `minimal.yaml` and `full.yaml`; docs for components, design system, layout and new components; interactive layout mockup.
- CI: yamllint and a build of every example.
