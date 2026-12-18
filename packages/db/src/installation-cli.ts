import { externalConnection, SetupFailure } from './connection';
import { setupDatabase } from './installation';

try {
  let body = '';
  for await (const chunk of process.stdin) body += chunk;
  const { url, ca, mode, check, code, expected } = JSON.parse(body);
  if (!['create','connect'].includes(mode)) throw new SetupFailure('invalid');
  const result = await setupDatabase(externalConnection(url, ca), { mode, check, code, expected });
  process.stdout.write(JSON.stringify({ ok: true, ...result }));
} catch (error) {
  const pg = (error as {code?:string}).code ?? '';
  const reason = error instanceof SetupFailure ? error.message :
    /CERT|TLS|SSL|VERIFY|SELF_SIGNED/u.test(pg) ? 'tls' : pg === '42501' ? 'permissions' :
    pg.startsWith('28') ? 'login' : 'failed';
  process.stdout.write(JSON.stringify({ ok: false, reason }));
}
