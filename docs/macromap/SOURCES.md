# MacroMap — primary sources and verification boundaries

**Consulted:** September 12, 2026. Recheck relevant documentation while implementing. This source list is not a compatibility certification or a complete parameter catalog.

## S1 — Ableton: Instrument, Drum and Effect Racks

URL: `https://www.ableton.com/en/manual/instrument-drum-and-effect-racks/`

Use for rack macro concepts, mapping ranges and inversion, macro naming/display behavior, and variations. Record the applicable target Live version when testing. This handoff makes a specific product choice of an 8×2 overview and stable macro identities; those UI/data-structure decisions are requirements, not claims that every Live view uses the same internal representation.

## S2 — Ableton: Live Audio Effect Reference

URL: `https://www.ableton.com/en/manual/live-audio-effect-reference/`

Primary starting point for stock audio-effect definitions. The plan consulted Auto Filter, Utility, Saturator, and Roar descriptions. Exact default values, complete host-mappability, and native normalized transfer curves were not fully validated. Do not label fields tested in Live from this document alone.

## S3 — Minimal Audio: Cluster Delay

URL: `https://manual.minimal.audio/core-effects-manual/effects/cluster-delay`

Use for documented control meanings, grouped parameters, and time/configuration modes. It does not establish a completed tested MacroMap adapter.

## S4 — Vite: Getting Started

URL: `https://vite.dev/guide/`

Use for a new React/TypeScript project setup and the current supported runtime/build workflow. Prefer the selected repository’s existing stack when appropriate; do not copy stale installation commands blindly.

## S5 — Dexie: React tutorial

URL: `https://dexie.org/docs/Tutorial/React`

Use for IndexedDB-backed React persistence patterns. MacroMap’s entity design, transactions, import semantics, and conflict handling are application requirements to implement and test.

## S6 — MDN: Storage quotas and eviction criteria

URL: `https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria`

Use to understand browser-storage limits and persistence risks. Do not promise local browser data is an automatic cloud backup or permanently immune from eviction.

## S7 — Playwright: Emulation

URL: `https://playwright.dev/docs/emulation`

Use for browser/device viewport, touch, and related automated emulation. Record real-device testing separately.

## S8 — OpenAI: Custom instructions with AGENTS.md

URL: `https://developers.openai.com/codex/agent-configuration/agents-md`

Use for repository-level coding-agent guidance. Merge with existing instructions, keep guidance practical, and leave detailed product requirements in linked documents.

## S9 — OpenAI: Using PLANS.md for multi-hour problem solving

URL: `https://developers.openai.com/cookbook/articles/codex_exec_plans`

Use for the living execution-plan approach. The milestone sequence in this handoff is specific to MacroMap, not copied from a generic template.

## S10 — Xfer: Serum 2 product

URL: `https://xferrecords.com/products/serum-2`

The product page was accessible. The direct online manual endpoint below was not retrieved successfully during preparation:

`https://xferrecords.com/manual/serum-2/docs`

Obtain current official documentation or legitimate installed-product evidence before marking exact Serum 2 FX controls, module structure, ranges, or Live parameter exposure as supported. The schema’s nested-module extension is a design requirement, not evidence of a verified particular standalone FX build.

## S11 — Kilohearts: Essentials / Snapins documentation

URL: `https://kilohearts.com/docs/snapins`

Use for effect definitions and distinctions between modules hosted inside Kilohearts products and individual plugin usage. Verify specific host-exposed parameters and target versions rather than assuming every internal control maps identically in every context.

## Research discipline

Do not bulk-copy manufacturer manuals into the repository. Record concise facts, provenance, and test fixtures. A field marked unknown is preferable to a plausible but unsupported default. Do not scrape paid downloads, bypass authentication, bundle plugin binaries, or distribute manufacturer screenshot libraries without a suitable basis.
