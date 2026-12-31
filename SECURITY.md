# Security

## Report a problem
Please don't open a public issue. Use **Report a vulnerability** under this repository's Security tab. Say what you did, what happened and what it exposes. Test only on your own copy.

## What it does
- The services answer only to the front door and each other, with a shared key. The front door passes on a short list of addresses for each side.
- Artists and the owner sign in through your own identity provider. The services check the token's signature, issuer, audience and expiry, then look the person up. A valid sign-in alone opens nothing.
- The studio and office are separate addresses. The shop has no link to them.
- Writes from other sites are refused. Limits apply to request size and to how often one address may write or look up orders.
- The content policy allows no inline code and nothing from other sites.
- An order opens only with its own key, or its number together with the buyer's email. A wrong number and a wrong email get the same answer.
- Uploaded pictures must be JPEG. Location and other hidden data are removed on the server.
- Buyers can erase their details once an order is finished. Otherwise that happens after 90 days.
- No card details are asked for or accepted.

## What you must set
`SERVICE_KEY`, `ORDER_SECRET`, the database settings, `AUTH_JWKS_URI`, `AUTH_ISSUER`, `AUTH_AUDIENCE`, `OWNER_EMAIL`, and the address of each side. Nothing starts without them. Never use the `demo` profile for a real gallery: its keys are public and anyone can sign in as anyone.

## What was not tested
A live server, a real identity provider, real payments, and an attack by an outside professional.
