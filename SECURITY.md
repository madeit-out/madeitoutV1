# Security

## Reporting a problem

Please report security issues privately from the repository's **Security**
tab (**Report a vulnerability**) rather than in a public issue.

## What the app does to stay safe

- **Authentication.** Passwords are hashed with bcrypt. The API uses short-lived
  JWTs. Google sign-in uses an OAuth `state` check, and the token never travels
  in a URL (a one-time code is exchanged for it instead).
- **Authorization.** Only a trip's members can read its itinerary, map, events
  and chat. Only the owner can edit or delete the trip. People invited to a
  trip have to accept before they can see it.
- **Input validation.** Request bodies are validated
  (`App/Backend/App/validation.py`), so a JSON object can't stand in for a string
  in a MongoDB query (NoSQL injection), and URLs must be `http(s)`.
- **Rate limits.** Sign-in, sign-up, the guest demo, invites, profile edits
  and the AI trip builder are rate limited per client IP. The AI builder also
  has a daily cap per user.
- **HTTP headers.** A strict Content Security Policy (no inline or third-party
  scripts), `X-Frame-Options: DENY`, `nosniff`, a referrer policy, HSTS in
  production and `no-store` on API responses (`App/Backend/App/security.py`).
- **CORS.** Only the app's own origin is allowed in production.
- **Dependencies.** CI runs `pip-audit` and `npm audit`, CodeQL scans the code,
  and Dependabot opens update PRs weekly.
- **Secrets.** Secrets live only in the host's environment settings and are
  never committed.
