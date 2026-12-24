import { expectData, type Address, type Me } from '@moradk/api-client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Alert, Text, View } from 'react-native';

import { AppHeader } from './app-header';
import { isolate, useLocale } from './locale';
import { Heading, Result, StateCard, useAction } from './screens';
import { session } from './session';
import { useTheme } from './theme';
import { Button, Copy, Field, InfoBadge, Problem, TextAction, westernDigits } from './ui';

const { api } = session;

export function useAddresses() {
  return useQuery({
    queryKey: ['addresses'],
    queryFn: async ({ signal }) => expectData(await api.GET('/organizations/current/addresses', { signal })),
  });
}

export function BusinessProfile({ me }: { me: Me }) {
  const { t } = useLocale();
  const { styles } = useTheme();
  const query = useQuery({
    queryKey: ['business-profile'],
    queryFn: async ({ signal }) => expectData(await api.GET('/organizations/current/profile', { signal })),
  });
  const [editing, setEditing] = useState(false);
  return (
    <View style={styles.card}>
      <View style={styles.spread}>
        <View style={{ flexShrink: 1, gap: 2 }}>
          <Heading section title={query.data?.name ?? me.organizationName} subtitle={me.userName} />
        </View>
        {me.approval === 'approved' && <InfoBadge icon="check" tone="good" label={t('approvedBusiness')} />}
      </View>
      <Result result={query} cached={!!query.data}>
        {query.data &&
          (editing ? (
            <ProfileEditor
              initial={query.data}
              onDone={async () => {
                await query.refetch();
                setEditing(false);
              }}
              onBack={() => setEditing(false)}
            />
          ) : (
            <>
              {query.data.contactEmail && (
                <Copy ltr muted>
                  {query.data.contactEmail}
                </Copy>
              )}
              {query.data.contactPhone && (
                <Copy ltr muted>
                  {query.data.contactPhone}
                </Copy>
              )}
              <TextAction icon="business" label={t('editBusiness')} onPress={() => setEditing(true)} />
            </>
          ))}
      </Result>
    </View>
  );
}

export function AccountAddressesCard({ onManage }: { onManage: () => void }) {
  const { t } = useLocale();
  const { styles, colors } = useTheme();
  const query = useAddresses();
  const list = query.data ?? [];

  return (
    <View style={styles.card}>
      <View style={styles.spread}>
        <Heading section title={t('addresses')} />
        <TextAction icon="map" label={t('manageAddresses')} onPress={onManage} />
      </View>
      <Result result={query} cached={!!query.data}>
        {list.length === 0 ? (
          <Copy muted>{t('addAddressFirst')}</Copy>
        ) : (
          list.slice(0, 3).map((item) => (
            <View
              key={item.id}
              style={[
                styles.inset,
                item.isDefault && { backgroundColor: colors.selected, borderColor: colors.primary },
              ]}
            >
              <View style={styles.spread}>
                <Text style={[styles.strong, item.isDefault && { color: colors.primary }]}>{isolate(item.label)}</Text>
                {item.isDefault && <InfoBadge icon="check" tone="info" label={t('defaultAddress')} />}
              </View>
              <Copy muted>{isolate(item.details)}</Copy>
            </View>
          ))
        )}
      </Result>
    </View>
  );
}

function ProfileEditor({
  initial,
  onDone,
  onBack,
}: {
  initial: { name: string; contactEmail: string | null; contactPhone: string | null };
  onDone: () => Promise<void>;
  onBack: () => void;
}) {
  const { t } = useLocale();
  const [name, setName] = useState(initial.name);
  const [email, setEmail] = useState(initial.contactEmail ?? '');
  const [phone, setPhone] = useState(initial.contactPhone ?? '');
  const { busy, error, run } = useAction();
  return (
    <>
      <Field label={t('businessName')} value={name} onChangeText={setName} maxLength={120} editable={!busy} />
      <Field
        label={t('contactEmail')}
        ltr
        keyboardType="email-address"
        autoCapitalize="none"
        value={email}
        onChangeText={setEmail}
        maxLength={254}
        editable={!busy}
      />
      <Field
        label={t('contactPhone')}
        ltr
        keyboardType="phone-pad"
        value={phone}
        onChangeText={setPhone}
        maxLength={24}
        editable={!busy}
      />
      {error !== undefined && <Problem error={error} />}
      <Button
        icon="check"
        label={t('saveChanges')}
        busy={busy}
        disabled={!name.trim()}
        onPress={() =>
          void run(async () => {
            expectData(
              await api.PUT('/organizations/current/profile', {
                body: {
                  name: name.trim(),
                  contactEmail: email.trim() || null,
                  contactPhone: westernDigits(phone.trim()) || null,
                },
              }),
            );
            await onDone();
          })
        }
      />
      <TextAction icon="back" disabled={busy} label={t('back')} onPress={onBack} />
    </>
  );
}

export function Addresses({ onBack }: { onBack: () => void }) {
  const { t } = useLocale();
  const { styles, colors } = useTheme();
  const query = useAddresses();
  const [editing, setEditing] = useState<Address | 'new'>();
  const { busy, error, run } = useAction();
  if (editing)
    return <AddressForm address={editing === 'new' ? undefined : editing} onBack={() => setEditing(undefined)} />;
  return (
    <>
      <AppHeader mode="subpage" title={t('addresses')} onBack={onBack} busy={busy} />
      <Button icon="plus" label={t('addAddress')} disabled={busy} onPress={() => setEditing('new')} />
      {error !== undefined && <Problem error={error} />}
      <Result result={query} cached={!!query.data}>
        {query.data?.length === 0 && <StateCard icon="map" title={t('addAddressFirst')} />}
        {query.data?.map((item) => (
          <View
            key={item.id}
            style={[styles.card, item.isDefault && { borderColor: colors.primary, borderWidth: 1.5 }]}
          >
            <View style={styles.spread}>
              <Copy strong>{isolate(item.label)}</Copy>
              {item.isDefault && <InfoBadge icon="check" tone="good" label={t('defaultAddress')} />}
            </View>
            <Copy muted>{isolate(item.details)}</Copy>
            <View style={styles.row}>
              <TextAction icon="map" label={t('editAddress')} disabled={busy} onPress={() => setEditing(item)} />
              {!item.isDefault && (
                <TextAction
                  icon="check"
                  label={t('makeDefault')}
                  disabled={busy}
                  onPress={() =>
                    void run(async () => {
                      expectData(
                        await api.PUT('/organizations/current/addresses/{id}/default', {
                          params: { path: { id: item.id } },
                        }),
                      );
                      await query.refetch();
                    })
                  }
                />
              )}
              <TextAction
                icon="delete"
                label={t('archiveAddress')}
                disabled={busy}
                onPress={() =>
                  Alert.alert(t('archiveAddress'), t('archiveAddressPrompt'), [
                    { text: t('back'), style: 'cancel' },
                    {
                      text: t('archiveAddress'),
                      style: 'destructive',
                      onPress: () =>
                        void run(async () => {
                          expectData(
                            await api.DELETE('/organizations/current/addresses/{id}', {
                              params: { path: { id: item.id } },
                            }),
                          );
                          await query.refetch();
                        }),
                    },
                  ])
                }
              />
            </View>
          </View>
        ))}
      </Result>
    </>
  );
}

function AddressForm({ address, onBack }: { address?: Address; onBack: () => void }) {
  const { t } = useLocale();
  const { styles } = useTheme();
  const client = useQueryClient();
  const zones = useQuery({
    queryKey: ['zones'],
    queryFn: async ({ signal }) => expectData(await api.GET('/delivery-zones', { signal })),
  });
  const [zoneCode, setZone] = useState(address?.zoneCode ?? '');
  const [zoneSearch, setZoneSearch] = useState('');
  const [label, setLabel] = useState(address?.label ?? '');
  const [details, setDetails] = useState(address?.details ?? '');
  const { busy, error, run } = useAction();

  const filteredZones = (zones.data ?? []).filter((zone) => {
    const q = zoneSearch.trim().toLowerCase();
    if (!q) return true;
    return zone.name.toLowerCase().includes(q) || zone.code.toLowerCase().includes(q);
  });
  const quickLabels = [
    t('addressLabelShop'),
    t('addressLabelWarehouse'),
    t('addressLabelBranch'),
    t('addressLabelHome'),
  ];

  return (
    <>
      <AppHeader mode="subpage" title={t(address ? 'editAddress' : 'addAddress')} onBack={onBack} busy={busy} />
      <View style={styles.card}>
        <Field
          label={t('supplierZones')}
          placeholder={t('searchZonePlaceholder')}
          value={zoneSearch}
          onChangeText={setZoneSearch}
          maxLength={60}
          editable={!busy}
        />
        <Result result={zones}>
          <View style={styles.row}>
            {filteredZones.map((zone) => (
              <Button
                key={zone.code}
                label={zone.name}
                light
                disabled={busy}
                selected={zoneCode === zone.code}
                onPress={() => setZone(zone.code)}
              />
            ))}
          </View>
        </Result>
      </View>

      <View style={styles.card}>
        <Copy strong>{t('addressQuickLabels')}</Copy>
        <View style={styles.row}>
          {quickLabels.map((preset) => (
            <Button
              key={preset}
              label={preset}
              light
              disabled={busy}
              selected={label.trim() === preset}
              onPress={() => setLabel(preset)}
            />
          ))}
        </View>
        <Field label={t('addressName')} value={label} onChangeText={setLabel} maxLength={80} editable={!busy} />
        <Field
          label={t('addressDetails')}
          value={details}
          onChangeText={setDetails}
          maxLength={240}
          editable={!busy}
          multiline
        />
        {error !== undefined && <Problem error={error} />}
        <Button
          icon="check"
          label={t('saveAddress')}
          busy={busy}
          disabled={!zoneCode || !label.trim() || !details.trim()}
          onPress={() =>
            void run(async () => {
              const body = { zoneCode, label: label.trim(), details: details.trim() };
              if (address)
                expectData(
                  await api.PUT('/organizations/current/addresses/{id}', {
                    params: { path: { id: address.id } },
                    body,
                  }),
                );
              else expectData(await api.POST('/organizations/current/addresses', { body }));
              await client.invalidateQueries({ queryKey: ['addresses'] });
              onBack();
            })
          }
        />
      </View>
    </>
  );
}
