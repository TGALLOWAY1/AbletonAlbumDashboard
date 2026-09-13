# MacroMap catalog coverage — 2026-09-12

**58 parameter records across five partial Ableton audio-effect definitions.** Every instance pins its complete definition snapshot. All definitions use revision `2026-09-12.1`, with scope “Live 12 online manual; minor build unknown.” No complete-device denominator is claimed.

| Product | Records | Included controls / scope |
|---|---:|---|
| Utility | 4 | Gain, Mono, Bass Mono, Bass Mono Frequency |
| Auto Filter | 6 | Freq, Res, Pitch, Control, LFO Rate (Hz), LFO Time (seconds); declarative filter and time-mode availability |
| Saturator | 4 | Drive, Output, Dry/Wet, Bass Shaper Threshold; curve-dependent threshold availability |
| EQ Eight | 32 | Eight Stereo-bank bands, each with Band On, Freq, Gain, Q; band-active/filter-type conditions. L/R and M/S banks are explicitly outside coverage. |
| Roar | 12 | Six global/input/output controls, plus Shaper Amount, Shaper Bias, Filter Frequency for each of two Serial stages. Other internal routing-stage sets are explicitly outside coverage. |

Evidence: [Ableton Live 12 Audio Effect Reference](https://www.ableton.com/en/manual/live-audio-effect-reference/), sections 28.2, 28.15, 28.33, 28.34, 28.40, re-read 2026-09-12. Source fields, section, date and scope are stored per parameter and visible in the mapping editor. Manufacturer manuals/images are not bundled as device screenshot assets.

## What is known

Utility Gain's special negative-infinity endpoint and +35 dB maximum, Bass Mono Frequency's 50–500 Hz domain, the documented switches' boolean domains, and Saturator Bass Shaper Threshold's −50–0 dB domain. Some parameter units and availability conditions are documented; other numeric domains remain partial. Configuration choices describe documented modes without asserting those choices are host-mappable.

## What remains unknown

- **0 host-mappability tests; 0 native preview adapters; all factory defaults unknown.** No exact Live minor/build compatibility certification.
- Numeric bounds/units absent from the reviewed prose stay null. In particular Auto Filter Freq units and bounds are not certified here; the Hz/kHz parser regression uses an explicitly synthetic numeric fixture, not an inferred catalog range.
- Native curves, enum switch thresholds, and mode-dependent host parameter exposure need an identified Live installation and test procedure. User-selected linear/log previews are labelled approximate; otherwise previews show endpoints/progress only.
- Repeated EQ bands and Roar Serial stages have stable parameter IDs. Hosted plugin/module addressing is reserved in the schema but unsupported module paths are rejected, not silently redirected.
- Minimal Audio, Xfer/Serum 2 FX, and Kilohearts expansion (M8) remains deferred. No vendor tabs or compatibility claims are shipped. Custom definitions can use the shared screenshot/mapping workflow and add numeric, stepped, boolean, or enum parameters; they remain user-entered evidence.

## Next evidence work

Identify the user's exact Live/device/plugin versions; inspect genuine UI units and bounds; test host parameter exposure and native normalized transfer behavior; then create a new immutable catalog revision and an explicit upgrade/review workflow. Do not silently replace existing snapshots.
