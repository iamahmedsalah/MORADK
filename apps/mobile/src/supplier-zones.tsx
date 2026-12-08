import { expectData } from '@moradk/api-client';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Alert, View } from 'react-native';

import { useLocale } from './locale';
import { Heading, Result, StateCard, useAction } from './screens';
import { session } from './session';
import { useTheme } from './theme';
import { Button, Copy, Field, Problem, TextAction, wholeNumber } from './ui';

const { api } = session;
type Zone = { zoneCode: string; shippingMinor: number; freeShippingFromMinor: number | null; deliveryDays: number };
type Settings = { minimumSubtotalMinor: number | null; zones: Zone[] };

async function getSettings(signal?: AbortSignal) {
  return expectData(await api.GET('/supplier/delivery-settings', { signal }));
}

async function replaceSettings(current: Settings, changes: Partial<Settings>) {
  const body = { ...current, minimumSubtotalMinor: current.minimumSubtotalMinor ?? 0, ...changes };
  expectData(
    await api.PUT('/supplier/delivery-settings', {
      body: { minimumSubtotalMinor: body.minimumSubtotalMinor ?? 0, zones: body.zones },
    }),
  );
}

export function SupplierZones() {
  const { t, amount, dayCount } = useLocale();
  const { styles } = useTheme();
  const [editor, setEditor] = useState<Zone | 'new' | 'minimum'>();
  const { busy, error, run } = useAction();
  const settings = useQuery({ queryKey: ['supplier-delivery'], queryFn: ({ signal }) => getSettings(signal) });
  const zones = useQuery({
    queryKey: ['zones'],
    queryFn: async ({ signal }) => expectData(await api.GET('/delivery-zones', { signal })),
  });
  const finish = async () => {
    await settings.refetch();
    setEditor(undefined);
  };
  if (editor === 'minimum' && settings.data) {
    return (
      <MinimumEditor value={settings.data.minimumSubtotalMinor} onSaved={finish} onBack={() => setEditor(undefined)} />
    );
  }
  if (editor)
    return (
      <ZoneEditor
        initial={typeof editor === 'object' ? editor : undefined}
        options={zones.data ?? []}
        used={settings.data?.zones ?? []}
        onSaved={finish}
        onBack={() => setEditor(undefined)}
      />
    );
  return (
    <Result result={settings} cached={!!settings.data}>
      {settings.data && (
        <>
          <View style={styles.card}>
            <Copy strong>{t('orderMinimumMinor')}</Copy>
            <Copy>{amount(settings.data.minimumSubtotalMinor ?? 0)}</Copy>
            <TextAction
              icon="calculate"
              label={t('editMinimum')}
              disabled={busy}
              onPress={() => setEditor('minimum')}
            />
          </View>
          <Result result={zones} cached={!!zones.data}>
            <Button icon="map" label={t('newZone')} disabled={busy || !zones.data} onPress={() => setEditor('new')} />
          </Result>
          {error !== undefined && <Problem error={error} />}
          {settings.data.zones.length === 0 && <StateCard icon="map" title={t('newZone')} />}
          {settings.data.zones.map((zone) => (
            <View key={zone.zoneCode} style={styles.card}>
              <Heading title={zones.data?.find((item) => item.code === zone.zoneCode)?.name ?? zone.zoneCode} />
              <Copy>{t('delivery', { amount: amount(zone.shippingMinor), days: dayCount(zone.deliveryDays) })}</Copy>
              {zone.freeShippingFromMinor !== null && (
                <Copy muted>{t('freeShippingFrom', { amount: amount(zone.freeShippingFromMinor) })}</Copy>
              )}
              <View style={styles.row}>
                <TextAction icon="map" label={t('editZone')} disabled={busy} onPress={() => setEditor(zone)} />
                <TextAction
                  icon="delete"
                  label={t('removeZone')}
                  disabled={busy}
                  onPress={() =>
                    Alert.alert(t('removeZone'), undefined, [
                      { text: t('back'), style: 'cancel' },
                      {
                        text: t('removeZone'),
                        style: 'destructive',
                        onPress: () =>
                          void run(async () => {
                            const current = await getSettings();
                            await replaceSettings(current, {
                              zones: current.zones.filter((item) => item.zoneCode !== zone.zoneCode),
                            });
                            await settings.refetch();
                          }),
                      },
                    ])
                  }
                />
              </View>
            </View>
          ))}
        </>
      )}
    </Result>
  );
}

function MinimumEditor({
  value,
  onSaved,
  onBack,
}: {
  value: number | null;
  onSaved: () => Promise<void>;
  onBack: () => void;
}) {
  const { t } = useLocale();
  const [input, setInput] = useState(String(value ?? 0));
  const { busy, error, run } = useAction();
  const minimumSubtotalMinor = wholeNumber(input, 2147483647);
  return (
    <>
      <TextAction icon="back" label={t('back')} disabled={busy} onPress={onBack} />
      <Field
        label={t('orderMinimumMinor')}
        ltr
        keyboardType="number-pad"
        value={input}
        onChangeText={setInput}
        editable={!busy}
        maxLength={10}
      />
      {error !== undefined && <Problem error={error} />}
      <Button
        icon="check"
        label={t('saveChanges')}
        disabled={minimumSubtotalMinor === undefined}
        busy={busy}
        onPress={() =>
          void run(async () => {
            if (minimumSubtotalMinor === undefined) return;
            await replaceSettings(await getSettings(), { minimumSubtotalMinor });
            await onSaved();
          })
        }
      />
    </>
  );
}

function ZoneEditor({
  initial,
  options,
  used,
  onSaved,
  onBack,
}: {
  initial?: Zone;
  options: { code: string; name: string }[];
  used: Zone[];
  onSaved: () => Promise<void>;
  onBack: () => void;
}) {
  const { t } = useLocale();
  const { styles } = useTheme();
  const [code, setCode] = useState(initial?.zoneCode ?? '');
  const [shipping, setShipping] = useState(String(initial?.shippingMinor ?? ''));
  const [threshold, setThreshold] = useState(String(initial?.freeShippingFromMinor ?? ''));
  const [days, setDays] = useState(String(initial?.deliveryDays ?? ''));
  const { busy, error, run } = useAction();
  const shippingMinor = wholeNumber(shipping, 2147483647);
  const freeShippingFromMinor = threshold.trim() ? wholeNumber(threshold, 2147483647) : null;
  const deliveryDays = wholeNumber(days, 60, 1);
  const choices = options.filter((item) => !used.some((zone) => zone.zoneCode === item.code));
  const valid =
    !!code && shippingMinor !== undefined && freeShippingFromMinor !== undefined && deliveryDays !== undefined;
  return (
    <>
      <TextAction icon="back" label={t('back')} disabled={busy} onPress={onBack} />
      <Heading title={t(initial ? 'editZone' : 'newZone')} />
      <View style={styles.card}>
        {initial ? (
          <Copy strong>{options.find((item) => item.code === code)?.name ?? code}</Copy>
        ) : (
          <View style={styles.row}>
            {choices.map((item) => (
              <Button
                key={item.code}
                label={item.name}
                light
                disabled={busy}
                selected={code === item.code}
                onPress={() => setCode(item.code)}
              />
            ))}
          </View>
        )}
        <Field
          label={t('deliveryFeeMinor')}
          ltr
          keyboardType="number-pad"
          value={shipping}
          onChangeText={setShipping}
          editable={!busy}
          maxLength={10}
        />
        <Field
          label={t('freeShippingMinor')}
          ltr
          keyboardType="number-pad"
          value={threshold}
          onChangeText={setThreshold}
          editable={!busy}
          maxLength={10}
        />
        <Field
          label={t('deliveryDays')}
          ltr
          keyboardType="number-pad"
          value={days}
          onChangeText={setDays}
          editable={!busy}
          maxLength={2}
        />
        {error !== undefined && <Problem error={error} />}
        <Button
          icon="check"
          label={t('saveChanges')}
          disabled={!valid}
          busy={busy}
          onPress={() =>
            void run(async () => {
              if (!valid) return;
              const current = await getSettings();
              const row = { zoneCode: code, shippingMinor, freeShippingFromMinor, deliveryDays };
              const updated = current.zones.filter((item) => item.zoneCode !== code);
              await replaceSettings(current, { zones: [...updated, row] });
              await onSaved();
            })
          }
        />
      </View>
    </>
  );
}
