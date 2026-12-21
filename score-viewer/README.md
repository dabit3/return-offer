# Return Offer score viewer

This is a separate, read-only site. A shared link is public: anyone with it can
read the result. It authenticates the game's record of a completed run, not the
identity of whoever shares it.

Use `score-viewer/` as the Vercel project root (Other, Node 24), **not** the
repository root. The build puts a static instructions page at `dist/index.html`
alongside the stylesheet, cover crop and licensed fonts. The root (`/`) never
looks up a score or requires a key. The Node function handles
`GET /score/<32 lowercase hex digits>?proof=<payload>.<signature>` and HEAD.
It needs only `SCORE_PUBLIC_KEY`, the issuer's Ed25519 public key in base64 DER
SPKI format. Never configure a private key, game session or database here.

The signature covers the UTF-8 bytes of `return-offer:finish:v1:` followed by
the encoded payload. Both parts of the proof are unpadded base64url. The page
and social preview use only verified data. A missing or invalid proof returns
404, and a missing or invalid key returns 503, both without a score.

## Local checks

- From the repository root after `npm ci`, run `npm test -- tests/score-viewer.test.ts`.
  The tests use fresh in-memory keys and synthetic records.
- From this directory, run `npm ci`, `npm run build`, then `npm start` with
  `SCORE_PUBLIC_KEY` set to a test issuer's public key. Open a matching test
  link on `http://127.0.0.1:3001` (override with `PORT`).
