import createClient from 'openapi-fetch';

import type { operations, paths } from './generated';

type Json<Response> = Response extends { content: { 'application/json': infer Body } } ? Body : never;
export type Me = Json<operations['me']['responses'][200]>;
export type Offer = Json<operations['offerUpdate']['responses'][200]>;
export type Order = Json<operations['place']['responses'][201]>;
export type Quote = Json<operations['quote']['responses'][201]>;
export type BasketComparison = Json<operations['compareBasket']['responses'][200]>;
export type BasketRecommendation = Json<operations['basketStrategies']['responses'][200]>;
export type CatalogSearchProduct = Json<operations['catalogSearch']['responses'][200]>['items'][number];
export type VoiceSearchLine = Json<operations['voiceSearch']['responses'][200]>['lines'][number];
type VoiceTranscriptionQuery = NonNullable<operations['voiceTranscription']['parameters']['query']>;
export type VoiceTranscriptionProvider = VoiceTranscriptionQuery['provider'];
export type VoiceTranscriptionMode = NonNullable<VoiceTranscriptionQuery['mode']>;
export type VoiceTranscriptionResult = Json<operations['voiceTranscription']['responses'][200]>;
export type Address = Json<operations['addAddress']['responses'][201]>;
export type Business = Json<operations['approve']['responses'][200]>;
export type Job = Json<operations['jobs']['responses'][200]>['items'][number];
export type OrganizationMediaItem = Json<operations['organizationMediaList']['responses'][200]>['items'][number];
export type OrganizationMediaKind = OrganizationMediaItem['kind'];
export type Credentials = NonNullable<operations['login']['requestBody']>['content']['application/json'];
type Tokens = Json<operations['login']['responses'][200]>;
type GoogleLogin = NonNullable<operations['googleLogin']['requestBody']>['content']['application/json'];
type GoogleRegistration = NonNullable<operations['googleRegister']['requestBody']>['content']['application/json'];
export type BuyerRegistration = NonNullable<
  operations['confirmBuyerRegistration']['requestBody']
>['content']['application/json'];
type ErrorBody = Json<operations['login']['responses']['default']>;

export class ApiError extends Error {
  constructor(
    readonly code: string,
    readonly status = 0,
    readonly details?: Record<string, unknown>,
  ) {
    super(code);
  }
}

export function expectData<T>(result: { data?: T; error?: ErrorBody; response: Response }): T {
  if (result.data !== undefined) return result.data;
  throw new ApiError(result.error?.code ?? 'REQUEST_FAILED', result.response.status, result.error?.details);
}

type TokenStorage = {
  get: () => Promise<string | null>;
  set: (value: string | null) => Promise<void>;
};

export function createSession(baseUrl: string, storage?: TokenStorage) {
  const publicApi = createClient<paths>({ baseUrl });
  let tokens: Tokens | undefined;
  let refreshFlight: Promise<boolean> | undefined;
  let storageWrites = Promise.resolve();
  let generation = 0;
  const save = (value: string | null) => {
    if (!storage) return Promise.resolve();
    const write = storageWrites.catch(() => {}).then(() => storage.set(value));
    storageWrites = write;
    return write;
  };
  const accept = async (value: Tokens, version: number) => {
    if (version !== generation) {
      await publicApi.POST('/auth/logout', { body: { refreshToken: value.refreshToken } }).catch(() => {});
      return false;
    }
    tokens = value;
    try {
      await save(value.refreshToken);
    } catch (error) {
      if (generation === version) {
        tokens = undefined;
        await save(null).catch(() => {});
      }
      await publicApi.POST('/auth/logout', { body: { refreshToken: value.refreshToken } }).catch(() => {});
      throw error;
    }
    return version === generation;
  };
  const refresh = () => {
    if (refreshFlight) return refreshFlight;
    const version = generation;
    const flight = (async () => {
      const refreshToken = tokens?.refreshToken ?? (await storage?.get());
      if (!refreshToken || version !== generation) return false;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 10000);
      let result;
      try {
        result = await publicApi.POST('/auth/refresh', { body: { refreshToken }, signal: controller.signal });
      } finally {
        clearTimeout(timer);
      }
      if (result.response.status === 401) {
        if (version === generation) {
          tokens = undefined;
          await save(null);
        }
        return false;
      }
      return accept(expectData(result), version);
    })().finally(() => {
      if (refreshFlight === flight) refreshFlight = undefined;
    });
    refreshFlight = flight;
    return flight;
  };

  const api = createClient<paths>({
    baseUrl,
    fetch: async (request) => {
      const sent = tokens?.accessToken;
      const version = generation;
      const retry = request.clone();
      if (sent) request.headers.set('Authorization', `Bearer ${sent}`);
      const result = await fetch(request);
      if (result.status !== 401 || version !== generation) return result;
      if ((!tokens || tokens.accessToken === sent) && !(await refresh())) return result;
      if (!tokens || version !== generation) return result;
      retry.headers.set('Authorization', `Bearer ${tokens.accessToken}`);
      return fetch(retry);
    },
  });

  async function start(acquire: () => Promise<Tokens>) {
    const version = ++generation;
    if (!(await accept(await acquire(), version))) throw new ApiError('AUTH_REQUIRED');
    return expectData(await api.GET('/me'));
  }

  return {
    api,
    publicApi,
    async transcribeVoice(audio: ArrayBuffer, signal: AbortSignal, query: VoiceTranscriptionQuery) {
      return expectData(
        await api.POST('/catalog/voice-transcription', {
          signal,
          params: { query },
          headers: { 'Content-Type': 'audio/wav' },
          // OpenAPI models binary payloads as strings. Fetch sends the original bytes.
          body: audio as unknown as string,
          bodySerializer: () => audio,
        }),
      );
    },
    async uploadOrganizationMedia(
      bytes: ArrayBuffer,
      contentType: OrganizationMediaItem['contentType'],
      kind: OrganizationMediaKind = 'document',
      signal?: AbortSignal,
    ) {
      return expectData(
        await api.POST('/organizations/current/media', {
          signal,
          params: { query: { kind } },
          headers: { 'Content-Type': contentType },
          body: bytes as unknown as string,
          bodySerializer: () => bytes,
        }),
      );
    },
    restore: refresh,
    login: (body: Credentials) => start(async () => expectData(await publicApi.POST('/auth/login', { body }))),
    googleLogin: (body: GoogleLogin) =>
      start(async () => expectData(await publicApi.POST('/auth/google/login', { body }))),
    googleRegister: (body: GoogleRegistration) =>
      start(async () => expectData(await publicApi.POST('/auth/google/register', { body }))),
    registerBuyer: (body: BuyerRegistration) =>
      start(async () => expectData(await publicApi.POST('/auth/register/confirm', { body }))),
    async storeCurrent(write: (refreshToken: string) => Promise<void>) {
      const version = generation;
      const pending = storageWrites
        .catch(() => {})
        .then(async () => {
          if (!tokens || version !== generation) throw new ApiError('AUTH_REQUIRED');
          await write(tokens.refreshToken);
        });
      storageWrites = pending;
      await pending;
    },
    async clear() {
      generation += 1;
      tokens = undefined;
      await save(null);
    },
    async logout() {
      generation += 1;
      const refreshing = refreshFlight;
      const refreshToken = tokens?.refreshToken ?? (await storage?.get());
      tokens = undefined;
      await save(null);
      // Wait for in-flight rotation to finish revoking any superseded token.
      if (refreshing) await refreshing.catch(() => {});
      if (refreshToken) {
        await publicApi.POST('/auth/logout', { body: { refreshToken } }).catch(() => {});
      }
    },
  };
}

const messages: Record<string, string> = {
  VOICE_MICROPHONE_DENIED: 'إذن الميكروفون مقفول. اكتب طلبك أو فعّل الإذن من الإعدادات.',
  VOICE_RECORDING_UNAVAILABLE: 'التسجيل مش متاح على الجهاز ده. تقدر تكتب طلبك.',
  VOICE_RECORDING_INTERRUPTED: 'التسجيل اتقطع. سجّل من جديد أو اكتب طلبك.',
  VOICE_TRANSCRIPTION_UNAVAILABLE: 'خدمة تحويل الصوت لنص مش متاحة حاليًا. حاول لاحقًا أو اكتب طلبك.',
  VOICE_TRANSCRIPTION_BUSY: 'خدمة تحويل الصوت مشغولة. حاول بعد شوية أو اكتب طلبك.',
  VOICE_TRANSCRIPT_EMPTY: 'ما قدرناش نسمع كلام في التسجيل. سجّل من جديد أو اكتب طلبك.',
  VOICE_TRANSCRIPT_TOO_LONG: 'جرّب تسجيل أقصر أو اكتب طلبك.',
  VOICE_AUDIO_INVALID: 'ما قدرناش نقرأ التسجيل. سجّل من جديد أو اكتب طلبك.',
  VOICE_AUDIO_TOO_LARGE: 'جرّب تسجيل أقصر أو اكتب طلبك.',
  VOICE_AUDIO_TYPE_UNSUPPORTED: 'صيغة التسجيل مش مدعومة. تقدر تكتب طلبك.',
  RECOMMENDATION_EXPIRED: 'انتهت صلاحية المقارنة. احسب الاستراتيجيات من جديد.',
  RECOMMENDATION_INPUT_CHANGED: 'السلّة أو العنوان اتغيّر. احسب الاستراتيجيات من جديد.',
  RECOMMENDATION_STRATEGY_UNAVAILABLE: 'الاستراتيجية دي غير متاحة للسلة الحالية.',
  REGISTRATION_UNAVAILABLE: 'التسجيل غير متاح حاليًا. حاول مرة أخرى لاحقًا.',
  REGISTRATION_EMAIL_IN_USE: 'البريد ده مربوط بحساب موجود. سجّل الدخول للمتابعة.',
  AUTH_REQUIRED: 'انتهت الجلسة. سجّل الدخول مرة أخرى.',
  BUSINESS_APPROVAL_REQUIRED: 'حساب المنشأة بانتظار المراجعة أو غير معتمد.',
  INVALID_CREDENTIALS: 'تحقق من البريد الإلكتروني وكلمة المرور ومعرّف المنشأة.',
  LOGIN_RATE_LIMITED: 'تجاوزت عدد محاولات الدخول. حاول مجددًا بعد ١٥ دقيقة.',
  AUTH_BUSY: 'تسجيل الدخول مشغول حاليًا. حاول مرة أخرى بعد قليل.',
  PASSWORD_CONFIRMATION_FAILED: 'تحقق من كلمة مرور مورادك وحاول مرة أخرى.',
  ACCOUNT_CODE_INVALID: 'الرمز غير صالح أو انتهت صلاحيته. اطلب رمزًا جديدًا.',
  ACCOUNT_EMAIL_UNAVAILABLE: 'خدمة البريد الإلكتروني غير متاحة حاليًا. حاول مرة أخرى لاحقًا.',
  GOOGLE_UNAVAILABLE: 'تسجيل الدخول باستخدام Google غير متاح حاليًا.',
  GOOGLE_FLOW_EXPIRED: 'انتهت صلاحية محاولة تسجيل الدخول. ابدأ من جديد باستخدام Google.',
  GOOGLE_CREDENTIAL_INVALID: 'تعذّر التحقق من حساب Google. حاول مرة أخرى.',
  GOOGLE_PLAY_SERVICES_UNAVAILABLE: 'حدّث خدمات Google Play وحاول مرة أخرى.',
  GOOGLE_ORGANIZATION_REQUIRED: 'حساب Google غير مرتبط بعضوية صالحة في هذه المنشأة.',
  GOOGLE_LINK_EXISTING: 'سجّل الدخول بحساب مورادك الحالي لربط Google من الإعدادات.',
  GOOGLE_EMAIL_VERIFICATION_REQUIRED: 'استخدم حساب Gmail أو Google Workspace للتسجيل.',
  BUSINESS_SLUG_UNAVAILABLE: 'معرّف المنشأة مستخدم. اختر معرّفًا آخر.',
  BIOMETRIC_UNAVAILABLE: 'تعذّر فتح الجلسة بالبصمة. سجّل الدخول بكلمة المرور أو باستخدام Google.',
  FORBIDDEN: 'حسابك لا يملك صلاحية تنفيذ هذا الإجراء.',
  VALIDATION_FAILED: 'تحقق من البيانات المدخلة.',
  DIFFERENT_SUPPLIER: 'السلة تحتوي على منتجات من مورد آخر.',
  INVALID_PACK_QUANTITY: 'الكمية لا توافق الحد الأدنى أو مضاعفات الطلب.',
  SUPPLIER_MINIMUM_NOT_MET: 'قيمة السلة أقل من الحد الأدنى لدى المورد.',
  COVERAGE_UNAVAILABLE: 'المورد لا يغطي عنوان التسليم المحدد.',
  AVAILABILITY_STALE: 'التوفر بحاجة إلى تحديث من المورد.',
  OFFER_CHANGED: 'تغيّر أحد العروض. راجع السلة.',
  OFFER_NOT_FOUND: 'العرض غير متاح الآن.',
  PRICE_UNAVAILABLE: 'لا يوجد سعر لهذه الكمية.',
  ADDRESS_NOT_FOUND: 'عنوان التسليم غير موجود. اختر عنوانًا من حسابك.',
  DELIVERY_ZONE_UNKNOWN: 'اختر منطقة تسليم من القائمة.',
  QUOTE_CHANGED: 'تغيّر السعر أو محتوى السلة. احسب الإجمالي مرة أخرى.',
  QUOTE_EXPIRED: 'انتهت صلاحية عرض السعر. احسب الإجمالي مرة أخرى.',
  QUOTE_ALREADY_USED: 'تم تأكيد هذا العرض. راجع قائمة الطلبات.',
  IDEMPOTENCY_MISMATCH: 'تم استخدام مرجع التأكيد لطلب آخر. راجع الطلبات.',
  CART_EMPTY: 'السلة فارغة.',
  ORDER_NOT_FOUND: 'لم نجد هذا الطلب.',
  INVALID_ORDER_TRANSITION: 'تغيّرت حالة الطلب. حدّث القائمة.',
  INVALID_PRICE_TIERS: 'ابدأ الشرائح بالحد الأدنى واضبطها وفق زيادة الطلب.',
  REASON_REQUIRED: 'أدخل سبب القرار.',
  JOB_NOT_RETRYABLE: 'تغيّرت حالة المهمة. حدّث القائمة.',
  MEDIA_EMPTY: 'اختر صورة صالحة قبل الرفع.',
  MEDIA_INVALID: 'تعذر قراءة الصورة. جرّب صورة أخرى بصيغة JPG أو PNG.',
  MEDIA_TOO_LARGE: 'حجم الصورة أكبر من الحد المسموح (2 ميجابايت).',
  MEDIA_TYPE_UNSUPPORTED: 'صيغة الصورة غير مدعومة. استخدم JPG أو PNG أو WebP.',
  MEDIA_LIMIT_REACHED: 'وصلت للحد الأقصى للصور المسموح به.',
  MEDIA_NOT_FOUND: 'الصورة غير موجودة أو تم حذفها.',
};

export function errorMessage(error: unknown) {
  if (error instanceof ApiError) return messages[error.code] ?? 'تعذر تنفيذ العملية. حاول مرة أخرى.';
  return 'تعذر الاتصال. تحقق من الشبكة وحاول مرة أخرى.';
}

export const stateName: Record<Order['state'], string> = {
  placed: 'بانتظار المورد',
  accepted: 'مقبول',
  preparing: 'قيد التجهيز',
  dispatched: 'خرج للتوصيل',
  delivered: 'تم التسليم',
  rejected: 'مرفوض',
  cancelled: 'ملغى',
};

export const unitName: Record<string, string> = {
  carton: 'كرتونة',
  bundle: 'عبوة',
  bag: 'شيكارة',
  box: 'علبة',
  bottle: 'زجاجة',
  piece: 'قطعة',
};
type DisplayLocale = 'ar-EG' | 'en-EG';
const amounts = Object.fromEntries(
  (['ar-EG', 'en-EG'] as const).map((locale) => [
    locale,
    {
      money: new Intl.NumberFormat(locale, { style: 'currency', currency: 'EGP' }),
      piastres: new Intl.NumberFormat(locale, { minimumIntegerDigits: 2, useGrouping: false }),
    },
  ]),
);
export const egp = (minor: number, locale: DisplayLocale = 'ar-EG') => {
  const { money, piastres } = amounts[locale];
  const units = BigInt(minor);
  const fraction = piastres.format(Number(units % 100n));
  return money
    .formatToParts(Number(units / 100n))
    .map((part) => (part.type === 'fraction' ? fraction : part.value))
    .join('');
};
export const cairoTime = (date: string, timezone = 'Africa/Cairo', locale: DisplayLocale = 'ar-EG') =>
  new Intl.DateTimeFormat(locale, {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: timezone,
  }).format(new Date(date));
