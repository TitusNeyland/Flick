import { useEffect, useState } from 'react';
import { StyleSheet, TextInput } from 'react-native';

import { colors, radii, typography } from '@/theme';

import { AnimatedButton } from '../AnimatedButton';
import { BottomSheet } from '../BottomSheet';

interface TextPromptSheetProps {
  visible: boolean;
  title: string;
  placeholder: string;
  confirmLabel: string;
  initialValue?: string;
  onClose: () => void;
  onSubmit: (value: string) => void | Promise<void>;
}

export function TextPromptSheet({
  visible,
  title,
  placeholder,
  confirmLabel,
  initialValue = '',
  onClose,
  onSubmit,
}: TextPromptSheetProps) {
  const [value, setValue] = useState(initialValue);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (visible) {
      setValue(initialValue);
    }
  }, [initialValue, visible]);

  const submit = async () => {
    const trimmed = value.trim();
    if (!trimmed || busy) {
      return;
    }
    setBusy(true);
    try {
      await onSubmit(trimmed);
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <BottomSheet visible={visible} title={title} onClose={onClose}>
      <TextInput
        value={value}
        onChangeText={setValue}
        placeholder={placeholder}
        placeholderTextColor={colors.textTertiary}
        autoFocus
        maxLength={40}
        returnKeyType="done"
        onSubmitEditing={() => void submit()}
        style={styles.input}
        accessibilityLabel={placeholder}
      />
      <AnimatedButton label={confirmLabel} onPress={() => void submit()} disabled={busy || !value.trim()} />
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  input: {
    ...typography.bodyStrong,
    minHeight: 52,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceSunken,
    paddingHorizontal: 16,
    marginBottom: 12,
  },
});
