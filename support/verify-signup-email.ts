import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createSignupEmailStore } from './signup-email.ts';

const root = mkdtempSync(join(tmpdir(), 'signup-email-'));
const firstProcess = createSignupEmailStore(join(root, 'auth'), join(root, 'results', 'signup-account.json'));
const testId = 'signup-signin';

const created = firstProcess.emailForExecution(testId, 0);
const repeated = firstProcess.emailForExecution(testId, 0);
const retried = firstProcess.emailForExecution(testId, 1);
if (created !== repeated || created !== retried) {
  throw new Error(`Same execution returned more than one mailbox: ${created}, ${repeated}, ${retried}`);
}

const historyAfterOne = JSON.parse(readFileSync(join(root, 'auth', 'signup-email-history.json'), 'utf8')) as Array<{ email: string }>;
if (historyAfterOne.length !== 1 || historyAfterOne[0]?.email !== created) {
  throw new Error('The first execution was not preserved exactly once.');
}

const nextProcess = createSignupEmailStore(join(root, 'auth'), join(root, 'results', 'signup-account.json'));
const nextRun = nextProcess.emailForExecution(testId, 0);
if (nextRun === created) {
  throw new Error('A new execution reused the previous mailbox.');
}
const retryAfterRestart = nextProcess.emailForExecution(testId, 1);
if (retryAfterRestart !== nextRun) {
  throw new Error('A retry after the worker restarted did not keep the new mailbox.');
}

const restartedRetry = createSignupEmailStore(join(root, 'auth'), join(root, 'results', 'signup-account.json'));
const preserved = restartedRetry.emailForExecution(testId, 1);
if (preserved !== nextRun) {
  throw new Error('The saved mailbox was not reused for the retry.');
}

const history = JSON.parse(readFileSync(join(root, 'auth', 'signup-email-history.json'), 'utf8')) as Array<{ email: string }>;
if (history.length !== 2 || history[0]?.email !== created || history[1]?.email !== nextRun) {
  throw new Error('Failed or completed mailboxes were not preserved without reuse.');
}

const otherTest = nextProcess.emailForExecution('other-test', 0);
if (otherTest === nextRun) {
  throw new Error('A different test execution reused the mailbox.');
}

console.log(`same-execution ${created}`);
console.log(`new-execution ${nextRun}`);
console.log(`other-test ${otherTest}`);
console.log('signup email rule verified');
