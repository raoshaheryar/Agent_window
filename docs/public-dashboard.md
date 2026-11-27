# Public automation dashboard

The automation repository stays private. A separate public repository, `AgentDesk-Automation-Report`, receives only a static dashboard.

The dashboard is built from one file:

`reports/public/approved-summary.json`

That file may contain dates, counts, durations from the reviewed duration list, and ids. The words on the page come from the reviewed catalog in `scripts/publish-dashboard.mjs`. A value that is not in that catalog is rejected. The builder does not read the Playwright HTML report, `test-results/`, screenshots, videos, traces, or `.env`.

## What the public site contains

The generated page shows:

- Project name and report date
- Passed, failed, skipped, and total counts
- Whether that execution was a targeted run or a full suite
- An execution summary
- Scenarios the suite covers, which are not pass results
- Issues confirmed by a later recorded run
- Observations that are still open
- Earlier executions, newest first

The headline counts always match the first history row. A targeted run is labeled and is not presented as a full-suite result.

## Approved fields

The builder rejects any key that is not in this list. String values are ids, dates, times, or a duration from the reviewed list. They are not free text.

| Location | Fields |
| --- | --- |
| Top level | `reportDate`, `headline`, `summaryIds`, `scenarioIds`, `resolvedIds`, `observationIds`, `history` |
| `headline` | `scope`, `date`, `passed`, `failed`, `skipped`, `total`, `duration`, `noteId` |
| Each `history` row | `date`, `timeUtc`, `scope`, `labelId`, `passed`, `failed`, `skipped`, `total`, `duration`, `noteId`, `failedScenarioIds`, `passedScenarioIds` |

`scope` is `targeted` or `full-suite`. Counts are whole numbers and must add up. Every failed scenario id is required. `duration` is empty or one of the duration strings reviewed in the builder. `timeUtc` is empty or `HH:MM`. Changing the words on the page requires a change to the catalog in the builder, followed by the self-test.

The same checks are applied to the generated HTML text. `styles.css` and `README.md` must match the reviewed copies in the builder. Validation errors do not print the rejected value.

## Check the dashboard locally

From the automation repository:

```bash
npm run dashboard
```

The command runs the self-test, deletes any previous preview, validates the approved summary, and writes a new preview to `reports/public/site/`. Open `reports/public/site/index.html` in a browser. That folder is gitignored.

```bash
node scripts/publish-dashboard.mjs --self-test
```

That command runs only the self-test. If validation fails, the preview is removed and nothing is published.

## Create the public repository

1. On GitHub, create a new public repository named exactly `AgentDesk-Automation-Report`.
2. Put it under the same account or organization as the private automation repository.
3. Initialize it with a README so the first clone is not empty. Do not import the automation source.
4. Leave GitHub Pages unset until the first publish creates the `gh-pages` branch.

The public repository should never contain `.env`, test accounts, the Playwright HTML report, screenshots, videos, traces, or browser logs.

## Create the deployment secret

Create a fine-grained personal access token. This is the minimum permission set:

- Resource owner: the account that owns `AgentDesk-Automation-Report`
- Repository access: only `AgentDesk-Automation-Report`
- Contents: Read and write
- No other account or repository permissions
- No access to the private automation repository

Do not use a classic token with the `repo` scope. That scope can read and write private repositories.

In the private automation repository, open Settings, Secrets and variables, Actions, and create a repository secret:

- Name: `REPORTS_REPO_TOKEN`
- Value: the token

Do not put the token in a workflow file, a script, the approved summary, or the generated site. The workflow passes the secret only as an environment variable. The publish script does not print it, does not put it in the remote address, and asks Git for it through a local helper.

## Publish an update

1. Change only `reports/public/approved-summary.json`, using counts and names copied from a real execution.
2. Run `npm run dashboard` and confirm the local preview.
3. Commit and push that summary to the private repository when you are ready. The dashboard workflow does not run on a normal push.
4. In the private repository, open Actions, choose **Publish public dashboard**, and run the workflow manually.
5. After the first successful run, open the public repository's Settings, Pages, and deploy from the `gh-pages` branch at the repository root.

The publish script runs validation and rebuilds the site before it clones or pushes. If validation fails, the script stops and does not publish the previous preview. It then copies only `index.html`, `styles.css`, `README.md`, and `.nojekyll`. Hidden files, links, and directories are rejected. The workflow does not run Playwright and it does not upload the local HTML report.

A later publish replaces the files on `gh-pages` with a normal push. It does not force-push `main`.

## Update rules

- Record a full suite only when the command ran the whole Chromium suite.
- Record a targeted run with the tests that were actually selected, and say how many tests were not run.
- Keep failure names as they were printed for that execution.
- Leave `duration` empty when Playwright did not print one.
- Do not add a result that was not printed by Playwright.
- Do not paste logs, response bodies, account values, or file paths into the summary.
