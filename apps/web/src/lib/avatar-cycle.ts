import {
  blendAvatarFrames, sampleAvatar, type AgentAppearance, type AvatarOptions,
} from '@overdot/core/appearance';

export type AvatarCycle = {
  offset: number;
  poses: readonly [AgentAppearance, AgentAppearance, ...AgentAppearance[]];
};

const interval = 8;
const transition = 1.1;

function tint(first: string, last: string, weight: number) {
  const component = (color: string, start: number) => Number.parseInt(color.slice(start, start + 2), 16);
  return '#' + [1, 3, 5].map((index) =>
    Math.round(component(first, index) * (1 - weight) + component(last, index) * weight).toString(16).padStart(2, '0'),
  ).join('');
}

export function sampleCycle({ offset, poses }: AvatarCycle, seconds: number, gaze?: AvatarOptions['gaze'], reduced = false) {
  const elapsed = seconds + offset;
  const index = Math.floor(elapsed / interval) % poses.length;
  const current = poses[index]!;
  const local = elapsed % interval;
  const view = reduced ? { state: 'idle' as const } : { gaze };
  const frame = sampleAvatar({ ...current, ...view }, local);
  const progress = (local - (interval - transition)) / transition;
  if (progress <= 0) return { frame, color: current.color };
  const next = poses[(index + 1) % poses.length]!;
  const weight = progress * progress * (3 - 2 * progress);
  return {
    frame: blendAvatarFrames(frame, sampleAvatar({ ...next, ...view }, 0), weight),
    color: tint(current.color, next.color, weight),
  };
}
