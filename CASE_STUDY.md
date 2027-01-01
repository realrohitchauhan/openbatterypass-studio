# OpenBatteryPass Studio: case study

A browser tool that creates and checks EU battery passport data, with label and web exports. Nothing is uploaded.

## Problem
- The label PDF replaced a Chinese model name with "Model (EV) [UTF-8]". A physical label showed the wrong product information.
- A blank form already had chemistry NMC811, carbon class B, category EV and status original filled in. A user could declare these without ever choosing them.

## Before and after: blank form
| Before | After |
|---|---|
| ![](images/before-blank.png) | ![](images/after-blank.png) |

## Design decisions
1. **Empty until chosen.** Compliance values have no default; dropdowns start at "—".
2. **Stop rather than substitute.** If the label font cannot print the text, no label is made.
3. **Keep the rest of the export.** The ZIP still contains the HTML and JSON-LD with the full text, plus a note explaining the missing label.

## How it was verified
`npm run verify` passes (75 tests). The blank form was checked in headless Chromium.

## What AI did
AI (Claude) found both problems, made the design decisions, wrote the code and test changes and drafted this document.
**Verification & review:** Reviewed the blank-form defaults and label Unicode guard diff, verified `npm run verify` passes (75 tests), and opened PR for merge.

## Known limits
- Chinese labels are still not supported. That needs an embedded Unicode font.
- German umlauts still print as "ae", "oe", "ue" on the label.
- Forms already saved in the browser keep their old prefilled values.
- Not tested with real users or by a compliance expert.
- Tests that expected the old placeholder were changed to expect the new behaviour.
