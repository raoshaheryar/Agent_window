import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export type SignupEmailRecord = {
  email: string;
  testId: string;
  allocatedAt: string;
  passwordCollected: boolean;
};

export type SignupEmailStore = {
  emailForExecution(testId: string, retry: number): string;
  markPasswordCollected(email: string): void;
};

export function createSignupEmailStore(authDir: string, accountFile: string): SignupEmailStore {
  const memory = new Map<string, string>();
  const sequencePath = join(authDir, 'signup-email-seq.json');
  const currentPath = join(authDir, 'current-signup-run.json');
  const historyPath = join(authDir, 'signup-email-history.json');

  function readJson<T>(file: string): T | null {
    if (!existsSync(file)) return null;
    return JSON.parse(readFileSync(file, 'utf8')) as T;
  }

  function writeAccount(record: SignupEmailRecord): void {
    mkdirSync(join(accountFile, '..'), { recursive: true });
    writeFileSync(accountFile, `${JSON.stringify(record, null, 2)}\n`);
  }

  return {
    emailForExecution(testId: string, retry: number): string {
      const resume = process.env.SIGNUP_RESUME_EMAIL?.trim().toLowerCase() ?? '';
      if (resume) {
        if (!/^testagentwindow\d+@yopmail\.com$/.test(resume)) {
          throw new Error('SIGNUP_RESUME_EMAIL must be the mailbox already generated for this execution.');
        }
        const remembered = memory.get(testId);
        if (remembered && remembered !== resume) {
          throw new Error('This execution already has a different mailbox.');
        }
        memory.set(testId, resume);
        const record: SignupEmailRecord = {
          email: resume,
          testId,
          allocatedAt: new Date().toISOString(),
          passwordCollected: false,
        };
        mkdirSync(authDir, { recursive: true });
        writeFileSync(currentPath, `${JSON.stringify(record, null, 2)}\n`);
        writeAccount(record);
        return resume;
      }

      const remembered = memory.get(testId);
      if (remembered) return remembered;

      if (retry > 0) {
        const current = readJson<SignupEmailRecord>(currentPath);
        if (current?.testId === testId && current.email) {
          memory.set(testId, current.email);
          writeAccount(current);
          return current.email;
        }
      }

      mkdirSync(authDir, { recursive: true });
      const sequence = readJson<{ next?: number }>(sequencePath);
      let next = 101;
      if (Number.isInteger(sequence?.next) && (sequence?.next as number) >= 101) next = sequence?.next as number;
      writeFileSync(sequencePath, `${JSON.stringify({ next: next + 1 }, null, 2)}\n`);
      const record: SignupEmailRecord = {
        email: `testagentwindow${next}@yopmail.com`,
        testId,
        allocatedAt: new Date().toISOString(),
        passwordCollected: false,
      };
      memory.set(testId, record.email);
      writeFileSync(currentPath, `${JSON.stringify(record, null, 2)}\n`);
      const history = readJson<SignupEmailRecord[]>(historyPath) ?? [];
      history.push(record);
      writeFileSync(historyPath, `${JSON.stringify(history, null, 2)}\n`);
      writeAccount(record);
      return record.email;
    },

    markPasswordCollected(email: string): void {
      const current = readJson<SignupEmailRecord>(currentPath);
      if (!current || current.email !== email) {
        throw new Error('The password flag does not match the mailbox for this execution.');
      }
      current.passwordCollected = true;
      writeFileSync(currentPath, `${JSON.stringify(current, null, 2)}\n`);
      writeAccount(current);
    },
  };
}

const signupEmails = createSignupEmailStore(
  join(process.cwd(), 'playwright', '.auth'),
  join(process.cwd(), 'test-results', 'signup-account.json'),
);

export function emailForExecution(testId: string, retry: number): string {
  return signupEmails.emailForExecution(testId, retry);
}

export function markPasswordCollected(email: string): void {
  signupEmails.markPasswordCollected(email);
}
