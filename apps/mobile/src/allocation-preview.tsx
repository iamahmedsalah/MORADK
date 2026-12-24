import { useState } from 'react';
import { View } from 'react-native';

import { allocationCases, allocationExample, type AllocationCase } from './allocation-fixture';
import { DeliveredTotal, DetailRow, MoneyRow } from './commerce-ui';
import { isolate, useLocale } from './locale';
import { MotionCard } from './motion';
import { OfferSheet } from './offer-sheet';
import { StateCard } from './screens';
import { useTheme } from './theme';
import { Button, Copy, InfoBadge } from './ui';

export function AllocationPreview() {
  const { styles } = useTheme();
  const { language, amount, dayCount } = useLocale();
  const l = (ar: string, en: string) => (language === 'ar' ? ar : en);
  const [scenario, setScenario] = useState<AllocationCase>('saving');
  const cases = {
    saving: l('توفير', 'Savings'),
    shipping: l('شحن مرتفع', 'High shipping'),
    tie: l('تعادل', 'Tie'),
    minimum: l('حد أدنى أعلى', 'Higher minimum'),
    splitOnly: l('تقسيم فقط', 'Split only'),
    missing: l('صنف ناقص', 'Missing item'),
  };
  const { single, split, fastest, best, saving } = allocationExample(scenario);
  const money = (n: number) => isolate(amount(n));
  const supplier = (id: string) => l(id === 'A' ? 'المورد أ' : 'المورد ب', 'Supplier ' + id);
  const title = (o: typeof best) =>
    o.shipments.length === 2 ? l('شحنتان', 'Two shipments') : supplier(o.shipments[0].id);
  return (
    <>
      <Copy muted>
        {l(
          'تجربة محلية · كرتونة زيت وكرتونة أرز. الأسعار شاملة الضريبة والشحن.',
          'Local sample · one carton each of oil and rice. Totals include tax and shipping.',
        )}
      </Copy>
      <View style={styles.productGrid}>
        {allocationCases.map((key) => (
          <View key={key} style={{ flexGrow: 1, flexBasis: '45%', minWidth: 118 }}>
            <Button light selected={scenario === key} label={cases[key]} onPress={() => setScenario(key)} />
          </View>
        ))}
      </View>
      <MotionCard key={scenario}>
        {!best ? (
          <StateCard
            icon="warning"
            title={l('الأرز غير متاح', 'Rice unavailable')}
            text={l('مفيش توزيع يكمّل السلة.', 'No assignment covers the full basket.')}
          />
        ) : (
          <View style={styles.card}>
            <View style={styles.row}>
              <InfoBadge
                icon="price"
                tone="good"
                label={single ? l('الأوفر', 'Lowest total') : l('الحل الوحيد', 'Only option')}
              />
            </View>
            <DetailRow
              icon="store"
              title={title(best)}
              subtitle={l('اكتمال التوصيل ', 'Complete delivery in ') + dayCount(best.days)}
            />
            <DeliveredTotal value={best.total} />
            <Copy strong>
              {saving === null
                ? l('مفيش مورد واحد يغطّي السلة كلها.', 'No single supplier covers the basket.')
                : saving > 0
                  ? l('وفّر ', 'Save ') + money(saving) + l(' مع شحنتين.', ' with two shipments.')
                  : saving === 0
                    ? l('نفس التكلفة، فاخترنا شحنة واحدة.', 'Same total, so one shipment wins.')
                    : l('شحنة واحدة توفّر ', 'One shipment saves ') + money(-saving)}
            </Copy>
            {scenario === 'minimum' && (
              <Copy muted>
                {l(
                  'الأرز وحده أقل من الحد الأدنى للمورد ب. جرّبنا التوزيع العكسي.',
                  'Rice alone falls below supplier B’s minimum. The reverse split is shown.',
                )}
              </Copy>
            )}
            {fastest !== best && fastest.days < best.days && (
              <Copy muted>
                {l('الأسرع · ', 'Fastest · ') +
                  title(fastest) +
                  ' · ' +
                  dayCount(fastest.days) +
                  l(' بزيادة ', ' for an extra ') +
                  money(fastest.total - best.total)}
              </Copy>
            )}
            {[best, best === single ? split : single].map(
              (o) =>
                o && (
                  <View key={title(o)} style={styles.inset}>
                    <MoneyRow label={title(o) + ' · ' + dayCount(o.days)} value={o.total} />
                    <OfferSheet supplier={title(o)}>
                      {o.shipments.map((s) => (
                        <View key={s.id} style={styles.inset}>
                          <DetailRow icon="store" title={supplier(s.id)} subtitle={dayCount(s.days)} />
                          {s.items.map((i) => (
                            <MoneyRow
                              key={i.product}
                              label={
                                i.product === 'oil' ? l('كرتونة زيت', 'Oil carton') : l('كرتونة أرز', 'Rice carton')
                              }
                              value={i.price}
                            />
                          ))}
                          <MoneyRow label={l('الشحن', 'Shipping')} value={s.shipping} />
                          <MoneyRow label={l('إجمالي الشحنة', 'Shipment total')} value={s.total} />
                        </View>
                      ))}
                      <DeliveredTotal value={o.total} />
                    </OfferSheet>
                  </View>
                ),
            )}
          </View>
        )}
      </MotionCard>
    </>
  );
}
