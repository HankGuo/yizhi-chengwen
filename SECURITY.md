# Security Policy

一纸成文 (YiZhi ChengWen) is a **pure front-end tool**. It runs entirely in your
browser, talks to an AI endpoint you configure yourself, and keeps drafts in
`localStorage`.

## Supported versions

| Version | Supported |
|---|---|
| `main` / latest release | ✅ |
| Older commits | ❌ |

## Reporting a vulnerability

Please open a **private security advisory** on GitHub (Security → Report a
vulnerability) rather than a public issue. Include the reproduction path and
the commit you tested.

You can expect an acknowledgement within 72 hours and an assessment within 7
days.

## Scope and threat model

The highest-value findings are those that let someone **forge an activation
code**, because that is the only access control the product has.

In scope:

- **Forging or bypassing an activation code** — the Ed25519 signature check in
  `app/js/license.js` accepting a code that was not issued by the author, or a
  tampered payload that still verifies.
- **Leaking or shipping the signing private key.** The private key and the
  issuing tool must never be committed to this repository; `tools/` is ignored
  for exactly this reason. A leaked key invalidates every activation code.
- **Leaking the API key** — a user's BYOK key ending up in the repo, in a
  console log, in a `localStorage` export, or in an error message.
- **XSS in the document preview.** Draft content is rendered in the page; if a
  crafted document can execute script, that is a serious finding, because the
  page also holds the API key.
- **Corrupting the DOCX output** — a document that is silently mis-formatted in
  a way that matters for an official document.

Out of scope:

- Findings that require modifying your own copy of the page.
- The security of the third-party AI endpoint you configure. That is your
  provider's responsibility.
- Defects in the `docx.iife.js` vendored library that only reproduce against a
  maliciously crafted document you produced yourself; report those upstream
  instead.

## Guidance for users

- Your API key is stored in your browser. Use a key scoped to what you need,
  and revoke it if a shared machine is a concern.
- Drafts are stored in `localStorage` in the browser. On a shared machine,
  clear the site data before you leave.
- Treat the generated document as a **draft**. It is a formatting and drafting
  aid, not a sign-off: an official document still has to be reviewed and
  issued by your organisation.

## Scope disclaimer

生成内容仅供写作参考，正式公文须经所在单位核稿签发。The compliance
self-check catches formatting and structural issues; it cannot verify that the
content itself is accurate, appropriate, or authorised for release.
