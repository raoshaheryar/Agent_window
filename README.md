# AgentDesk UI Automation

Browser-based UI automation for AgentDesk, written with Playwright and TypeScript. The suite drives a real browser through the product workflows and keeps credentials outside the source tree.

## What the suite covers

The authenticated scenarios exercise these areas:

- Sign-up
- Email verification
- Login and sign-in
- Office connection setup
- Tax authority connection
- Taxpayer selection

A separate pair of public example tests is tagged `@ci`. Those examples open the public Playwright documentation site. They do not sign in to AgentDesk.

This repository does not claim that every test has passed. Run the suite locally and read the Playwright report for the result of a given execution.

## Prerequisites

- Node.js (LTS)
- npm
- Git

## Installation

```bash
npm ci
npx playwright install chromium
```

`npm ci` installs the dependency versions locked in `package-lock.json`. The second command installs the Chromium browser used by the local projects and by GitHub Actions.

## Environment configuration

Copy the example file and fill in the values on your machine:

```bash
cp .env.example .env
```

On Windows PowerShell:

```powershell
Copy-Item .env.example .env
```

Set the variables in `.env` locally. Do not commit `.env`, and do not put real credentials in source control. `.env.example` lists the variable names with empty values.

The application URL and API host are configured only through environment variables:

- `AGENTDESK_BASE_URL`
- `AGENTDESK_API_HOST`

Email verification uses `AUTOMATION_OTP`:

- When `AUTOMATION_OTP` is a 6-digit value, the test submits that code and does not print it.
- When `AUTOMATION_OTP` is empty, an interactive browser session can type the code.
- When the variable is empty and the session is not interactive, the test stops instead of inventing a code.

Office, tax-authority, and taxpayer values are also read from `.env` when those steps run. Leave any variable empty until you are ready to use that step.

## Running tests

Run the full Playwright suite:

```bash
npm test
```

`npm test` includes the authenticated AgentDesk specs. It needs a local `.env` and a browser.

Run one authenticated spec in Chromium:

```bash
npx playwright test tests/login.spec.ts --project=chromium
npx playwright test tests/signup-signin.spec.ts --project=chromium
```

### Headed browser

The Chromium project opens a visible browser for local runs. GitHub Actions sets `CI`, and that job stays headless. To force a visible browser on any project, add `--headed`:

```bash
npx playwright test tests/signup-signin.spec.ts --project=chromium --headed
```

### HTML report

Failed attempts keep a screenshot, a trace, and a video under `test-results/`. The HTML report is written to `playwright-report/`. Open it with:

```bash
npm run report
```

That command runs `playwright show-report`. Treat the report, screenshots, traces, and videos as private output.

## Public dashboard

A separate static dashboard can be published to a public GitHub Pages repository named `AgentDesk-Automation-Report`. The approved summary contains dates, counts, and reviewed content ids. Display text comes from the reviewed catalog in the builder. The private HTML report is not copied.

```bash
npm run dashboard
```

That command checks the approved summary and writes a local preview to `reports/public/site/`. Publishing instructions, the allowlist, and the `REPORTS_REPO_TOKEN` secret are documented in `docs/public-dashboard.md`.

## Continuous integration

GitHub Actions runs on pushes and pull requests to `main` and `master`. The workflow installs dependencies, installs Chromium, and runs only:

```bash
npx playwright test --grep @ci --project=chromium
```

That selects the two public Playwright example tests tagged `@ci`. Authenticated AgentDesk tests are excluded from CI. The workflow does not upload screenshots, traces, or reports.

## Privacy

Keep these private:

- Test accounts and mailbox addresses
- One-time verification codes
- Passwords
- Taxpayer and office credentials
- Screenshots, traces, and videos
- Private reports under `reports/private/`

Do not commit `.env` or paste live values into issues, pull requests, or client documents.

## Project structure

```text
.
├── .github/workflows/playwright.yml   # CI job for the @ci examples
├── .github/workflows/publish-dashboard.yml
├── docs/public-dashboard.md           # How to publish the sanitized dashboard
├── fixtures/                          # Shared Playwright test fixture
├── pages/                             # Page objects for the UI flows
├── reports/public/approved-summary.json
├── scripts/publish-dashboard.mjs      # Allowlist check and static site builder
├── scripts/push-public-dashboard.sh   # Actions-only copy to the public report repo
├── support/                           # Email allocation, verification, and redaction helpers
├── tests/
│   ├── example.spec.ts                # Public @ci examples
│   ├── login.spec.ts                  # Login and onboarding coverage
│   └── signup-signin.spec.ts          # Sign-up, sign-out, and sign-in journey
├── .env.example                       # Variable names only
├── package.json
├── package-lock.json
├── playwright.config.ts               # Projects, reporters, and environment loading
└── README.md
```

Generated folders such as `node_modules/`, `test-results/`, and `playwright-report/` are local and are listed in `.gitignore`.
