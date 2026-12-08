import { expectData } from '@moradk/api-client';
import { useRef, useState } from 'react';
import { Text, View } from 'react-native';

import { useLocale } from './locale';
import { session } from './session';
import { useTheme } from './theme';
import { Button, Copy, Field, Problem } from './ui';

export function AccountAction({
  deleting,
  email: initialEmail,
  onBack,
  onComplete,
}: {
  deleting: boolean;
  email: string;
  onBack: () => void;
  onComplete: () => Promise<void>;
}) {
  const { t } = useLocale();
  const { styles } = useTheme();
  const [email, setEmail] = useState(initialEmail);
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<unknown>();
  const submitting = useRef(false);

  async function run(action: () => Promise<void>) {
    if (submitting.current) return;
    submitting.current = true;
    setProblem(undefined);
    setBusy(true);
    try {
      await action();
    } catch (error) {
      setProblem(error);
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  async function send() {
    if (deleting) expectData(await session.api.POST('/account/deletion'));
    else expectData(await session.publicApi.POST('/auth/password-recovery', { body: { email: email.trim() } }));
    setSent(true);
  }

  async function confirm() {
    if (deleting) expectData(await session.api.POST('/account/deletion/confirm', { body: { code: code.trim() } }));
    else
      expectData(
        await session.publicApi.POST('/auth/password-recovery/confirm', { body: { code: code.trim(), password } }),
      );
    setCode('');
    setPassword('');
    await onComplete();
  }

  const title = t(deleting ? 'deleteBuyer' : 'resetPassword');
  const ready = /^[A-Za-z0-9_-]{43}$/.test(code.trim()) && (deleting || password.length >= 12);
  return (
    <View style={styles.card}>
      <Text accessibilityRole="header" style={styles.heading}>
        {title}
      </Text>
      {deleting && <Copy>{t('deleteExplanation')}</Copy>}
      {sent ? (
        <>
          <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.text}>
            {t('codeSent')}
          </Text>
          <Field
            ltr
            label={t('emailCode')}
            autoCapitalize="none"
            autoCorrect={false}
            value={code}
            onChangeText={setCode}
            editable={!busy}
          />
          {!deleting && (
            <Field
              ltr
              label={t('newPassword')}
              secureTextEntry
              autoComplete="new-password"
              maxLength={128}
              value={password}
              onChangeText={setPassword}
              editable={!busy}
            />
          )}
          <Button
            icon={deleting ? 'delete' : 'check'}
            disabled={busy || !ready}
            label={t(busy ? 'working' : deleting ? 'confirmDeletion' : 'savePassword')}
            onPress={() => void run(confirm)}
          />
          <Button icon="refresh" light disabled={busy} label={t('requestCodeAgain')} onPress={() => void run(send)} />
        </>
      ) : (
        <>
          {!deleting && (
            <Field
              ltr
              label={t('accountEmail')}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              maxLength={254}
              value={email}
              onChangeText={setEmail}
              editable={!busy}
            />
          )}
          <Button
            icon="send"
            busy={busy}
            disabled={!deleting && !email.trim()}
            label={t(busy ? 'requesting' : 'sendCode')}
            onPress={() => void run(send)}
          />
        </>
      )}
      {problem !== undefined && <Problem error={problem} />}
      <Button icon="back" light disabled={busy} label={t('back')} onPress={onBack} />
    </View>
  );
}
