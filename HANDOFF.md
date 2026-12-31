# Handoff, December 31, 2026

**Work in progress, resumed December 31 in the afternoon.** Everything here is saved, but the shop is not finished and not ready to share. Remove this file before the project goes public.

## What it is
A small shop platform for independent artists. Buyers type a feeling and see art, one basket can hold work from several artists, and each artist gets their own parcel to send. Payments are practice only.

| Part | Where |
|---|---|
| Gallery service (artists, works, stock, pictures) | `services/gallery`, Java 21, Spring Boot |
| Orders service (basket prices, checkout, parcels, refunds) | `services/orders`, Java 21, Spring Boot |
| Search by feeling and listing help | `services/search`, plain Java, no paid key |
| Buyer, artist and owner pages | `web/src/shop`, `web/src/studio`, `web/src/office`, TypeScript and React |
| Shared components, light and dark switch | `web/src/ui`, `web/src/shared` |
| Front door (security headers, limits, routing) | `web/server`, Node |
| Made-up artists and original art | `contract/demo.json`, `web/public/art`, drawn by `tools/art` |

## Tested
- 300 Java tests and 202 web tests passed at this point, with PostgreSQL 16. Type checks were clean.
- Search, buying, declining, confirming, packing and sending worked over HTTP through `start.sh`, on an earlier build the same day.
- Search understood 22 of 24 fresh test queries exactly the first time.

## Not tested, or not finished
- Nobody has seen any page in a browser. The 133 browser tests are written but have never run.
- No Docker image has been built. The GitHub workflows have never run.
- The separate break-in review has not been done.
- The free public demo does not exist yet. It needs a stand-in for the services that runs in the browser (`web/src/demo`, `web/sites/demo`), checked against `contract/search-cases.json` and `contract/pricing-cases.json`.
- README, license, security and contributor guides are not written.
- No sample orders, so sales start at zero.
- Never tried on a real iPhone.

## Known small faults
- "Linocut, ink on cotton paper" is drafted as a drawing, not a print.
- Buyers who collect in person still see "On its way".
- Share pictures are SVG, which many link previews don't show.
- Outside Docker, the demo profile listens on every network address. Bind it to 127.0.0.1.

## Decided
- Two services, no more. Own components only, no outside component library.
- Home page is one search box. One quiet page per artist. Every result says why it matched.
- Free hosting: the public demo will be a static site on sample data. The Java services stay in the code and run locally.
- A chat connector is on hold. Showing the shop inside artists' own websites is for later. So are discount codes, CSV export, a change log and email.

## Next step
1. Run the browser tests on GitHub and look at the pictures they save. Fix what they show.
2. Build the in-browser demo.
3. Break-in review, then README, license and guides.
4. Preview and launch list for the owner's approval. Nothing goes public before that.

## Run it
With Docker: `docker compose up` (not yet tried). Without Docker, with Java 21, Node 22 and PostgreSQL: `./start.sh`.
Shop http://127.0.0.1:8787, artists http://127.0.0.1:8788, owner http://127.0.0.1:8789.
Tests: `mvn verify`, and in `web`: `npm ci`, `npm run types`, `npm test`. The Java tests need PostgreSQL databases named `gallery_test` and `orders_test`.
