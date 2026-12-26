import { OverdotClient, ApiFailure } from './index';
const [command, id, ...args] = process.argv.slice(2);
try {
  const client = new OverdotClient({
    baseUrl: process.env.OVERDOT_URL ?? '',
    apiKey: process.env.OVERDOT_API_KEY ?? '',
  });
  const options = { idempotencyKey: process.env.OVERDOT_REQUEST_ID };
  const result =
    command === 'workflow' && id
      ? await client.workflows.wait(id)
      : command === 'usage'
        ? await client.usage()
        : command === 'wait-all' && id
          ? await client.tasks.waitAll([id, ...args])
          : command === 'check'
            ? await client.capabilities()
            : command === 'agents'
              ? await client.agents.list(id)
              : command === 'create' && id
                ? await client.tasks.create({ agentId: id, objective: args.join(' ') }, options)
                : command === 'wait' && id
                  ? await client.tasks.wait(id)
                  : command === 'blueprints'
                    ? await client.blueprints.list(id)
                    : command === 'run' && id
                      ? await client.blueprints.run(
                          {
                            id,
                            quorum:
                              process.env.OVERDOT_QUORUM === undefined
                                ? undefined
                                : (Number(process.env.OVERDOT_QUORUM) as 1 | 2),
                            revision: Number(args[0]),
                            agents: args[1]?.split(',') ?? [],
                            input: args.slice(2).join(' '),
                          },
                          options,
                        )
                      : undefined;
  if (!result) throw new Error();
  console.log(JSON.stringify(result, null, 2));
} catch (e) {
  console.error(
    e instanceof ApiFailure
      ? e.code
      : 'Expected check, agents, create AGENT TEXT, wait TASK, wait-all TASK..., usage, workflow ID, blueprints or run ID REVISION AGENT,AGENT INPUT',
  );
  process.exitCode = 1;
}
