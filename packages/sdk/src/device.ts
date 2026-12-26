import { setTimeout as delay } from 'node:timers/promises';
import { createInterface } from 'node:readline/promises';
import { pair } from './connect';
const [folder, name] = process.argv.slice(2);
const terminal = createInterface({ input: process.stdin, output: process.stdout });
try {
  if (!folder || !name || !process.stdin.isTTY) throw Error();
  const run = await pair(process.env.OVERDOT_URL ?? '', (await terminal.question('One-time code > ')).trim());
  console.log('Connected for up to one hour. Press Ctrl+C to exit.');
  for (;;) {
    if (
      await run(
        folder,
        name,
        async () =>
          (await terminal.question('Send only the counts for ' + JSON.stringify(name) + '? Type SEND > ')) ===
          'SEND',
      )
    )
      console.log('Counts delivered');
    await delay(5000);
  }
} catch {
  console.error('Disconnected. Check the pairing code, server and local folder.');
  process.exitCode = 1;
} finally {
  terminal.close();
}
