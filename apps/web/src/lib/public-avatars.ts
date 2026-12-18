import { type AgentAppearance, type AvatarStateId, DEFAULT_AVATAR_SETTINGS } from '@overdot/core/appearance';
import type { AvatarCycle } from './avatar-cycle';

function pose(shape: AgentAppearance['shape'], color: string, expression: AgentAppearance['settings']['expression'], animation: AvatarStateId): AgentAppearance {
  return { shape, color, settings: { ...DEFAULT_AVATAR_SETTINGS, expression, animation } };
}

export const cast = {
  research: {
    offset: 0,
    poses: [
      pose('drop', '#438deb', 'curious', 'thinking'),
      pose('sphere', '#2ab4c2', 'attentive', 'orbit'),
      pose('pebble', '#6876ed', 'proud', 'wink'),
    ],
  },
  documents: {
    offset: 1.6,
    poses: [
      pose('squircle', '#9272ee', 'attentive', 'idle'),
      pose('hexagon', '#d657a4', 'proud', 'hexagon'),
      pose('drop', '#aa66db', 'curious', 'thinking'),
    ],
  },
  automations: {
    offset: 4.8,
    poses: [
      pose('cloud', '#fa7562', 'happy', 'idle'),
      pose('pebble', '#ee5396', 'attentive', 'wink'),
      pose('sphere', '#ed6939', 'excited', 'burst'),
    ],
  },
  coding: {
    offset: 3.2,
    poses: [
      pose('hexagon', '#2bb295', 'excited', 'hexagon'),
      pose('squircle', '#17ad8d', 'proud', 'thinking'),
      pose('capsule', '#3db778', 'neutral', 'idle'),
    ],
  },
  connections: {
    offset: 6.4,
    poses: [
      pose('pebble', '#f4a32b', 'neutral', 'wink'),
      pose('triangle', '#e8b421', 'curious', 'thinking'),
      pose('sphere', '#f99722', 'happy', 'comet'),
    ],
  },
} satisfies Record<string, AvatarCycle>;
