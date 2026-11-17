import { type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';

import { colors, font, gutter, s } from '@/theme';
import { APP_NAME } from '@/utils/constants';
import { routes } from '@/utils/routes';

import { Icon } from './Icon';

export function BackButton({ onPress }: { onPress?: () => void }) {
  return (
    <Pressable
      onPress={() => (onPress ? onPress() : router.canGoBack() ? router.back() : router.replace(routes.home))}
      accessibilityRole="button"
      accessibilityLabel="Back"
      hitSlop={10}
      style={styles.back}
    >
      <Icon name="chevronLeft" size={21} />
    </Pressable>
  );
}

export function SettingsButton() {
  return (
    <Pressable
      onPress={() => router.push('/settings')}
      accessibilityRole="button"
      accessibilityLabel="Settings"
      hitSlop={10}
      style={styles.mini}
    >
      <Icon name="settings" size={18} color={colors.iconInk} />
    </Pressable>
  );
}

export function Wordmark() {
  return (
    <Text style={styles.wordmark} accessibilityRole="header" accessibilityLabel={APP_NAME} numberOfLines={1}>
      {APP_NAME.toLowerCase()}
      <Text style={styles.wordmarkDot}>.</Text>
    </Text>
  );
}

/** The 54pt row at the top of every screen: wordmark or back on the left, a control on the right. */
export function TopRow({ left, right }: { left: ReactNode; right?: ReactNode }) {
  return (
    <View style={styles.topRow}>
      {left}
      <View style={styles.topRight}>{right}</View>
    </View>
  );
}

type EyebrowTone = 'blue' | 'muted' | 'red';

const EYEBROW_COLOR: Record<EyebrowTone, string> = {
  blue: colors.blue,
  muted: '#858A91',
  red: colors.coralDeep,
};

export function PageHeading({
  eyebrow,
  eyebrowTone = 'blue',
  title,
  subtitle,
  hero = false,
}: {
  eyebrow?: string;
  eyebrowTone?: EyebrowTone;
  title?: ReactNode;
  subtitle?: string;
  hero?: boolean;
}) {
  return (
    <View>
      {eyebrow ? (
        <Text style={[styles.eyebrow, { color: EYEBROW_COLOR[eyebrowTone] }]}>{eyebrow.toUpperCase()}</Text>
      ) : null}
      {title ? (
        <Text style={[hero ? styles.hero : styles.title, !subtitle && styles.titleAlone]} accessibilityRole="header">
          {title}
        </Text>
      ) : null}
      {subtitle ? <Text style={[styles.subtitle, hero && styles.heroSubtitle]}>{subtitle}</Text> : null}
    </View>
  );
}

interface ScreenHeaderProps {
  title: ReactNode;
  subtitle?: string;
  eyebrow?: string;
  eyebrowTone?: EyebrowTone;
  right?: ReactNode;
  onBack?: () => void;
  showBack?: boolean;
  showSettings?: boolean;
}

export function ScreenHeader({
  title,
  subtitle,
  eyebrow,
  eyebrowTone,
  right,
  onBack,
  showBack = true,
  showSettings = true,
}: ScreenHeaderProps) {
  return (
    <View style={styles.wrap}>
      <TopRow
        left={showBack ? <BackButton onPress={onBack} /> : <View />}
        right={right ?? (showSettings ? <SettingsButton /> : null)}
      />
      <PageHeading eyebrow={eyebrow} eyebrowTone={eyebrowTone} title={title} subtitle={subtitle} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    paddingHorizontal: gutter,
  },
  topRow: {
    height: s(54),
    paddingTop: s(5),
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
  },
  topRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(8),
  },
  back: {
    width: s(33),
    height: s(33),
    borderRadius: s(11),
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: '#F0EDE8',
    alignItems: 'center',
    justifyContent: 'center',
  },
  mini: {
    width: s(32),
    height: s(32),
    borderRadius: s(10),
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: '#F1EDE7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  wordmark: {
    ...font(28, 'extraBold', { letterSpacing: -1.8, lineHeight: 34, color: colors.blue }),
  },
  wordmarkDot: {
    color: colors.limeDot,
  },
  eyebrow: {
    ...font(10, 'bold', { letterSpacing: 1.4, lineHeight: 12 }),
    marginBottom: s(10),
  },
  title: {
    ...font(31, 'extraBold', { letterSpacing: -1.3, lineHeight: 34 }),
    marginBottom: s(8),
  },
  hero: {
    ...font(37, 'extraBold', { letterSpacing: -1.8, lineHeight: 37.5 }),
    marginBottom: s(8),
  },
  // Without a subtitle the title carries the gap to the content below.
  titleAlone: {
    marginBottom: s(18),
  },
  subtitle: {
    ...font(13, 'regular', { lineHeight: 19, color: colors.textSecondary }),
    marginBottom: s(24),
  },
  heroSubtitle: {
    marginBottom: s(18),
  },
});
