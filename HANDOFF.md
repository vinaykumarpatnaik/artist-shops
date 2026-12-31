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
- All Java and web tests pass, on this machine and on GitHub.
- A separate helper tried to break in, and the main attacks were then repeated by hand. All of them held.
- The TypeScript search gives the same answers as the Java one on 17,597 queries.

## Not tested, or not finished
- Browser tests run on GitHub in five setups. See the latest run for what still fails.
- Never tried on a real iPhone. The iPhone test uses Safari's engine at iPhone size.
- The preview and launch list have not been approved.

## Known small faults
- Share pictures are SVG, which many link previews don't show.
- In the demo, a photo the visitor adds stays in the tab with its hidden data. The real service removes it.

## Decided
- Two services, no more. Own components only, no outside component library.
- Home page is one search box. One quiet page per artist. Every result says why it matched.
- Free hosting: the public demo will be a static site on sample data. The Java services stay in the code and run locally.
- A chat connector is on hold. Showing the shop inside artists' own websites is for later. So are discount codes, CSV export, a change log and email.

## Next step
1. Fix what the browser tests show and look at their pictures.
2. Preview and launch list for the owner's approval. Nothing goes public before that.

## Run it
With Docker: `docker compose up` (not yet tried). Without Docker, with Java 21, Node 22 and PostgreSQL: `./start.sh`.
Shop http://127.0.0.1:8787, artists http://127.0.0.1:8788, owner http://127.0.0.1:8789.
Tests: `mvn verify`, and in `web`: `npm ci`, `npm run types`, `npm test`. The Java tests need PostgreSQL databases named `gallery_test` and `orders_test`.
