import { Cairo_400Regular } from '@expo-google-fonts/cairo/400Regular';
import { Cairo_700Bold } from '@expo-google-fonts/cairo/700Bold';
import { ApiError, expectData, type Me } from '@moradk/api-client';
import type { Order } from '@moradk/api-client';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { useFonts } from 'expo-font';
import { Stack, usePathname, useRouter } from 'expo-router';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { BackHandler, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AccountAction } from './account-action';
import { Addresses, BusinessProfile } from './business';
import { googleAvailable, googleProof, type GoogleProof } from './google';
import { useLocale } from './locale';
import { MotionScene, useReducedMotion } from './motion';
import { Cart, Catalog, Orders } from './purchase';
import { EmailRegistration } from './registration';
import { AuthHeader, Heading, ScreenScroll, StateCard, TabBar } from './screens';
import {
  canUseBiometrics,
  demoSignInEnabled,
  hasBiometricSession,
  interactiveSession,
  nativeDevelopmentClient,
  session,
} from './session';
import { GoogleOnboarding, SignInSecurity } from './sign-in-security';
import { Supplier } from './supplier';
import { Backdrop, Glass, useTheme } from './theme';
import { Button, Copy, Field, LanguageSettings, Loading, PasswordField, Problem, TextAction } from './ui';
import { uiPreviewEnabled } from './ui-preview-gate';
import { BrandMark, Introduction, introductionSeen, saveIntroduction, Welcome } from './welcome';

function createQueryClient() {
  return new QueryClient({ defaultOptions: { queries: { staleTime: 30000, retry: false, networkMode: 'always' } } });
}
const queryClient = createQueryClient();
const tabs = ['home', 'catalog', 'cart', 'orders', 'account'] as const;
type Tab = (typeof tabs)[number] | 'compare';
type Entry = 'intro' | 'welcome' | 'login' | 'signup';
const demos = __DEV__
  ? ([
      { label: 'demoDokki', email: 'buyer@moradk.test', organization: 'dokki-market' },
      { label: 'demoGiza', email: 'buyer2@moradk.test', organization: 'giza-market' },
      { label: 'demoPending', email: 'pending@moradk.test', organization: 'pending-market' },
      { label: 'demoSupplier', email: 'supplier@moradk.test', organization: 'nile-wholesale' },
    ] as const)
  : [];
type Demo = (typeof demos)[number];

const CurrentScreen = createContext<ReactNode>(null);
export function ApplicationScreen() {
  return useContext(CurrentScreen);
}

export function Application() {
  const { direction, language } = useLocale();
  const { styles } = useTheme();
  const reduced = useReducedMotion();
  const [fonts, fontError] = useFonts({ Cairo_400Regular, Cairo_700Bold });
  return (
    <SafeAreaView style={styles.screen}>
      <Backdrop />
      <MotionScene scene={language} direction={direction} reduced={reduced}>
        <QueryClientProvider client={queryClient}>
          {fonts || fontError ? <Workspace reduced={reduced} /> : <Loading centered />}
        </QueryClientProvider>
      </MotionScene>
    </SafeAreaView>
  );
}

function Workspace({ reduced }: { reduced: boolean }) {
  const { t, direction } = useLocale();
  const { styles } = useTheme();
  const router = useRouter();
  const pathname = usePathname();
  const [me, setMe] = useState<Me>();
  const [workspaceClient, setWorkspaceClient] = useState<QueryClient>();
  const activeWorkspace = useRef<QueryClient | undefined>(undefined);
  const [problem, setProblem] = useState<unknown>();
  const [busy, setBusy] = useState(true);
  const [restoring, setRestoring] = useState(true);
  const [entry, setEntry] = useState<Entry>('welcome');
  const [replayIntro, setReplayIntro] = useState(false);
  const [tab, setTab] = useState<Tab>('home');
  const catalogBack = useRef<(() => void) | null>(null);
  const registerCatalogBack = useCallback((action: () => void) => {
    catalogBack.current = action;
    return () => {
      if (catalogBack.current === action) catalogBack.current = null;
    };
  }, []);
  const [confirmed, setConfirmed] = useState<Order>();
  const [addressBook, setAddressBook] = useState(false);
  const [email, setEmail] = useState('');
  const [organization, setOrganization] = useState('');
  const [password, setPassword] = useState('');
  const [google, setGoogle] = useState<GoogleProof>();
  const [biometric, setBiometric] = useState(false);
  const [security, setSecurity] = useState(false);
  const [accountAction, setAccountAction] = useState<'recovery' | 'deletion'>();
  const [notice, setNotice] = useState<'deleteComplete' | 'resetComplete' | ''>('');
  const [demoAttempt, setDemoAttempt] = useState<Demo['label']>();
  const [authProgress, setAuthProgress] = useState<'password' | 'google' | 'biometric'>();
  const signingIn = useRef(false);
  const googleOpening = useRef(false);
  const capabilities = useQuery({
    queryKey: ['auth-capabilities'],
    enabled: !me && (entry === 'login' || entry === 'signup'),
    queryFn: async ({ signal }) => {
      const controller = new AbortController();
      const cancel = () => controller.abort();
      if (signal.aborted) cancel();
      else signal.addEventListener('abort', cancel, { once: true });
      const timer = setTimeout(cancel, 10000);
      try {
        return expectData(await session.publicApi.GET('/auth/capabilities', { signal: controller.signal }));
      } finally {
        clearTimeout(timer);
        signal.removeEventListener('abort', cancel);
      }
    },
  });

  async function open(actor: Me) {
    if (actor.role === 'platform_admin') {
      await session.logout();
      throw new ApiError('FORBIDDEN');
    }
    closeWorkspace();
    const client = createQueryClient();
    activeWorkspace.current = client;
    setWorkspaceClient(client);
    setMe(actor);
  }

  function closeWorkspace() {
    if (activeWorkspace.current) {
      void activeWorkspace.current.cancelQueries();
      activeWorkspace.current.clear();
    }
    activeWorkspace.current = undefined;
    setWorkspaceClient(undefined);
  }

  useEffect(() => {
    void (async () => {
      const seen = introductionSeen();
      try {
        const locked = await hasBiometricSession();
        setBiometric(locked);
        if (locked) setEntry('login');
        else if (await session.restore()) await open(expectData(await session.api.GET('/me')));
        else setEntry((await seen) ? 'welcome' : 'intro');
      } catch (error) {
        setEntry('login');
        setProblem(error);
      } finally {
        setRestoring(false);
        setBusy(false);
      }
    })();
  }, []);

  async function signIn(start: () => Promise<Me>, demo?: Demo['label']) {
    if (signingIn.current) return;
    signingIn.current = true;
    setDemoAttempt(demo);
    setProblem(undefined);
    setNotice('');
    setBusy(true);
    try {
      await open(await interactiveSession(start));
      setBiometric(false);
      setGoogle(undefined);
      setPassword('');
    } catch (error) {
      setProblem(error);
    } finally {
      signingIn.current = false;
      setDemoAttempt(undefined);
      setBusy(false);
    }
  }

  async function signInWithGoogle(registering: boolean) {
    if (googleOpening.current || signingIn.current) return;
    googleOpening.current = true;
    setAuthProgress('google');
    setBusy(true);
    setProblem(undefined);
    try {
      const flow = await googleProof();
      if (!registering && flow?.organizations.length === 1) {
        const { proof, organizations } = flow;
        await signIn(() => session.googleLogin({ proof, organization: organizations[0].slug }));
      } else if (flow) setGoogle(flow);
    } catch (error) {
      setProblem(error);
    } finally {
      googleOpening.current = false;
      setAuthProgress(undefined);
      setBusy(false);
    }
  }

  async function unlock() {
    setAuthProgress('biometric');
    setBusy(true);
    setProblem(undefined);
    try {
      if (!(await session.restore())) throw new ApiError('BIOMETRIC_UNAVAILABLE');
      await open(expectData(await session.api.GET('/me')));
    } catch {
      setProblem(new ApiError('BIOMETRIC_UNAVAILABLE'));
    } finally {
      setAuthProgress(undefined);
      setBusy(false);
    }
  }

  function signOut() {
    closeWorkspace();
    setMe(undefined);
    setTab('home');
    setSecurity(false);
    setConfirmed(undefined);
    setAddressBook(false);
    setPassword('');
    setBiometric(false);
    setProblem(undefined);
    setEntry('login');
    setBusy(true);
    void queryClient.cancelQueries();
    queryClient.clear();
    void session
      .logout()
      .catch(setProblem)
      .finally(() => setBusy(false));
  }

  async function completeAccountAction() {
    closeWorkspace();
    const deleted = accountAction === 'deletion';
    setPassword('');
    setMe(undefined);
    setGoogle(undefined);
    setBiometric(false);
    setTab('home');
    setConfirmed(undefined);
    setAddressBook(false);
    setSecurity(false);
    setAccountAction(undefined);
    setEntry('login');
    setNotice(deleted ? 'deleteComplete' : 'resetComplete');
    void queryClient.cancelQueries();
    queryClient.clear();
    try {
      await session.clear();
    } catch (error) {
      setProblem(error);
    }
  }

  function go(next: Entry) {
    setGoogle(undefined);
    setPassword('');
    setProblem(undefined);
    setEntry(next);
  }

  function finishIntro() {
    void saveIntroduction().catch(() => {});
    if (replayIntro) setReplayIntro(false);
    else setEntry('welcome');
  }

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (pathname === '/preview') return false;
      if (busy) return true;
      if (confirmed) setConfirmed(undefined);
      else if (replayIntro) setReplayIntro(false);
      else if (accountAction) setAccountAction(undefined);
      else if (google && !me) {
        setGoogle(undefined);
        setProblem(undefined);
      } else if (security) setSecurity(false);
      else if (addressBook) setAddressBook(false);
      else if ((tab === 'home' || tab === 'catalog') && catalogBack.current) catalogBack.current();
      else if (tab === 'compare' && me?.approval === 'approved') setTab('cart');
      else if (tab !== 'home' && me?.approval === 'approved') setTab('home');
      else if (!me && (entry === 'login' || entry === 'signup')) go('welcome');
      else return false;
      return true;
    });
    return () => subscription.remove();
  }, [accountAction, addressBook, busy, confirmed, entry, google, me, pathname, replayIntro, security, tab]);

  function googleAction(registering: boolean) {
    if (!nativeDevelopmentClient) return <Copy muted>{t('googleNeedsBuild')}</Copy>;
    const enabled = registering ? capabilities.data?.googleRegistration : capabilities.data?.googleSignIn;
    if (enabled && googleAvailable) {
      return (
        <Button
          light
          icon="link"
          busy={authProgress === 'google'}
          disabled={busy}
          label={t(registering ? 'createGoogle' : 'continueGoogle')}
          onPress={() => void signInWithGoogle(registering)}
        />
      );
    }
    if (capabilities.data)
      return <Copy muted>{t(registering ? 'googleRegistrationUnavailable' : 'googleUnavailable')}</Copy>;
  }

  function content() {
    if (restoring) return <Loading centered />;
    if (replayIntro || (!me && entry === 'intro')) return <Introduction reduced={reduced} onDone={finishIntro} />;

    if (accountAction)
      return (
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <AccountAction
            deleting={accountAction === 'deletion'}
            email={email}
            onComplete={completeAccountAction}
            onBack={() => setAccountAction(undefined)}
          />
        </ScrollView>
      );

    if (!me && google)
      return (
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <GoogleOnboarding
            flow={google}
            busy={busy}
            onChoose={(slug) => void signIn(() => session.googleLogin({ proof: google.proof, organization: slug }))}
            onRegister={(slug, business) =>
              void signIn(() => session.googleRegister({ proof: google.proof, slug, business }))
            }
            onCancel={() => {
              setProblem(undefined);
              setGoogle(undefined);
            }}
            backLabel={entry === 'signup' ? 'createAccount' : 'backToSignIn'}
          />
          {problem !== undefined && <Problem error={problem} />}
        </ScrollView>
      );

    if (!me && entry === 'welcome')
      return (
        <Welcome
          onLogin={() => go('login')}
          onRegister={() => go('signup')}
          onPreview={uiPreviewEnabled ? () => router.push('/preview') : undefined}
        />
      );

    if (!me && entry === 'signup') {
      if (capabilities.isPending)
        return (
          <>
            <Loading centered />
            <View style={styles.content}>
              <TextAction icon="back" label={t('backToSignIn')} onPress={() => go('login')} />
            </View>
          </>
        );
      return (
        <ScreenScroll compact>
          <AuthHeader
            title={t('createAccount')}
            subtitle={t('signupSubtitle')}
            busy={busy}
            onBack={() => go('welcome')}
          />
          {capabilities.isError && <Problem error={capabilities.error} retry={() => void capabilities.refetch()} />}
          {capabilities.data?.emailRegistration && (
            <EmailRegistration
              busy={busy}
              onBusy={setBusy}
              onConfirm={(body) => void signIn(() => session.registerBuyer(body))}
            />
          )}
          {capabilities.data && !capabilities.data.emailRegistration && <Copy muted>{t('signupUnavailable')}</Copy>}
          {problem !== undefined && <Problem error={problem} />}
          {googleAction(true)}
          <TextAction icon="login" disabled={busy} label={t('existingAccount')} onPress={() => go('login')} />
        </ScreenScroll>
      );
    }

    if (!me)
      return (
        <ScreenScroll compact>
          <AuthHeader title={t('welcomeBack')} subtitle={t('loginSubtitle')} busy={busy} onBack={() => go('welcome')} />
          {notice ? (
            <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.text}>
              {t(notice)}
            </Text>
          ) : null}
          {biometric && canUseBiometrics && (
            <Button
              icon="biometric"
              busy={authProgress === 'biometric'}
              disabled={busy}
              label={t('biometricUnlock')}
              onPress={() => void unlock()}
            />
          )}
          <Glass form style={styles.card}>
            <Field
              label={t('email')}
              ltr
              keyboardType="email-address"
              autoCapitalize="none"
              autoComplete="email"
              editable={!busy}
              value={email}
              onChangeText={setEmail}
            />
            <Field
              label={t('slug')}
              ltr
              autoCapitalize="none"
              editable={!busy}
              value={organization}
              onChangeText={setOrganization}
            />
            <PasswordField
              autoComplete="current-password"
              editable={!busy}
              value={password}
              onChangeText={setPassword}
            />
            <Button
              icon="login"
              busy={authProgress === 'password'}
              label={t(authProgress === 'password' ? 'signingIn' : 'signIn')}
              disabled={busy || !email || !organization || !password}
              onPress={() => {
                if (signingIn.current) return;
                setAuthProgress('password');
                void signIn(() =>
                  session.login({ email: email.trim(), organization: organization.trim(), password }),
                ).finally(() => setAuthProgress(undefined));
              }}
            />
            <TextAction
              disabled={busy}
              label={t('forgotPassword')}
              onPress={() => {
                setNotice('');
                setProblem(undefined);
                setAccountAction('recovery');
              }}
            />
          </Glass>
          {problem !== undefined && <Problem error={problem} />}
          {googleAction(false)}
          {capabilities.isError && (
            <Button
              icon="refresh"
              light
              label={t('retryAuthOptions')}
              disabled={busy}
              onPress={() => void capabilities.refetch()}
            />
          )}
          <TextAction icon="addAccount" label={t('createAccount')} disabled={busy} onPress={() => go('signup')} />
          {demoSignInEnabled && (
            <View style={styles.card}>
              <Copy strong>{t('demoAccounts')}</Copy>
              <View style={styles.row}>
                {demos.map(({ label, email, organization }) => (
                  <Button
                    key={label}
                    label={t(label)}
                    light
                    disabled={busy}
                    selected={demoAttempt === label}
                    onPress={() => {
                      if (__DEV__)
                        void signIn(() => session.login({ email, organization, password: 'MoradkLocal!2026' }), label);
                    }}
                  />
                ))}
              </View>
              {demoAttempt && <Loading label={t('demoSigningIn', { account: t(demoAttempt) })} />}
            </View>
          )}
        </ScreenScroll>
      );

    if (security)
      return (
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <SignInSecurity
            userId={me.userId}
            biometricEnabled={biometric}
            onBiometricChange={setBiometric}
            onUnlink={signOut}
            onDelete={() => setAccountAction('deletion')}
            onBack={() => setSecurity(false)}
          />
        </ScrollView>
      );

    if (me.approval !== 'approved')
      return (
        <ScrollView contentContainerStyle={styles.content}>
          <Text style={styles.heading}>{me.organizationName}</Text>
          <Copy>{t(me.approval === 'pending' ? 'pendingBusiness' : 'rejectedBusiness')}</Copy>
          {problem !== undefined && <Problem error={problem} />}
          <Button
            icon="refresh"
            label={t('refreshBusiness')}
            onPress={() => {
              setProblem(undefined);
              void session.api
                .GET('/me')
                .then(expectData)
                .then((actor) => {
                  if (activeWorkspace.current === workspaceClient) setMe(actor);
                })
                .catch((error: unknown) => {
                  if (activeWorkspace.current === workspaceClient) setProblem(error);
                });
            }}
          />
          <LanguageSettings />
          <Button icon="next" light label={t('introReplay')} onPress={() => setReplayIntro(true)} />
          {me.role === 'buyer_staff' && (
            <Button icon="security" light label={t('security')} onPress={() => setSecurity(true)} />
          )}
          <Button icon="logout" label={t('signOut')} light onPress={signOut} />
        </ScrollView>
      );

    if (me.role === 'supplier_staff') return <Supplier me={me} onSignOut={signOut} />;

    if (confirmed)
      return (
        <ScreenScroll>
          <StateCard title={t('orderSent')} text={t('orderReference', { id: confirmed.id })} icon="check">
            <Button
              icon="orders"
              label={t('orders')}
              onPress={() => {
                setConfirmed(undefined);
                setTab('orders');
              }}
            />
            <TextAction
              icon="catalog"
              label={t('backToProducts')}
              onPress={() => {
                setConfirmed(undefined);
                setTab('home');
              }}
            />
          </StateCard>
        </ScreenScroll>
      );

    if (addressBook)
      return (
        <ScreenScroll>
          <Addresses onBack={() => setAddressBook(false)} />
        </ScreenScroll>
      );

    return (
      <>
        {tab === 'home' || tab === 'catalog' ? (
          <Catalog
            key={tab}
            departments={tab === 'catalog'}
            onDepartments={() => setTab('catalog')}
            registerBack={registerCatalogBack}
          />
        ) : tab === 'cart' || tab === 'compare' ? (
          <Cart
            key={tab}
            comparing={tab === 'compare'}
            onCart={() => setTab('cart')}
            onCompare={() => setTab('compare')}
            onAddresses={() => setAddressBook(true)}
            onOrder={(order) => {
              if (activeWorkspace.current === workspaceClient) setConfirmed(order);
            }}
          />
        ) : (
          <ScrollView
            key={tab}
            style={styles.scroll}
            contentContainerStyle={styles.content}
            keyboardShouldPersistTaps="handled"
          >
            {(tab === 'orders' || tab === 'account') && <Heading title={t(tab)} />}
            {tab === 'orders' && <Orders />}
            {tab === 'account' && (
              <>
                <BusinessProfile me={me} />
                <Button icon="map" light label={t('addresses')} onPress={() => setAddressBook(true)} />
                <Button icon="security" light label={t('security')} onPress={() => setSecurity(true)} />
                <LanguageSettings />
                {uiPreviewEnabled && (
                  <TextAction icon="catalog" label={t('uiPreview')} onPress={() => router.push('/preview')} />
                )}
                <Button icon="next" light label={t('introReplay')} onPress={() => setReplayIntro(true)} />
                <TextAction icon="logout" label={t('signOut')} onPress={signOut} />
              </>
            )}
          </ScrollView>
        )}
        <TabBar
          tabs={tabs}
          selected={tab === 'compare' ? 'cart' : tab}
          label={(id) => t(id === 'catalog' ? 'departments' : id)}
          onSelect={setTab}
        />
      </>
    );
  }

  const scene = restoring
    ? 'restoring'
    : replayIntro
      ? 'intro'
      : (accountAction ?? (security ? 'security' : me ? me.approval : google ? 'google' : entry));
  const approved = me?.approval === 'approved';
  const home = approved ? (me.role === 'supplier_staff' ? '/supplier' : '/buyer') : '/';
  const screen = (
    <MotionScene scene={scene} direction={direction} reduced={reduced}>
      {me && !replayIntro && (
        <Glass style={[styles.header, styles.row]}>
          <BrandMark />
          <Text style={styles.brand}>{t('brand')}</Text>
        </Glass>
      )}
      {content()}
    </MotionScene>
  );
  return (
    <CurrentScreen.Provider
      value={workspaceClient ? <QueryClientProvider client={workspaceClient}>{screen}</QueryClientProvider> : screen}
    >
      <Stack
        screenOptions={{
          headerShown: false,
          animation: 'none',
          contentStyle: { direction, backgroundColor: 'transparent' },
        }}
      >
        <Stack.Protected guard={!approved} redirectTo={home}>
          <Stack.Screen name="(entry)" />
        </Stack.Protected>
        <Stack.Protected guard={approved && me.role === 'buyer_staff'} redirectTo={home}>
          <Stack.Screen name="(buyer)" />
        </Stack.Protected>
        <Stack.Protected guard={approved && me.role === 'supplier_staff'} redirectTo={home}>
          <Stack.Screen name="(supplier)" />
        </Stack.Protected>
        <Stack.Protected guard={uiPreviewEnabled} redirectTo={home}>
          <Stack.Screen name="(preview)" />
        </Stack.Protected>
      </Stack>
    </CurrentScreen.Provider>
  );
}
