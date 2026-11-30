// Screenshots of the built app for pull requests (CI artifact): the public form and the
// builder, served from dist/ with the API mocked, so no backend is needed.
//
//   pnpm build && node scripts/screenshots.mjs [outDir]
//
// Every shot is taken at deviceScaleFactor 2. A shot that fails is reported and skipped, so
// one broken page never hides the others.
import { createReadStream, existsSync, mkdirSync, statSync } from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { chromium } from 'playwright'

const here = path.dirname(fileURLToPath(import.meta.url))
const dist = path.resolve(here, '../dist')
const out = path.resolve(process.argv[2] ?? path.join(here, '../screenshots'))
mkdirSync(out, { recursive: true })

const SLUG = 'youth-survey'
const LONG_EN =
  'If you took part in more than one programme over the last three years, tell us which one you would recommend to a friend and why'
const LONG_DV =
  'ފާއިތުވި ތިން އަހަރު ތެރޭގައި އެއްވުރެ ގިނަ ޕްރޮގްރާމްތަކުގައި ބައިވެރިވެފައިވާނަމަ، ރަޙްމަތްތެރިއަކަށް ލަފާދެއްވާނީ ކޮން ޕްރޮގްރާމެއްކަމާއި އެކަމުގެ ސަބަބު ބަޔާންކޮށްދެއްވާ'

/** The reported form, with every text in its two parts (schemaVersion 3). */
const schema = {
  schemaVersion: '3',
  settings: {
    title: 'Youth programme feedback',
    titleDv: 'ޒުވާނުންގެ ޕްރޮގްރާމްގެ ފީޑްބެކް',
    description: 'Tell us how the programme went.',
    descriptionDv: 'ޕްރޮގްރާމް ހިނގި ގޮތް އަހަރެމެންނަށް ބުނެދެއްވާ.',
    submitLabel: 'Submit',
    submitLabelDv: 'ފޮނުވާ',
  },
  pages: [
    {
      id: 'page_1',
      title: 'About you',
      titleDv: 'ތިޔަބޭފުޅާގެ މަޢުލޫމާތު',
      elements: [
        { kind: 'field', id: 'full_name', type: 'short_text', label: 'Full name', labelDv: 'ފުރިހަމަ ނަން', required: true, placeholder: 'As on your ID card', placeholderDv: 'ކާޑުގައިވާ ގޮތަށް' },
        {
          kind: 'field',
          id: 'join',
          type: 'single_choice',
          // Inline markup and a larger label size (docs/DESIGN.md 16.6).
          label: 'Will you join the **next programme**?',
          labelDv: 'ދެން ހިންގޭ **ޕްރޮގްރާމްގައި** ބައިވެރިވެވޭނެތަ؟',
          textSize: 'lg',
          description: 'Choose *one*.',
          descriptionDv: 'އެއް ޖަވާބެއް ޚިޔާރުކުރައްވާ.',
          required: true,
          options: [
            { value: 'yes', label: 'Yes', labelDv: 'ޔާހެއް' },
            { value: 'no', label: 'No', labelDv: 'ނޫނެކޭ' },
            { value: 'maybe', label: 'Maybe/Undecided', labelDv: 'ވަރަށްވުރެ ނުނިންމާ' },
            { value: 'probably', label: 'Probably yes', labelDv: 'ގާތްގަނޑަކަށް އާދެ' },
          ],
          allowOther: true,
          otherLabel: 'Other',
          otherLabelDv: 'އެހެނިހެން',
          otherHelp: 'Please specify.',
          otherHelpDv: 'ތަފްޞީލުކޮށްދެއްވާ.',
          otherPlaceholder: 'Your answer',
          otherPlaceholderDv: 'ތިޔަބޭފުޅާގެ ޖަވާބު',
        },
        {
          kind: 'field',
          id: 'recommend',
          type: 'multi_choice',
          label: LONG_EN,
          labelDv: LONG_DV,
          options: [
            { value: 'ppy', label: 'Practice Parliament for Youth (PPY)', labelDv: 'ޕްރެކްޓިސް ޕާލިމެންޓް ފޮރ ޔޫތު' },
            { value: 'camp', label: 'Leadership camp', labelDv: 'ލީޑަރޝިޕް ކޭމްޕް' },
          ],
        },
        { kind: 'content', id: 'note', contentType: 'heading', text: 'Declaration', textDv: 'އިޢުލާން', align: 'center' },
      ],
    },
  ],
}

const brand = {
  name: 'JustForms',
  custom: false,
  logoUrl: null,
  logoDarkUrl: null,
  iconUrl: null,
  supportUrl: null,
  poweredBy: true,
  themeUrl: null,
  manifestUrl: '/manifest.webmanifest',
  version: 'dev',
}
const FONTS = 'https://fonts.mv/css2?family=MV+Faseyha:wght@400;700&display=swap'
const live = {
  formId: 'f1',
  versionId: 'v1',
  version: 1,
  orgName: 'Example Office',
  brand,
  accessMode: 'public',
  title: 'Youth programme feedback / ޒުވާނުންގެ ޕްރޮގްރާމްގެ ފީޑްބެކް',
  schema,
  thaanaFontCssUrl: FONTS,
  uploadNonce: 'n',
  maxUploadMb: 10,
  respondentEmail: null,
  captcha: null,
  saveProgress: null,
  friction: false,
}
const summary = {
  id: 'f1',
  orgId: 'o1',
  orgSlug: 'example',
  slug: SLUG,
  url: `https://forms.example.org/${SLUG}`,
  previousSlugs: [],
  title: 'Youth programme feedback / ޒުވާނުންގެ ޕްރޮގްރާމްގެ ފީޑްބެކް',
  status: 'draft',
  accessMode: 'public',
  draftRevision: 1,
  currentVersion: null,
  role: 'owner',
  embedOrigins: [],
  retentionDays: null,
  otpAllowedDomains: [],
  otpOneResponse: false,
  captcha: 'off',
  saveProgress: false,
  saveProgressDays: 7,
  settings: {},
}
const meta = {
  version: 'dev',
  features: {
    ai: false,
    aiVision: false,
    oidc: false,
    oidcAutoRedirect: false,
    localLogin: true,
    demo: false,
    email: false,
    captcha: 'none',
    captchaBusyThreshold: 0,
  },
  thaanaFontCssUrl: FONTS,
  trashDays: 30,
}
const me = {
  id: 'u1',
  email: 'owner@example.org',
  displayName: 'Form owner',
  isSuperadmin: false,
  appearance: 'light',
  orgs: [{ id: 'o1', name: 'Example Office', slug: 'example', role: 'admin' }],
}

// Form size (settings.size): a Dhivehi form like a real survey, long Thaana labels with English
// help text and English Yes/No options, at Small, Medium (unset) and Large.
const SIZES = ['sm', 'md', 'lg']
const sizeQuestion = (id) => ({
  kind: 'field',
  id,
  type: 'single_choice',
  label: '',
  labelDv: LONG_DV,
  description: 'Since taking part in the programme, have you taken on any leadership or decision-making role, even if it was not an elected position?',
  required: true,
  options: [
    { value: 'yes', label: 'Yes' },
    { value: 'no', label: 'No' },
  ],
})
const sizeForm = (size) => ({
  ...live,
  title: 'ޒުވާނުންގެ ޕްރޮގްރާމްގެ ފީޑްބެކް',
  schema: {
    schemaVersion: '3',
    settings: { title: '', titleDv: 'ޒުވާނުންގެ ޕްރޮގްރާމްގެ ފީޑްބެކް', ...(size === 'md' ? {} : { size }) },
    pages: [{ id: 'page_1', elements: [sizeQuestion('role'), sizeQuestion('role_2'), sizeQuestion('role_3')] }],
  },
})
const sizeSlug = (size) => `size-${size}`

const API = {
  [`/api/v1/public/forms/${SLUG}`]: live,
  ...Object.fromEntries(SIZES.map((size) => [`/api/v1/public/forms/${sizeSlug(size)}`, sizeForm(size)])),
  '/api/v1/meta': meta,
  '/api/v1/auth/me': me,
  '/api/v1/forms/f1': summary,
  '/api/v1/forms/f1/draft': { schema, revision: 1, canUndo: false, canRedo: false },
  '/api/v1/forms/f1/versions': [],
}

// -- a static server for dist/: /{slug} is the public form, everything else the studio --------

const TYPES = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png' }
const server = http.createServer((req, res) => {
  const url = new URL(req.url ?? '/', 'http://x')
  let file = path.join(dist, decodeURIComponent(url.pathname))
  if (!file.startsWith(dist) || !existsSync(file) || statSync(file).isDirectory())
    file = path.join(dist, new RegExp(`^/(${[SLUG, ...SIZES.map(sizeSlug)].join('|')})/?$`).test(url.pathname) ? 'form.html' : 'index.html')
  res.setHeader('Content-Type', TYPES[path.extname(file)] ?? 'application/octet-stream')
  createReadStream(file).pipe(res)
})
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
const base = `http://127.0.0.1:${server.address().port}`

const browser = await chromium.launch()
const failed = []

async function page(viewport) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 2, colorScheme: 'light' })
  const p = await context.newPage()
  await p.route('**/api/v1/**', (route) => {
    const u = new URL(route.request().url())
    if (u.pathname.startsWith('/api/v1/public/branding/')) return route.fulfill({ json: brand })
    const body = API[u.pathname]
    return body === undefined
      ? route.fulfill({ status: 404, json: { detail: 'not_found' } })
      : route.fulfill({ json: body })
  })
  return p
}

async function shot(name, viewport, steps) {
  try {
    const p = await page(viewport)
    await steps(p)
    await p.evaluate(() => document.fonts.ready)
    await p.waitForTimeout(400)
    await p.screenshot({ path: path.join(out, `${name}.png`), fullPage: true })
    console.log(`ok   ${name}`)
    await p.context().close()
  } catch (err) {
    failed.push(name)
    console.error(`FAIL ${name}: ${err?.message ?? err}`)
  }
}

const DESKTOP = { width: 1280, height: 900 }
const PHONE = { width: 390, height: 844 }

const publicForm = async (p) => {
  await p.goto(`${base}/${SLUG}`)
  await p.getByText('Maybe/Undecided').first().waitFor()
}

await shot('public-desktop', DESKTOP, publicForm)
await shot('public-phone', PHONE, publicForm)
await shot('public-other-open-desktop', DESKTOP, async (p) => {
  await publicForm(p)
  await p.locator('#q-join-other').click()
  await p.locator('#q-join-other-text').fill('After my exams')
})
await shot('public-other-open-phone', PHONE, async (p) => {
  await publicForm(p)
  await p.locator('#q-join-other').click()
  await p.locator('#q-join-other-text').fill('After my exams')
})

for (const size of SIZES) {
  const sized = async (p) => {
    await p.goto(`${base}/${sizeSlug(size)}`)
    await p.getByText('Yes').first().waitFor()
  }
  await shot(`public-size-${size}-phone`, PHONE, sized)
  await shot(`public-size-${size}-desktop`, DESKTOP, sized)
}

// The respondent's own size: the owner left Medium, the respondent picks Large in the header's
// "Text size" buttons; the choice is remembered on the device (the shot is taken after a reload).
await shot('public-size-respondent-lg-phone', PHONE, async (p) => {
  await p.goto(`${base}/${sizeSlug('md')}`)
  const large = p.getByRole('group', { name: 'Text size' }).getByRole('button', { name: 'Large' })
  await large.click()
  await p.reload()
  await p.getByRole('group', { name: 'Text size' }).getByRole('button', { name: 'Large', pressed: true }).waitFor()
  await p.locator('[data-df-form="lg"]').waitFor()
})

const builder = async (p) => {
  await p.goto(`${base}/forms/f1/edit`)
  await p.getByText('Maybe/Undecided').first().waitFor({ timeout: 15000 })
}
await shot('builder-canvas', DESKTOP, builder)
await shot('builder-question-inspector', { width: 1440, height: 1000 }, async (p) => {
  await builder(p)
  // Select the choice question: its inspector shows the English and Dhivehi boxes.
  await p.locator('[data-inline-text="el:join:label"]').first().click()
  await p.getByLabel('Label, Dhivehi').first().waitFor({ timeout: 10000 })
})
await shot('builder-inline-edit-long-label', { width: 1440, height: 1000 }, async (p) => {
  await builder(p)
  await p.locator('[data-inline-text="el:recommend:label"]').first().click()
  await p.locator('[data-inline-text="el:recommend:label"]').first().click().catch(() => {})
  await p.getByLabel('Edit question label, Dhivehi').first().waitFor({ timeout: 10000 })
})
// WYSIWYG editing: the selected question's label edited in place, with the format toolbar.
await shot('builder-inline-edit-toolbar', { width: 1440, height: 1000 }, async (p) => {
  await builder(p)
  await p.locator('[data-inline-text="el:join:label"]').first().click()
  const en = p.getByLabel('Edit question label, English').first()
  await en.waitFor({ timeout: 10000 })
  // Select "next programme" so the toolbar shows Bold on.
  await en.evaluate((el) => {
    const strong = el.querySelector('strong')
    if (!strong) return
    const range = document.createRange()
    range.selectNodeContents(strong)
    const sel = document.getSelection()
    sel?.removeAllRanges()
    sel?.addRange(range)
  })
  await p.locator('[data-format-toolbar]').first().waitFor({ timeout: 10000 })
})
await shot('builder-inline-edit-toolbar-phone', PHONE, async (p) => {
  await builder(p)
  await p.locator('[data-inline-text="el:join:label"]').first().click()
  await p.locator('[data-format-toolbar]').first().waitFor({ timeout: 10000 })
})
await shot('builder-form-title-inspector', { width: 1440, height: 1000 }, async (p) => {
  await builder(p)
  await p.getByRole('group', { name: 'Form title and description' }).click({ position: { x: 5, y: 5 } })
  await p.getByLabel('Title, Dhivehi').first().waitFor({ timeout: 10000 })
})

await browser.close()
server.close()
console.log(`screenshots in ${out}${failed.length ? `; failed: ${failed.join(', ')}` : ''}`)
if (failed.length) process.exitCode = 1
