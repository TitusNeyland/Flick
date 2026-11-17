import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, G } from 'react-native-svg';

import { colors, font, s } from '@/theme';

export interface DonutSegment {
  key: string;
  value: number;
  color: string;
}

interface DonutChartProps {
  segments: DonutSegment[];
  size?: number;
  thickness?: number;
  centerTitle: string;
  centerCaption?: string;
  accessibilityLabel: string;
}

export function DonutChart({
  segments,
  size = s(130),
  thickness = s(20),
  centerTitle,
  centerCaption,
  accessibilityLabel,
}: DonutChartProps) {
  const radius = (size - thickness) / 2;
  const circumference = 2 * Math.PI * radius;
  const total = segments.reduce((sum, segment) => sum + Math.max(0, segment.value), 0);
  // The mockup's ring is continuous: segments meet without gaps.
  const gap = 0;

  let offset = 0;
  const arcs = segments
    .filter((segment) => segment.value > 0)
    .map((segment) => {
      const length = (segment.value / total) * circumference;
      const arc = {
        key: segment.key,
        color: segment.color,
        dash: Math.max(0, length - gap),
        offset,
      };
      offset += length;
      return arc;
    });

  return (
    <View style={{ width: size, height: size }} accessible accessibilityLabel={accessibilityLabel}>
      <Svg width={size} height={size}>
        <G rotation={-90} origin={`${size / 2}, ${size / 2}`}>
          <Circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            stroke={colors.barTrack}
            strokeWidth={thickness}
            fill="none"
          />
          {arcs.map((arc) => (
            <Circle
              key={arc.key}
              cx={size / 2}
              cy={size / 2}
              r={radius}
              stroke={arc.color}
              strokeWidth={thickness}
              strokeDasharray={`${arc.dash} ${circumference}`}
              strokeDashoffset={-arc.offset}
              strokeLinecap="butt"
              fill="none"
            />
          ))}
        </G>
      </Svg>
      <View style={styles.center} pointerEvents="none">
        <Text style={styles.title} numberOfLines={1} adjustsFontSizeToFit>
          {centerTitle}
        </Text>
        {centerCaption ? <Text style={styles.caption}>{centerCaption}</Text> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  center: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: s(24),
  },
  title: {
    ...font(18, 'bold', { letterSpacing: -0.7, lineHeight: 22 }),
    fontVariant: ['tabular-nums'],
  },
  caption: {
    ...font(10, 'regular', { lineHeight: 12, color: '#999DA3' }),
  },
});
