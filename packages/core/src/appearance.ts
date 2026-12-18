import { z } from 'zod';

export const avatarShapes = [
  { value: 'sphere', label: 'Bola' },
  { value: 'pebble', label: 'Piedra' },
  { value: 'squircle', label: 'Cuadrado suave' },
  { value: 'capsule', label: 'Cápsula' },
  { value: 'triangle', label: 'Triángulo' },
  { value: 'hexagon', label: 'Hexágono' },
  { value: 'cloud', label: 'Nube' },
  { value: 'drop', label: 'Gota' },
] as const;
export const avatarExpressions = [
  { value: 'neutral', label: 'Sereno' },
  { value: 'attentive', label: 'Atento' },
  { value: 'surprised', label: 'Sorprendido' },
  { value: 'excited', label: 'Entusiasmado' },
  { value: 'happy', label: 'Contento' },
  { value: 'laughing', label: 'Risueño' },
  { value: 'angry', label: 'Enfadado' },
  { value: 'sad', label: 'Triste' },
  { value: 'scared', label: 'Asustado' },
  { value: 'skeptical', label: 'Desconfiado' },
  { value: 'confused', label: 'Confundido' },
  { value: 'curious', label: 'Curioso' },
  { value: 'proud', label: 'Orgulloso' },
  { value: 'shy', label: 'Tímido' },
  { value: 'bored', label: 'Aburrido' },
  { value: 'sleepy', label: 'Somnoliento' },
] as const;
export const avatarAnimations = [
  { value: 'idle', label: 'En calma' },
  { value: 'thinking', label: 'Pensando' },
  { value: 'wink', label: 'Guiño' },
  { value: 'wide', label: 'Sorpresa' },
  { value: 'alert', label: 'Alerta' },
  { value: 'notify', label: 'Aviso' },
  { value: 'exclaim', label: '¡Una idea!' },
  { value: 'sleep', label: 'Descanso' },
  { value: 'egg', label: 'Estiramiento' },
  { value: 'hexagon', label: 'Geometría' },
  { value: 'play', label: 'A jugar' },
  { value: 'orbit', label: 'Órbita' },
  { value: 'swirl', label: 'Remolino' },
  { value: 'burst', label: 'Celebración' },
  { value: 'comet', label: 'Cometa' },
] as const;
export const avatarColors = [
  { value: '#171719', label: 'Tinta', key: 'ink' },
  { value: '#8c6248', label: 'Cacao', key: 'cocoa' },
  { value: '#e85651', label: 'Coral', key: 'coral' },
  { value: '#ed8a3c', label: 'Mandarina', key: 'mandarin' },
  { value: '#e9b640', label: 'Miel', key: 'honey' },
  { value: '#48b98a', label: 'Menta', key: 'mint' },
  { value: '#35a9a5', label: 'Turquesa', key: 'turquoise' },
  { value: '#4c8cdb', label: 'Azul', key: 'blue' },
  { value: '#8b79da', label: 'Lavanda', key: 'lavender' },
  { value: '#d76aab', label: 'Rosa', key: 'pink' },
  { value: '#8b8b95', label: 'Pizarra', key: 'slate' },
  { value: '#e9e3d6', label: 'Arena', key: 'sand' },
] as const;
export type AvatarShapeId = (typeof avatarShapes)[number]['value'];
export type AvatarExpressionId = (typeof avatarExpressions)[number]['value'];
export type AvatarStateId = (typeof avatarAnimations)[number]['value'];
export type AvatarStep = { state: AvatarStateId; duration: number };
export type AvatarSettings = {
  expression: AvatarExpressionId;
  animation: 'auto' | 'custom' | AvatarStateId;
  speed: number;
  followPointer: boolean;
  blink: boolean;
  animate: boolean;
  sequence: AvatarStep[];
};
export const DEFAULT_AVATAR_SETTINGS: AvatarSettings = {
  expression: 'neutral',
  animation: 'auto',
  speed: 1,
  followPointer: true,
  blink: true,
  animate: true,
  sequence: [],
};
export const shapeAliases: Record<string, AvatarShapeId> = {
  orb: 'sphere',
  cube: 'squircle',
  pyramid: 'triangle',
  diamond: 'hexagon',
  cylinder: 'capsule',
  spark: 'triangle',
  flower: 'hexagon',
};
export function normalizeShape(value: unknown): AvatarShapeId {
  return typeof value === 'string'
    ? avatarShapes.find((item) => item.value === value)?.value ||
        (Object.hasOwn(shapeAliases, value) ? shapeAliases[value]! : 'sphere')
    : 'sphere';
}
export function normalizeAvatarSettings(
  input: Partial<AvatarSettings> | null | undefined,
): AvatarSettings {
  const source = input && typeof input === 'object' ? input : {};
  const animation =
    source.animation === 'auto' ||
    source.animation === 'custom' ||
    avatarAnimations.some((item) => item.value === source.animation)
      ? source.animation!
      : 'auto';
  return {
    expression:
      avatarExpressions.find((item) => item.value === source.expression)
        ?.value || 'neutral',
    animation,
    speed:
      typeof source.speed === 'number' && Number.isFinite(source.speed)
        ? Math.max(0.25, Math.min(2, source.speed))
        : 1,
    followPointer: source.followPointer !== false,
    blink: source.blink !== false,
    animate: source.animate !== false,
    sequence: Array.isArray(source.sequence)
      ? source.sequence
          .slice(0, 12)
          .filter(
            (item) =>
              item &&
              avatarAnimations.some((state) => state.value === item.state),
          )
          .map((item) => ({
            state: item.state,
            duration:
              typeof item.duration === 'number' &&
              Number.isFinite(item.duration)
                ? Math.max(0.6, Math.min(8, item.duration))
                : 2,
          }))
      : [],
  };
}

export type Point = { x: number; y: number };
export type Eye = {
  x: number;
  y: number;
  rx: number;
  ry: number;
  rotation: number;
};
export type Decoration = {
  key: string;
  kind: 'ellipse' | 'circle' | 'path';
  x: number;
  y: number;
  rx: number;
  ry: number;
  angle: number;
  opacity: number;
  points: Point[];
};
export type AvatarFrame = {
  points: Point[];
  eyes: [Eye, Eye];
  decorations: Decoration[];
  state: AvatarStateId;
};
export type AvatarOptions = {
  shape?: string;
  color?: string;
  settings?: Partial<AvatarSettings>;
  state?: AvatarStateId;
  gaze?: { x: number; y: number };
  id?: string;
  paper?: string;
};
const TAU = Math.PI * 2,
  COUNT = 64;
const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));
const finite = (value: unknown, fallback = 0) =>
  typeof value === 'number' && Number.isFinite(value) ? value : fallback;
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const mod = (value: number, length: number) =>
  ((value % length) + length) % length;
const smooth = (p: number) => 1 - Math.pow(1 - clamp(p, 0, 1), 3);
const rotate = (p: Point, degrees: number): Point => {
  const a = (degrees * Math.PI) / 180,
    x = p.x - 50,
    y = p.y - 50;
  return {
    x: 50 + x * Math.cos(a) - y * Math.sin(a),
    y: 50 + x * Math.sin(a) + y * Math.cos(a),
  };
};

export function safeAvatarColor(value: unknown) {
  return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)
    ? value
    : '#171719';
}
function polygonRadius(
  theta: number,
  sides: number,
  radius: number,
  rotation = -Math.PI / 2,
) {
  const step = TAU / sides,
    delta = mod(theta - rotation - Math.PI / sides + step / 2, step) - step / 2;
  return (radius * Math.cos(Math.PI / sides)) / Math.cos(delta);
}
function outlineProfile(outline: Point[]) {
  return Array.from({ length: COUNT }, (_, i) => {
    const angle = (i / COUNT) * TAU,
      dx = Math.cos(angle),
      dy = Math.sin(angle);
    let nearest = 100;
    for (let j = 0; j < outline.length; j++) {
      const a = outline[j]!,
        b = outline[(j + 1) % outline.length]!,
        ex = b.x - a.x,
        ey = b.y - a.y,
        det = dx * ey - dy * ex;
      if (Math.abs(det) < 1e-9) continue;
      const r = (a.x * ey - a.y * ex) / det,
        u = (a.x * dy - a.y * dx) / det;
      if (r >= 0 && u >= 0 && u <= 1) nearest = Math.min(nearest, r);
    }
    return nearest;
  });
}
const DROP_PROFILE = outlineProfile(
  Array.from({ length: 256 }, (_, i) => {
    const a = (i / 256) * TAU;
    return {
      x: Math.sin(a) * (1 - 0.65 * Math.cos(a)) * 26,
      y: -Math.cos(a) * 32,
    };
  }),
);
function bodyRadius(shape: AvatarShapeId, theta: number) {
  const c = Math.cos(theta),
    s = Math.sin(theta);
  switch (shape) {
    case 'pebble':
      return (
        30 *
        (1 + 0.055 * Math.sin(theta * 2 + 0.8) + 0.035 * Math.cos(theta * 3))
      );
    case 'squircle':
      return (
        30 / Math.pow(Math.pow(Math.abs(c), 4) + Math.pow(Math.abs(s), 4), 0.25)
      );
    case 'capsule': {
      const a = 23,
        b = 11,
        ac = Math.abs(c),
        as = Math.abs(s);
      return ac > 1e-6 && (a / ac) * as <= b
        ? a / ac
        : b * as + Math.sqrt(a * a - b * b * c * c);
    }
    case 'triangle':
      return polygonRadius(theta, 3, 39);
    case 'hexagon':
      return polygonRadius(theta, 6, 32, 0);
    case 'cloud':
      return Math.max(
        ...(
          [
            [-15, 2, 18],
            [0, -8, 21],
            [15, 3, 18],
            [0, 11, 17],
          ] as [number, number, number][]
        ).map(([x, y, r]) => {
          const dot = x * c + y * s;
          return dot + Math.sqrt(r * r - x * x - y * y + dot * dot);
        }),
      );
    case 'drop': {
      const index = mod((theta / TAU) * COUNT, COUNT),
        start = Math.floor(index);
      return mix(
        DROP_PROFILE[start]!,
        DROP_PROFILE[(start + 1) % COUNT]!,
        index - start,
      );
    }
    default:
      return 30;
  }
}

type Face = {
  left: [number, number, number, number, number];
  right: [number, number, number, number, number];
};
const FACES: Record<AvatarExpressionId, Face> = {
  neutral: { left: [43, 48, 3.6, 6.9, -12], right: [57, 48, 3.6, 6.9, -12] },
  attentive: { left: [43, 47, 3.8, 8, -7], right: [57, 47, 3.8, 8, -7] },
  surprised: { left: [43, 48, 4.5, 8.6, 0], right: [57, 48, 4.5, 8.6, 0] },
  excited: { left: [43, 47, 4.2, 7.5, -15], right: [57, 47, 4.2, 7.5, 15] },
  happy: { left: [43, 48, 4.1, 3.6, -10], right: [57, 48, 4.1, 3.6, 10] },
  laughing: { left: [43, 47, 4.8, 2, -16], right: [57, 47, 4.8, 2, 16] },
  angry: { left: [43, 49, 3.3, 5.7, -27], right: [57, 49, 3.3, 5.7, 27] },
  sad: { left: [43, 51, 3.3, 5.8, 19], right: [57, 51, 3.3, 5.8, -19] },
  scared: { left: [43, 50, 3.2, 8.8, 8], right: [57, 50, 3.2, 8.8, -8] },
  skeptical: { left: [43, 48, 3.6, 6.8, -19], right: [57, 50, 4, 2.5, 10] },
  confused: { left: [43, 47, 3.3, 7.2, 13], right: [57, 51, 3.9, 4.7, -15] },
  curious: { left: [43, 49, 3.5, 5.3, -11], right: [57, 46, 3.6, 8, -11] },
  proud: { left: [43, 46, 3.4, 5.1, -19], right: [57, 46, 3.4, 5.1, -19] },
  shy: { left: [43, 52, 3.1, 5.3, 8], right: [57, 52, 3.1, 5.3, -8] },
  bored: { left: [43, 49, 4.1, 2.4, 0], right: [57, 49, 4.1, 2.4, 0] },
  sleepy: { left: [43, 51, 4.2, 1.2, 0], right: [57, 51, 4.2, 1.2, 0] },
};

function emptyDecorations(): Decoration[] {
  return [
    ...['orbit-a', 'orbit-b'].map((key) => ({
      key,
      kind: 'ellipse' as const,
      x: 50,
      y: 50,
      rx: 43,
      ry: 12,
      angle: 0,
      opacity: 0,
      points: [],
    })),
    ...Array.from({ length: 3 }, (_, i) => ({
      key: `trail-${i}`,
      kind: 'path' as const,
      x: 50,
      y: 50,
      rx: 0,
      ry: 0,
      angle: 0,
      opacity: 0,
      points: Array.from({ length: 24 }, () => ({ x: 50, y: 50 })),
    })),
    ...Array.from({ length: 8 }, (_, i) => ({
      key: `particle-${i}`,
      kind: 'circle' as const,
      x: 50,
      y: 50,
      rx: 1.6,
      ry: 1.6,
      angle: 0,
      opacity: 0,
      points: [],
    })),
    {
      key: 'notice',
      kind: 'circle' as const,
      x: 77,
      y: 27,
      rx: 5,
      ry: 5,
      angle: 0,
      opacity: 0,
      points: [],
    },
    ...Array.from({ length: 3 }, (_, i) => ({
      key: `z-${i}`,
      kind: 'path' as const,
      x: 0,
      y: 0,
      rx: 0,
      ry: 0,
      angle: 0,
      opacity: 0,
      points: Array.from({ length: 4 }, () => ({ x: 50, y: 50 })),
    })),
  ];
}

function stateFrame(
  shape: AvatarShapeId,
  settings: AvatarSettings,
  state: AvatarStateId,
  time: number,
  gaze: Point,
): AvatarFrame {
  const t = Math.max(0, finite(time));
  const frame: AvatarFrame = {
    points: [],
    eyes: [] as unknown as [Eye, Eye],
    decorations: emptyDecorations(),
    state,
  };
  let face = FACES[settings.expression],
    tilt = 0,
    sx = 1,
    sy = 1;
  if (state === 'thinking') {
    sx = 1 + 0.024 * Math.sin(t * 2);
    sy = 1 - 0.022 * Math.sin(t * 2);
  }
  if (state === 'alert') {
    shape = 'triangle';
    tilt = 2.5 * Math.sin(t * 9);
  }
  if (state === 'sleep') {
    sy = 0.89;
    face = FACES.sleepy;
  }
  if (state === 'egg') {
    shape = 'sphere';
    sx = 0.77;
    sy = 1.18;
  }
  if (state === 'hexagon') {
    shape = 'hexagon';
    tilt = 4 * Math.sin(t * 1.2);
  }
  if (state === 'play') {
    shape = 'triangle';
    tilt = 10 + 4 * Math.sin(t * 2);
  }
  if (state === 'exclaim') {
    shape = 'capsule';
    sx = 0.68;
    sy = 0.84;
    face = FACES.surprised;
  }
  if (state === 'wide') face = FACES.surprised;
  if (state === 'wink') face = FACES.neutral;
  if (state === 'orbit' || state === 'comet') shape = 'sphere';
  for (let i = 0; i < COUNT; i++) {
    const angle = (TAU * i) / COUNT;
    let radius = bodyRadius(shape, angle);
    if (state === 'swirl')
      radius = 28 * (1 + 0.105 * Math.sin(5 * angle - t * 1.8));
    if (state === 'burst')
      radius =
        28 *
        (1 + 0.105 * Math.cos(8 * angle) * (0.65 + 0.35 * Math.sin(t * 3)));
    let x = 50 + Math.cos(angle) * radius * sx,
      y = 50 + Math.sin(angle) * radius * sy;
    if (shape === 'pebble') {
      x = 50 + (x - 50) * 1.05;
      y = 50 + (y - 50) * 0.91;
    }
    frame.points.push(rotate({ x, y }, tilt));
  }
  const driftX = Math.sin(t * 0.7) * 0.8 + Math.sin(t * 1.37) * 0.22;
  const driftY = Math.sin(t * 0.51 + 0.8) * 0.5;
  const blinkPhase = mod(t + 0.7, 5.4);
  const blinking = settings.blink && blinkPhase > 3.92 && blinkPhase < 4.12;
  const blink = blinking
    ? Math.max(0.07, Math.abs(blinkPhase - 4.02) / 0.1)
    : 1;
  const eyes = [face.left, face.right].map((values, index) => {
    let [x, y, rx, ry] = values;
    const rotation = values[4];
    x += gaze.x * 2 + driftX;
    y += gaze.y * 1.4 + driftY;
    if (state === 'thinking') {
      x += 1.5 * Math.sin(t * 1.4);
      y -= 1;
    }
    if (state === 'wink' && index === 0) {
      const closure = Math.exp(-Math.pow((mod(t, 3.4) - 1.2) / 0.4, 4));
      ry *= 1 - 0.9 * closure;
    }
    if (state === 'wide') {
      rx *= 1.07;
      ry *= 1.02;
    }
    if (state === 'exclaim') {
      rx *= 0.92;
      ry *= 1.05;
    }
    if (state !== 'sleep') ry *= blink;
    const position = rotate({ x, y }, tilt);
    return { ...position, rx, ry, rotation: rotation + tilt };
  }) as [Eye, Eye];
  frame.eyes = eyes;
  if (state === 'orbit' || state === 'swirl') {
    const a = frame.decorations[0]!,
      b = frame.decorations[1]!;
    a.opacity = 0.58;
    b.opacity = 0.32;
    a.angle = 24 + Math.sin(t * 0.8) * 10;
    b.angle = -33 - Math.sin(t * 0.7) * 10;
    a.ry = 12 + Math.sin(t) * 2;
    b.rx = 40;
    b.ry = 19;
  }
  if (state === 'comet' || state === 'swirl') {
    for (let j = 0; j < 3; j++) {
      const trail = frame.decorations[2 + j]!;
      trail.opacity = 0.2 + (2 - j) * 0.14;
      trail.points = Array.from({ length: 24 }, (_, k) => {
        const angle = t * 0.9 + j * 0.15 + (k / 23) * 2.5,
          radius = 36 + j * 3;
        return {
          x: 50 + Math.cos(angle) * radius,
          y: 50 + Math.sin(angle) * radius * 0.64,
        };
      });
    }
  }
  if (state === 'burst' || state === 'alert') {
    for (let j = 0; j < 8; j++) {
      const particle = frame.decorations[5 + j]!,
        angle = (j / 8) * TAU + 0.15 * Math.sin(t),
        phase = mod(t * 0.5 + j * 0.067, 1),
        radius = 34 + phase * 10;
      particle.x = 50 + Math.cos(angle) * radius;
      particle.y = 50 + Math.sin(angle) * radius;
      particle.rx = particle.ry = 1.7 - phase * 0.7;
      particle.opacity = (1 - phase) * 0.8;
    }
  }
  if (state === 'notify') {
    frame.decorations[13]!.opacity = 0.95;
    frame.decorations[13]!.rx = frame.decorations[13]!.ry =
      4.7 + 0.3 * Math.sin(t * 3);
  }
  if (state === 'exclaim') {
    Object.assign(frame.decorations[13]!, {
      opacity: 1,
      x: 50,
      y: 88,
      rx: 4.6,
      ry: 4.6,
    });
  }
  if (state === 'sleep') {
    for (let j = 0; j < 3; j++) {
      const mark = frame.decorations[14 + j]!,
        phase = mod(t * 0.24 + j * 0.29, 1),
        x = 72 + phase * 8,
        y = 35 - phase * 17;
      mark.opacity = Math.sin(phase * Math.PI) * 0.65;
      mark.points = [
        { x, y },
        { x: x + 4, y },
        { x, y: y + 4 },
        { x: x + 4, y: y + 4 },
      ];
    }
  }
  return frame;
}

export function blendAvatarFrames(
  a: AvatarFrame,
  b: AvatarFrame,
  progress: number,
): AvatarFrame {
  const t = clamp(finite(progress), 0, 1),
    point = (p: Point, q: Point): Point => ({
      x: mix(p.x, q.x, t),
      y: mix(p.y, q.y, t),
    });
  return {
    state: b.state,
    points: b.points.map((q, i) => point(a.points[i] || q, q)),
    eyes: b.eyes.map((q, i) => {
      const p = a.eyes[i] || q;
      return {
        ...point(p, q),
        rx: mix(p.rx, q.rx, t),
        ry: mix(p.ry, q.ry, t),
        rotation: mix(p.rotation, q.rotation, t),
      };
    }) as [Eye, Eye],
    decorations: b.decorations.map((q, i) => {
      const p = a.decorations[i] || q;
      return {
        ...q,
        ...point(p, q),
        rx: mix(p.rx, q.rx, t),
        ry: mix(p.ry, q.ry, t),
        angle: mix(p.angle, q.angle, t),
        opacity: mix(p.opacity, q.opacity, t),
        points: q.points.map((v, j) => point(p.points[j] || v, v)),
      };
    }),
  };
}

export function sampleAvatar(
  options: AvatarOptions = {},
  time = 0,
): AvatarFrame {
  const settings = normalizeAvatarSettings(options.settings),
    shape = normalizeShape(options.shape);
  const elapsed = settings.animate
    ? Math.max(0, finite(time)) * settings.speed
    : 0;
  const gaze = {
    x: settings.followPointer ? clamp(finite(options.gaze?.x), -1, 1) : 0,
    y: settings.followPointer ? clamp(finite(options.gaze?.y), -1, 1) : 0,
  };
  const explicit = avatarAnimations.find(
    (item) => item.value === options.state,
  )?.value;
  if (explicit) return stateFrame(shape, settings, explicit, elapsed, gaze);
  if (settings.animation === 'custom' && settings.sequence.length) {
    const total = settings.sequence.reduce(
        (sum, step) => sum + step.duration,
        0,
      ),
      cursor = mod(elapsed, total);
    let offset = 0,
      index = 0;
    while (
      index < settings.sequence.length - 1 &&
      cursor >= offset + settings.sequence[index]!.duration
    ) {
      offset += settings.sequence[index]!.duration;
      index++;
    }
    const step = settings.sequence[index]!,
      local = cursor - offset;
    const current = stateFrame(shape, settings, step.state, local, gaze);
    const previous =
      settings.sequence[mod(index - 1, settings.sequence.length)]!;
    return local < 0.42
      ? blendAvatarFrames(
          stateFrame(shape, settings, previous.state, previous.duration, gaze),
          current,
          smooth(local / 0.42),
        )
      : current;
  }
  const selected =
    avatarAnimations.find((item) => item.value === settings.animation)?.value ||
    'idle';
  return stateFrame(shape, settings, selected, elapsed, gaze);
}

const n = (value: unknown) =>
  String(Math.round(clamp(finite(value), -1000, 1000) * 1000) / 1000);
const path = (points: Point[]) =>
  points.map((p, i) => `${i ? 'L' : 'M'}${n(p.x)} ${n(p.y)}`).join(' ');
const luminance = (color: string) => {
  const c = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16) / 255);
  return c[0]! * 0.2126 + c[1]! * 0.7152 + c[2]! * 0.0722;
};
const eyeColor = (color: string) =>
  luminance(color) > 0.72 ? '#222226' : '#ffffff';

export function renderAvatarFrameSvg(
  frame: AvatarFrame,
  options: AvatarOptions = {},
  size = 512,
): string {
  const color = safeAvatarColor(options.color),
    eye = eyeColor(color),
    id =
      'overdot-' +
      (options.id || 'avatar').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80);
  const width = n(clamp(finite(size, 512), 16, 2048)),
    body = path(frame.points) + ' Z';
  const attrs = (name: string) => `data-avatar-part="${name}"`;
  const decorations = frame.decorations.map((item) => {
    const common = `${attrs('effect-' + item.key)} opacity="${n(clamp(item.opacity, 0, 1))}"`;
    if (item.kind === 'ellipse')
      return `<ellipse ${common} cx="${n(item.x)}" cy="${n(item.y)}" rx="${n(item.rx)}" ry="${n(item.ry)}" transform="rotate(${n(item.angle)} ${n(item.x)} ${n(item.y)})" fill="none" stroke="${color}" stroke-width="1.5"/>`;
    if (item.kind === 'circle')
      return `<circle ${common} cx="${n(item.x)}" cy="${n(item.y)}" r="${n(item.rx)}" fill="${color}"${item.key === 'notice' ? ` stroke="${eye}" stroke-width="2"` : ''}/>`;
    return `<path ${common} d="${path(item.points)}" fill="none" stroke="${color}" stroke-width="${item.key.startsWith('trail') ? '2.1' : '1.6'}" stroke-linecap="round" stroke-linejoin="round"/>`;
  });
  const paper =
    typeof options.paper === 'string' && /^#[0-9a-f]{6}$/i.test(options.paper)
      ? `<rect width="100" height="100" fill="${options.paper}"/>`
      : '';
  const eyes = frame.eyes
    .map(
      (e, i) =>
        `<ellipse ${attrs(i ? 'eye-right' : 'eye-left')} cx="${n(e.x)}" cy="${n(e.y)}" rx="${n(e.rx)}" ry="${n(e.ry)}" transform="rotate(${n(e.rotation)} ${n(e.x)} ${n(e.y)})" fill="${eye}"/>`,
    )
    .join('');
  return `<svg data-slot="agent-avatar" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="${width}" height="${width}" fill="none" aria-hidden="true">${paper}<defs><clipPath id="${id}-clip"><path ${attrs('body-clip')} d="${body}"/></clipPath></defs>${decorations.slice(0, 13).join('')}<path data-slot="agent-avatar-body" ${attrs('body')} d="${body}" fill="${color}" stroke="${eye === '#ffffff' ? '#a1a1aa' : '#52525b'}" stroke-opacity="${n(0.2 + 0.28 * (1 - clamp(luminance(color) / 0.25, 0, 1)))}" stroke-width=".65"/><g clip-path="url(#${id}-clip)">${eyes}</g>${decorations.slice(13).join('')}</svg>`;
}
export function renderAvatarSvg(
  options: AvatarOptions = {},
  time = 0,
  size = 512,
) {
  return renderAvatarFrameSvg(sampleAvatar(options, time), options, size);
}

const shapeSchema = z.enum(avatarShapes.map(({ value }) => value));
const expressionSchema = z.enum(avatarExpressions.map(({ value }) => value));
const animationSchema = z.enum(avatarAnimations.map(({ value }) => value));

export const agentAppearanceSchema = z.strictObject({
  shape: shapeSchema,
  color: z.string().regex(/^#[0-9a-f]{6}$/iu),
  settings: z.strictObject({
    expression: expressionSchema,
    animation: z.union([z.literal('auto'), z.literal('custom'), animationSchema]),
    speed: z.number().min(0.25).max(2),
    followPointer: z.boolean(),
    blink: z.boolean(),
    animate: z.boolean(),
    sequence: z.array(z.strictObject({ state: animationSchema, duration: z.number().min(0.6).max(8) })).max(12),
  }),
});
export type AgentAppearance = z.infer<typeof agentAppearanceSchema>;

export function defaultAgentAppearance(id: string): AgentAppearance {
  let seed = 2166136261;
  for (const character of id) {
    seed = Math.imul(seed ^ character.codePointAt(0)!, 16777619);
  }
  const index = seed >>> 0;
  return {
    shape: avatarShapes[index % avatarShapes.length]!.value,
    color: avatarColors[0].value,
    settings: { ...DEFAULT_AVATAR_SETTINGS, expression: avatarExpressions[(index >>> 16) % avatarExpressions.length]!.value },
  };
}
