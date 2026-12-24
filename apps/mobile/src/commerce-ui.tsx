import { Text, View } from 'react-native';

import { AppIcon, type IconName } from './icons';
import { isolate, useLocale } from './locale';
import { useTheme } from './theme';
import { Copy } from './ui';

export function DetailRow({ icon, title, subtitle }: { icon: IconName; title: string; subtitle?: string }) {
  const { styles, colors } = useTheme();
  return (
    <View style={[styles.row, { flexWrap: 'nowrap', gap: 10 }]}>
      <View style={styles.symbol}>
        <AppIcon name={icon} color={colors.primary} size={20} />
      </View>
      <View style={{ flexShrink: 1, minWidth: 0, gap: 2 }}>
        <Copy strong>{title}</Copy>
        {subtitle && <Copy muted>{subtitle}</Copy>}
      </View>
    </View>
  );
}

export function MoneyRow({ label, value }: { label: string; value: number }) {
  const { amount } = useLocale();
  const { styles } = useTheme();
  return (
    <View style={styles.spread} accessible>
      <Text style={[styles.text, styles.muted, { flexShrink: 1 }]}>{label}</Text>
      <Text style={[styles.strong, { flexShrink: 1 }]}>{isolate(amount(value))}</Text>
    </View>
  );
}

export function DeliveredTotal({ value, cod = false }: { value: number; cod?: boolean }) {
  const { amount, t } = useLocale();
  const { styles, colors } = useTheme();
  return (
    <View style={styles.totalPanel} accessible>
      <View style={styles.row}>
        <AppIcon name={cod ? 'cash' : 'receipt'} color={colors.good} />
        <Text style={[styles.strong, { color: colors.good, flexShrink: 1 }]}>
          {t(cod ? 'dueOnDelivery' : 'deliveredTotal')}
        </Text>
      </View>
      <Text style={[styles.price, { color: colors.good }]}>{isolate(amount(value))}</Text>
    </View>
  );
}
