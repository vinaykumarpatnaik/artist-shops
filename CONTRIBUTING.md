# Contributing

Thank you for helping. Small, focused changes are easiest to accept. For anything bigger, open an issue first.

1. Run it with `docker compose up` or `./start.sh`.
2. Make the change, with a test that fails without it.
3. Run `mvn verify`, and in `web`: `npm run types`, `npm test`.

**Worth knowing**
- Money is in whole cents and lengths are in millimeters.
- If you change search or prices, change the example files in `contract` first. The Java and TypeScript versions must both pass them.
- Every control comes from `web/src/ui`. Pages don't use inline styles, because the content policy blocks them.
- New packages need a good reason.
- Use only made-up artists, buyers and original art.

Be kind and assume good intent. Harassment gets people removed.
