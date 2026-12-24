import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { AppIcon } from './icons';
import { useLocale } from './locale';
import { packSteps } from './pack-steps';
import { useTheme } from './theme';
import { wholeNumber } from './ui';

export function PackField({
  value,
  unit,
  busy,
  minimum,
  increment,
  change,
}: {
  value: string;
  unit: string;
  busy: boolean;
  minimum?: number;
  increment?: number;
  change: (value: string) => void;
}) {
  const { t, direction } = useLocale();
  const { colors, styles } = useTheme();
  const { minus, plus } = packSteps(wholeNumber(value, 99999), minimum, increment);
  const minusDisabled = busy || minus === undefined;
  const plusDisabled = busy || plus === undefined;

  return (
    <View
      style={[
        layout.stepper,
        {
          direction,
          backgroundColor: colors.background,
          borderColor: colors.border,
        },
      ]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('packLess')}
        accessibilityState={{ disabled: minusDisabled }}
        disabled={minusDisabled}
        onPress={() => {
          if (minus !== undefined) change(String(minus));
        }}
        style={({ pressed }) => [
          layout.stepBtn,
          { backgroundColor: colors.solid, borderColor: colors.border, borderWidth: 1 },
          pressed && !minusDisabled && { opacity: 0.85 },
          minusDisabled && { opacity: 0.45 },
        ]}
      >
        <AppIcon name="minus" size={16} color={colors.ink} />
      </Pressable>

      <View style={[layout.centerGroup, { direction }]}>
        <TextInput
          accessibilityLabel={t('packQuantity', { unit })}
          keyboardType="number-pad"
          value={value}
          onChangeText={change}
          editable={!busy}
          maxLength={5}
          style={[styles.strong, styles.ltr, layout.valueInput, { color: colors.ink }]}
        />
        <Text numberOfLines={1} style={[styles.text, layout.unitLabel, { color: colors.muted }]}>
          {unit}
        </Text>
      </View>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('packMore')}
        accessibilityState={{ disabled: plusDisabled }}
        disabled={plusDisabled}
        onPress={() => {
          if (plus !== undefined) change(String(plus));
        }}
        style={({ pressed }) => [
          layout.stepBtn,
          { backgroundColor: colors.primary },
          pressed && !plusDisabled && { opacity: 0.88 },
          plusDisabled && { opacity: 0.45 },
        ]}
      >
        <AppIcon name="plus" size={16} color={colors.onPrimary} />
      </Pressable>
    </View>
  );
}

const layout = StyleSheet.create({
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 46,
    padding: 4,
    borderRadius: 14,
    borderWidth: 1,
    gap: 8,
  },
  stepBtn: {
    width: 48,
    height: 48,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  centerGroup: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    minWidth: 0,
  },
  valueInput: {
    minWidth: 34,
    paddingHorizontal: 4,
    paddingVertical: 2,
    textAlign: 'center',
    fontSize: 15,
  },
  unitLabel: {
    fontSize: 13,
    flexShrink: 1,
  },
});
