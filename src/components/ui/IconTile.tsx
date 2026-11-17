import { type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { s } from '@/theme';

export function IconTile({
  children,
  color,
  size = 43,
}: {
  children: ReactNode;
  color: string;
  size?: number;
}) {
  return (
    <View
      style={[
        styles.tile,
        { width: s(size), height: s(size), borderRadius: s(size * 0.3), backgroundColor: color },
      ]}
    >
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  tile: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});
