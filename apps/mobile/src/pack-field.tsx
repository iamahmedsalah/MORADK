import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { AppIcon } from './icons';
import { useLocale } from './locale';
import { MotionCounter } from './motion';
import { packSteps } from './pack-steps';
import { Glass, useTheme } from './theme';
import { wholeNumber } from './ui';

export function PackField({
  value,
  unit,
  busy,
  minimum,
  increment,
  change,
  onRemove,
}: {
  value: string;
  unit: string;
  busy: boolean;
  minimum?: number;
  increment?: number;
  change: (value: string) => void;
  onRemove?: () => void;
}) {
  const { t, direction } = useLocale();
  const { colors, styles } = useTheme();
  const current = wholeNumber(value, 99999);
  const { minus, plus } = packSteps(current, minimum, increment);
  const showRemove = Boolean(onRemove) && (minus === undefined || (current !== undefined && current <= (minimum ?? 1)));
  const minusDisabled = busy || (!showRemove && minus === undefined);
  const plusDisabled = busy || plus === undefined;

  return (
    <Glass style={[layout.stepper, { direction }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t(showRemove ? 'removeLine' : 'packLess')}
        accessibilityState={{ disabled: minusDisabled }}
        disabled={minusDisabled}
        onPress={() => {
          if (showRemove && onRemove) {
            onRemove();
          } else if (minus !== undefined) {
            change(String(minus));
          }
        }}
        style={({ pressed }) => [
          layout.stepBtn,
          showRemove
            ? { backgroundColor: colors.errorSurface, borderColor: 'transparent' }
            : { backgroundColor: colors.solid, borderColor: colors.hairline, borderWidth: 1 },
          pressed && !minusDisabled && { opacity: 0.85 },
          minusDisabled && { opacity: 0.45 },
        ]}
      >
        <AppIcon name={showRemove ? 'delete' : 'minus'} size={16} color={showRemove ? colors.error : colors.ink} />
      </Pressable>

      <MotionCounter value={value}>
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
      </MotionCounter>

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
    </Glass>
  );
}

const layout = StyleSheet.create({
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 44,
    padding: 3,
    borderRadius: 999,
    gap: 6,
  },
  stepBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  centerGroup: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    minWidth: 56,
  },
  valueInput: {
    minWidth: 32,
    paddingHorizontal: 4,
    paddingVertical: 2,
    textAlign: 'center',
    fontSize: 15,
    fontVariant: ['tabular-nums'],
  },
  unitLabel: {
    fontSize: 12,
    flexShrink: 1,
  },
});
