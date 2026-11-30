# Retired home and landing versions (archived 30 Nov 2026)

Kept for history only. **Do not link, load, copy or deploy anything from this folder.**

| File | Was | Replaced by |
|---|---|---|
| `landing-v2.html` | V2 one-page landing (Brunson order) | the home page (`components/landing.html`, Maxime's glimpse design) |
| `landing-value-first-v2.html` | V2 landing, value-first order | the home page |
| `alumni-network-mvp.html` | first prototype, never live | the home page |
| `js/waitlist-v2.js`, `js/waitlist.js` | scripts of the old waitlist pages | `js/landing-v2.js` + `js/uc-survey-v2.js` on `waitlist.html` |

How reuse is blocked:
- `deploy/site-deploy.sh` never uploads `archive/`.
- `tools/ci-static.mjs` fails if any page, script or style links to `archive/` or to one of the archived scripts,
  and if a retired root URL (`landing-v2.html`, `landing-value-first-v2.html`, `waitlist-v2.html`) stops being a short forwarder.
- The live URLs `landing-v2.html` and `landing-value-first-v2.html` are forwarders to the home page (they keep `?ref` / `?utm_source`).

The current public site: home `index.html` (→ `components/landing.html`), `waitlist.html` (the 7 questions at `#join`),
and one page per topic (map, mentoring, tutoring, student-exchange, universities, about), each with its own sign-up source tag.
