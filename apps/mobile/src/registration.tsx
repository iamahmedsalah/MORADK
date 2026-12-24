import { expectData, type BuyerRegistration } from '@moradk/api-client';
import { useEffect, useRef, useState } from 'react';
import { Text, View } from 'react-native';

import { useLocale } from './locale';
import { MotionCard } from './motion';
import { session } from './session';
import { Glass, useTheme } from './theme';
import { Button, Copy, Field, InfoBadge, PasswordField, Problem, TextAction } from './ui';

function deriveSlug(business: string, email: string) {
  const fromName = business
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  if (fromName.length >= 2) return fromName;
  const local = email
    .split('@')[0]
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 24);
  return local.length >= 2 ? `${local}-shop` : 'moradk-shop';
}

export function EmailRegistration({
  busy,
  onBusy,
  onConfirm,
}: {
  busy: boolean;
  onBusy: (busy: boolean) => void;
  onConfirm: (input: BuyerRegistration) => void;
}) {
  const { t } = useLocale();
  const { styles } = useTheme();
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [business, setBusiness] = useState('');
  const [slug, setSlug] = useState('');
  const [slugTouched, setSlugTouched] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [password, setPassword] = useState('');
  const [sent, setSent] = useState(false);
  const [cooldown, setCooldown] = useState(false);
  const [problem, setProblem] = useState<unknown>();
  const requesting = useRef(false);
  const cleanEmail = email.trim().toLowerCase();
  const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail);
  const resolvedSlug = (slugTouched ? slug : deriveSlug(business, cleanEmail)).trim();
  const validDetails =
    /^[A-Za-z0-9_-]{43}$/.test(code.trim()) &&
    !!name.trim() &&
    !!business.trim() &&
    /^[a-z0-9-]{2,40}$/.test(resolvedSlug) &&
    password.length >= 12;

  useEffect(() => {
    if (!cooldown) return;
    const timer = setTimeout(() => setCooldown(false), 60000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  async function requestCode() {
    if (requesting.current || busy || cooldown || !validEmail) return;
    requesting.current = true;
    onBusy(true);
    setProblem(undefined);
    try {
      expectData(await session.publicApi.POST('/auth/register/request', { body: { email: cleanEmail } }));
      setSent(true);
      setCode('');
      setCooldown(true);
    } catch (error) {
      setProblem(error);
    } finally {
      requesting.current = false;
      onBusy(false);
    }
  }

  return (
    <MotionCard>
      <Glass form style={styles.card}>
        <View style={styles.row}>
          <InfoBadge icon="business" tone="good" label={t('registerBuyerRole')} />
          <InfoBadge icon="mail" tone="info" label={t(sent ? 'registerStep2Badge' : 'registerStep1Badge')} />
        </View>
        <Field
          label={t('email')}
          ltr
          keyboardType="email-address"
          autoCapitalize="none"
          autoComplete="email"
          editable={!sent && !busy}
          maxLength={254}
          value={email}
          onChangeText={setEmail}
        />
        {sent ? (
          <>
            <Text accessibilityRole="header" style={styles.strong}>
              {t('signupVerify')}
            </Text>
            <Text accessibilityLiveRegion="polite" style={[styles.text, styles.muted]}>
              {t('signupCodeSent')}
            </Text>
            <Field
              label={t('emailCode')}
              ltr
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="one-time-code"
              editable={!busy}
              value={code}
              onChangeText={setCode}
            />
            <Field
              label={t('contactName')}
              autoComplete="name"
              editable={!busy}
              maxLength={120}
              value={name}
              onChangeText={setName}
            />
            <Field
              label={t('businessName')}
              editable={!busy}
              maxLength={120}
              value={business}
              onChangeText={setBusiness}
            />
            <TextAction
              icon={showAdvanced ? 'collapse' : 'expand'}
              label={`${t('advancedSlugToggle')} (${resolvedSlug})`}
              onPress={() => setShowAdvanced(!showAdvanced)}
            />
            {showAdvanced && (
              <>
                <Field
                  label={t('slug')}
                  ltr
                  autoCapitalize="none"
                  autoCorrect={false}
                  editable={!busy}
                  maxLength={40}
                  value={slugTouched ? slug : resolvedSlug}
                  onChangeText={(value) => {
                    setSlugTouched(true);
                    setSlug(value);
                  }}
                />
                <Copy muted>{t('slugHint')}</Copy>
              </>
            )}
            <PasswordField
              autoComplete="new-password"
              editable={!busy}
              maxLength={128}
              value={password}
              onChangeText={setPassword}
            />
            <Button
              icon="addAccount"
              label={t(busy ? 'working' : 'createAccount')}
              disabled={busy || !validDetails}
              onPress={() =>
                onConfirm({
                  email: cleanEmail,
                  code: code.trim(),
                  name: name.trim(),
                  business: business.trim(),
                  slug: resolvedSlug,
                  password,
                })
              }
            />
            <View style={styles.row}>
              <Button
                icon="refresh"
                light
                label={t('requestCodeAgain')}
                disabled={busy || cooldown}
                onPress={() => void requestCode()}
              />
              <Button
                icon="mail"
                light
                label={t('changeEmail')}
                disabled={busy}
                onPress={() => {
                  setSent(false);
                  setCode('');
                  setCooldown(false);
                  setProblem(undefined);
                }}
              />
            </View>
            {cooldown && <Copy muted>{t('signupResendWait')}</Copy>}
          </>
        ) : (
          <Button
            icon="send"
            label={t(busy ? 'requesting' : 'sendCode')}
            disabled={busy || !validEmail}
            onPress={() => void requestCode()}
          />
        )}
        {problem !== undefined && <Problem error={problem} />}
      </Glass>
    </MotionCard>
  );
}
