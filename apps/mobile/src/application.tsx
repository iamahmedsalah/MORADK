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
import { AppHeader } from './app-header';
import { AccountAddressesCard, Addresses, BusinessProfile } from './business';
import { googleAvailable, googleProof, type GoogleProof } from './google';
import { LanguageTransition } from './language-transition';
import { isolate, useLocale } from './locale';
import { MotionScene, useReducedMotion } from './motion';
import { Cart, Catalog, Orders } from './purchase';
import { EmailRegistration } from './registration';
import { ScreenScroll, StateCard, TabBar } from './screens';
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
import {
  Button,
  Copy,
  Field,
  InfoBadge,
  LanguageSettings,
  ListRow,
  Loading,
  PasswordField,
  Problem,
  SettingsGroup,
  TextAction,
} from './ui';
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
      <LanguageTransition language={language} direction={direction} reduced={reduced}>
        <QueryClientProvider client={queryClient}>
          {fonts || fontError ? <Workspace reduced={reduced} /> : <Loading centered />}
        </QueryClientProvider>
      </LanguageTransition>
    </SafeAreaView>
  );
}

function Workspace({ reduced }: { reduced: boolean }) {
  const { t, amount, direction, number } = useLocale();
  const { styles, colors } = useTheme();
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
  const [openVoiceOnHome, setOpenVoiceOnHome] = useState(false);
  const [refreshingApproval, setRefreshingApproval] = useState(false);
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
  const [manualLogin, setManualLogin] = useState(false);
  const quickLogin = demoSignInEnabled && !manualLogin;
  const [demoAttempt, setDemoAttempt] = useState<Demo['label']>();
  const [authProgress, setAuthProgress] = useState<'password' | 'google' | 'biometric'>();
  const signingIn = useRef(false);
  const googleOpening = useRef(false);
  const capabilities = useQuery({
    queryKey: ['auth-capabilities'],
    enabled: !me && ((entry === 'login' && !quickLogin) || entry === 'signup'),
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
    setManualLogin(false);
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
    setManualLogin(!deleted);
    setNotice(deleted ? 'deleteComplete' : 'resetComplete');
    void queryClient.cancelQueries();
    queryClient.clear();
    try {
      await session.clear();
    } catch (error) {
      setProblem(error);
    }
  }

  function go(next: Entry, manual = false) {
    setGoogle(undefined);
    setPassword('');
    setProblem(undefined);
    setManualLogin(manual);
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
          <AppHeader mode="subpage" title={t('createAccount')} onBack={() => go('welcome')} showLanguage busy={busy} />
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
          <TextAction icon="login" disabled={busy} label={t('existingAccount')} onPress={() => go('login', true)} />
        </ScreenScroll>
      );
    }

    if (!me)
      return (
        <ScreenScroll compact>
          <AppHeader mode="subpage" title={t('signIn')} onBack={() => go('welcome')} showLanguage busy={busy} />
          {notice ? (
            <View style={[styles.alertBanner, { backgroundColor: colors.goodSurface }]}>
              <Text
                accessibilityRole="alert"
                accessibilityLiveRegion="polite"
                style={[styles.strong, { color: colors.good }]}
              >
                {t(notice)}
              </Text>
            </View>
          ) : null}

          {quickLogin ? (
            <>
              <View style={styles.card}>
                <Copy strong>{t('demoAccounts')}</Copy>
                <View style={{ gap: 8 }}>
                  {demos.map(({ label, email, organization }) => (
                    <Button
                      key={label}
                      icon={label === 'demoSupplier' ? 'store' : label === 'demoPending' ? 'speed' : 'cart'}
                      label={t(label)}
                      light
                      disabled={busy}
                      selected={demoAttempt === label}
                      onPress={() => {
                        if (__DEV__)
                          void signIn(
                            () => session.login({ email, organization, password: 'MoradkLocal!2026' }),
                            label,
                          );
                      }}
                    />
                  ))}
                </View>
                {demoAttempt && <Loading label={t('demoSigningIn', { account: t(demoAttempt) })} />}
              </View>

              {problem !== undefined && <Problem error={problem} />}
              <TextAction
                icon="login"
                label={t('otherSignIn')}
                disabled={busy}
                onPress={() => {
                  setProblem(undefined);
                  setManualLogin(true);
                }}
              />
            </>
          ) : (
            <>
              {demoSignInEnabled && (
                <TextAction
                  icon="back"
                  label={t('demoAccounts')}
                  disabled={busy}
                  onPress={() => {
                    setProblem(undefined);
                    setPassword('');
                    setManualLogin(false);
                  }}
                />
              )}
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
                <Copy strong>{t('loginFormTitle')}</Copy>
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
                <TextAction
                  disabled={busy}
                  label={t('forgotPassword')}
                  onPress={() => {
                    setNotice('');
                    setProblem(undefined);
                    setAccountAction('recovery');
                  }}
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
            </>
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

    if (me.approval !== 'approved') {
      const isPending = me.approval === 'pending';
      return (
        <ScreenScroll compact>
          <AppHeader mode="brand" showLanguage />
          <StateCard
            icon={isPending ? 'speed' : 'warning'}
            tone={isPending ? 'warning' : 'error'}
            title={t(isPending ? 'pendingTitle' : 'rejectedTitle')}
            text={t(isPending ? 'pendingSubtitle' : 'rejectedGuidance')}
          >
            <View
              style={[styles.inset, !isPending && { backgroundColor: colors.errorSurface, borderColor: colors.error }]}
            >
              <View style={styles.spread}>
                <Copy strong>{isolate(me.organizationName)}</Copy>
                <InfoBadge
                  icon={isPending ? 'speed' : 'warning'}
                  tone={isPending ? 'warning' : 'error'}
                  label={t(isPending ? 'pendingBadge' : 'rejectedBusiness')}
                />
              </View>
              <Copy muted>{isolate(me.userName)}</Copy>
            </View>
            {problem !== undefined && <Problem error={problem} />}
            <Button
              icon="refresh"
              busy={refreshingApproval}
              label={t('refreshBusiness')}
              onPress={() => {
                if (refreshingApproval) return;
                setProblem(undefined);
                setRefreshingApproval(true);
                void session.api
                  .GET('/me')
                  .then(expectData)
                  .then((actor) => {
                    if (activeWorkspace.current === workspaceClient) setMe(actor);
                  })
                  .catch((error: unknown) => {
                    if (activeWorkspace.current === workspaceClient) setProblem(error);
                  })
                  .finally(() => setRefreshingApproval(false));
              }}
            />
          </StateCard>
          <LanguageSettings />
          <Button icon="next" light label={t('introReplay')} onPress={() => setReplayIntro(true)} />
          {me.role === 'buyer_staff' && (
            <Button icon="security" light label={t('security')} onPress={() => setSecurity(true)} />
          )}
          <Button icon="logout" label={t('signOut')} light onPress={signOut} />
        </ScreenScroll>
      );
    }

    if (me.role === 'supplier_staff') return <Supplier me={me} onSignOut={signOut} />;

    if (confirmed) {
      const packTotal = confirmed.snapshot.lines.reduce((sum, line) => sum + line.packs, 0);
      const shortRef = confirmed.id.slice(0, 8).toUpperCase();
      return (
        <ScreenScroll compact>
          <StateCard
            title={t('orderSent')}
            text={t('orderSuccessSubtitle', { supplier: isolate(confirmed.snapshot.supplierName) })}
            icon="check"
            tone="good"
          >
            <View style={styles.inset}>
              <View style={styles.spread}>
                <Copy muted>{t('receiptOrderNumber')}</Copy>
                <Copy strong ltr>
                  #{shortRef}
                </Copy>
              </View>
              <View style={styles.spread}>
                <Copy muted>{t('receiptSupplier')}</Copy>
                <Copy strong>{isolate(confirmed.snapshot.supplierName)}</Copy>
              </View>
              <View style={styles.spread}>
                <Copy muted>{t('receiptItems')}</Copy>
                <Copy strong>
                  {t('basketCounts', {
                    items: number(confirmed.snapshot.lines.length),
                    packs: number(packTotal),
                  })}
                </Copy>
              </View>
              <View style={styles.rule} />
              <View style={styles.spread}>
                <Copy muted>{t('receiptPayable')}</Copy>
                <Text style={[styles.sectionHeading, { color: colors.primary }]}>
                  {isolate(amount(confirmed.snapshot.totals.totalMinor))}
                </Text>
              </View>
              <View style={styles.spread}>
                <Copy muted>{t('receiptPaymentMethod')}</Copy>
                <InfoBadge icon="cash" tone="warning" label={t('cashOnDelivery')} />
              </View>
            </View>
            <Button
              icon="orders"
              label={t('trackOrderStatus')}
              onPress={() => {
                setConfirmed(undefined);
                setTab('orders');
              }}
            />
            <Button
              icon="catalog"
              light
              label={t('backToProducts')}
              onPress={() => {
                setConfirmed(undefined);
                setTab('home');
              }}
            />
          </StateCard>
        </ScreenScroll>
      );
    }

    if (addressBook)
      return (
        <ScreenScroll>
          <Addresses onBack={() => setAddressBook(false)} />
        </ScreenScroll>
      );

    return (
      <TabBar
        tabs={tabs}
        selected={tab === 'compare' ? 'cart' : tab}
        label={(id) => t(id === 'catalog' ? 'departments' : id)}
        onSelect={(next) => {
          setOpenVoiceOnHome(false);
          setTab(next);
        }}
        shortLabel={(id) =>
          t(
            (
              {
                home: 'dockHome',
                cart: 'cart',
                catalog: 'dockCatalog',
                orders: 'dockOrders',
                account: 'dockAccount',
              } as const
            )[id],
          )
        }
        scene={tab}
      >
        {tab === 'home' || tab === 'catalog' ? (
          <Catalog
            key={`${tab}:${openVoiceOnHome ? 'voice' : 'browse'}`}
            departments={tab === 'catalog'}
            initialVoice={openVoiceOnHome}
            onDepartments={() => {
              setOpenVoiceOnHome(false);
              setTab('catalog');
            }}
            onCart={() => {
              setOpenVoiceOnHome(false);
              setTab('cart');
            }}
            registerBack={registerCatalogBack}
          />
        ) : tab === 'cart' || tab === 'compare' ? (
          <Cart
            key={tab}
            comparing={tab === 'compare'}
            onCart={() => setTab('cart')}
            onCompare={() => setTab('compare')}
            onAddresses={() => setAddressBook(true)}
            onBrowse={() => {
              setOpenVoiceOnHome(false);
              setTab('home');
            }}
            onVoice={() => {
              setOpenVoiceOnHome(true);
              setTab('home');
            }}
            onOrder={(order) => {
              if (activeWorkspace.current === workspaceClient) setConfirmed(order);
            }}
          />
        ) : tab === 'orders' ? (
          <Orders key="orders" onAddresses={() => setAddressBook(true)} />
        ) : (
          <ScreenScroll key="account">
            <AppHeader mode="brand" />
            <BusinessProfile me={me} />
            <SettingsGroup title={t('settingsBusinessGroup')}>
              <ListRow icon="map" label={t('addresses')} onPress={() => setAddressBook(true)} />
            </SettingsGroup>
            <AccountAddressesCard onManage={() => setAddressBook(true)} />
            <SettingsGroup title={t('settingsPrefsGroup')}>
              <View style={{ padding: 10 }}>
                <LanguageSettings />
              </View>
              <View style={styles.rule} />
              <ListRow icon="next" label={t('introReplay')} onPress={() => setReplayIntro(true)} />
            </SettingsGroup>
            <SettingsGroup title={t('settingsSecurityGroup')}>
              <ListRow icon="security" label={t('security')} onPress={() => setSecurity(true)} />
              {uiPreviewEnabled && (
                <>
                  <View style={styles.rule} />
                  <ListRow icon="catalog" label={t('uiPreview')} onPress={() => router.push('/preview')} />
                </>
              )}
            </SettingsGroup>
            <View style={[styles.card, { padding: 0, overflow: 'hidden' }]}>
              <ListRow icon="logout" label={t('signOut')} danger onPress={signOut} />
            </View>
          </ScreenScroll>
        )}
      </TabBar>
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
      {me && me.role === 'supplier_staff' && me.approval === 'approved' && !replayIntro && (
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
