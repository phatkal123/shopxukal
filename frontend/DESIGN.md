# Shopxukal design system

## Direction

A calm, professional game-currency purchasing workspace. The existing green brand anchors a ledger-inspired interface. Use the left navigation as a stable orientation point, keep the current order and its financial effect together, and make transaction details scan easily.

The design follows the installed Taste Workspace / ledger-room direction. The existing bolt mark and icon vocabulary remain recognizable. Screens use Vietnamese throughout, with factual descriptions close to the controls they explain.

## Design tokens

| Token | Value | Purpose |
| --- | --- | --- |
| Canvas | #f2f5f4 | workspace background |
| Paper | #ffffff | forms, data, dialogs |
| Surface | #f6f8f7 | quiet inset backgrounds |
| Ink | #172d27 | titles and primary text |
| Muted | #53665e | secondary text |
| Brand | #176b50 | primary actions and selected controls |
| Brand hover | #11553f | pressed and hover |
| Rail | #15372d | navigation |
| Selected | #e5f2eb | selected choices |
| Border | #d9e3dd | dividers and component boundaries |
| Control border | #9aafa2 | input and choice outlines |
| Processing | #235d91 on #e8f2fc | active delivery |
| Warning | #87531a on #fff4e2 | insufficient balance and pending |
| Error | #a52d32 on #fff1f0 | validation and deletion |
| Success | #176b50 on #e5f2eb | completed and available |
| Focus | #267e64 | visible keyboard ring |

Typography uses system UI for Vietnamese text, with the skill's self-hosted Instrument Sans variable font for the brand and numbers (SIL Open Font License included). Use tabular figures for currency, quantity and IDs. Page headings are 26–34px, section titles 18px, controls and base text 14–15px, supporting labels 13px, and summary values 28–36px. Keep line height near 1.45–1.6 for readable accented text.

Spacing follows 4, 8, 12, 16, 20, 24, 32 and 40px. Buttons and inputs use an 8px radius, cards 12px, and native dialog surfaces 14px. Keep elevations low; use a stronger shadow for dialogs only.

## Components

- Navigation: expanded desktop rail with active background and a visible marker, compact tablet rail, persistent bottom navigation with labelled mobile tabs. The sidebar footer contains the collapse and sign-out controls, with sign-out in the mobile header.
- Buttons: solid green primary, bordered secondary, text action, red destructive action. Disabled buttons explain eligibility in nearby text. Minimum interactive target of 44px where practical.
- Choices: grouped labelled buttons with pressed semantics, a check indicator for selection, and a consistent focus ring. Unavailable order methods are inside a disclosure. Xu packages use the existing artwork on a light surface with quantity, price and a selection indicator.
- Order summary: prominent total on a dark green surface, followed by order details and the projected available balance. Narrow viewports include a compact selection summary and payment shortcut above the bottom navigation.
- Metric strip: one coherent summary surface with dividers and aligned values. The final metric emphasizes available balance or net payment. Result counts reflect the current filters, and financial totals retain their overall scope.
- Data tables: compact, readable semantic tables, aligned numeric values and explicit statuses. When the panel is narrower than 850px, including inside a dialog, show cells as labelled records. Delivery status and progress use a shared color and show the delivered and ordered quantities, percentage and match link when available.
- Empty states: concise title, context and a relevant next action. Form error feedback uses alert text.
- Dialogs: native modal and Escape support, clear heading, consistent footer actions, focus return and safe vertical scroll on short viewports. The collaborator form uses two columns for account funding and server prices, with projected Admin balance and per-unit price differences.
- Wallet header: Account identity stays visible on both roles. Admin sees the total ShipXu balance and the highlighted balance available for Admin. The history page shows three direct ShipXu wallet figures with descriptions. CTV sees the available balance of their own wallet. Both roles can refresh balances.
- Login: a two-column layout featuring existing Xu artwork and the login form, reduced to the form on narrow screens. The password visibility control supports keyboard activation.
- Iconography: existing 24-unit single-color SVG paths with consistent 1.8 stroke; use alongside labels for meaning.
- Motion: 140–180ms transitions on color, borders, and indicators. Respect reduced-motion preference; no autoplay or decorative motion.

Admin order history retains the most recent successful results while refreshing the same query, shows the last update time, and labels retained wallet data when a refresh fails. Both history views show loading, empty and filtered states with recovery actions. CTV management uses labelled row actions and the actual server names when available.

## Responsive layout

At wide desktop widths the order controls and payment summary sit side by side. The navigation opens with full labels above 1080px and defaults to a compact, labelled rail on smaller laptops and tablets. The user can still switch rail widths where there is room. At 960px and below the order controls and summary stack. Record layouts respond to the available panel width. At 640px and below the brand and sign-out appear in a compact header, with account and wallet information below. The central workspace scrolls between the header and persistent bottom navigation. The navigation occupies its own layout row with the safe area.

## Pattern references

The design uses three established workspace relationships observed in public product documentation:

- Shopify's order interface keeps search and fulfillment filters local to the order list, including on phones. [Shopify order filtering](https://help.shopify.com/en/manual/fulfillment/managing-orders/viewing-orders/filtering-orders)
- Stripe's payment search supports narrowing records by payment properties such as status. [Stripe Dashboard search](https://docs.stripe.com/dashboard/search)
- GitHub's issue list groups search and status-based filters around a stable list of records. [GitHub issue filtering](https://docs.github.com/en/issues/tracking-your-work-with-issues/using-issues/filtering-and-searching-issues-and-pull-requests?tool=webui)

These references informed the task and evidence relationship in the history screen. The product colors, structure and controls are based on Shopxukal's own interface and current capabilities.
