import { View, useWindowDimensions } from 'react-native';

import { useLocale } from './locale';
import { packSteps } from './pack-steps';
import { useTheme } from './theme';
import { Button, Field, wholeNumber } from './ui';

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
  const { t } = useLocale();
  const { styles } = useTheme();
  const { fontScale, width } = useWindowDimensions();
  const compact = fontScale > 1.3 || width < 360;
  const { minus, plus } = packSteps(wholeNumber(value, 99999), minimum, increment);
  return (
    <View style={[styles.row, { flexWrap: 'nowrap', alignItems: 'flex-end' }]}>
      <Button
        light
        icon="minus"
        iconOnly
        label={t('packLess')}
        disabled={busy || minus === undefined}
        onPress={() => {
          if (minus !== undefined) change(String(minus));
        }}
      />
      <View style={styles.headerTitle}>
        <Field
          label={t('packQuantity', { unit })}
          keyboardType="number-pad"
          ltr
          value={value}
          onChangeText={change}
          editable={!busy}
          maxLength={5}
          style={[styles.centerText, { paddingHorizontal: 4 }, compact && { paddingHorizontal: 0 }]}
        />
      </View>
      <Button
        light
        icon="plus"
        iconOnly
        label={t('packMore')}
        disabled={busy || plus === undefined}
        onPress={() => {
          if (plus !== undefined) change(String(plus));
        }}
      />
    </View>
  );
}
