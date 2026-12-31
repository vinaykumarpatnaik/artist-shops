# Artist shops

A small shop platform for independent artists. People type a feeling and see art.

> something calm for a small bedroom under $80

One gallery, several artists. A basket can hold work by more than one of them, and each artist gets their own parcel to pack and send. Payments are practice only: no real money moves anywhere in this project.

## What's in it

- **Search by feeling.** Plain words become feelings, colors, sizes, prices and "no flowers". Every result says why it matched. It is rules and a word list, so it needs no paid key and gives the same answer every time.
- **One quiet page per artist.** Their story in their own words, then their work.
- **The artist's studio.** Orders to pack, stock, and new listings drafted from the artist's own description. It never adds a fact they didn't say.
- **The owner's office.** Sales, late parcels, refunds, and who may sign in.
- **Light and dark**, one set of components, phones first.

## Run it

With Docker:

```
docker compose up
```

Without Docker, with Java 21, Node 22.18 or newer, and PostgreSQL 16:

```
./start.sh
```

| Side | Address |
|---|---|
| Shop | http://127.0.0.1:8787 |
| Artist's studio | http://127.0.0.1:8788 |
| Owner's office | http://127.0.0.1:8789 |

Pick a person to sign in as. The artists, buyers and art are made up.

## The public demo

The public demo is a static site on sample data. The Java services don't run there: a stand-in written in TypeScript answers the same requests inside your browser, and nothing you type leaves it. Both versions must pass the same worked examples in [`contract/`](contract), so they search and price alike. Build it with `SITE=demo npx vite build` in `web`.

## How it fits together

```
browser ── front door (Node) ──┬── gallery (Spring Boot): artists, works, stock, search
                               └── orders  (Spring Boot): prices, checkout, parcels, refunds
```

- **Prices are decided by the orders service.** The browser sends what and how many, never how much.
- **Stock can't be oversold.** Checkout holds the pieces first, and the database refuses to go below zero.
- **A crash loses nothing.** Changes to stock are written down in the same transaction as the order and delivered until they arrive.
- **An artist only sees their own shop.** The services take the artist from the sign-in, never from the request. Artists never see a buyer's email.

| Folder | What |
|---|---|
| `services/gallery`, `services/orders` | The two services, Java 21, plain SQL, PostgreSQL |
| `services/search` | Search and listing help, with no web or database code. [How it works](contract/SEARCH.md) |
| `web/src` | Pages and components, TypeScript and React |
| `web/server` | The front door: routes, limits, security headers |
| `contract` | Word list, sample data and the examples both versions must pass |
| `tools/art` | Draws the 24 demo works |

## Test it

```
mvn verify                     needs PostgreSQL with databases gallery_test and orders_test
cd web && npm ci && npm test
npm run browser                the whole shop in Chromium, Firefox and WebKit
```

GitHub runs all of it on every push.

## Before a real gallery uses it

This is a demo. It has no real payments, sends no email and counts tax with one flat rate. Read [SECURITY.md](SECURITY.md) for what must be set and what was never tested.

## License

[MIT](LICENSE). The Figtree font has its own [open license](web/public/fonts/LICENSE-figtree.txt). The demo art is original and under the same MIT license.

Made by [Vinay Kumar Patnaik](https://vinaykumarpatnaik.com).
