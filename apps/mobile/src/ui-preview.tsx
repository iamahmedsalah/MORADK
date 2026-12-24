import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { AllocationPreview } from './allocation-preview';
import type { ComparisonResult, Strategy } from './comparison';
import { ComparisonCards } from './comparison-cards';
import { sampleOffers } from './comparison-fixture';
import { useLocale } from './locale';
import { Heading, OrderBadge, ScreenScroll, StateCard } from './screens';
import { ShoppingPreview } from './shopping-preview';
import { Button, Copy, Field, LanguageSettings, Loading, Skeleton, TextAction, wholeNumber } from './ui';

const scenarios = {
  shopping: ['من المنتج للدفع', 'Product to checkout'],
  voice: ['البحث بالصوت', 'Voice search'],
  match: ['تأكيد الصنف', 'Confirm match'],
  allocation: ['تقسيم السلة · بيانات تجريبية', 'Split basket · Sample data'],
  strategies: ['استراتيجيات المقارنة', 'Comparison strategies'],
  related: ['غالبًا بيتطلب معاه', 'Frequently bought together'],
  feedback: ['إرسال ملاحظات', 'Send feedback'],
  stock: ['المخزون العددي', 'Stock quantities'],
  distributor: ['تسجيل موزّع وتوثيقه', 'Distributor signup and verification'],
  warehouses: ['المخازن والمستندات', 'Warehouses and documents'],
  suspended: ['الحساب موقوف', 'Account suspended'],
  kit: ['مكوّنات Soft Glass والحالات', 'Soft Glass components and states'],
} as const;
type Scenario = keyof typeof scenarios;
const keys = Object.keys(scenarios) as Scenario[];
const marker = 'MORADK_UI_PREVIEW_FIXTURE_V1';

function usePreviewCopy() {
  const { language } = useLocale();
  return (ar: string, en: string) => (language === 'ar' ? ar : en);
}

export function Preview() {
  const { t } = useLocale();
  const bilingual = usePreviewCopy();
  const router = useRouter();
  const [scenario, setScenario] = useState<Scenario>();
  return (
    <ScreenScroll compact>
      <TextAction
        icon="back"
        label={scenario ? t('uiPreview') : t('closePreview')}
        onPress={() => {
          if (scenario) setScenario(undefined);
          else if (router.canGoBack()) router.back();
          else router.replace('/');
        }}
      />
      <StateCard
        title={t('uiPreview')}
        icon="catalog"
        text={bilingual('بيانات تجريبية للتطوير', 'Development preview with sample data')}
      >
        <View testID={marker} />
      </StateCard>
      {scenario ? (
        <ScenarioScreen key={scenario} scenario={scenario} />
      ) : (
        <>
          <LanguageSettings />
          {keys.map((key) => (
            <Button
              key={key}
              icon="next"
              light
              label={bilingual(scenarios[key][0], scenarios[key][1])}
              onPress={() => setScenario(key)}
            />
          ))}
        </>
      )}
    </ScreenScroll>
  );
}

function ScenarioScreen({ scenario }: { scenario: Scenario }) {
  const bilingual = usePreviewCopy();
  return (
    <>
      <Heading title={bilingual(scenarios[scenario][0], scenarios[scenario][1])} />
      {(scenario === 'voice' || scenario === 'match') && <VoiceFlow matchOnly={scenario === 'match'} />}
      {scenario === 'shopping' && <ShoppingPreview />}
      {scenario === 'allocation' && <AllocationPreview />}
      {scenario === 'strategies' && <Strategies />}
      {scenario === 'related' && <Related />}
      {scenario === 'feedback' && <Feedback />}
      {scenario === 'stock' && <Stock />}
      {(scenario === 'warehouses' || scenario === 'distributor') && (
        <Verification enrolling={scenario === 'distributor'} />
      )}
      {scenario === 'suspended' && (
        <StateCard
          icon="security"
          title={bilingual('الوصول متوقف مؤقتًا', 'Access temporarily suspended')}
          text={bilingual(
            'راجع مسؤول المنشأة لمعرفة الخطوة التالية.',
            'Contact your business administrator for next steps.',
          )}
        />
      )}
      {scenario === 'kit' && <Kit />}
    </>
  );
}

function VoiceFlow({ matchOnly }: { matchOnly: boolean }) {
  const { t, number } = useLocale();
  const bilingual = usePreviewCopy();
  const [step, setStep] = useState<'ready' | 'recording' | 'review' | 'match' | 'done'>(matchOnly ? 'match' : 'ready');
  const [elapsed, setElapsed] = useState(0);
  const [words, setWords] = useState(bilingual('زيت عباد الشمس، ثلاث كراتين', 'Sunflower oil, three cartons'));
  const [match, setMatch] = useState('');
  useEffect(() => {
    if (step !== 'recording') return;
    const started = Date.now();
    const interval = setInterval(() => setElapsed(Math.floor((Date.now() - started) / 1000)), 250);
    return () => clearInterval(interval);
  }, [step]);
  if (step === 'done')
    return <StateCard icon="check" title={bilingual('تم تأكيد الصنف', 'Item confirmed')} text={match} />;
  if (step === 'match')
    return (
      <StateCard icon="catalog" title={t('pickVariant')}>
        {[
          bilingual('زيت عباد الشمس · ١ لتر', 'Sunflower oil · 1 L'),
          bilingual('زيت عباد الشمس · ٢ لتر', 'Sunflower oil · 2 L'),
        ].map((name) => (
          <Button key={name} label={name} light selected={name === match} onPress={() => setMatch(name)} />
        ))}
        <Button
          icon="check"
          label={bilingual('تأكيد الاختيار', 'Confirm selection')}
          disabled={!match}
          onPress={() => setStep('done')}
        />
      </StateCard>
    );
  if (step === 'review')
    return (
      <StateCard title={bilingual('مراجعة النص', 'Review transcript')} icon="search">
        <Field
          multiline
          label={bilingual('النص التجريبي', 'Sample transcript')}
          value={words}
          onChangeText={setWords}
          maxLength={240}
        />
        <Button icon="next" label={t('next')} disabled={!words.trim()} onPress={() => setStep('match')} />
        <TextAction icon="back" label={t('back')} onPress={() => setStep('ready')} />
      </StateCard>
    );
  if (step === 'recording')
    return (
      <StateCard title={bilingual('بنسمعك…', 'Listening…')} icon="search" text={number(elapsed)}>
        <Button
          icon="check"
          label={bilingual('إيقاف ومراجعة النص', 'Stop and review transcript')}
          onPress={() => setStep('review')}
        />
        <TextAction icon="cancel" label={t('back')} onPress={() => setStep('ready')} />
      </StateCard>
    );
  return (
    <StateCard title={bilingual('قول اسم المنتج والكمية', 'Say the product name and quantity')} icon="search">
      <Button
        icon="search"
        label={bilingual('ابدأ تجربة التسجيل', 'Start sample recording')}
        onPress={() => {
          setElapsed(0);
          setStep('recording');
        }}
      />
    </StateCard>
  );
}

function Strategies() {
  const { language } = useLocale();
  const bilingual = usePreviewCopy();
  const [selected, setSelected] = useState<Strategy>();
  const [merged, setMerged] = useState(false);
  const [empty, setEmpty] = useState(false);
  const offers = sampleOffers(language === 'en');
  const preview: ComparisonResult[] = offers.map((offer): ComparisonResult => {
    if (empty) return { strategy: offer.strategy, available: false, unavailableReason: 'NO_FEASIBLE_SINGLE_SUPPLIER' };
    return merged ? { ...offers[0], strategy: offer.strategy, rankingWeights: offer.rankingWeights } : offer;
  });
  return (
    <>
      <StateCard title={bilingual('سلة مقارنة تجريبية', 'Sample comparison basket')} icon="compare">
        <Copy>{bilingual('الدقي · زيت عباد الشمس وأرز مصري', 'Dokki · Sunflower oil and Egyptian rice')}</Copy>
        <Copy muted>
          {bilingual(
            'بيانات تجريبية. تقسيم السلة على عدة موردين غير متاح حاليًا.',
            'Sample data. Split orders are not available yet.',
          )}
        </Copy>
        <Button
          light
          disabled={empty}
          selected={merged}
          icon="compare"
          label={bilingual('نفس العرض هو الأرخص والأسرع', 'Same offer wins on price and speed')}
          onPress={() => {
            setMerged(!merged);
            setSelected(undefined);
          }}
        />
        <Button
          icon="map"
          light
          selected={empty}
          label={bilingual('عنوان خارج التغطية', 'Outside delivery area')}
          onPress={() => {
            setEmpty(!empty);
            setSelected(undefined);
          }}
        />
        {selected && (
          <Button
            light
            icon="refresh"
            label={bilingual('جرّب اختيار تاني', 'Try another choice')}
            onPress={() => setSelected(undefined)}
          />
        )}
      </StateCard>
      <ComparisonCards
        key={String(merged) + String(empty)}
        results={[
          ...preview,
          { strategy: 'best_combination', available: false, unavailableReason: 'MULTI_SUPPLIER_DISABLED' },
        ]}
        selected={selected}
        onChoose={setSelected}
      />
    </>
  );
}

function Related() {
  const bilingual = usePreviewCopy();
  const [added, setAdded] = useState<number[]>([]);
  const { t } = useLocale();
  return (
    <StateCard title={bilingual('اقتراحات لزيت عباد الشمس', 'Suggested with sunflower oil')} icon="catalog">
      {[bilingual('سمن', 'Ghee'), bilingual('صلصة', 'Tomato sauce'), bilingual('أرز', 'Rice')].map((item, index) => (
        <Button
          key={item}
          icon={added.includes(index) ? 'check' : 'cart'}
          light
          selected={added.includes(index)}
          label={item}
          onPress={() => setAdded(added.includes(index) ? added.filter((id) => id !== index) : [...added, index])}
        />
      ))}
      {added.length > 0 && <Copy>{t('quantitySaved')}</Copy>}
    </StateCard>
  );
}

function Feedback() {
  const bilingual = usePreviewCopy();
  const [text, setText] = useState('');
  const [sent, setSent] = useState(false);
  return (
    <StateCard
      title={
        sent
          ? bilingual('تمت تجربة الإرسال', 'Sample feedback submitted')
          : bilingual('قول لنا رأيك', 'Tell us what happened')
      }
      icon="mail"
    >
      {!sent && (
        <>
          <Field
            label={bilingual('ملاحظاتك', 'Your feedback')}
            value={text}
            onChangeText={setText}
            multiline
            maxLength={240}
          />
          <Button
            icon="send"
            label={bilingual('إرسال تجريبي', 'Submit sample')}
            disabled={!text.trim()}
            onPress={() => setSent(true)}
          />
        </>
      )}
    </StateCard>
  );
}

function Stock() {
  const { t, number } = useLocale();
  const bilingual = usePreviewCopy();
  const [stock, setStock] = useState(24);
  const [draft, setDraft] = useState(String(stock));
  const quantity = wholeNumber(draft, 100000);
  return (
    <StateCard
      title={bilingual('زيت عباد الشمس · كرتونة', 'Sunflower oil · carton')}
      icon="catalog"
      text={bilingual('المتوفر: ', 'In stock: ') + number(stock)}
    >
      <Field
        label={bilingual('الكمية المتوفرة', 'Available quantity')}
        ltr
        keyboardType="number-pad"
        value={draft}
        onChangeText={setDraft}
        maxLength={6}
      />
      <Button
        icon="check"
        label={t('saveChanges')}
        disabled={quantity === undefined || stock === quantity}
        onPress={() => {
          if (quantity !== undefined) setStock(quantity);
        }}
      />
    </StateCard>
  );
}

function Verification({ enrolling }: { enrolling: boolean }) {
  const { t } = useLocale();
  const bilingual = usePreviewCopy();
  const [stage, setStage] = useState<'signup' | 'warehouses' | 'documents' | 'pending'>(
    enrolling ? 'signup' : 'warehouses',
  );
  const [name, setName] = useState('');
  const [contact, setContact] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [warehouse, setWarehouse] = useState('');
  const [warehouses, setWarehouses] = useState([bilingual('المخزن الرئيسي', 'Main warehouse')]);
  const [selected, setSelected] = useState<number[]>([]);
  const documents = [
    bilingual('السجل التجاري', 'Business register'),
    bilingual('البطاقة الضريبية', 'Tax card'),
    bilingual('إثبات عنوان المخزن', 'Proof of warehouse address'),
  ];
  if (stage === 'signup')
    return (
      <StateCard title={t('createAccount')} icon="addAccount">
        <Copy strong>{bilingual('موزّع', 'Distributor')}</Copy>
        <Field label={t('businessName')} value={name} onChangeText={setName} />
        <Field label={t('contactName')} value={contact} onChangeText={setContact} />
        <Field label={t('email')} ltr keyboardType="email-address" value={email} onChangeText={setEmail} />
        <Field label={t('password')} ltr secureTextEntry value={password} onChangeText={setPassword} />
        <Button
          icon="next"
          label={t('next')}
          disabled={!name.trim() || !contact.trim() || !email.includes('@') || password.length < 12}
          onPress={() => {
            setPassword('');
            setStage('documents');
          }}
        />
      </StateCard>
    );
  if (stage === 'pending')
    return (
      <StateCard
        title={bilingual('تم إرسال المستندات للمراجعة', 'Sample documents submitted for review')}
        icon="check"
        text={t('pendingBusiness')}
      >
        <TextAction icon="back" label={t('back')} onPress={() => setStage('documents')} />
      </StateCard>
    );
  if (stage === 'documents')
    return (
      <StateCard title={bilingual('توثيق الموزّع', 'Distributor verification')} icon="security">
        {name && <Copy strong>{name}</Copy>}
        {documents.map((item, index) => (
          <Button
            key={item}
            label={item + (selected.includes(index) ? ' · PDF' : '')}
            icon={selected.includes(index) ? 'check' : 'mail'}
            light
            selected={selected.includes(index)}
            onPress={() =>
              setSelected(selected.includes(index) ? selected.filter((id) => id !== index) : [...selected, index])
            }
          />
        ))}
        <Button
          icon="send"
          label={bilingual('إرسال للمراجعة', 'Send for review')}
          disabled={selected.length !== documents.length}
          onPress={() => setStage('pending')}
        />
        <TextAction icon="back" label={t('back')} onPress={() => setStage(enrolling ? 'signup' : 'warehouses')} />
      </StateCard>
    );
  return (
    <StateCard title={t('warehouseDocuments')} icon="business">
      {warehouses.map((item, index) => (
        <Copy key={index} strong>
          {item}
        </Copy>
      ))}
      <Field
        label={bilingual('اسم المخزن', 'Warehouse name')}
        value={warehouse}
        onChangeText={setWarehouse}
        maxLength={80}
      />
      <Button
        icon="business"
        light
        label={bilingual('إضافة مخزن', 'Add warehouse')}
        disabled={!warehouse.trim()}
        onPress={() => {
          setWarehouses([...warehouses, warehouse.trim()]);
          setWarehouse('');
        }}
      />
      <Button
        icon="security"
        label={bilingual('حالة المستندات', 'Document status')}
        onPress={() => setStage('documents')}
      />
    </StateCard>
  );
}

function Kit() {
  const { t } = useLocale();
  const bilingual = usePreviewCopy();
  const [mode, setMode] = useState<'controls' | 'loading' | 'empty' | 'offline'>('controls');
  const labels = {
    controls: bilingual('المكوّنات', 'Components'),
    loading: t('loading'),
    empty: t('noProducts'),
    offline: t('networkUnavailable'),
  };
  return (
    <>
      {(Object.keys(labels) as (keyof typeof labels)[]).map((key) => (
        <TextAction key={key} label={labels[key]} onPress={() => setMode(key)} />
      ))}
      {mode === 'loading' && (
        <>
          <Loading />
          <Skeleton />
        </>
      )}
      {mode === 'empty' && <StateCard title={t('noProducts')} icon="search" />}
      {mode === 'offline' && (
        <StateCard title={t('networkUnavailable')} text={t('networkRetry')} icon="refresh">
          <Button label={t('retry')} icon="refresh" onPress={() => setMode('loading')} />
        </StateCard>
      )}
      {mode === 'controls' && (
        <StateCard title={bilingual('حالات الطلب', 'Order statuses')} icon="orders">
          {(['placed', 'accepted', 'preparing', 'dispatched', 'delivered', 'rejected', 'cancelled'] as const).map(
            (state) => (
              <OrderBadge key={state} state={state} />
            ),
          )}
          <Field label={t('searchProduct')} />
          <Button label={t('next')} icon="next" onPress={() => setMode('loading')} />
        </StateCard>
      )}
    </>
  );
}
