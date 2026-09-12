# MacroMap — device catalog implementation guide

## 1. The catalog is product data

Build a small, evidenced catalog before expanding it. User trust depends on distinctions between a real parameter, a documented range, a factory default, an exposed host parameter, and a calibrated preview. These are different facts.

Do not mine the mockups for parameter values. Do not use OCR as the catalog-generation pipeline. The current handoff does not include a fully verified device database; implementing and reporting that database is part of the work.

## 2. Evidence workflow for each device/version

1. Locate official documentation and record the device/product scope, relevant sections, and date checked.
2. Enumerate parameter names and functional groups, distinguishing device controls, configuration menus, momentary actions, and host-specific options.
3. Record only evidenced types, units, bounds, options, and defaults. Missing information remains null/unknown, not an inferred common range.
4. Identify modes that change visibility, meaning, unit, legal domain, or mapping capability.
5. When an actual target-version Live/plugin installation is available, verify which controls can be mapped, inspect relevant host exposure, and test endpoints/intermediate values. Record the exact version and method.
6. Add fixtures and regression tests for every conditional or nontrivial parameter.
7. Publish coverage and unresolved fields. A device can be offered as partial without pretending its full control surface is supported.

Manual access is sufficient to establish documented facts, not every host-behavior fact. No access to a plugin or its manual is permission to guess.

## 3. Evidence states

Track evidence at field level. The UI can summarize it using these human-readable concepts:

| Label | Meaning |
|---|---|
| Documented | The displayed fact is supported by official documentation. |
| Tested in Live | The stated host behavior was actually checked in an identified setup/version. |
| Needs verification | Relevant information is incomplete or incompatible with the chosen configuration. |
| Custom | Entered/overridden by the user and not represented as manufacturer-verified. |
| Approximate preview | The app is showing an illustrative mapping curve, not guaranteed native behavior. |

Never upgrade a whole device to “Tested in Live” from one tested parameter. Report counts with a real denominator only when the underlying inventory is actually known; otherwise use “partial coverage” and list supported parameters.

## 4. Ableton priority

Start the first usable workflow with **Utility, Auto Filter, and Saturator**, then add **EQ Eight and Roar**. Expand further stock audio effects after the shared workflow is stable.

Test these modeling challenges rather than hard-coding all controls as percentages:

- Utility: distinct switches and numeric controls; special-value handling for Gain; alternate operating modes.
- Auto Filter: mode-dependent labels/domains and time-mode-dependent units.
- Saturator: mode/configuration-dependent controls and separate input/output/mix concepts.
- EQ Eight: repeated per-band parameter groups, explicit band identity, and inactive-band handling.
- Roar: repeated stages and routing-dependent parameter groups; preserve stage identity in parameter addresses.

The manual documents Utility’s Bass Mono Frequency as 50–500 Hz and Gain reaching negative infinity; these are good regression cases for metadata and special values [S2]. Do not generalize those facts to other devices or versions.

Do not represent Ableton instruments such as Wavetable as stock audio effects. Instrument definitions can be a later catalog category; freeform/custom planning remains possible without falsely classifying products.

## 5. Minimal Audio expansion

Prioritize Cluster Delay and Morph EQ; then add the other effects the user actually uses. Keep each product/version explicit. Where a product appears both as a standalone plugin and inside another host, preserve that context.

Cluster Delay’s manual distinguishes Free time from tempo-synced time and describes additional effect/tap controls [S3]. Model those domains and configuration dependencies, not a generic Time slider with one fixed unit.

Do not copy a product list from an old mockup and mark all items complete. Add each definition through the same evidence workflow.

## 6. Xfer / Serum 2 FX expansion

Confirm the actual target product/build and the way its effects are exposed to Live before certifying support. The official Serum 2 product page was available during plan preparation, but the direct online manual endpoint was not successfully retrieved; exact FX parameter coverage remains unverified in this handoff [S10].

The schema must accommodate **host instance → module instance → parameter** where appropriate. Two identical effect modules must not share identity just because they have the same name. Reordering modules must not make a mapping point at a different module silently.

Do not display an internal FX module as a separate loadable VST/AU unless that is actually how the verified target product works. Record UI labels and exposed host-parameter names separately. When a module's parameter is unavailable to the host, keep it as a planning note or mark the build step as requiring a different implementation.

Do not block the working Ableton app while waiting for Xfer documentation. Use a labeled custom definition for an unverified product without presenting it as official.

## 7. Kilohearts expansion

Prioritize Filter, Formant Filter, Distortion, Gain, and selected modulation/space effects according to actual usage. The official documentation describes snapins used inside hosts and as individual plugins [S11]. Preserve host and standalone context and verify mapping exposure separately.

For hosted modules, reuse the same stable module-address design needed for Serum-style effect racks. Do not build a second vendor-specific mapping editor.

## 8. Preview adapters

A legal range is not proof of a transfer curve. Record native adapter evidence separately. For a calibrated numeric adapter, store/implement a deterministic conversion between normalized host position and physical value; test endpoints, midpoint, representative interior positions, and inversion.

When native conversion is unknown, default to endpoints-only. An opt-in illustrative linear/logarithmic preview must say approximate. Never choose a log curve merely because the unit is Hz, or invent an enum-switch threshold and call it native.

Do not run executable code loaded from catalog JSON. Resolve whitelisted adapter IDs in the application. Unrecognized adapters downgrade safely.

## 9. Catalog status report

Maintain `docs/CATALOG_STATUS.md` with:

```text
Vendor / Product / Version scope
Definition revision
Supported parameters and configurations
Field-level missing information
Host-mappability tests performed
Preview adapters tested
Sources and last check
Known limitations
Next concrete verification action
```

A useful expansion acceptance test is that a new vendor's ordinary numeric parameter can be added to a catalog fixture and appear in the existing selector, mapper, preview, and build sheet with no new page components.
