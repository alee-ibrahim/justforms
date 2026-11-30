# JustForms — project conventions

## HARD RULE: official shadcn/ui only

**Never hand-roll shadcn components.** Every UI component in `frontend/src/components/ui/`
must come from the official shadcn CLI:

```sh
cd frontend && pnpm dlx shadcn@latest add <component>
```

- Do not write, copy-paste or "recreate" a component by hand, and do not edit generated
  files in `components/ui/` to change behaviour or look — theme via CSS variables in
  `src/index.css` instead.
- If something isn't in shadcn, **compose it from official components** in
  `src/components/<feature>/`. Don't build new primitives.
- `components/ui/` is excluded from oxlint because it is generated code.

## HARD RULE: no deploying-organisation references

**Never reference any specific deploying organisation or its infrastructure.** JustForms is a
generic OSS project. No file (docs, README, CLAUDE.md, Helm values/comments, compose comments,
code, comments, tests, UI strings, fixtures) and no commit message may name an organisation
that deploys it, its domains, clusters, internal tools or migration plans. Write generic
deployment notes instead ("a self-hoster", "an organisation", "a GitOps controller with an
external secrets operator").

## Project layout

- `backend/` — FastAPI + Pydantic v2 + SQLAlchemy 2 (async/asyncpg) + Alembic, arq worker.
- `frontend/` — Vite + React + TypeScript SPA, Tailwind v4, shadcn/ui, TanStack Query + Router.
- `deploy/compose/` — docker compose stack (postgres, redis, backend, worker, frontend). No object store is
  bundled: files go to the `storage-data` volume, or to external S3 when configured. `fonts/` holds
  operator-supplied fonts and is git-ignored.
- `deploy/helm/justforms/` — Helm chart (migration hook, hardening, optional HPA/PDB/HTTPRoute). Every value and Secret key is in its README. Local storage = PVC; S3 = `storage.s3.*` + `existingSecret`.
- `docs/` — design docs (`docs/DESIGN.md`).
- `spec/` — generated `form-schema.v3.json`, shared logic vectors (`logic/vectors`), cycle fixtures
  (`logic/cycles`) and examples. Run by both pytest and vitest.

## Tooling

- Python: **uv** only (`uv add`, `uv run`, `uv sync`). Lint/format with **ruff**, test with **pytest**.
- JavaScript: **pnpm** only (not npm, not yarn), pinned via `packageManager` in `frontend/package.json`
  and provisioned with corepack. Commit `pnpm-lock.yaml`; CI/Docker use `pnpm install --frozen-lockfile`.
  Lint with oxlint (`pnpm lint`).
- Common tasks live in the root `justfile` (`just dev`, `just test`, `just lint`, `just infra`, ...). No Makefile.

## Languages: English UI, bilingual form content

- **All system/interface text (studio, public form chrome, approver/verify pages, emails, PDF
  labels) is English only. Dhivehi appears only in form content and answers.** No i18n layer:
  write English strings inline. No i18next, no locale bundles, no UI language/direction toggle;
  `<html>` stays `lang="en" dir="ltr"`. Inside right-to-left content render English strings
  through `<En>` / `Msg` (`renderer/msg.tsx`) (see docs/DESIGN.md §16 for the direction rules).
- **Forms have no language** (`schemaVersion` 3). Every translatable text `x` has an optional
  Dhivehi twin `xDv` (`label`/`labelDv`, `title`/`titleDv`, an option's `label`/`labelDv`,
  `settings.submitLabelDv`, the "Other" choice's `otherLabel`/`otherHelp`/`otherPlaceholder`...),
  both plain strings; either may be empty. The builder edits them as two boxes (English, Dhivehi;
  `BilingualField`, `InlineText dv`), auto-growing textareas. Shown with both parts: English left,
  Dhivehi right on one row (wrapping to English on top), stacked for an explicit alignment
  (`FormText dv`, `Markdown dv`, `FormLines dv`; server: `PairText` in emails and the PDF);
  plain-text slots use `joinText` / `joined` ("English / Dhivehi"). Mixed text in one part is
  never split at display time: the upgrade to v3, imports, AI output and the builder move it into
  the parts (`splitPair` / `split_pair`, vectors `spec/bilingual/split.json`). An all-Dhivehi
  text (every line reads right to left by dominant script, not a clean English + Dhivehi pair)
  moves whole into `xDv`, leaving `x` empty (`settlePair` / `settle_pair`, vectors `settle`), so
  anything that needs a text must accept `x` or `xDv` (`joinText`, `leadText`, `pair_of`). New translatable
  text needs its `Dv` twin and an entry in `ELEMENT_TEXTS` (bilingual.py). Every piece of form
  text (every line of multi-line text) takes its direction from its dominant script (more Thaana or more Latin words; a tie
  goes to the first strong character; Thaana → RTL, Latin → LTR): use the twins
  `frontend/src/schema/direction.ts` / `backend/app/schemas/direction.py` (`textDirection`,
  `textLang`, `textProps`, `resolveAlign`, `textLines`, `isolateRuns`, `bilingualParts`; shared
  vectors in `spec/direction/vectors.json`). A block takes its direction from its primary part
  (`leadText`), else its Dhivehi part. Multi-line text goes through `Markdown` / `FormLines` (one
  block per line, each in its own direction); textareas use `PER_LINE`.
  Wherever form text is edited or shown, set `lang`/`dir` from **that text** (`textProps(text)`,
  or the renderer's `placement()` for blocks), render it with `<FormText text>` (marks the
  other script's runs) or `displayText(text)` in plain-text slots. `:lang(dv)` uses the Thaana
  font stack. Never reintroduce a form-level language.
- **Alignment** is data: `align` on elements and pages, `settings.align` (form default, `auto`)
  and `settings.titleAlign`. `auto` follows the text's direction; `justify` justifies each
  paragraph from its own start edge (one-line texts sit at their start). Left/right are physical
  (inline `textAlign` style), never `text-left`/`text-right` classes.
- **No built-in keyboard**: no Thaana/phonetic keyboard and no language switch anywhere. People
  type Dhivehi with their device's keyboard; boxes only follow what is typed (`dir`/`lang` from
  the dominant script). Don't add a keyboard toggle or a per-question typing setting.
- **Markers after form text** (the required "*") follow the text isolated in a `<bdi dir>` (the
  label's own direction), so mixed labels never pull the marker to the wrong side; in a label
  with both parts it follows the English part. The "*" is `aria-hidden`; the control carries
  `aria-required` (or the label a screen-reader "required"). A label already ending in "*" gets no second one.
- Use **logical** Tailwind classes in renderer/form components that display form content (the lint
  enforces them everywhere): `ms-*`/`me-*`, `ps-*`/`pe-*`, `start-*`/`end-*`, `text-start`/`text-end`,
  `border-s`/`border-e`, `rounded-s`/`rounded-e`. Never `ml/mr/pl/pr/left/right`.
- Wrap LTR-only fragments inside form content (versions, codes, emails) in `<bdi dir="ltr">`, and
  user-entered titles shown in English UI in `<bdi dir="auto">`.
- Dhivehi text in fixtures/examples is a draft until checked for spelling/register.

## Schema is the source of truth

- The form definition lives in `backend/app/schemas/form.py` (Form → pages → fields).
  Database tables, API payloads, the renderer, validation and importers derive from it.
  Change the schema first, then everything else. After changing it run `just spec` (exports
  `spec/form-schema.v3.json`, regenerates `frontend/src/schema/generated/`); CI fails on stale files.
- The rule engine has twins (`backend/app/logic`, `frontend/src/logic`). Change both together and add a
  vector to `spec/logic/vectors` for every behaviour change or fix.
- Answer validation also has twins (`backend/app/validation/answers.py`, `frontend/src/renderer/validation.ts`)
  returning the same problem codes; change both and add a case to `spec/validation/answers.json`
  (run by pytest and vitest).
- ID-number presets are data in `backend/app/schemas/id_presets.json` (exported to `spec/id-presets.v1.json`
  and the frontend by `just spec`); a preset's pattern and normalising run in both validation twins.
- Form text is plain strings, never `{en, dv}` objects: a Dhivehi part is a sibling `xDv` key;
  field/page keys are snake_case and unique per form.
- Backend config comes from env vars with the `JUSTFORMS_` prefix (`app/config.py`). No secrets in the repo.

## File storage

- All file I/O goes through `app.storage.get_storage()` — never open paths or create boto3 clients
  directly. Backends: `local` (default, `JUSTFORMS_STORAGE_LOCAL_PATH`) and `s3` (external
  S3-compatible service via `JUSTFORMS_S3_*`). Do not add MinIO or any bundled object store.
- `local` has no presigned URLs (`presign_*` return `None`): the API accepts uploads and streams
  downloads itself. `s3` uses presigned POST/GET. Keys are relative paths checked by `validate_key`.

## Fonts

- Thaana stack: `"MV Faseyha", Faruma, "Noto Sans Thaana", sans-serif`. MV Faseyha (400/700) is the
  default, loaded at runtime from `JUSTFORMS_THAANA_FONT_CSS_URL` (fonts.mv by default). Only Noto
  Sans Thaana (OFL) is bundled. **Never commit Faruma/MV font files** (licences don't clearly allow
  redistribution) — operators drop them into the fonts directory served at `/fonts/` (see README).
- Thaana never gets synthetic bold (`font-synthesis: none`); form labels/headings use `df-label`
  (Latin 600, Thaana 400 per run), never a weight chosen from the label's dominant script.
- Latin UI and form text is Inter (`@fontsource-variable/inter`, self-hosted); Atkinson
  Hyperlegible Next is an optional form-theme font. Type scale and figures: docs/ux/DESIGN-SYSTEM.md 4.
- The PDF renderer embeds TTFs from `backend/app/pdf/fonts/` (Inter, a Latin subset, and Noto
  Sans Thaana, both SIL OFL, licence files alongside). Only add fonts there under a licence that
  allows embedding.
- Operators can supply a Thaana TTF/OTF for server rendering (PDFs and link-preview images) with
  `JUSTFORMS_THAANA_FONT_FILE`; it goes through `app.pdf.faces.thaana_face(settings, purpose)`,
  which falls back to the bundled Noto Sans Thaana. Tests use renamed copies of the bundled face.

## Signatures and signed PDFs

- Submissions carry a content hash (RFC 8785 JCS + SHA-256) and a hash-chained event log
  (`app/integrity.py`). Every change to a submission goes through `append_event`; never edit
  `submission_events` or the hashed columns directly.
- PDFs are rendered with fpdf2 + HarfBuzz and signed with pyHanko using the install's key
  (`app/signing/keys.py`, private key encrypted with `JUSTFORMS_SECRET_KEY`).

## Notifications, webhooks and abuse controls

- The API never sends email or webhooks inline. After committing a submission change it enqueues
  `dispatch_event` (`app/notifications/events.py`), which writes delivery rows for the worker.
  New events: add them to `app/notifications/webhooks.EVENTS`, the studio labels and `docs/webhooks.md`.
- Webhook signing is shared with the reference verifiers in `docs/webhooks/` through
  `spec/webhooks/signature-v1.json` (pytest and vitest); change all of them together.
- Outbound URLs go through `app/notifications/ssrf.py` (resolve, check, pin the address).
- Public endpoints get a rate limit from `app/ratelimit.py`; the access/CAPTCHA strings (English)
  live in `frontend/src/public/access-lib.ts`, loaded lazily to keep the public bundle within budget.

## License

AGPL-3.0-only. All contributions are under the same license; don't add dependencies with
incompatible licenses.
