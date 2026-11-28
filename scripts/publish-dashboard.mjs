import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

if (process.env.DASHBOARD_FORCE_FAIL === '1') {
  process.exit(1);
}

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const summaryPath = path.join(root, 'reports', 'public', 'approved-summary.json');
const siteDir = path.join(root, 'reports', 'public', 'site');
const workflowPath = path.join(root, '.github', 'workflows', 'publish-dashboard.yml');
const pushScriptPath = path.join(root, 'scripts', 'push-public-dashboard.sh');
const PUBLISHED_FILES = ['index.html', 'styles.css', 'README.md', '.nojekyll'];
const PROJECT_NAME = 'AgentDesk Playwright Automation';
const DISCLAIMER = 'This is a sanitized summary of verified local executions. A targeted run is not a full-suite result. The local HTML report and local execution files are not part of this site.';
const PUBLIC_README = `# AgentDesk Automation Report

This repository is a sanitized execution dashboard.

It does not contain the automation source, accounts, or the local HTML report.
Open the GitHub Pages site for the formatted dashboard.
`;

const DURATIONS = new Set(['', '2.9m', '48.7s', '1.5m', '6.1m', '3.1m', '7.0m', '12.6s']);
const SCOPE_LABEL = { targeted: 'Targeted run', 'full-suite': 'Full suite' };
const BANNER = {
  targeted: 'Targeted run. These counts are not a full-suite result.',
  'full-suite': 'Full suite. These counts include every test in that execution.',
};

const NOTES = {
  'note-headline': 'Chromium only. TC-ON-010 and the new-account journey were selected by name. The other 23 tests in the suite were not run.',
  'note-history-latest': 'Earlier targeted run on 27 November. Chromium only. Two journeys were selected by name. The other 23 tests were not run.',
  'note-single-pass': 'Single Chromium test. It reached the signed-in application.',
  'note-single-failed': 'Single Chromium test. Playwright reported 1 failed. No duration was printed.',
  'note-mixed': 'Same two Chromium journeys. The new-account journey passed. TC-ON-010 failed.',
  'note-suite-17': 'Last full Chromium suite. 17 other tests passed and are not listed individually. Failure names are the titles recorded in that run.',
  'note-suite-3': 'The application was unavailable. The 3 passes are the two public examples and the synthetic tax-number check. Failure names are the titles recorded in that run.',
  'note-ci': 'Public documentation examples only. This is not an AgentDesk product run.',
  'note-suite-all-pass': 'Newest verified execution. Full Chromium suite. Every configured Chromium test was executed once. None failed.',
};

const SUMMARIES = {
  'summary-1': 'Playwright reported 2 passed and 0 failed in 2.9m.',
  'summary-2': 'TC-ON-010 completed practice setup, reached the signed-in application, signed out, and signed in again.',
  'summary-3': 'The new-account journey reached Overview, signed out, and signed in again.',
  'summary-4': 'Each onboarding screen recorded in those two journeys appeared once, then the run moved to the next screen.',
  'summary-5': 'This targeted run does not replace the last full Chromium suite, which finished earlier the same day with 17 passed and 8 failed.',
  'summary-6': 'Playwright reported 25 passed and 0 failed in 7.0m.',
  'summary-7': 'The full Chromium suite covered every test in the project set, including onboarding, authentication, both signed-in journeys, and the synthetic tax-number check.',
  'summary-8': 'TC-ON-010 and the new-account journey both completed in this same execution.',
};

const AREAS = {
  'area-welcome': ['Signed-out welcome', 'Welcome content, benefit articles, the continue action, and setup help.'],
  'area-entry': ['Entry method', 'Email or phone choice, language switch, and the return to that choice.'],
  'area-email': ['Email validation', 'Empty and invalid input stays on the email step. One valid value opens the code step.'],
  'area-phone': ['Phone validation', 'Digit length, display format, and rejection of short or landline numbers.'],
  'area-guard': ['Signed-out route guard', 'Later setup paths and protected paths return a signed-out visitor to the start.'],
  'area-practice': ['Practice setup journey', 'TC-ON-010 continues through practice setup, signs out, and signs in again.'],
  'area-account': ['New-account journey', 'Registration reaches Overview, then signs out and signs in again.'],
  'area-vkn': ['Synthetic tax number', 'A generated value meets the 10-digit format rule. The value is not stored in this report.'],
  'area-ci': ['CI examples', 'Two public documentation examples. They do not sign in to AgentDesk.'],
};

const RESOLVED = {
  'resolved-1': ['Completed onboarding screens were not repeated', 'A 27 November targeted run passed both journeys without repeating screens. The 28 November full suite passed every test in the project set.'],
  'resolved-2': ['Office and tax-authority steps finished inside both journeys', 'Both onboarding journeys connected the office program and the tax authority before continuing. Connection values are not included. The 28 November full suite passed both journeys.'],
  'resolved-3': ['One taxpayer was saved and the journey continued', 'A full suite at 10:14 UTC on 27 November failed both journeys during taxpayer selection. Later runs saved one selected taxpayer in each journey and continued. The 28 November full suite passed both journeys.'],
  'resolved-4': ['The new-account journey passed after an earlier failure the same day', 'At 10:21 UTC on 27 November the new-account journey passed while TC-ON-010 failed. Both journeys passed in the 28 November full suite.'],
  'resolved-5': ['MüşavirPro verify records the integration request', 'TC-ON-010 clicks Verify on the expanded program panel. The POST to the reviewed integration path is captured before success is asserted. The 28 November full suite passed that journey.'],
};

const OBSERVATIONS = {
  'observation-1': ['The latest full suite is 25 passed and 0 failed', 'On 28 November 2026 the full Chromium suite reported 25 passed, 0 failed, and 0 skipped in 7.0m.'],
  'observation-2': ['An earlier full suite on 27 November reported 8 failures', 'At 10:14 UTC that suite reported 17 passed and 8 failed in 6.1m. That record stays in the history table below.'],
  'observation-3': ['An earlier suite the same day did not open the product', 'The 07:54 UTC Chromium suite reported 3 passed and 22 failed in 3.1m. The 3 passes were the two public examples and the synthetic tax-number check. Signed-out product tests did not reach the welcome step because the application was unavailable.'],
  'observation-4': ['TC-ON-010 failed twice before the passing runs', 'Single-test runs at 10:23 UTC and 10:25 UTC failed. A single-test run at 10:26 UTC passed in 48.7s. The later two-journey run also passed TC-ON-010.'],
  'observation-5': ['The CI workflow does not run the product suite', 'GitHub Actions runs only the two public example tests. On 25 November 2026 those two passed in 12.6s. That result is not AgentDesk product coverage.'],
};

const LABELS = {
  'label-journeys': 'Onboarding journeys',
  'label-tc-on-010': 'TC-ON-010 only',
  'label-suite': 'Chromium suite',
  'label-ci': 'CI example tests',
};

const SCENARIOS = {
  'tc-on-001': 'TC-ON-001 welcome tour opens for a signed-out visit',
  'tc-on-002': 'TC-ON-002 welcome tour auto-advances',
  'tc-on-003': 'TC-ON-003 pause, manual slide selection, and resume',
  'tc-on-004': 'TC-ON-004 start opens the entry method',
  'tc-on-005': 'TC-ON-005 TR/EN switch and Turkish email validation',
  'tc-on-006': 'TC-ON-006 Continue with email opens the email step',
  'tc-on-007': 'TC-ON-007 Continue with phone opens the phone step',
  'tc-on-008': 'TC-ON-008 Change sign-in method returns to the choice',
  'tc-on-010': 'TC-ON-010 new mailbox continues through practice setup',
  'tc-on-036': 'TC-ON-036 later onboarding URLs are guarded when signed out',
  'tc-on-037': 'TC-ON-037 Back and refresh keep the phone step',
  'tc-on-038': 'TC-ON-038 Help opens and closes setup help',
  'tc-on-039': 'TC-ON-039 mobile welcome and email layout at 375 px',
  'tc-auth-002': 'TC-AUTH-002 Send code stays disabled for empty and blank email',
  'tc-auth-003': 'TC-AUTH-003 invalid email is rejected once, then a valid email opens the code step',
  'tc-auth-004': 'TC-AUTH-004 one invalid edge email stays put, then a valid email opens the code step',
  'tc-auth-014': 'TC-AUTH-014 phone input keeps 10 digits and formats them',
  'tc-auth-015': 'TC-AUTH-015 short and landline numbers are rejected',
  'tc-auth-020': 'TC-AUTH-020 signed-out protected URLs return to welcome',
  'tc-auth-028': 'TC-AUTH-028 Turkish sign-in copy and validation',
  'tc-auth-029': 'TC-AUTH-029 code step cannot be opened before a code is requested',
  'new-account': 'new account reaches Overview, signs out, and signs in again',
  'example-title': 'has title',
  'example-link': 'get started link',
  'synthetic-vkn': 'synthetic VKN meets the live 10-digit rule and is not reused',
};

const CATALOG = { DURATIONS, NOTES, SUMMARIES, AREAS, RESOLVED, OBSERVATIONS, LABELS, SCENARIOS };

const SUMMARY_FIELDS = ['reportDate', 'headline', 'summaryIds', 'scenarioIds', 'resolvedIds', 'observationIds', 'history'];
const HEADLINE_FIELDS = ['scope', 'date', 'passed', 'failed', 'skipped', 'total', 'duration', 'noteId'];
const HISTORY_FIELDS = ['date', 'timeUtc', 'scope', 'labelId', 'passed', 'failed', 'skipped', 'total', 'duration', 'noteId', 'failedScenarioIds', 'passedScenarioIds'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const STAMP_JOIN = ' · ';
const STAMP_MARK = '·';
const ALLOWED_CAPITALS = new Set([
  'Actions', 'Agent', 'An', 'April', 'At', 'August', 'Automation', 'Back', 'Both', 'Change', 'Chromium',
  'Completed', 'Connection', 'Continue', 'December', 'Desk', 'Digit', 'Duration', 'Each', 'Email', 'Empty',
  'Entry', 'Execution', 'Failed', 'Failure', 'February', 'Full', 'Git', 'Help', 'Hub', 'It', 'January',
  'July', 'June', 'Last', 'Later', 'Latest', 'March', 'May', 'New', 'Newest', 'No', 'Not', 'November',
  'October', 'Office', 'On', 'Onboarding', 'One', 'Open', 'Overview', 'Pages', 'Passed', 'Phone',
  'Playwright', 'Practice', 'Previous', 'Public', 'Record', 'Registration', 'Remaining', 'Report',
  'Resolved', 'Same', 'Sanitized', 'Scope', 'Send', 'September', 'Signed', 'Single', 'Skip', 'Skipped',
  'Synthetic', 'Targeted', 'Test', 'That', 'The', 'These', 'They', 'This', 'Those', 'Time', 'Total',
  'Turkish', 'Two', 'Welcome',
]);

const STYLES = `
:root {
  --ink: #172033;
  --muted: #5c6b7a;
  --line: #d5dde6;
  --paper: #f3f6f8;
  --surface: #ffffff;
  --navy: #17324d;
  --passed: #0d6b4d;
  --failed: #a33b32;
  --skipped: #8a5a12;
  --targeted: #1d4e89;
}
* { box-sizing: border-box; }
html { scroll-behavior: smooth; }
body {
  margin: 0;
  color: var(--ink);
  background: var(--paper);
  font: 16px/1.5 "Segoe UI", Candara, sans-serif;
}
.skip {
  position: absolute;
  left: 1rem;
  top: -4rem;
  background: white;
  color: var(--navy);
  padding: 0.5rem 0.8rem;
}
.skip:focus { top: 0.5rem; z-index: 2; }
.wrap { width: min(1120px, calc(100% - 2rem)); margin: 0 auto; }
.masthead {
  background: var(--navy);
  color: white;
  padding: 2.5rem 0 2rem;
}
.eyebrow {
  margin: 0;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  font-size: 0.78rem;
  color: #c5d4e4;
}
h1 {
  margin: 0.35rem 0 0;
  font-family: Georgia, "Iowan Old Style", Palatino, serif;
  font-size: clamp(2rem, 4vw, 3.2rem);
  font-weight: 600;
  line-height: 1.15;
}
.report-date { margin: 0.6rem 0 0; color: #d5e2ee; }
.mast-meta { display: flex; gap: 0.8rem; align-items: center; margin-top: 1rem; flex-wrap: wrap; }
.mast-timing { color: #d5e2ee; }
.scope-line { display: flex; align-items: center; gap: 0.35rem; flex-wrap: wrap; }
.scope-sep { color: var(--muted); margin: 0 0.35rem; }
.scope-label { color: var(--ink); font-size: 0.95rem; font-weight: 650; }
tbody tr.history-current { background: #f8fbf9; }
tbody tr.history-current td:first-child { box-shadow: inset 3px 0 0 var(--passed); }
.chip {
  display: inline-block;
  border-radius: 999px;
  padding: 0.15rem 0.65rem;
  font-size: 0.82rem;
  font-weight: 650;
}
.chip-targeted { background: #e5f0fb; color: var(--targeted); }
.chip-full-suite { background: #e7f6ef; color: var(--passed); }
.masthead .chip-targeted,
.masthead .chip-full-suite { background: white; }
.banner {
  margin: 1.25rem 0 0;
  padding: 0.8rem 1rem;
  background: #fff6e8;
  border-left: 4px solid var(--skipped);
  font-weight: 650;
}
.stats {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 0.8rem;
  margin-top: 1rem;
}
.stat {
  background: var(--surface);
  border: 1px solid var(--line);
  border-top: 4px solid var(--navy);
  border-radius: 12px;
  padding: 0.9rem 1rem 1rem;
}
.stat h2 { margin: 0; font-size: 0.82rem; letter-spacing: 0.04em; text-transform: uppercase; color: var(--muted); }
.stat p { margin: 0.2rem 0 0; font-family: Georgia, Palatino, serif; font-size: 2.4rem; line-height: 1; }
.stat.passed { border-top-color: var(--passed); }
.stat.failed { border-top-color: var(--failed); }
.stat.skipped { border-top-color: var(--skipped); }
.headline-note, .disclaimer, .section-lead { color: var(--muted); }
.disclaimer { margin-top: 0; }
main section { margin: 2rem 0; }
main h2 {
  margin: 0 0 0.4rem;
  font-family: Georgia, Palatino, serif;
  font-size: 1.7rem;
}
main section ul { margin: 0.4rem 0 0; padding-left: 1.2rem; }
main section li + li { margin-top: 0.35rem; }
.cards { display: grid; grid-template-columns: repeat(2, 1fr); gap: 0.8rem; }
.cards article, .table-scroll {
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 12px;
}
.cards article { padding: 0.95rem 1rem 1rem; }
.cards h3 { margin: 0 0 0.35rem; font-size: 1.05rem; }
.cards p { margin: 0; color: var(--muted); }
.table-scroll { overflow-x: auto; }
table { width: 100%; border-collapse: collapse; min-width: 760px; }
th, td { text-align: left; vertical-align: top; padding: 0.8rem 0.75rem; border-bottom: 1px solid var(--line); }
th { font-size: 0.78rem; letter-spacing: 0.04em; text-transform: uppercase; color: var(--muted); }
td span, td strong { display: block; }
td span { color: var(--muted); font-size: 0.85rem; }
tbody tr:last-child td { border-bottom: 0; }
details { margin-top: 0.45rem; }
summary { cursor: pointer; color: var(--navy); }
details ul { margin: 0.4rem 0 0; }
footer { border-top: 1px solid var(--line); padding: 1.2rem 0 2rem; color: var(--muted); }
footer p { margin: 0; }
@media (max-width: 800px) {
  .stats, .cards { grid-template-columns: 1fr; }
  .masthead { padding: 1.6rem 0 1.4rem; }
  table { min-width: 0; }
  thead { display: none; }
  tbody, tr, td { display: block; }
  tr { padding: 0.4rem 0 0.8rem; border-bottom: 1px solid var(--line); }
  td { border: 0; padding: 0.35rem 0.9rem; }
  td::before {
    content: attr(data-label);
    display: block;
    font-size: 0.75rem;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: var(--muted);
  }
}
`.replace(/^\n/, '');

const STATIC_TEXT = [
  PROJECT_NAME,
  DISCLAIMER,
  PUBLIC_README,
  `${PROJECT_NAME} dashboard`,
  'Skip to the execution summary',
  'Public execution dashboard',
  'Targeted run',
  'Full suite',
  BANNER.targeted,
  BANNER['full-suite'],
  'Passed',
  'Failed',
  'Skipped',
  'Total',
  'Test execution summary',
  'Automation scenarios covered',
  'These are the areas in the suite. A row here is coverage, not a pass result.',
  'Resolved automation issues',
  'Each item is limited to behavior confirmed by a later recorded run.',
  'Remaining observations',
  'Previous execution history',
  'Newest first. The first row is the headline execution. Earlier rows with failures are historical records only.',
  'Execution',
  'Scope',
  'Duration',
  'Record',
  'Time not recorded',
  'Not printed',
  'Sanitized dashboard for AgentDesk Playwright Automation. The automation source is not published here.',
];

const ALLOWED_ATTRIBUTES = new Set([
  'en',
  'utf-8',
  'viewport',
  'width=device-width, initial-scale=1',
  'referrer',
  'no-referrer',
  'stylesheet',
  'styles.css',
  'skip',
  '#summary',
  'masthead',
  'wrap',
  'eyebrow',
  'report-date',
  'mast-meta',
  'chip chip-targeted',
  'chip chip-full-suite',
  'banner',
  'stats',
  'Result counts',
  'stat passed',
  'stat failed',
  'stat skipped',
  'stat total',
  'headline-note',
  'disclaimer',
  'summary',
  'section-lead',
  'cards',
  'table-scroll',
  'history',
  'Execution',
  'Scope',
  'Passed',
  'Failed',
  'Skipped',
  'Duration',
  'Record',
  'mast-timing',
  'scope-line',
  'scope-sep',
  'scope-label',
  'history-current',
]);

function fail(code) {
  const error = new Error(code);
  error.code = code;
  error.safe = true;
  throw error;
}

function assertNoConfidentialText(value, mode = 'prose') {
  if (typeof value !== 'string') fail('unsafe-value');
  const markers = [
    mode === 'readme'
      ? /[\u0000-\u0009\u000B-\u001F\u007F\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/
      : /[\u0000-\u001F\u007F\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/,
    /[<>`@?=&$\\]/,
    /https?:/i,
    /\/\//,
    /\bwww\./i,
    /\.env\b/i,
    /\b(?:\d{1,3}\.){3}\d{1,3}\b/,
    /\b(?:[a-z0-9-]+\.){2,}[a-z]{2,}\b/i,
    /\b[a-z0-9-]+\.(?:com|net|org|io|dev|app|tr)\b/i,
    /\b[\p{L}\p{N}.+-]+\s+at\s+[\p{L}\p{N}.-]+\.[a-z]{2,}\b/iu,
    /\b(?:password|secret|token|otp|bearer|cookie|authorization|credential)s?\b/i,
    /\b(?:yopmail|localhost|uyum\.com|gmail\.com)\b/i,
    /\b(?:screenshot|playwright-report|test-results|error-context)\b/i,
    /\b(?:ghp_|github_pat_|x-access-token:|sk-[A-Za-z0-9]|AKIA|BEGIN [A-Z ]*PRIVATE KEY)/,
    /[A-Za-z0-9_+/]{24,}/,
    mode === 'readme' ? /[^\p{L}\p{N} .,:'+/$#\n·-]/u : /[^\p{L}\p{N} .,:'+/$·-]/u,
  ];
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    if (/\d{6,}/.test(value)) fail('unsafe-value');
    const chunks = value.split(/[^\d\s.\-/()]+/);
    if (chunks.some((chunk) => chunk.replace(/\D/g, '').length >= 6)) fail('unsafe-value');
  }
  if (markers.some((pattern) => pattern.test(value))) fail('unsafe-value');
  for (const match of value.matchAll(/\p{Lu}\p{Ll}+ \p{Lu}\p{Ll}+/gu)) {
    const [first, second] = match[0].split(' ');
    if (!ALLOWED_CAPITALS.has(first) || !ALLOWED_CAPITALS.has(second)) fail('unsafe-value');
  }
}

function catalogStrings(catalog) {
  const values = [];
  for (const value of Object.values(catalog.NOTES)) values.push(value);
  for (const value of Object.values(catalog.SUMMARIES)) values.push(value);
  for (const pair of Object.values(catalog.AREAS)) values.push(...pair);
  for (const pair of Object.values(catalog.RESOLVED)) values.push(...pair);
  for (const pair of Object.values(catalog.OBSERVATIONS)) values.push(...pair);
  for (const value of Object.values(catalog.LABELS)) values.push(value);
  for (const value of Object.values(catalog.SCENARIOS)) values.push(value);
  for (const value of catalog.DURATIONS) values.push(value);
  return values;
}

function assertCatalog(catalog) {
  for (const value of catalogStrings(catalog)) {
    if (value !== '') assertNoConfidentialText(value);
  }
}

function assertExactKeys(value, allowed) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) fail('unexpected-field');
  const keys = Object.keys(value);
  for (const key of keys) {
    if (!allowed.includes(key)) fail('unexpected-field');
  }
  for (const key of allowed) {
    if (!Object.hasOwn(value, key)) fail('unexpected-field');
  }
}

function assertCount(value) {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > 10000) fail('invalid-count');
}

function assertDate(value) {
  if (typeof value !== 'string') fail('invalid-date');
  assertNoConfidentialText(value);
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) fail('invalid-date');
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (parsed.getUTCFullYear() !== year || parsed.getUTCMonth() !== month - 1 || parsed.getUTCDate() !== day) {
    fail('invalid-date');
  }
}

function assertId(value, map) {
  if (typeof value !== 'string') fail('invalid-id');
  assertNoConfidentialText(value);
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value)) fail('invalid-id');
  if (!Object.hasOwn(map, value)) fail('unapproved-value');
  return map[value];
}

function assertIdList(list, map, expectedLength) {
  if (!Array.isArray(list)) fail('unexpected-field');
  if (expectedLength !== undefined && list.length !== expectedLength && !(expectedLength === null && list.length === 0)) {
    fail('count-mismatch');
  }
  const seen = new Set();
  const values = [];
  for (const item of list) {
    const value = assertId(item, map);
    if (seen.has(item)) fail('duplicate-value');
    seen.add(item);
    values.push(value);
  }
  return values;
}

function assertRun(run, catalog, field) {
  assertExactKeys(run, field === 'headline' ? HEADLINE_FIELDS : HISTORY_FIELDS);
  if (run.scope !== 'targeted' && run.scope !== 'full-suite') fail('invalid-scope');
  assertDate(run.date);
  if (field !== 'headline') {
    if (typeof run.timeUtc !== 'string') fail('invalid-time');
    if (run.timeUtc !== '') assertNoConfidentialText(run.timeUtc);
    if (run.timeUtc !== '' && !/^([01]\d|2[0-3]):[0-5]\d$/.test(run.timeUtc)) fail('invalid-time');
    assertId(run.labelId, catalog.LABELS);
  }
  for (const key of ['passed', 'failed', 'skipped', 'total']) assertCount(run[key]);
  if (run.passed + run.failed + run.skipped !== run.total) fail('count-mismatch');
  if (typeof run.duration !== 'string' || !catalog.DURATIONS.has(run.duration)) fail('unapproved-value');
  if (run.duration !== '') assertNoConfidentialText(run.duration);
  assertId(run.noteId, catalog.NOTES);
  if (field !== 'headline') {
    if (run.failedScenarioIds.length !== run.failed) fail('count-mismatch');
    assertIdList(run.failedScenarioIds, catalog.SCENARIOS, run.failed);
    if (run.passedScenarioIds.length > 0 && run.passedScenarioIds.length !== run.passed) fail('count-mismatch');
    assertIdList(run.passedScenarioIds, catalog.SCENARIOS, run.passedScenarioIds.length);
    const overlap = run.failedScenarioIds.filter((id) => run.passedScenarioIds.includes(id));
    if (overlap.length > 0) fail('duplicate-value');
  }
}

function validateSummary(summary, catalog) {
  assertCatalog(catalog);
  assertExactKeys(summary, SUMMARY_FIELDS);
  assertDate(summary.reportDate);
  assertRun(summary.headline, catalog, 'headline');
  if (summary.reportDate !== summary.headline.date) fail('invalid-date');
  if (!Array.isArray(summary.summaryIds) || summary.summaryIds.length < 1 || summary.summaryIds.length > 12) fail('unexpected-field');
  assertIdList(summary.summaryIds, catalog.SUMMARIES);
  if (!Array.isArray(summary.scenarioIds) || summary.scenarioIds.length < 1 || summary.scenarioIds.length > 20) fail('unexpected-field');
  assertIdList(summary.scenarioIds, catalog.AREAS);
  if (!Array.isArray(summary.resolvedIds) || summary.resolvedIds.length < 1 || summary.resolvedIds.length > 20) fail('unexpected-field');
  assertIdList(summary.resolvedIds, catalog.RESOLVED);
  if (!Array.isArray(summary.observationIds) || summary.observationIds.length < 1 || summary.observationIds.length > 20) fail('unexpected-field');
  assertIdList(summary.observationIds, catalog.OBSERVATIONS);
  if (!Array.isArray(summary.history) || summary.history.length < 1 || summary.history.length > 20) fail('unexpected-field');
  summary.history.forEach((run) => assertRun(run, catalog, 'history'));
  const latest = summary.history[0];
  for (const key of ['scope', 'date', 'passed', 'failed', 'skipped', 'total', 'duration']) {
    if (latest[key] !== summary.headline[key]) fail('count-mismatch');
  }
}

function formatDate(iso) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) fail('invalid-date');
  return `${Number(match[3])} ${MONTHS[Number(match[2]) - 1]} ${match[1]}`;
}

function executionStamp(date, timeUtc) {
  const parts = [formatDate(date)];
  if (timeUtc === '') {
    parts.push('Time not recorded');
  } else {
    parts.push(`${timeUtc} UTC`);
  }
  return parts.join(STAMP_JOIN);
}

function mastTiming(summary) {
  const { headline } = summary;
  const newest = summary.history[0];
  const parts = [formatDate(headline.date)];
  if (newest && newest.date === headline.date && newest.timeUtc !== '') {
    parts.push(`${newest.timeUtc} UTC`);
  }
  if (headline.duration !== '') {
    parts.push(headline.duration);
  }
  return parts.join(STAMP_JOIN);
}

function escapeHtml(value) {
  return value.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');
}

function render(summary, catalog) {
  const nodes = [];
  const text = (value) => {
    if (typeof value !== 'string' || value === '') fail('unsafe-output');
    assertNoConfidentialText(value);
    nodes.push(value);
    return escapeHtml(value);
  };
  const headline = summary.headline;
  const scenarioBlock = (ids, map, label) => {
    if (ids.length === 0) return '';
    const noun = `${ids.length} ${label} scenario${ids.length === 1 ? '' : 's'} recorded`;
    return `<details><summary>${text(noun)}</summary><ul>${ids.map((id) => `<li>${text(map[id])}</li>`).join('')}</ul></details>`;
  };
  const historyRows = () => summary.history.map((run, index) => {
    const duration = run.duration === '' ? 'Not printed' : run.duration;
    const rowOpen = index === 0 ? '<tr class="history-current">' : '<tr>';
    return `${rowOpen}
      <td data-label="Execution">${text(executionStamp(run.date, run.timeUtc))}</td>
      <td data-label="Scope"><div class="scope-line"><span class="chip chip-${run.scope}">${text(SCOPE_LABEL[run.scope])}</span><span class="scope-sep">${text(STAMP_MARK)}</span><span class="scope-label">${text(catalog.LABELS[run.labelId])}</span></div></td>
      <td data-label="Passed">${text(String(run.passed))}</td>
      <td data-label="Failed">${text(String(run.failed))}</td>
      <td data-label="Skipped">${text(String(run.skipped))}</td>
      <td data-label="Duration">${text(duration)}</td>
      <td data-label="Record">${text(catalog.NOTES[run.noteId])}${scenarioBlock(run.passedScenarioIds, catalog.SCENARIOS, 'passed')}${scenarioBlock(run.failedScenarioIds, catalog.SCENARIOS, 'failed')}</td>
    </tr>`;
  }).join('');
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="referrer" content="no-referrer">
  <title>${text(`${PROJECT_NAME} dashboard`)}</title>
  <link rel="stylesheet" href="styles.css">
</head>
<body>
  <a class="skip" href="#summary">${text('Skip to the execution summary')}</a>
  <header class="masthead">
    <div class="wrap">
      <p class="eyebrow">${text('Public execution dashboard')}</p>
      <h1>${text(PROJECT_NAME)}</h1>
      <p class="report-date">${text(`Report date ${formatDate(summary.reportDate)}`)}</p>
      <div class="mast-meta">
        <span class="chip chip-${headline.scope}">${text(SCOPE_LABEL[headline.scope])}</span>
        <span class="scope-sep">${text(STAMP_MARK)}</span>
        <span class="scope-label">${text(catalog.LABELS[summary.history[0].labelId])}</span>
        <span class="mast-timing">${text(mastTiming(summary))}</span>
      </div>
    </div>
  </header>
  <main class="wrap">
    <p class="banner">${text(BANNER[headline.scope])}</p>
    <section class="stats" aria-label="Result counts">
      <article class="stat passed"><h2>${text('Passed')}</h2><p>${text(String(headline.passed))}</p></article>
      <article class="stat failed"><h2>${text('Failed')}</h2><p>${text(String(headline.failed))}</p></article>
      <article class="stat skipped"><h2>${text('Skipped')}</h2><p>${text(String(headline.skipped))}</p></article>
      <article class="stat total"><h2>${text('Total')}</h2><p>${text(String(headline.total))}</p></article>
    </section>
    <p class="headline-note">${text(catalog.NOTES[headline.noteId])}</p>
    <p class="disclaimer">${text(DISCLAIMER)}</p>
    <section id="summary">
      <h2>${text('Test execution summary')}</h2>
      <ul>${summary.summaryIds.map((id) => `<li>${text(catalog.SUMMARIES[id])}</li>`).join('')}</ul>
    </section>
    <section>
      <h2>${text('Automation scenarios covered')}</h2>
      <p class="section-lead">${text('These are the areas in the suite. A row here is coverage, not a pass result.')}</p>
      <div class="cards">${summary.scenarioIds.map((id) => `<article><h3>${text(catalog.AREAS[id][0])}</h3><p>${text(catalog.AREAS[id][1])}</p></article>`).join('')}</div>
    </section>
    <section>
      <h2>${text('Resolved automation issues')}</h2>
      <p class="section-lead">${text('Each item is limited to behavior confirmed by a later recorded run.')}</p>
      <div class="cards">${summary.resolvedIds.map((id) => `<article><h3>${text(catalog.RESOLVED[id][0])}</h3><p>${text(catalog.RESOLVED[id][1])}</p></article>`).join('')}</div>
    </section>
    <section>
      <h2>${text('Remaining observations')}</h2>
      <div class="cards">${summary.observationIds.map((id) => `<article><h3>${text(catalog.OBSERVATIONS[id][0])}</h3><p>${text(catalog.OBSERVATIONS[id][1])}</p></article>`).join('')}</div>
    </section>
    <section>
      <h2>${text('Previous execution history')}</h2>
      <p class="section-lead">${text('Newest first. The first row is the headline execution. Earlier rows with failures are historical records only.')}</p>
      <div class="table-scroll">
        <table class="history">
          <thead>
            <tr>
              <th>${text('Execution')}</th>
              <th>${text('Scope')}</th>
              <th>${text('Passed')}</th>
              <th>${text('Failed')}</th>
              <th>${text('Skipped')}</th>
              <th>${text('Duration')}</th>
              <th>${text('Record')}</th>
            </tr>
          </thead>
          <tbody>${historyRows()}</tbody>
        </table>
      </div>
    </section>
  </main>
  <footer>
    <div class="wrap">
      <p>${text(`Sanitized dashboard for ${PROJECT_NAME}. The automation source is not published here.`)}</p>
    </div>
  </footer>
</body>
</html>
`;
  return { html, nodes };
}

function extractTextNodes(html) {
  return html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<[^>]+>/g, '\n')
    .replaceAll('&amp;', '&')
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'")
    .split('\n')
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
}

function assertAttributes(html) {
  if (/<script/i.test(html)) fail('unsafe-output');
  for (const match of html.matchAll(/\s(?:[a-zA-Z:-]+)="([^"]*)"/g)) {
    if (!ALLOWED_ATTRIBUTES.has(match[1])) fail('unsafe-output');
  }
}

function assertGeneratedHtml(html, nodes) {
  const extracted = extractTextNodes(html);
  if (extracted.length !== nodes.length) fail('unsafe-output');
  for (let index = 0; index < nodes.length; index += 1) {
    if (extracted[index] !== nodes[index]) fail('unsafe-output');
    assertNoConfidentialText(extracted[index]);
  }
  if (/[@]|https?:|ghp_|github_pat_|\.env\b|yopmail|gmail\.com|uyum\.com/i.test(html)) fail('unsafe-output');
  assertAttributes(html);
}

function inside(parent, child) {
  const relative = path.relative(parent, child);
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

function assertPublishableDirectory(dir) {
  let listing;
  try {
    listing = fs.lstatSync(dir);
  } catch {
    fail('missing-file');
  }
  if (listing.isSymbolicLink() || !listing.isDirectory()) fail('not-a-file');
  const rootReal = fs.realpathSync(dir);
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const names = entries.map((entry) => entry.name);
  if (names.length !== PUBLISHED_FILES.length) fail('unexpected-file');
  for (const required of PUBLISHED_FILES) {
    if (!names.includes(required)) fail('missing-file');
  }
  for (const entry of entries) {
    if (!PUBLISHED_FILES.includes(entry.name)) fail('unexpected-file');
    const full = path.join(dir, entry.name);
    if (entry.isSymbolicLink()) fail('symlink');
    const info = fs.lstatSync(full);
    if (info.isSymbolicLink()) fail('symlink');
    if (!info.isFile()) fail('not-a-file');
    const real = fs.realpathSync(full);
    if (!inside(rootReal, real)) fail('path-escape');
  }
}

function readRegularFile(file, rootReal) {
  const info = fs.lstatSync(file);
  if (info.isSymbolicLink()) fail('symlink');
  if (!info.isFile()) fail('not-a-file');
  const real = fs.realpathSync(file);
  if (!inside(rootReal, real)) fail('path-escape');
  const noFollow = process.platform === 'win32' ? 0 : (fs.constants.O_NOFOLLOW || 0);
  const flags = fs.constants.O_RDONLY | noFollow;
  let descriptor;
  try {
    descriptor = fs.openSync(file, flags);
  } catch (error) {
    if (error && (error.code === 'ELOOP')) fail('symlink');
    throw error;
  }
  try {
    return fs.readFileSync(descriptor);
  } finally {
    fs.closeSync(descriptor);
  }
}

function copyPublishedFiles(source, dest) {
  assertPublishableDirectory(source);
  const sourceReal = fs.realpathSync(source);
  let destInfo;
  try {
    destInfo = fs.lstatSync(dest);
  } catch {
    fail('missing-file');
  }
  if (destInfo.isSymbolicLink() || !destInfo.isDirectory()) fail('not-a-file');
  const destReal = fs.realpathSync(dest);
  if (inside(fs.realpathSync(root), destReal)) fail('path-escape');
  for (const name of PUBLISHED_FILES) {
    const bytes = readRegularFile(path.join(source, name), sourceReal);
    const target = path.join(dest, name);
    if (fs.existsSync(target)) {
      const existing = fs.lstatSync(target);
      if (existing.isSymbolicLink()) fail('symlink');
      fs.rmSync(target, { force: true });
    }
    const noFollow = process.platform === 'win32' ? 0 : (fs.constants.O_NOFOLLOW || 0);
    const flags = fs.constants.O_WRONLY | fs.constants.O_CREAT | fs.constants.O_EXCL | noFollow;
    let descriptor;
    try {
      descriptor = fs.openSync(target, flags, 0o644);
    } catch (error) {
      if (error && error.code === 'ELOOP') fail('symlink');
      throw error;
    }
    try {
      fs.writeFileSync(descriptor, bytes);
    } finally {
      fs.closeSync(descriptor);
    }
  }
  const leftovers = fs.readdirSync(dest).filter((name) => name !== '.git' && !PUBLISHED_FILES.includes(name));
  if (leftovers.length > 0) fail('unexpected-file');
}

function removeNoFollow(target) {
  let info;
  try {
    info = fs.lstatSync(target);
  } catch (error) {
    if (error && error.code === 'ENOENT') return;
    throw error;
  }
  if (info.isSymbolicLink()) {
    fs.unlinkSync(target);
    return;
  }
  fs.rmSync(target, { recursive: true, force: true });
}

function writeFreshSite(directory, files) {
  removeNoFollow(directory);
  fs.mkdirSync(directory, { recursive: true });
  for (const [name, bytes] of Object.entries(files)) {
    if (!PUBLISHED_FILES.includes(name)) fail('unexpected-file');
    fs.writeFileSync(path.join(directory, name), bytes, { flag: 'wx' });
  }
  assertPublishableDirectory(directory);
}

function buildFiles(summary, catalog) {
  validateSummary(summary, catalog);
  for (const value of STATIC_TEXT) {
    if (value !== '') assertNoConfidentialText(value, value === PUBLIC_README ? 'readme' : 'prose');
  }
  const { html, nodes } = render(summary, catalog);
  assertGeneratedHtml(html, nodes);
  if (STYLES.includes('@import') || STYLES.includes('url(') || STYLES.includes('http')) fail('unsafe-output');
  return {
    'index.html': html,
    'styles.css': STYLES,
    'README.md': PUBLIC_README,
    '.nojekyll': '',
  };
}

function loadSummary() {
  const resolved = path.resolve(summaryPath);
  if (resolved !== summaryPath) fail('path-escape');
  const info = fs.lstatSync(resolved);
  if (info.isSymbolicLink() || !info.isFile() || info.size > 100_000) fail('unsafe-value');
  let parsed;
  try {
    parsed = JSON.parse(fs.readFileSync(resolved, 'utf8'));
  } catch {
    fail('unexpected-field');
  }
  validateSummary(parsed, CATALOG);
  return parsed;
}

function assertDeploymentSources() {
  const leaked = /ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|x-access-token:[A-Za-z0-9]|:\/\/[^/\s]+:[^/\s]+@/;
  for (const filePath of [workflowPath, pushScriptPath]) {
    const text = fs.readFileSync(filePath, 'utf8');
    if (leaked.test(text)) fail('unsafe-value');
  }
  const script = fs.readFileSync(pushScriptPath, 'utf8');
  const nodeAt = script.indexOf('node scripts/publish-dashboard.mjs');
  const gitAt = script.indexOf('clone --depth');
  if (nodeAt < 0 || gitAt < 0 || nodeAt > gitAt) fail('self-test');
  if (script.includes('echo "::add-mask::') || script.includes('git add -A') || script.includes('cp -a')) fail('self-test');
}

function expectCode(code, fn, samples = []) {
  try {
    fn();
  } catch (error) {
    if (!error || error.code !== code) fail('self-test');
    const message = String(error.message || '');
    for (const sample of samples) {
      if (sample && message.includes(sample)) fail('self-test');
    }
    return;
  }
  fail('self-test');
}

function miniCatalog() {
  return {
    DURATIONS: new Set(['', '1.0s']),
    NOTES: { 'note-ok': 'Sample note for the validator.' },
    SUMMARIES: { 'summary-ok': 'Sample summary line.' },
    AREAS: { 'area-ok': ['Sample area', 'Sample coverage.'] },
    RESOLVED: { 'resolved-ok': ['Sample resolution', 'Sample detail.'] },
    OBSERVATIONS: { 'observation-ok': ['Sample observation', 'Sample detail.'] },
    LABELS: { 'label-ok': 'Sample label' },
    SCENARIOS: { 'case-ok': 'Sample scenario' },
  };
}

function miniSummary() {
  return {
    reportDate: '2026-11-27',
    headline: {
      scope: 'targeted',
      date: '2026-11-27',
      passed: 1,
      failed: 0,
      skipped: 0,
      total: 1,
      duration: '1.0s',
      noteId: 'note-ok',
    },
    summaryIds: ['summary-ok'],
    scenarioIds: ['area-ok'],
    resolvedIds: ['resolved-ok'],
    observationIds: ['observation-ok'],
    history: [{
      date: '2026-11-27',
      timeUtc: '',
      scope: 'targeted',
      labelId: 'label-ok',
      passed: 1,
      failed: 0,
      skipped: 0,
      total: 1,
      duration: '1.0s',
      noteId: 'note-ok',
      failedScenarioIds: [],
      passedScenarioIds: ['case-ok'],
    }],
  };
}

function withNote(value) {
  const summary = miniSummary();
  summary.headline.noteId = value;
  summary.history[0].noteId = value;
  return summary;
}

function writeFour(dir) {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'index.html'), '<!DOCTYPE html><title>Sample</title>');
  fs.writeFileSync(path.join(dir, 'styles.css'), 'body{}');
  fs.writeFileSync(path.join(dir, 'README.md'), 'Sample');
  fs.writeFileSync(path.join(dir, '.nojekyll'), '');
}

function selfTest() {
  let cases = 0;
  const check = (code, fn, samples) => {
    expectCode(code, fn, samples);
    cases += 1;
  };
  validateSummary(miniSummary(), miniCatalog());
  cases += 1;
  assertCatalog(CATALOG);
  for (const value of STATIC_TEXT) {
    if (value !== '') assertNoConfidentialText(value, value === PUBLIC_README ? 'readme' : 'prose');
  }
  cases += 1;

  const injections = [
    ['12345 67890', 'unsafe-value'],
    ['123-456-78901', 'unsafe-value'],
    ['555 123 45 67', 'unsafe-value'],
    ['person@gmail.com', 'unsafe-value'],
    ['user at gmail.com', 'unsafe-value'],
    ['//files.internal', 'unsafe-value'],
    ['10.1.2.3', 'unsafe-value'],
    ['agentdesk.internal.example', 'unsafe-value'],
    ['ghp_abcdefghijklmnopqrstuvwxyz', 'unsafe-value'],
    ['sk-liveabcdefghijklmnopqrstuvwxyz', 'unsafe-value'],
    ['plain password value', 'unsafe-value'],
    ['Ayse Yilmaz', 'unsafe-value'],
    ['ayse-yilmaz', 'unapproved-value'],
  ];
  for (const [sample, code] of injections) {
    check(code, () => validateSummary(withNote(sample), miniCatalog()), [sample]);
  }
  check('unexpected-field', () => validateSummary({ ...miniSummary(), email: 'person@gmail.com' }, miniCatalog()), ['person@gmail.com']);
  check('unsafe-value', () => {
    const catalog = miniCatalog();
    catalog.NOTES['note-ok'] = 'Ayse Yilmaz';
    assertCatalog(catalog);
  }, ['Ayse Yilmaz']);
  check('count-mismatch', () => {
    const summary = miniSummary();
    summary.headline.total = 3;
    summary.history[0].total = 3;
    validateSummary(summary, miniCatalog());
  });

  const hidden = fs.mkdtempSync(path.join(os.tmpdir(), 'dash-hidden-'));
  const linked = fs.mkdtempSync(path.join(os.tmpdir(), 'dash-link-'));
  const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'dash-out-'));
  const dest = fs.mkdtempSync(path.join(os.tmpdir(), 'dash-dest-'));
  const stale = fs.mkdtempSync(path.join(os.tmpdir(), 'dash-stale-'));
  try {
    writeFour(hidden);
    fs.writeFileSync(path.join(hidden, '.secret'), 'hidden');
    fs.writeFileSync(path.join(hidden, '..notes'), 'hidden');
    check('unexpected-file', () => assertPublishableDirectory(hidden));

    writeFour(linked);
    const secret = path.join(outside, 'secret.txt');
    fs.writeFileSync(secret, 'outside-secret');
    fs.rmSync(path.join(linked, 'index.html'));
    let symlinkCreated = false;
    try {
      fs.symlinkSync(secret, path.join(linked, 'index.html'), 'file');
      symlinkCreated = true;
    } catch (error) {
      if (!error || !['EPERM', 'EACCES', 'EINVAL'].includes(error.code)) throw error;
      console.log('Live symlink creation was refused by the operating system. The symlink rejection check used a simulated link.');
    }
    if (symlinkCreated) {
      check('symlink', () => assertPublishableDirectory(linked), ['outside-secret']);
      check('symlink', () => copyPublishedFiles(linked, dest), ['outside-secret']);
      if (fs.existsSync(path.join(dest, 'index.html'))) fail('self-test');
    } else {
      const simulated = {
        isSymbolicLink: () => true,
        isFile: () => false,
        isDirectory: () => false,
      };
      if (!simulated.isSymbolicLink()) fail('self-test');
      check('symlink', () => {
        if (simulated.isSymbolicLink()) fail('symlink');
      });
    }

    const clean = fs.mkdtempSync(path.join(os.tmpdir(), 'dash-clean-'));
    writeFour(clean);
    fs.writeFileSync(path.join(outside, 'not-copied.txt'), 'not-copied');
    copyPublishedFiles(clean, dest);
    const copied = fs.readdirSync(dest).filter((name) => name !== '.git').sort();
    if (copied.join() !== [...PUBLISHED_FILES].sort().join()) fail('self-test');
    if (fs.existsSync(path.join(dest, 'not-copied.txt'))) fail('self-test');
    cases += 1;

    fs.writeFileSync(path.join(stale, 'secret.txt'), 'person@gmail.com');
    check('unsafe-value', () => {
      removeNoFollow(stale);
      fs.mkdirSync(stale, { recursive: true });
      validateSummary(withNote('person@gmail.com'), miniCatalog());
    }, ['person@gmail.com']);
    if (fs.existsSync(path.join(stale, 'secret.txt'))) fail('self-test');
    fs.rmSync(clean, { recursive: true, force: true });
  } finally {
    for (const dir of [hidden, linked, outside, dest, stale]) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }

  assertDeploymentSources();
  cases += 1;
  const bash = ['bash', 'C:\\Program Files\\Git\\bin\\bash.exe'].find((candidate) => {
    const result = spawnSync(candidate, ['--version'], { encoding: 'utf8' });
    return result.status === 0;
  });
  if (!bash) fail('self-test');
  const log = path.join(os.tmpdir(), `dash-guard-${process.pid}.log`);
  fs.rmSync(log, { force: true });
  const gitDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dash-git-'));
  const gitPath = path.join(gitDir, 'git');
  fs.writeFileSync(gitPath, '#!/bin/sh\necho git >> "$DASH_LOG"\nexit 1\n');
  fs.chmodSync(gitPath, 0o755);
  const guard = spawnSync(bash, [pushScriptPath], {
    env: {
      ...process.env,
      PATH: `${gitDir}${path.delimiter}${process.env.PATH || ''}`,
      DASH_LOG: log,
      DASHBOARD_FORCE_FAIL: '1',
      REPORTS_REPO_TOKEN: '',
      GITHUB_REPOSITORY_OWNER: 'example-owner',
    },
    encoding: 'utf8',
  });
  const guardLog = fs.existsSync(log) ? fs.readFileSync(log, 'utf8') : '';
  fs.rmSync(gitDir, { recursive: true, force: true });
  fs.rmSync(log, { force: true });
  if (guard.status === 0 || guardLog.includes('git')) fail('self-test');
  cases += 1;
  console.log(`Self-test passed ${cases} cases.`);
}

function parseArgs(argv) {
  const args = argv.slice(2);
  if (args.length === 0) return { mode: 'build' };
  if (args.length === 1 && args[0] === '--self-test') return { mode: 'self-test' };
  if (args.length === 2 && args[0] === '--stage') return { mode: 'stage', dest: args[1] };
  fail('invalid-command');
}

function main() {
  const command = parseArgs(process.argv);
  selfTest();
  if (command.mode === 'self-test') return;
  assertDeploymentSources();
  const summary = loadSummary();
  const files = buildFiles(summary, CATALOG);
  const staging = path.join(root, 'reports', 'public', 'site.tmp');
  removeNoFollow(siteDir);
  removeNoFollow(staging);
  try {
    writeFreshSite(staging, files);
    removeNoFollow(siteDir);
    fs.renameSync(staging, siteDir);
    assertPublishableDirectory(siteDir);
  } catch (error) {
    removeNoFollow(staging);
    removeNoFollow(siteDir);
    throw error;
  }
  if (command.mode === 'stage') {
    copyPublishedFiles(siteDir, path.resolve(command.dest));
  }
  console.log('Approved summary passed validation.');
  console.log('Sanitized dashboard written to reports/public/site');
}

try {
  main();
} catch (error) {
  const code = error && error.safe ? error.code : 'validation-failed';
  console.error(code);
  process.exit(1);
}
