import Svg, { Circle, Path, Rect } from 'react-native-svg';

import { colors, s } from '@/theme';

type Shape =
  | { d: string }
  | { rect: [x: number, y: number, width: number, height: number, rx: number] }
  | { circle: [cx: number, cy: number, r: number] };

/** The exact glyphs drawn in the approved mockups (24x24 grid, round caps and joins). */
const GLYPHS = {
  settings: [
    {
      d: 'M12 3.3a2 2 0 0 0-2 1.5l-.3 1-1 .5-1-.3a2 2 0 0 0-2.2.6l-.7.8a2 2 0 0 0 .1 2.3l.7.8-.1 1-.9.7a2 2 0 0 0-.6 2.2l.4 1a2 2 0 0 0 2 1.3l1.1-.1.7.7.1 1.1a2 2 0 0 0 1.3 2l1 .4a2 2 0 0 0 2.2-.6l.7-.9 1-.1.8.7a2 2 0 0 0 2.3.1l.8-.7a2 2 0 0 0 .6-2.2l-.3-1 .5-1 1-.3a2 2 0 0 0 1.5-2v-1a2 2 0 0 0-1.5-2l-1-.3-.5-1 .3-1a2 2 0 0 0-.6-2.2l-.8-.7a2 2 0 0 0-2.3.1l-.8.7-1-.1-.7-.9a2 2 0 0 0-2-.5Z',
    },
    { circle: [12, 12, 3] },
  ],
  copy: [{ rect: [8, 8, 12, 12, 2] }, { d: 'M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3' }],
  arrowUpRight: [{ d: 'M7 17 17 7M8 7h9v9' }],
  images: [
    { rect: [3, 3, 15, 15, 2] },
    { d: 'M8 11l3 3 4-5 3 4M8 8h.01' },
    { d: 'M8 21h11a2 2 0 0 0 2-2V8' },
  ],
  camera: [{ d: 'M4 7h4l2-3h4l2 3h4v13H4Z' }, { circle: [12, 13, 4] }],
  film: [{ rect: [4, 3, 16, 18, 2] }, { d: 'M8 3v18M16 3v18M4 8h4M16 8h4M4 16h4M16 16h4' }],
  chevronRight: [{ d: 'm9 18 6-6-6-6' }],
  chevronLeft: [{ d: 'm15 18-6-6 6-6' }],
  chevronDown: [{ d: 'm6 9 6 6 6-6' }],
  home: [{ d: 'm3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z' }],
  layers: [{ d: 'm12 2 9 5-9 5-9-5 9-5Z' }, { d: 'm3 12 9 5 9-5M3 17l9 5 9-5' }],
  x: [{ d: 'M5 5l14 14M19 5 5 19' }],
  undo: [{ d: 'M9 14 4 9l5-5' }, { d: 'M4 9h9a7 7 0 0 1 0 14h-1' }],
  check: [{ d: 'm4 12 5 5L20 6' }],
  trash: [{ d: 'M4 7h16M10 11v7m4-7v7M6 7l1 14h10l1-14M9 7V4h6v3' }],
  shield: [{ d: 'M12 2 20 6v6c0 5-3.5 8-8 10-4.5-2-8-5-8-10V6Z' }, { d: 'm9 12 2 2 4-4' }],
  sparkles: [
    {
      d: 'm12 3 1.7 6.3L20 11l-6.3 1.7L12 19l-1.7-6.3L4 11l6.3-1.7L12 3ZM19 18l.5 1.5L21 20l-1.5.5L19 22l-.5-1.5L17 20l1.5-.5z',
    },
  ],
  bars: [{ d: 'M4 20V9M9 20V4M14 20v-7M19 20V7M3 20h18' }],
  plus: [{ d: 'M12 5v14M5 12h14' }],
  clock: [{ circle: [12, 12, 9] }, { d: 'M12 7v5l4 2' }],
  info: [{ circle: [12, 12, 9] }, { d: 'M12 11v6M12 7h.01' }],
  checkCircle: [{ circle: [12, 12, 9] }, { d: 'm8 12 3 3 5-6' }],
  flag: [{ d: 'M5 22V4m0 1c4-3 8 3 14 0v11c-6 3-10-3-14 0' }],
  heart: [{ d: 'M20.5 8.5c0 5.5-8.5 11-8.5 11S3.5 14 3.5 8.5a4.5 4.5 0 0 1 8.5-2 4.5 4.5 0 0 1 8.5 2Z' }],
} satisfies Record<string, Shape[]>;

export type IconName = keyof typeof GLYPHS;

interface IconProps {
  name: IconName;
  /** Size in mockup pixels; scaled to the device like every other measurement. */
  size?: number;
  color?: string;
  strokeWidth?: number;
}

export function Icon({ name, size = 18, color = colors.charcoal, strokeWidth = 1.8 }: IconProps) {
  const px = s(size);
  const shapes: Shape[] = GLYPHS[name];
  return (
    <Svg
      width={px}
      height={px}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {shapes.map((shape, index) => {
        if ('d' in shape) {
          return <Path key={index} d={shape.d} />;
        }
        if ('rect' in shape) {
          const [x, y, width, height, rx] = shape.rect;
          return <Rect key={index} x={x} y={y} width={width} height={height} rx={rx} />;
        }
        const [cx, cy, r] = shape.circle;
        return <Circle key={index} cx={cx} cy={cy} r={r} />;
      })}
    </Svg>
  );
}
