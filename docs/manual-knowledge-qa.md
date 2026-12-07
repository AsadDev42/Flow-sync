# Browser control audit: Files, SOPs, Video, and AI

Baseline: GitHub Pages demo code from `48dd2bf`, run locally in clean Chromium profiles. All uploads, members, documents and messages were fictional. No real capture, hosted account, or connected AI provider was used.

| Surface | Controls exercised | Result |
| --- | --- | --- |
| Files | Grid preview and Close, New → Create Folder, Folder Name and create, folder card click/keyboard, All Files breadcrumb, List view and pressed state, direct authorized file link and foreign-workspace not-available state | Passed at phone and desktop widths |
| Files list | Tap or keyboard-activate the PDF filename; read title and metadata at 320px; switch Name sort and verify actual order in both directions | Baseline: filename was inert and its visible width at 320px was 30px of a 191px label. Fix: previewable titles open directly, mobile rows keep metadata under the filename, and direction is operable in the toolbar. |
| SOPs | Search and clear, phone category selector and desktop category button, scoped reader URLs, set owner/due date, mark reviewed with next date, reload, edit revision, Needs review filter, overdue state and member restriction | Passed at phone and desktop widths |
| SOP card | Read via keyboard and actions menu as independent controls | Baseline: action button was inside a card with the button role. Fix separates native Read and menu controls, retains the card hit area, and associates the new-document Category label with its picker. Delete → Cancel no longer leaves the page pointer-locked because only the confirmation dialog is modal. |
| Video workspace | Upload a generated MP4 in Files, recording search/clear, card play including metadata and focus/touch overlay, Close, downloaded filename, copy/paste workspace link, delete then Cancel | Passed at phone and desktop widths |
| AI Assistant | Ask calendar question, synthetic source unavailable, truthful partial summary, recover source, verify empty answer only after confirmed empty query | Passed at phone and desktop widths |

Open coverage: mutually authenticated hosted workspace tests, real OS/browser screen and camera permissions, cross-device storage/download, real AI provider and authenticated write confirmations. The baseline regression suite does not constitute coverage of every possible control, data shape, browser or permission state.
