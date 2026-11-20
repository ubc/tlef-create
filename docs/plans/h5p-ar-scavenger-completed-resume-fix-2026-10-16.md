# AR Scavenger completed-exercise resume repair

The CREATE-local repair keeps the installed upstream **H5P.ARScavenger 1.4.1** version. It changes learner-state handling only; AR Scavenger remains manual-only and gains no AI registration in this change.

The stock player restored completed child answers and scores but lost the parent marker-completion flags. The reproduced case saved a genuinely completed first exercise through native automatic state POST, restored that exact state through the SDK, and answered the second exercise. The score reached 2/2 while the native evaluation control stayed disabled.

The repaired state remains an array with the original first N child-state entries unchanged. One final versioned metadata entry records actual parent completion and ordered marker/child identities. The new reader validates this entry and restores completion only for native registered task children, after all eager children instantiate. It does not infer completion from points or answered-state snapshots. Legacy arrays still restore child answers without inventing missing parent completion. Reused sources remain valid; reordered or mismatched identities cannot restore these completion flags.

Only the AR bundle, its appended local-patch provenance and its library lock digest changed. The descriptor, semantics, media, scoring, question keys, other libraries and upstream version remain unchanged. The guarded patch requires exact source hashes, unique replacement anchors and an unused rollback backup. The lasting VM test reconstructs the exact stock bundle from guarded reverse anchors and verifies its complete source digest; it needs no output-only fixture.

Validation completed:

- **39** lasting VM cases cover stock compatibility, unchanged child-state prefixes, native task registration, completed wrong answers, partial answers, reset, legacy state, reused/reordered identities and malformed metadata.
- The complete `h5pLibraryAssets.test.js` suite passed **10/10** tests. These and the VM cases are 49 cases across two commands, not a single Jest run.
- All library inventory digests match the lock, including the repaired AR directory. Global `--verify-lock` still exits 1 for the exact historical Core/Editor drift already recorded before batch 14; this repair did not rebaseline it.
- A fresh isolated browser run completed four native foundation profiles in 172.8 seconds: opaque permission denial; 1/2 → native Retry → 0/2 → 2/2; completed-state automatic POST → SDK preload → restored parent completion → remaining exercise → native 2/2 evaluation; and model-marker recognition with native GLB mesh loading. Its served runtime bytes exactly match the canonical bundle.
- 5,784 runtime/configuration/tool/test inputs stayed unchanged during post-promotion checks. All owned Chrome, listener, socket and temporary resources were cleaned up.

The model profile proves recognition and a loaded native mesh, not visible model rendering or a captured `model-loaded` event. Physical camera reliability, application permission/grading integration, learner-state persistence in an external host, full editor authoring, RAG and AI workflows remain separate acceptance scopes. The earlier failed and interrupted foundation attempts remain retained.

Recorded evidence:

- Canonical bundle SHA-256: `31f928198aee7973256a532800bd207e61c47340f6600505a0673d291fa997d1`.
- Guarded five-path promotion: `output/h5p-ar-preparation/canonical-runtime-promotion-first/receipt.json`, SHA-256 `f1b73f1d9dc10aec2e9a25b8a78447e3102b6476a021b27ffed302543c54cf08`.
- Post-promotion verification: `output/h5p-ar-preparation/canonical-runtime-validation-first/verification.json`, SHA-256 `d56405a30489985b98ccab623717c52c0c0eb799e4e3b1815e7c9e6f8becfaaf`.
- Browser foundation: `output/h5p-ar-preparation/native-foundation-candidate-second-fc48ee3c14454226819ad892ff68b81f/report.json`, SHA-256 `fbeb8c19c552d4c528391ad831525bf274a5b02a306ff002c5da921c643d77c0`.
