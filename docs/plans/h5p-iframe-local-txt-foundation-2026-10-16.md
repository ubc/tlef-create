# Iframe Embedder local TXT playback foundation

Date: 2026-10-16. Scope: the existing `H5P.IFrameEmbed 1.0.29` runtime's local TXT playback. This does not register a new AI type or establish normal workflow, Studio conversation, materials/RAG, generic editor Upload, Canvas, or 200% acceptance.

## Promoted basic repair

The FIFTH actual browser run preserved the complete UTF-8/BOM text through strict H5P package validation, permanent import, native Save/reopen and export, but stock `scrolling=no` left the long reading's child scroll position at zero. Native fullscreen painted the default text invisibly on a black backdrop. The repair changes only safe canonical relative `.txt` sources inside the existing local-source branch: `scrolling=auto` and a white iframe background. Remote HTTP-prefix sources, other files, ambiguous paths, source construction/encoding, activity parameters and resizing keep their original behavior. Upstream version remains **1.0.29**.

Promoted files:

- `routes/create/h5p-libs/H5P.IFrameEmbed-1.0/iframe-embed.js`
- `routes/create/config/h5p-runtime-manifest.json`: one scoped CREATE patch record appended.
- `routes/create/config/h5p-library-lock.json`: only the IFrame directory digest changed.
- `scripts/h5p/patches/iframe-local-txt-reading.py`: exact asset/directory/manifest/lock guards; default read-only; unused backup required for apply; rollback on partial failure.
- `tests/h5p-maintenance/test_iframe_local_txt_reading.mjs`
- `tests/h5p-maintenance/test_iframe_local_txt_patch.py`
- `docs/help/h5p-studio.md`: local TXT reading and upload/AI boundaries.
- `routes/create/__tests__/unit/helpKnowledgeService.test.js`: two bilingual retrieval cases.

Asset SHA-256: `4f94726b78467c4a39f85fe42d7f954c4cb9b595ebdb8d6364da530d2a816e83` → `91413b4846d54ce94333fd942ee67a2751a0a695a6df5a30e86dee04995c5b6d`.
Directory SHA-256: `7b47ccb006b99071e2c0d25c8a55be49050a86d0a4ce81742cf7fe865ded1adb` → `3020548771f412275c00866964f8574ba85572357b095ec43dc473ff49806180`.

The canonical promotion receipt is `output/h5p-remaining-types-audit/iframe-local-txt-runtime-promotion-first/receipt.json`, SHA-256 `406f64931ce4e8632ac0cd5972613e6d9cacca038a837147124bdebff9cba0c2`. Its unused backup preserves exact pre-apply bytes. The previously promoted AR bundle, AR provenance record and AR lock entry remain unchanged.

## Verification

| Check | Actual result |
| --- | --- |
| Canonical default runtime VM regression | 43 passed; no dependency on output candidates |
| Canonical default checksum/apply/rollback regression | 13 passed in disposable fixtures |
| Whole `h5pLibraryAssets.test.js` | 10 passed |
| Whole `helpKnowledgeService.test.js` | 369 passed, including two new TXT cases |
| Scoped `git diff --check` | Passed |
| Maintenance inventory with lock verification | Exit 1 for historical `Core/Editor runtime` aggregate drift only; all library digests, including IFrame, match |

The inventory's actual h5p-core digest differs from the old aggregate lock pin; the editor digest matches. This repair preserves both aggregate pins and does not regenerate that historical baseline. The scoped runtime and lock change introduce no library drift.

SEVENTH preserved actual report: `output/h5p-remaining-types-audit/txt-browser-foundation-first-901321d197e34ea5aab8d30702744708/report.json`, SHA-256 `86a17cb00eb3c34e46004b4b2c83fce38e2a94490f52cc1741334e7c0bcaaced`.

Its first six 100% cases pass: native/opaque short at1280 and native/opaque long at1280/320. Ordinary and fullscreen PNGs show readable text on white with complete tails. Correct macOS document navigation reaches observed top zero and the actual document end; mobile ordinary PageDown uses28 real inputs. Exact source/runtime bytes and zero errors/external requests are checked. Cleanup is verified; one Chrome close promise timed out before the existing after-exit owned-stdio fallback completed. No app ports, MongoDB, Qdrant or provider calls were used.

## Pending 200% proof

SEVENTH stops at ordinary native desktop pinch200: actual scale is approximately2, but the native visual viewport is panned60 CSS pixels right, clipping the tail's left prefix. Native fullscreen resets that zoom to1. A readable 100% fullscreen image is not200% proof. The failed matrix and all earlier failed reports remain intact.

EIGHTH is source-only until separate root review and actual GO. It uses the promoted canonical runtime, preserves strict simultaneous whole-range/ancestor bounds at100%, and uses bounded native touch pans at200%. Every Unicode code point (including a whole emoji surrogate pair) and every observed tail line needs complete layout-box coverage in an actual viewport sample; partial glyph intersection does not count. Each contributing sample has a PNG and native-input/visual-viewport evidence. Wide lines on a160 CSS-pixel mobile visual viewport may require multiple horizontal views. No CSS, scroll-position or visualViewport assignment is allowed.

After real fullscreen entry, EIGHTH re-pinches and requires actual200% for every200% coverage sample. Fullscreen zoom that cannot be retained remains pending. Native Escape exit remains a separate diagnostic. Painted text must be reviewed in the contributing PNGs; geometry alone does not establish it. The zoom test is native visual pinch, not text-reflow certification.

Prepared EIGHTH artifacts: `output/h5p-remaining-types-audit/run-iframe-txt-browser-foundation-eighth.mjs`, `iframe-txt-browser-foundation-plan-eighth.json`, and `iframe-txt-browser-foundation-readiness-eighth.json`. The readiness record binds the exact driver/helper/plan hashes, canonical promotion and pure coverage proof. No EIGHTH browser has run.

## EIGHTH actual result and frozen boundary

EIGHTH ran once against the promoted canonical runtime. Report: `output/h5p-remaining-types-audit/txt-browser-foundation-first-a645c01eaebf4ac7b63afb49d3a95647/report.json`, SHA-256 `d255a166f76fba554423b3e9bd365ce9f6064f0f19ffd66b5393e53fe01cc466`. All851 bound source files remain exact. No runtime/manifest/source parameters changed during execution.

The first six100% cases pass again, including native/opaque1280/320 and full-screen keyboard access. Their12 ordinary/fullscreen PNGs are byte-identical to previously reviewed images and show complete readable tails on white.

Ordinary native desktop pinch reaches actual scale approximately2. A native touch scroll gesture with X distance128 moves the observed visual viewport's left offset60→0;16 trusted touch events are retained. PageDown, document End and wheel stages each cover all40 tail Unicode code points (41 UTF-16 units) and its one observed line at actual2x. All three contributing PNGs were viewed: the entire English/CJK/café/emoji tail is readable on white. Other long lesson lines remain wider than that visual viewport; this is tail-access evidence, not complete-body200% coverage or reflow certification.

The run stops at the first native fullscreen re-pinch: requested factor2, observed scale1 before and after. It therefore does not pass200% fullscreen. Opaque desktop200% and both mobile200% cases are unexecuted. Native Escape remains a separate unsuccessful diagnostic in the first six100% profiles; the failed fullscreen200% phase stops before another Escape. This evidence does not establish AI generation, normal workflow, materials/RAG or external-host acceptance.

Cleanup is verified: owned Chrome exited, listener and sockets closed, temporary files absent. The existing5s Chrome-close promise timed out; its after-exit owned-stdio fallback resolved. No8051/8092, database/vector service or provider calls occurred. EIGHTH source/plan/readiness, the first-failure report and all earlier attempts are frozen. No NINTH or automatic retry is planned; further200% fullscreen work requires a separately justified scope.
