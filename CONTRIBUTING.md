# Contributing

Thanks for helping. 一纸成文 is a commercial product with a public source
repository, so this file covers two different tracks.

## Scope of the licence

Read [LICENSE](./LICENSE) first — the rules differ by directory:

| Path | Licence |
|---|---|
| `app/` (engine, UI, document-type library, prompts) | Commercial — all rights reserved. Personal use with an activation code only. |
| `skill/gongwen-chengwen/` | **MIT** — free to use, modify and share. |
| Everything else in this repository | Commercial — all rights reserved. |

**Commercial authorisation and bulk licences:** contact the author.

If your contribution touches only `skill/gongwen-chengwen/`, you are
contributing under MIT and your work will be published under MIT. If it touches
`app/`, the contribution is accepted under the repository's commercial terms.

## Setup

```bash
git clone https://github.com/HankGuo/yizhi-chengwen.git
cd yizhi-chengwen
# the app is pure front-end — open app/index.html, or serve the folder
python3 -m http.server 8000
```

There is no build step and no runtime dependency. `app/vendor/docx.iife.js` is a
vendored third-party library (MIT) and is committed on purpose so the tool
stays installable with zero network access.

## Before a PR

```bash
bash tests/run.sh
```

CI runs the engine and `GB/T 9704` test suite on every push, and also deploys
`main` to GitHub Pages.

## Design rules

- **Stay front-end.** No backend, no account, no server cost. If a feature
  seems to need a server, it probably needs a different design.
- **The typesetting engine encodes the standard, not a preference.** Layout
  constants in `app/js/format.js` follow `GB/T 9704-2012` (红头, 发文字号,
  二号小标宋标题, 三号仿宋正文, 29 磅固定行距, 版记三线, 单双页码外侧).
  Do not "improve" them by eye — cite the standard.
- **The compliance checker must stay conservative.** It reports 10 classes of
  issue; it never silently rewrites the author's wording.
- **AI drafting never invents numbers.** The prompt enforces the 【　】
  placeholder discipline. Keep that.
- **Never commit `tools/keys.json`, `tools/issued.log` or any private key.**
  They are gitignored; the signing key is not in this repository.
- `docs/` is ignored except for `docs/screenshots/`, because commercial
  planning material is not published. Do not force-add it.

## Commit messages

Use conventional prefixes, e.g. `feat:`, `fix:`, `docs:`, `test:`, `refactor:`.
One logical change per commit.

## Reporting security issues

Please follow [SECURITY.md](./SECURITY.md) instead of opening a public issue.

## License

See [LICENSE](./LICENSE). Contributions to `skill/gongwen-chengwen/` are MIT.
