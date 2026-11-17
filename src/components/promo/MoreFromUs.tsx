import { StyleSheet, View } from 'react-native';

import { SectionHeader } from '@/components/ui/SectionHeader';
import { useActivity } from '@/features/library/LibraryProvider';
import { shouldShowPromoCard } from '@/features/promo/crossPromo';
import { gutter } from '@/theme';

import { KiloPromoCard } from './KiloPromoCard';

/**
 * The "More from us" section with the Kilo ad carousel, shown at the bottom of Home and Library
 * once someone has reviewed enough photos. It has no close button.
 */
export function MoreFromUs({ tight = false }: { tight?: boolean }) {
  const activity = useActivity();
  if (!shouldShowPromoCard({ reviewed: activity.counters.reviewed })) {
    return null;
  }
  return (
    <>
      <SectionHeader title="More from us" tight={tight} />
      <View style={styles.body}>
        <KiloPromoCard />
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  body: {
    paddingHorizontal: gutter,
  },
});
