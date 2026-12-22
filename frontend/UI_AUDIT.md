# Shopxukal UI/UX audit

## Update — 2026-12-22

The connected system now includes authentication, separate Admin and CTV wallets, live catalog and quotes, ShipXu order history, partial refunds, match tracking and collaborator management. The earlier audit below documents the initial prototype.

This review applies the installed `design-taste-frontend` skill to the current application.

| Area | Changes |
| --- | --- |
| Navigation and account | Keep identity and role visible, delineate Admin funds from total ShipXu funds and keep mobile navigation in its own bottom row. |
| Order creation | Fit more labelled package choices into the available width, clarify selected quantity and cost, improve the mobile payment shortcut and catalog recovery. |
| History | Use delivery quantities and status-specific progress colors, clarify refund values and direct ShipXu wallet figures, retain rows during refresh and recover from API failures. Use container-width responsive records in the workspace and dialogs. |
| CTV management | Display actual server names, clearly label wallet, history and delete actions, retain price drafts, and keep dialogue actions accessible on small screens. |
| Login and shared UI | Improve login wording and session loading, consolidate surface, status, control and focus styling. |

The production frontend build and all 21 backend tests passed. Browser verification with isolated mock data covered the 1440, 1024, 768, 390 and 320px layouts, login, creating orders at the CTV sale price, Admin wallet changes, history filters and refresh error recovery, match links with the original order code, price editing, credit and debit, deletion guards, archived history and modal focus return. Taste Skill reported one partially clipped server control at 320px in the initial viewport. Direct Chrome testing confirmed that scrolling to the button exposes its full hit target, selecting it updates the quote, the payment shortcut is reachable, and navigating tabs resets the workspace scroll. All purchases in the review used the mock service.

## Historical prototype audit

## Product and scope

Shopxukal is a Vietnamese workspace for purchasing and transferring game currency and ammunition. Players select a delivery method, processing server and quantity, review their wallet and transaction total, then track orders or manage saved recipient accounts.

The frontend uses React 19, Vite 8, plain CSS, inline SVG icons and native dialogs. Three views are switched through App component state at the root URL. Account records are stored in localStorage. The wallet starts at zero and the existing history contains three explicitly labelled sample transactions. There is no authentication screen, funding workflow or connected order API in the current UI. These product constraints are retained.

Reviewed all frontend source files, including application state, shared components, styles, utilities, HTML entry and Vite configuration. The production build succeeded before redesign. Chrome captured each of the three pages, the guide and account form at 1440, 1024, 768 and 390px using a fresh browser profile. The screenshots and measurements are in [screenshots/before](screenshots/before).

## Prioritized findings

| Priority | Observation | Design response |
| --- | --- | --- |
| P1 | The default collapsed sidebar hides task names on desktop. Mobile labels are tiny. | Expose text by default, use clear active states and retain the collapse control where space permits. |
| P1 | All order choices stretch across a wide panel while the total sits below them. | Split the form and confirmation at desktop widths, keeping the cost beside its inputs. |
| P1 | The quantity selector initially reveals only five of 45 options and hides the rest behind horizontal scrolling. | Show a visible range of options and an explicit disclosure for every available quantity. |
| P1 | Insufficient funds appears as a small badge between form labels while the disabled action has no nearby explanation. | Move funding feedback into the payment summary, describe the blocking conditions in plain Vietnamese, retain validation. |
| P1 | At 390px the history table is 563px wide within a 330px container, hiding payment and status. | Reflow transaction rows into labelled records on narrow screens while retaining all table data. |
| P2 | Nearly all text uses green, including general labels and headings. Large currency figures use a disconnected monospace style. | Use neutral dark type, green for brand and meaningful selections, tabular numerals for comparison. |
| P2 | Cream surfaces, floating rounded panels, large pills and shadows give unrelated elements nearly equal prominence. | Use a subdued light canvas, restrained borders, consistent surface geometry and a single prominent action. |
| P2 | Server and delivery choices signal selection mainly through tint. | Add clear check indicators and retain pressed-state semantics. |
| P2 | History metrics become three large stacked cards on mobile. | Use a compact summary strip with a clear full-width monetary value on phones. |
| P2 | Filter controls and history empty state have weak recovery affordance. | Put filters beside the transaction list and allow clearing a fruitless search. |
| P2 | Account management has duplicate primary actions in its empty state and a potentially wide table with long identifiers. | Give the empty state one starting action, preserve edit and delete, allow safe wrapping. |
| P2 | Modal close and row actions are small, and form error treatment is minimal. | Provide accessible touch targets, a consistent dialog hierarchy, validation feedback and focus return. |
| P3 | Spacing and font sizes vary by individual component. Some font declarations reference fonts that are not loaded. | Establish shared tokens and a local licensed numeric/display font with a Vietnamese-capable system text stack. |
| P3 | Motion is mostly ornamental transitions. | Use short feedback transitions for controls and respect reduced motion. |

## Existing strengths

- Three clearly defined tasks with stable navigation IDs and familiar Vietnamese terms.
- Visible wallet balance and an accurate live order calculation.
- Existing native inputs, buttons, dialogs, labelled icon controls and status text.
- Existing validation for account fields, duplicate IDs, required recipient selection and insufficient balance.
- Initial sample history is explicitly labelled and stays visible in the redesign.

## Verification boundaries

The current frontend has no asynchronous loading operation to audit and no login route. The zero initial wallet prevents successful order creation through the normal UI. Real-browser checks can exercise the blocked order, selection and recalculation, filtering, guide, and isolated recipient CRUD. No user data is used in screenshot capture. Root development startup encountered an OS file-watch limit, and an existing local health endpoint responded successfully. A loopback-only static production build is used for reproducible screenshots.

## Iterative review and resolution

| Review | Finding in the working redesign | Resolution |
| --- | --- | --- |
| Pass 1 — hierarchy and layout | Laptop server choices took too much height. Mobile confirmation was distant from the selected quantity. | Recompose choices at intermediate widths, retain the running price beside the quantity selector, place the desktop confirmation alongside the inputs. |
| Pass 2 — typography, spacing and consistency | The mobile header duplicated the current page label, the metric values could vary vertically, and the account form opened at the close button. | Consolidate the mobile header with wallet, align metric values, strengthen control outlines, focus the first field on open and add clear error recovery. |
| Pass 3 — responsiveness, accessibility and interaction | Compact navigation tooltips covered content, and server prices shifted down when labels wrapped. The inspection also flagged a transparent background behind the mobile wallet text. | Suppress redundant tooltips for labelled navigation, align server prices through container-aware layout, give the wallet header an explicit dark surface, add keyboard bypass navigation and verify focus and motion handling. |

Final contrast pairs calculated from the color tokens include primary text on white at 14.4:1, muted text on white at 5.66:1, white text on the primary green at 6.45:1, warning text on its tinted background at 5.88:1, and navigation text on the dark rail at 9.32:1. The control border on white is 3.17:1. This is targeted contrast verification and browser keyboard testing.

## Final verification

- Production build succeeded using `npm run build`.
- Root and frontend `npm run lint` and `npm test` were attempted. Neither package defines those scripts.
- Chrome captured the original and final views at all four requested widths. All 155 interaction and layout checks passed; 11 additional breakpoint widths were included.
- The skill's own dashboard layout inspection reported no findings for desktop and mobile in the final run.
- The existing zero wallet blocks successful checkout in a normal fresh session. The insufficient-balance guard, live totals, server changes, recipient selection, guide confirmation and transaction list were verified through normal UI interactions.
- A complete assistive-technology audit across separate browsers and physical devices remains outside the verified environment. Chrome widths, keyboard focus, reduced motion, control sizing, semantic roles and contrast were checked.

See the [before-and-after screenshot index and test evidence](screenshots/README.md).
