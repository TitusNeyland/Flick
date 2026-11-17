import { Platform, type ViewStyle } from 'react-native';

function shadow(opacity: number, radius: number, y: number, elevation: number): ViewStyle {
  return (
    Platform.select<ViewStyle>({
      ios: {
        shadowColor: '#202026',
        shadowOpacity: opacity,
        shadowRadius: radius,
        shadowOffset: { width: 0, height: y },
      },
      android: { elevation },
      default: {},
    }) ?? {}
  );
}

// The mockups are flat: cards rely on a 1px border. Only the swipe photo, the segmented
// control thumb and floating sheets carry a shadow.
export const shadows = {
  card: shadow(0.09, 9, 7, 4),
  soft: shadow(0, 0, 0, 0),
  raised: shadow(0.08, 12, 6, 4),
  button: shadow(0, 0, 0, 0),
  segment: shadow(0.05, 2.5, 1, 1),
  photoStack: shadow(0.27, 5.5, 3, 4),
  tabBar: shadow(0, 0, 0, 0),
} as const;
