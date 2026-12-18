import { createInterface } from 'node:readline/promises';
import { databaseUrl, deploymentPolicy, transactionPooling } from '@overdot/core/config';
import { connectDatabase } from './database';
import { issueRecoveryCode } from './portal';

if (!process.stdin.isTTY || !process.stdout.isTTY || deploymentPolicy().commercial)
  throw Error('Use a private interactive Community console.');

const terminal = createInterface({ input: process.stdin, output: process.stdout });
try {
  const email = (await terminal.question('Verified account email: ')).trim().toLowerCase();
  if (!email || await terminal.question('Replace its recovery code? Type yes to continue: ') !== 'yes')
    throw Error('Cancelled.');
  const { db, close } = connectDatabase(databaseUrl(), { transactionPooling: transactionPooling() });
  try {
    const result = await issueRecoveryCode(db, { email });
    if (!result.code) {
      console.error('No matching password account.');
      process.exitCode = 1;
    } else process.stdout.write('One use at /forgot-password within 15 minutes. Share privately.\n' + result.code + '\n');
  } catch {
    console.error('Recovery failed. Check the installation database and migrations.');
    process.exitCode = 1;
  } finally {
    await close();
  }
} finally {
  terminal.close();
}
