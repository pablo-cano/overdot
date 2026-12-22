import { avatarColors, defaultAgentAppearance, type AgentAppearance } from '@overdot/core/appearance';

export function dotAppearance(id: string, custom?: AgentAppearance | null, name?: string | null): AgentAppearance {
  if (custom) return custom;
  const base = defaultAgentAppearance(id);
  if (!name) return { ...base, color: '#4c8cdb', shape: 'sphere' };
  const index = Number.parseInt(id.slice(0, 4), 16) % (avatarColors.length - 1);
  return { ...base, color: avatarColors[index + 1]?.value ?? '#4c8cdb' };
}
