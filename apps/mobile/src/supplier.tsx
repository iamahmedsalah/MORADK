import { expectData, type Me, type Order } from '@moradk/api-client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { BusinessProfile } from './business';
import { MediaUploadSection } from './image-upload';
import { isolate, useLocale } from './locale';
import { Pages } from './purchase';
import { Heading, OrderBadge, Result, ScreenScroll, StateCard, TabBar, useAction } from './screens';
import { session } from './session';
import { SupplierOffers } from './supplier-offers';
import { SupplierZones } from './supplier-zones';
import { useTheme } from './theme';
import { Button, Copy, Field, LanguageSettings, Problem, TextAction } from './ui';
import { uiPreviewEnabled } from './ui-preview-gate';

const { api } = session;
const tabs = ['orders', 'catalog', 'map', 'account'] as const;
const messages = {
  orders: 'incomingOrders',
  catalog: 'supplierOffers',
  map: 'supplierZones',
  account: 'account',
} as const;
const transitions = {
  placed: ['accepted', 'acceptOrder'],
  accepted: ['preparing', 'prepareOrder'],
  preparing: ['dispatched', 'dispatchOrder'],
  dispatched: ['delivered', 'deliverOrder'],
} as const;

export function Supplier({ me, onSignOut }: { me: Me; onSignOut: () => void }) {
  const { t } = useLocale();
  const router = useRouter();
  const [tab, setTab] = useState<(typeof tabs)[number]>('orders');
  return (
    <TabBar
      tabs={tabs}
      selected={tab}
      label={(id) => t(messages[id])}
      onSelect={setTab}
      shortLabel={(id) =>
        t(({ catalog: 'dockOffers', orders: 'dockOrders', account: 'dockAccount', map: 'dockZones' } as const)[id])
      }
      scene={tab}
    >
      <ScreenScroll key={tab}>
        <Heading title={t(messages[tab])} />
        {tab === 'orders' && <SupplierOrders />}
        {tab === 'catalog' && <SupplierOffers />}
        {tab === 'map' && <SupplierZones />}
        {tab === 'account' && (
          <>
            <BusinessProfile me={me} />
            <MediaUploadSection title={t('warehouseDocuments')} kind="document" />
            {uiPreviewEnabled && (
              <TextAction icon="grid" label={t('uiPreview')} onPress={() => router.push('/preview')} />
            )}
            <LanguageSettings />
            <TextAction icon="logout" label={t('signOut')} onPress={onSignOut} />
          </>
        )}
      </ScreenScroll>
    </TabBar>
  );
}

function SupplierOrders() {
  const { t, amount, date } = useLocale();
  const { styles } = useTheme();
  const [offset, setOffset] = useState(0);
  const [id, setId] = useState<string>();
  const query = useQuery({
    queryKey: ['supplier-orders', offset],
    queryFn: async ({ signal }) =>
      expectData(await api.GET('/supplier/orders', { signal, params: { query: { offset } } })),
  });
  if (id) return <SupplierOrder id={id} onBack={() => setId(undefined)} />;
  return (
    <>
      <TextAction icon="refresh" label={t('refreshOrders')} onPress={() => void query.refetch()} />
      <Result result={query} cached={!!query.data}>
        {query.data?.items.length === 0 && <StateCard title={t('noOrders')} icon="orders" />}
        {query.data?.items.map((order) => (
          <View key={order.id} style={styles.card}>
            <Heading title={t('orderReference', { id: order.id.slice(0, 8) })} subtitle={date(order.createdAt)} />
            <OrderBadge state={order.state} />
            <Copy strong>{amount(order.snapshot.totals.totalMinor)}</Copy>
            <Copy muted>{order.snapshot.address.label}</Copy>
            <Button icon="orders" light label={t('orderDetails')} onPress={() => setId(order.id)} />
          </View>
        ))}
        <Pages offset={offset} next={query.data?.nextOffset} change={setOffset} />
      </Result>
    </>
  );
}

function SupplierOrder({ id, onBack }: { id: string; onBack: () => void }) {
  const { t, date, orderState, unit, number, amount } = useLocale();
  const { styles } = useTheme();
  const client = useQueryClient();
  const [choice, setChoice] = useState<'next' | 'reject'>();
  const [reason, setReason] = useState('');
  const { busy, error, run } = useAction();
  const query = useQuery({
    queryKey: ['supplier-order', id],
    queryFn: async ({ signal }) =>
      expectData(await api.GET('/supplier/orders/{id}', { signal, params: { path: { id } } })),
  });
  const next = transitions[query.data?.state as keyof typeof transitions];
  async function change(state: Exclude<Order['state'], 'placed' | 'cancelled'>) {
    expectData(
      await api.POST('/supplier/orders/{id}/transitions', {
        params: { path: { id } },
        body: { state, ...(state === 'rejected' && { reason: reason.trim() }) },
      }),
    );
    setChoice(undefined);
    setReason('');
    await Promise.all([query.refetch(), client.invalidateQueries({ queryKey: ['supplier-orders'] })]);
  }
  return (
    <>
      <TextAction icon="back" label={t('back')} disabled={busy} onPress={onBack} />
      <Result result={query} cached={!!query.data}>
        {query.data && (
          <>
            <Heading title={t('orderDetails')} subtitle={t('orderReference', { id })} />
            <View style={styles.card}>
              <OrderBadge state={query.data.state} />
              <Copy>
                {query.data.snapshot.address.label} · {isolate(query.data.snapshot.address.details)}
              </Copy>
              {query.data.snapshot.lines.map((line) => (
                <Copy key={line.offerId}>
                  {isolate(line.productName)} · {isolate(number(line.packs))} {unit(line.saleUnit, line.packs)}
                </Copy>
              ))}
              <Copy strong>{t('payableTotal', { amount: amount(query.data.snapshot.totals.totalMinor) })}</Copy>
              <Copy muted>
                {t('cashOnDelivery')} · {t('unpaid')}
              </Copy>
            </View>
            <View style={styles.card}>
              {query.data.events.map((event, index) => (
                <Copy key={index} muted>
                  {orderState(event.state)} · {isolate(date(event.createdAt))}
                  {event.reason && ' · ' + isolate(event.reason)}
                </Copy>
              ))}
            </View>
            {error !== undefined && <Problem error={error} />}
            {choice === 'reject' && query.data.state === 'placed' ? (
              <StateCard title={t('rejectOrder')} icon="cancel" tone="error">
                <Field
                  label={t('rejectReason')}
                  value={reason}
                  onChangeText={setReason}
                  editable={!busy}
                  maxLength={240}
                />
                <Button
                  icon="check"
                  label={t('rejectOrder')}
                  busy={busy}
                  disabled={!reason.trim()}
                  onPress={() => void run(() => change('rejected'))}
                />
                <TextAction icon="back" label={t('back')} disabled={busy} onPress={() => setChoice(undefined)} />
              </StateCard>
            ) : choice === 'next' && next ? (
              <StateCard title={t('updateStatus')} text={orderState(next[0])} icon="orders">
                <Button icon="check" label={t(next[1])} busy={busy} onPress={() => void run(() => change(next[0]))} />
                <TextAction icon="back" label={t('back')} disabled={busy} onPress={() => setChoice(undefined)} />
              </StateCard>
            ) : (
              <>
                {next && <Button icon="orders" label={t('updateStatus')} onPress={() => setChoice('next')} />}
                {query.data.state === 'placed' && (
                  <TextAction icon="cancel" label={t('rejectOrder')} onPress={() => setChoice('reject')} />
                )}
              </>
            )}
          </>
        )}
      </Result>
    </>
  );
}
