import { createHash } from 'node:crypto';

export function readProgress() {
  const previous = new Map<string, string>();
  return (tool: string, argument: string, result: string) => {
    const key = tool + ':' + createHash('sha256').update(argument).digest('hex');
    const digest = createHash('sha256').update(result).digest('hex');
    const changed = previous.get(key) !== digest;
    previous.set(key, digest);
    return changed;
  };
}
