# Licensing API Integration

The desktop application contains the client-side trial, activation, license
gate, and checkout-link integration. The website, payment processing, token
issuance, and authoritative device-limit enforcement must be provided by a
trusted HTTPS service. No payment credentials or signing private keys belong
in this repository or desktop application.

## Desktop configuration

The packaged desktop is configured by default for the live BIBLIA TAKATIFU
licensing service:

- API: `https://bibliatakatifudesktop-website.vercel.app`
- Checkout: `https://bibliatakatifudesktop-website.vercel.app/buy`
- Signature verification key: Ed25519 public key distributed in the desktop
  client only

The Electron main process reads these public configuration values:

- `LICENSE_API_URL`: HTTPS origin/base URL for the licensing API.
- `LICENSE_WEB_URL`: HTTPS checkout page URL. Defaults to
  `https://bibliatakatifudesktop-website.vercel.app/buy` and can be overridden.
- `LICENSE_PUBLIC_KEY`: PEM-encoded Ed25519 public key used to verify signed
  licenses. Newlines may be represented as `\n`.

The web URL receives `device_id=DEV-XXXX-XXXX` and, when selected,
`plan=6_months`, `plan=1_year`, or `plan=church_1_year`. The API receives the
full SHA-256 device identifier; the shorter code is only for display and the
checkout URL. The desktop has no payment-provider credentials.

Without `LICENSE_API_URL` and `LICENSE_PUBLIC_KEY`, the local 24-hour trial
screen and activation UI are available, and checkout opens the configured
website, but real key activation is unavailable. A local database record can
be deleted or changed by the computer owner, so **the
24-hour trial cannot be made reinstall-proof until
`/api/license/trial/check` is deployed and configured**.

## API contract used by the desktop

All requests are JSON `POST` requests. The client refuses non-HTTPS URLs except
localhost development URLs, uses an 8-second timeout, and does not follow
redirects.

### `POST /api/license/trial/check`

Request:

```json
{ "device_id": "<64-character SHA-256 hex>" }
```

Response for a first or continuing trial:

```json
{ "status": "trial", "trial_started_at": 1797700000000 }
```

`trial_started_at` is Unix epoch milliseconds and must be server-authoritative.
If that timestamp is more than five minutes ahead of the local clock, the app
blocks activation rather than granting extra trial time.
The server must keep the original first-use timestamp for each device and never
reset it on reinstall. The server may instead respond with
`{"status":"expired","reason":"trial_already_used"}` or a signed-in-TLS
`{"status":"blocked","reason":"..."}` response.

### `POST /api/license/activate`

Activation request (the desktop sends this before consulting local clock
tamper state):

```json
{ "device_id": "<64-character SHA-256 hex>", "token": "BTK-XXXX-XXXX-XXXX" }
```

The server should return its current time as `server_time` (Unix epoch
milliseconds), or include the standard HTTP `Date` response header. The
desktop uses this time to update `lastSeenAt` and persist its local/server clock
offset.

### `POST /api/license/verify`

Online revalidation request:

```json
{
  "device_id": "<64-character SHA-256 hex>",
  "signed_payload": "<exact UTF-8 JSON string>",
  "signature": "<base64 Ed25519 signature>"
}
```

An active response has `status: "active"`, `signed_payload`, and `signature`.
The exact UTF-8 bytes of `signed_payload` are verified with Ed25519. The JSON
payload must contain:

```json
{
  "device_id": "<64-character SHA-256 hex>",
  "status": "active",
  "plan": "1_year",
  "max_devices": 1,
  "expires_at": 1797700000000,
  "token_masked": "BTK-ABCD-****-WXYZ"
}
```

`max_devices` must match the selected plan (1, 1, or 4 respectively), and
`expires_at` is Unix epoch milliseconds. The server may respond
`{"status":"blocked","reason":"device_limit_exceeded"}` over HTTPS. On a
device-limit violation the server must persist the blocked state and return it
to every bound device on its next online check.
Online responses should also include `server_time` or the HTTP `Date` header.
Offline clock rollback checks allow ten minutes of skew.

The server must generate keys only from the alphabet
`ABCDEFGHJKLMNPQRSTUVWXYZ23456789`, store token hashes rather than plaintext
where practical, bind devices transactionally, and never trust client-sent
plan duration or device limits. A server-owned Ed25519 private key signs
entitlement payloads; only its public key is distributed to desktop builds.

## Deployment still required

This repository does not include a website, license server, payment processing
implementation, or SMS/email delivery. The M-Pesa, Mixx by Yas, Airtel Money,
and card flows, payment webhooks, checkout confirmation page, unique key
issuance, and all-device auto-block behavior must be implemented and tested by
the hosted backend before this can be described as a complete paid licensing
system. Configure the actual API URL, checkout URL, and public key after those
services are available.
