import { expectData } from '@moradk/api-client';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Text, View } from 'react-native';

import { googleAvailable, googleProof, type GoogleProof } from './google';
import { useLocale } from './locale';
import { canUseBiometrics, session, setBiometricSession } from './session';
import { useTheme } from './theme';
import { Button, Copy, Field, Problem } from './ui';

export function GoogleOnboarding({
  flow,
  busy,
  onChoose,
  onRegister,
  onCancel,
  backLabel,
}: {
  flow: GoogleProof;
  busy: boolean;
  onChoose: (slug: string) => void;
  onRegister: (slug: string, business: string) => void;
  onCancel: () => void;
  backLabel: 'createAccount' | 'backToSignIn';
}) {
  const { t } = useLocale();
  const { styles } = useTheme();
  const [business, setBusiness] = useState('');
  const [slug, setSlug] = useState('');
  return (
    <View style={styles.card}>
      {flow.organizations.length > 0 ? (
        <>
          <Text accessibilityRole="header" style={styles.heading}>
            {t('chooseBusiness')}
          </Text>
          {flow.organizations.map((organization) => (
            <Button
              key={organization.id}
              icon="business"
              disabled={busy}
              label={organization.name}
              onPress={() => onChoose(organization.slug)}
            />
          ))}
        </>
      ) : flow.canRegister ? (
        <>
          <Text accessibilityRole="header" style={styles.heading}>
            {t('createBuyer')}
          </Text>
          <Copy>{t('businessReview')}</Copy>
          <Field label={t('businessName')} value={business} onChangeText={setBusiness} />
          <Field label={t('slug')} ltr autoCapitalize="none" value={slug} onChangeText={setSlug} />
          <Button
            icon="addAccount"
            label={t('createGoogle')}
            disabled={busy || !business.trim() || !slug.trim()}
            onPress={() => onRegister(slug.trim(), business.trim())}
          />
        </>
      ) : (
        <Copy>{t('linkExisting')}</Copy>
      )}
      <Button icon="back" light disabled={busy} label={t(backLabel)} onPress={onCancel} />
    </View>
  );
}

export function SignInSecurity({
  userId,
  biometricEnabled,
  onBiometricChange,
  onUnlink,
  onDelete,
  onBack,
}: {
  userId: string;
  biometricEnabled: boolean;
  onBiometricChange: (enabled: boolean) => void;
  onUnlink: () => void;
  onDelete: () => void;
  onBack: () => void;
}) {
  const { t } = useLocale();
  const { styles } = useTheme();
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<unknown>();
  const status = useQuery({
    queryKey: ['google-link', userId],
    enabled: googleAvailable,
    queryFn: async () => expectData(await session.api.GET('/auth/google/link')),
  });

  async function changeGoogle() {
    setBusy(true);
    setProblem(undefined);
    try {
      if (status.data?.linked) {
        expectData(await session.api.POST('/auth/google/unlink', { body: { password } }));
        onUnlink();
      } else {
        const credential = await googleProof();
        if (!credential) return;
        expectData(await session.api.POST('/auth/google/link', { body: { proof: credential.proof, password } }));
        await status.refetch();
      }
    } catch (error) {
      setProblem(error);
    } finally {
      setPassword('');
      setBusy(false);
    }
  }

  async function changeBiometrics() {
    setBusy(true);
    setProblem(undefined);
    try {
      if (await setBiometricSession(!biometricEnabled)) onBiometricChange(!biometricEnabled);
    } catch (error) {
      setProblem(error);
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.card}>
      <Text accessibilityRole="header" style={styles.heading}>
        {t('security')}
      </Text>
      {googleAvailable && status.data && (
        <>
          <Copy ltr={!!status.data.maskedEmail}>{status.data.maskedEmail ?? t('googleLinkAvailable')}</Copy>
          {(!status.data.linked || status.data.canUnlink) && (
            <>
              <Field label={t('moradkPassword')} ltr secureTextEntry value={password} onChangeText={setPassword} />
              <Button
                icon="link"
                label={t(status.data.linked ? 'unlinkGoogle' : 'linkGoogle')}
                disabled={busy || !password}
                onPress={() => void changeGoogle()}
              />
            </>
          )}
        </>
      )}
      {googleAvailable && status.isError && <Problem error={status.error} />}
      {(canUseBiometrics || biometricEnabled) && (
        <Button
          icon="biometric"
          disabled={busy}
          label={t(biometricEnabled ? 'disableBiometric' : 'enableBiometric')}
          onPress={() => void changeBiometrics()}
        />
      )}
      {problem !== undefined && <Problem error={problem} />}
      <Button icon="delete" light disabled={busy} label={t('deleteBuyer')} onPress={onDelete} />
      <Button icon="back" light disabled={busy} label={t('back')} onPress={onBack} />
    </View>
  );
}
