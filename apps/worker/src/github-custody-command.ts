import { closeSync, constants, fstatSync, openSync, readFileSync } from 'node:fs';
import { isAbsolute } from 'node:path';
import { governedInput, governedLimits, governedReview } from '@overdot/core/trust';
import { connectDatabase } from '@overdot/db';
import { governanceBinding } from '@overdot/db/queue';
import { configuredGitHub } from './github-client';
import { collectGovernedEvidence, type CustodyBytes } from './github-custody';

async function run() {
  const path = process.argv[3];
  if (process.argv.length !== 4 || process.argv[2] !== '--authorize-read' || !path || !isAbsolute(path) || process.stdin.isTTY) throw new Error('A separate authorization, held policy file and piped evidence are required.');
  const fd = openSync(path, constants.O_RDONLY | constants.O_NONBLOCK);
  const held = (() => {
    try {
      const info = fstatSync(fd);
      if (!info.isFile() || info.size > 16_000) throw new Error('Invalid held policy file.');
      return governedReview.parse(JSON.parse(readFileSync(fd, 'utf8')));
    } finally { closeSync(fd); }
  })();
  const client = configuredGitHub();
  if (!client || !process.env.OVERDOT_DATABASE_URL) throw new Error('The Worker installation is not configured.');
  let length = 0;
  const fragments: Buffer[] = [];
  for await (const chunk of process.stdin) {
    const bytes = Buffer.from(chunk);
    length += bytes.length;
    if (length > 2_900_000) throw new Error('Evidence exceeds the input limit.');
    fragments.push(bytes);
  }
  const data = governedInput.parse(JSON.parse(Buffer.concat(fragments).toString('utf8')));
  const bytes: CustodyBytes = { receipt: Buffer.from(data.receipt, 'base64'), record: Buffer.from(data.record, 'base64'), archive: Buffer.from(data.archive, 'base64'), signature: Buffer.from(data.signature, 'base64') };
  if ((Object.keys(governedLimits) as (keyof CustodyBytes)[]).some((part) => bytes[part].length > governedLimits[part])) throw new Error('Evidence exceeds the byte limit.');
  const connection = connectDatabase(process.env.OVERDOT_DATABASE_URL);
  try {
    const available = () => governanceBinding(connection.db, held.ownerId, held.repositoryId);
    const binding = await available();
    if (!binding) throw new Error('Repository scope unavailable.');
    const result = await collectGovernedEvidence(client, binding.installationId, binding.repository, held.authority, held.target, bytes, AbortSignal.timeout(18_000));
    const current = await available();
    if (!result || current?.id !== binding.id || current.generation !== binding.generation) throw new Error('Governed evidence rejected.');
    console.info(JSON.stringify({ kind: 'governed-receipt-verified', result }));
  } finally { await connection.close(); }
}

try { await run(); }
catch { console.error('Governed CI evidence was not accepted. No publication or merge was attempted.'); process.exitCode = 1; }
