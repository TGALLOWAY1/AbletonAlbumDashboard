# MacroMap — domain and persistence contract

This is a design contract, not generated production code. Implement runtime validation and migrations alongside TypeScript types. Do not assume that compile-time types validate imported JSON.

## 1. Identity and ownership

| Entity | Identity and responsibility |
|---|---|
| Rack | User-owned project UUID; title, notes, revision, timestamps, 16 nullable slot references, ordered device references, and owned records. |
| Macro | Stable UUID; descriptive settings, default normalized value, current preview value. No authoritative slot number inside the object. |
| DeviceDefinition | Immutable catalog key and revision, vendor/product/version scope, parameter definitions, configurable modes, evidence. |
| DeviceInstance | User-created UUID, rack ownership, definition revision/snapshot, nickname, configuration, planned enabled state, image references, optional parent module relationship. |
| ParameterDefinition | Stable ID within a definition revision; labels, type/domain, conditional variants, mapping evidence, and preview adapter metadata. |
| Mapping | UUID linking one macro UUID to one target address, with two endpoint specifications, notes, and preview preference. |
| Variation | UUID, rack ownership, name, macro-ID-to-normalized-value map. Does not duplicate mappings or device configuration. |
| ImageAsset | UUID/content hash, MIME type, dimensions/orientation, byte size, display Blob, thumbnail Blob, revision. |
| ScreenshotPin | UUID, image revision, device/parameter target address, normalized x/y, review state. |
| BuildCheckpoint | Step key, checked state, completion timestamp, and content fingerprint of the instruction that was checked. |

A rack has exactly sixteen ordered slot entries. Each is either null or a macro UUID. Every macro owned by that rack appears in one and only one slot. A display position is computed from the slot index plus one.

The selected tab, editor draft, transient slider gesture, and hovered drop target are UI state, not duplicated authoritative project records.

## 2. Representative value contracts

```ts
type EntityId = string;
type NormalizedValue = number; // Runtime validator: finite, 0 <= value <= 1.

type ParameterValue =
  | { kind: 'number'; value: number }
  | { kind: 'boolean'; value: boolean }
  | { kind: 'option'; optionId: string }
  | { kind: 'special'; token: 'negative-infinity' };

type EndpointSpec =
  | { kind: 'explicit'; value: ParameterValue }
  | { kind: 'inherit'; bound: 'minimum' | 'maximum' }
  | { kind: 'unresolved'; note?: string };

type TargetAddress = {
  deviceInstanceId: EntityId;
  moduleInstancePath: EntityId[]; // Empty for a top-level effect.
  parameterId: string;
};

type MacroMapping = {
  id: EntityId;
  rackId: EntityId;
  macroId: EntityId;
  target: TargetAddress;
  atMacroMinimum: EndpointSpec;
  atMacroMaximum: EndpointSpec;
  previewPreference: 'native-if-tested' | 'approximate' | 'endpoints-only';
  approximation?: 'linear' | 'log-positive';
  notes?: string;
};
```

Runtime validation must reject NaN and positive/negative numeric infinity. The explicit special-value token permits deliberate serialization of the negative-infinity label without silently converting it into JSON null.

Enums use stable option IDs, not raw array indices or translated display labels. Booleans retain their type. Numeric values use canonical units; formatted strings are presentation, not storage.

## 3. Definition evidence and state

Maintain separate evidence for a parameter’s existence/label, type/unit, domain, default, availability, host-mappability, and transfer curve. Do not flatten these into a single `verified: true` flag.

A source entry identifies its type (manual, official documentation, observed UI, or host test), source locator, date checked, exact version scope where available, which fields it supports, and relevant test notes. An official URL alone is not evidence that every field was read or tested.

A definition may contain documented parameters whose host-mappability is unknown. Display that distinction and carry it into build warnings. A user correction creates a custom override/snapshot rather than mutating a bundled vendor definition.

Separate visibility, enabled state, and mapping capability. A parameter that is visible but inactive in a given mode is not the same as a nonexistent parameter or an unmappable control.

Use declarative, validated configuration conditions or whitelisted app adapters. Imported definitions must never execute JavaScript or arbitrary expressions. Unknown adapter identifiers degrade to endpoints-only behavior, not guessed native behavior.

## 4. Pinned definitions

Each device instance pins a definition revision or an equivalent immutable snapshot. Updating the catalog must not change existing legal bounds, labels, defaults, or inherited endpoints without an explicit migration/review.

Catalog upgrades are a separate user action with an impact preview. Keep the old snapshot until the upgrade is accepted and recoverable. An imported design remains readable when the bundled catalog no longer includes its original revision.

Do not call the currently downloaded Ableton web manual a particular minor build without evidence; record the documented scope and unknown version fields honestly.

## 5. Commands and atomicity

Expose command/service functions rather than mutating records from individual components:

```text
createRack / renameRack / duplicateRack / deleteRack
createMacro / updateMacro / clearMacro / moveOrSwapMacro
setMacroPreview / setMacroDefault
addDevice / updateDeviceConfig / reorderDevice / duplicateDevice / deleteDevice
createMapping / updateMapping / moveAssignment / deleteMapping
attachImage / replaceImage / placePin / movePin / deletePin
saveVariation / recallVariation / overwriteVariation / deleteVariation
setBuildCheckpoint
exportDesign / exportBackup / validateImport / importAsCopy
undo / redo
```

Each command validates the resulting domain state and commits related changes together. A destructive command returns a preflight impact summary before confirmation. Undo restores relationships and required asset references, not just visible text.

Preview gestures can update ephemeral UI immediately, but durable state has one serialized commit path. Finish gestures cleanly on pointer cancellation and navigation. Show save failures; never silently report success after a failed write.

Use an expected rack revision for write conflict detection inside a transaction. Preserve the losing tab’s draft and offer reload/reapply choices. Never rely on a stale in-memory mirror for cross-tab overwrite decisions.

## 6. Required invariants

- Sixteen slots, no repeated macro ID, no orphan macro in the rack.
- Every mapping macro exists in the same rack.
- Every mapping target resolves to an instance and the pinned definition or explicit custom definition.
- At most one active assignment per canonical target address in the core planner.
- Repeated products and repeated hosted modules have distinct instance IDs.
- Each referenced asset exists or is represented by an explicit missing-asset state after import.
- Pin coordinates are finite and within 0–1, with an image revision and target address.
- All stored normalized macro/variation values are finite and in range.
- Invalid or mode-incompatible mappings remain recoverable review items, not silently altered data.
- Derived counts, slot numbers, current parameter previews, and build instructions are not separately authoritative stored copies.

## 7. Duplication and import semantics

A rack duplicate or import-as-copy remaps rack, macro, device, module, mapping, variation, and pin IDs consistently. Preserve immutable catalog IDs/revisions. Assets can be content-addressed and shared internally, but deletion must account for all references and undo history.

A macro duplicate does not automatically clone assignments to the same target instances. A device duplicate has independent target IDs; copying its assignments, when explicitly requested, is safe because its targets are new.

Import is staged, validated, summarized, and committed atomically. Never update the existing rack merely because the imported JSON contains the same UUID. Overwrite/merge is outside the initial import flow.

## 8. Build-step fingerprints

Compute a stable fingerprint from the instruction-relevant data: target identity and readable path, applicable configuration, definition revision, endpoint specifications/resolved values, and destination macro position/name. Preserve checked state only when its corresponding instruction still matches.

Variation edits affect variation instructions, not unrelated mapping checkboxes. Device order affects chain-assembly instructions. Simple changes should not reset the entire build indiscriminately.
