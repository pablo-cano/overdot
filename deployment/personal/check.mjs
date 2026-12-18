import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parse } from 'yaml';

const file = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const blueprint = parse(file('render.yaml'));
const railway = JSON.parse(file('railway.json'));
const portable = parse(file('portable/compose.yaml'));
assert.deepEqual(Object.keys(blueprint).sort(), ['databases', 'services']);
assert.equal(blueprint.services.length, 1);
assert.equal(blueprint.databases.length, 1);
const [web] = blueprint.services;
const [postgres] = blueprint.databases;
assert.equal(web.type, 'web');
assert.equal(web.plan, 'free');
assert.equal(postgres.plan, 'free');
assert.equal(postgres.postgresMajorVersion, '18');
assert.deepEqual(postgres.ipAllowList, []);
assert.equal(web.disk, undefined);
assert.equal(web.autoDeployTrigger, 'off');
assert.equal(web.dockerfilePath, './' + railway.build.dockerfilePath);
assert.equal(railway.build.dockerfilePath, 'deployment/personal/Dockerfile');
assert.equal(railway.deploy.numReplicas, 1);
assert.equal(railway.deploy.healthcheckPath, '/api/health');
assert.equal(web.healthCheckPath, railway.deploy.healthcheckPath);
assert.deepEqual(web.envVars, [
  { key: 'OVERDOT_AUTH_SECRET', generateValue: true },
  { key: 'OVERDOT_OWNER_CODE', generateValue: true },
  { key: 'OVERDOT_DATABASE_URL', fromDatabase: { name: postgres.name, property: 'connectionString' } },
]);
assert.deepEqual(file('railway.env.template').trim().split('\n'), [
  'OVERDOT_DATABASE_URL=${{Postgres.DATABASE_URL}}',
  'OVERDOT_AUTH_SECRET=${{secret(64, "abcdef0123456789")}}',
  'OVERDOT_OWNER_CODE=${{secret(64, "abcdef0123456789")}}',
]);
assert.equal(portable.networks.private.internal, true);
assert.equal(portable.services.database.ports, undefined);
assert.equal(portable.services.app.ports.length, 1);
assert.match(portable.services.app.ports[0], /^127\.0\.0\.1:/u);
for (const service of Object.values(portable.services)) {
  assert.equal(service.pull_policy, 'never');
  assert.equal(service.privileged, undefined);
}
console.log('Personal template topology, plans, generated secrets and loopback checks passed.');
