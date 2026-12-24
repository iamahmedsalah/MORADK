import { z } from 'zod';

import { strategyNames, strategyUnavailableReasons } from './basket-strategies.js';
import type { Role } from './identity.js';
import { mediaKinds, mediaTypes } from './media.js';
import { maxSalePacks } from './pricing.js';
import { voiceMode, voiceProvider } from './voice-providers.js';
import { maxVoiceCandidates, maxVoiceLines, voiceUnits } from './voice-search.js';
import { voiceAudioType, voiceTranscript } from './voice-transcription.js';

const uuid = z.uuid();
const text = (max: number) => z.string().trim().min(1).max(max);
const object = z.strictObject;
const instant = z.iso.datetime({ offset: true });
const integer = (min: number, max: number) => z.number().int().min(min).max(max);
const queryInteger = (min: number, max: number) =>
  z.string().regex(/^\d+$/).pipe(z.coerce.number<string>().int().min(min).max(max));
const packs = integer(1, maxSalePacks);
const minor = integer(0, Number.MAX_SAFE_INTEGER);
const pagination = {
  limit: queryInteger(1, 100).prefault('25'),
  offset: queryInteger(0, 100000).prefault('0'),
};
const page = <T extends z.ZodType>(item: T) =>
  object({ items: z.array(item), nextOffset: z.number().int().nullable() });
const empty = object({});
const role = z.enum(['buyer_staff', 'supplier_staff', 'platform_admin']);
const approval = z.enum(['pending', 'approved', 'rejected']);
const state = z.enum(['placed', 'accepted', 'preparing', 'dispatched', 'delivered', 'rejected', 'cancelled']);
const jobState = z.enum(['pending', 'leased', 'completed', 'dead']);
const auditCursor = z
  .string()
  .regex(/^[1-9]\d{0,18}$/)
  .refine((value) => value.length < 19 || value <= '9223372036854775807');
const auditEntry = object({
  id: auditCursor,
  actorId: uuid.nullable(),
  organizationId: uuid,
  action: z.string(),
  subjectId: uuid,
  createdAt: instant,
});
const success = object({ success: z.literal(true) });
const city = z.string().regex(/^[a-z0-9-]{2,40}$/);
const paymentMethod = z.literal('cod');
const addressInput = object({ zoneCode: city, label: text(80), details: text(240) });
const address = addressInput.extend({ id: uuid });
const managedAddress = address.extend({ isDefault: z.boolean() });
const coverageZone = object({
  zoneCode: city,
  shippingMinor: integer(0, 2147483647),
  freeShippingFromMinor: integer(0, 2147483647).nullable(),
  deliveryDays: integer(1, 60),
});
const deliverySettings = object({
  minimumSubtotalMinor: integer(0, 2147483647),
  zones: z.array(coverageZone).max(100),
});
const tier = object({ fromPacks: packs, unitPriceMinor: integer(1, 2147483647) });
const product = object({ id: uuid, name: z.string(), category: z.string(), brand: z.string() });
const catalogFacet = object({ id: uuid, name: z.string(), nameEn: z.string().nullable() });
const discoveryProduct = product.extend({
  image: object({ url: z.string(), alt: z.string() }).nullable(),
  nameEn: z.string().nullable(),
  categoryEn: z.string().nullable(),
  categoryId: uuid,
  brandId: uuid,
  offer: object({
    id: uuid,
    saleUnit: z.string(),
    unitsPerPack: packs,
    minimumPacks: packs,
    unitPriceMinor: minor,
    taxIncluded: z.boolean(),
  }).nullable(),
});
const voiceSearchLine = object({
  source: z.string(),
  intent: z.enum(['find_product', 'compare_price']),
  packaging: z.enum(['glass', 'plastic']).optional(),
  size: z.string().optional(),
  quantity: packs.nullable(),
  unit: z.enum(voiceUnits).nullable(),
  status: z.enum(['matched', 'ambiguous', 'not_found']),
  matchType: z.literal('approximate').optional(),
  candidates: z.array(product).max(maxVoiceCandidates),
});
const item = {
  productName: z.string(),
  variantName: z.string(),
  saleUnit: z.string(),
  unitsPerPack: packs,
};
const offerFields = {
  minimumPacks: packs,
  incrementPacks: packs,
  available: z.boolean(),
  tiers: z.array(tier).min(1).max(20),
};
const offer = object({
  ...item,
  ...offerFields,
  id: uuid,
  supplierId: uuid,
  supplierName: z.string(),
  productId: uuid,
  variantId: uuid,
  baseSize: z.string(),
  baseUnit: z.string(),
  taxBasisPoints: integer(0, 10000),
  taxIncluded: z.boolean(),
  availabilityObservedAt: instant,
  availabilityExpiresAt: instant,
  validUntil: instant.nullable(),
  version: z.number().int(),
});
const activeStatus = object({ active: z.boolean() });
const supplierSku = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9][A-Za-z0-9._/-]{0,63}$/)
  .nullable();
const managedOffer = offer.extend({ ...activeStatus.shape, supplierSku, stockPacks: minor.nullable() });
const offerInput = object({
  stockPacks: integer(0, 1000000000).optional(),
  ...offerFields,
  variantId: uuid,
  saleUnit: text(16),
  unitsPerPack: packs,
  taxBasisPoints: integer(0, 10000),
  taxIncluded: z.boolean(),
  supplierSku: supplierSku.optional(),
});
const gtin = z
  .string()
  .trim()
  .regex(/^(?:\d{8}|\d{12,14})$/)
  .refine((value) => {
    let sum = 0;
    for (let index = 0; index < value.length; index++) {
      const weight = (value.length - index) % 2 === 0 ? 3 : 1;
      sum += Number(value[index]) * weight;
    }
    return /[1-9]/.test(value) && sum % 10 === 0;
  }, 'A valid GTIN check digit is required');
const variantInput = object({
  name: text(120),
  baseUnit: text(16),
  baseSize: z
    .string()
    .regex(/^(?:0|[1-9]\d{0,8})(?:\.\d{1,3})?$/)
    .refine((value) => /[1-9]/.test(value)),
  gtin: gtin.nullable().optional(),
});
const variant = object({ id: uuid, name: z.string(), baseUnit: z.string(), baseSize: z.string() });
const catalogVariant = variant.extend({ gtin: z.string().nullable() });
const managedVariant = catalogVariant.extend({ mergedIntoId: uuid.nullable() });
const productInput = object({
  name: text(120),
  nameEn: text(120).optional(),
  brand: text(120),
  category: text(120),
  aliases: z.array(text(80)).max(20),
  variants: z.array(variantInput).min(1).max(20),
});
const importInput = object({ rows: z.array(z.unknown()).min(1).max(20) });
const validationField = object({ path: z.string(), code: z.string() });
const importedRows = object({
  results: z.array(
    z.discriminatedUnion('status', [
      object({ row: integer(1, 20), status: z.literal('imported'), id: uuid }),
      object({
        row: integer(1, 20),
        status: z.literal('rejected'),
        code: z.string(),
        fields: z.array(validationField).optional(),
      }),
    ]),
  ),
});
const cart = object({
  supplierId: uuid.nullable(),
  supplierName: z.string().nullable(),
  revision: z.number().int(),
  lines: z.array(object({ ...item, offerId: uuid, packs })),
});
const money = {
  listedMinor: minor,
  merchandiseMinor: minor,
  taxMinor: minor,
  totalMinor: minor,
};
const priceLine = object({
  ...item,
  ...money,
  offerId: uuid,
  offerVersion: z.number().int(),
  packs,
  totalBaseUnits: z.number().int(),
  tierFromPacks: packs,
  unitPriceMinor: minor,
  taxIncluded: z.boolean(),
  taxBasisPoints: integer(0, 10000),
});
const baseItem = {
  baseUnit: z.string(),
  baseSize: z.string(),
};
const totals = object({ ...money, currency: z.literal('EGP'), shippingMinor: minor, discountMinor: minor });
const availabilityPromise = z.literal('supplier_confirmation');
const snapshot = object({
  lines: z.array(priceLine.extend({ productId: uuid, variantId: uuid, ...baseItem })),
  totals,
  supplierId: uuid,
  supplierName: z.string(),
  address,
  terms: object({
    minimumSubtotalMinor: minor,
    shippingMinor: minor,
    freeShippingFromMinor: minor.nullable(),
    deliveryDays: z.number().int(),
  }),
  paymentMethod,
  availabilityPromise,
});
const comparison = object({
  variantId: uuid,
  baseUnits: integer(1, maxSalePacks ** 2),
  generatedAt: instant,
  availabilityPromise,
  options: z
    .array(
      priceLine.extend({
        ...baseItem,
        supplierId: uuid,
        supplierName: z.string(),
        deliveryDays: integer(1, 60),
        availabilityObservedAt: instant,
        expiresAt: instant,
        totals,
      }),
    )
    .max(10),
});
const basketComparison = object({
  addressId: uuid,
  cartRevision: z.number().int(),
  generatedAt: instant,
  availabilityPromise,
  options: z
    .array(
      object({
        supplierId: uuid,
        supplierName: z.string(),
        deliveryDays: integer(1, 60),
        expiresAt: instant,
        lines: snapshot.shape.lines,
        totals,
      }),
    )
    .max(10),
});
const recommendationStrategy = z.enum(strategyNames);
const egpAmount = z.string().regex(/^(?:0|[1-9][0-9]*)\.[0-9]{2}$/);
const strategyOffer = object({
  available: z.literal(true),
  supplierCount: z.literal(1),
  deliveryDays: integer(1, 60),
  snapshotExpiresAt: instant,
  totalProductCost: egpAmount,
  deliveryCost: egpAmount,
  totalCost: egpAmount,
  items: z.array(
    snapshot.shape.lines.element
      .pick({
        offerId: true,
        offerVersion: true,
        productId: true,
        productName: true,
        variantId: true,
        variantName: true,
        packs: true,
        unitsPerPack: true,
        saleUnit: true,
      })
      .extend({ supplierId: uuid, supplierName: z.string(), listedUnitPrice: egpAmount, lineTotal: egpAmount }),
  ),
});
const strategyResult = z.union([
  object({
    strategy: recommendationStrategy,
    available: z.literal(false),
    unavailableReason: z.enum(strategyUnavailableReasons),
  }),
  strategyOffer.extend({
    strategy: z.enum(['lowest_total_cost', 'fastest']),
    rankingMethod: z.literal('deterministic'),
    algorithmVersion: z.literal('single-supplier-v1'),
    fallbackUsed: z.literal(false),
    explanation: z.enum(['LOWEST_DELIVERED_COST', 'SHORTEST_DELIVERY']),
  }),
  strategyOffer.extend({
    strategy: z.literal('balanced'),
    rankingMethod: z.literal('weighted'),
    algorithmVersion: z.literal('single-supplier-weighted-v1'),
    rankingPolicyVersion: text(40),
    // Snapshots saved before the weights were published only have the policy version.
    rankingWeights: object({ costWeightBps: integer(1, 9999), deliveryWeightBps: integer(1, 9999) }).optional(),
    fallbackUsed: z.literal(true),
    explanation: z.literal('WEIGHTED_COST_AND_DELIVERY'),
  }),
]);
const recommendationSelection = object({ strategy: recommendationStrategy, selectedAt: instant });
const basketRecommendation = object({
  recommendationId: uuid.nullable(),
  addressId: uuid,
  cartRevision: z.number().int(),
  generatedAt: instant,
  snapshotExpiresAt: instant.nullable(),
  currency: z.literal('EGP'),
  availabilityPromise,
  allowMultipleSuppliers: z.boolean(),
  preselectedStrategy: recommendationStrategy.nullable(),
  results: z.array(strategyResult).length(strategyNames.length),
  selection: recommendationSelection.nullable(),
});
const quote = object({ id: uuid, cartRevision: z.number().int(), snapshot, expiresAt: instant });
const order = object({
  id: uuid,
  state,
  fulfillmentState: z.enum(['pending', 'preparing', 'dispatched', 'delivered', 'cancelled']),
  paymentState: z.literal('unpaid'),
  createdAt: instant,
  snapshot,
});
const orderDetail = order.extend({
  events: z.array(object({ state, createdAt: instant, reason: z.string().nullable() })),
});
const token = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
const tokens = object({ accessToken: token, refreshToken: token, expiresIn: z.number().int() });
const refresh = object({ refreshToken: token });
const org = object({ id: uuid, slug: z.string(), name: z.string(), approval });
const profileInput = object({
  name: text(120),
  contactEmail: z.string().trim().max(254).pipe(z.email()).nullable(),
  contactPhone: z
    .string()
    .trim()
    .regex(/^\+?[0-9][0-9 ()-]{5,23}$/)
    .nullable(),
});
const profile = org.extend(profileInput.shape);
const actor = object({
  userId: uuid,
  userName: z.string(),
  organizationId: uuid,
  organizationName: z.string(),
  organizationSlug: z.string(),
  approval,
  role,
});
const job = object({
  id: uuid,
  eventType: z.string(),
  orderId: uuid,
  status: jobState,
  attempts: z.number().int(),
  attemptLimit: z.number().int(),
  lastError: z.string().nullable(),
  createdAt: instant,
  availableAt: instant,
});

export type Route = {
  method: 'get' | 'post' | 'put' | 'delete';
  path: string;
  title: string;
  access?: Role | readonly Role[] | 'authenticated';
  body?: z.ZodType;
  audioBody?: typeof voiceAudioType;
  binaryBody?: readonly string[];
  params?: z.ZodObject;
  query?: z.ZodObject;
  headers?: z.ZodObject;
  response: z.ZodType;
  status?: 201;
  example?: Record<string, unknown>;
};

const buyer = 'buyer_staff';
const supplier = 'supplier_staff';
const admin = 'platform_admin';
const businessStaff = [buyer, supplier] as const;
const id = object({ id: uuid });
const offerId = object({ offerId: uuid });
const list = object(pagination);
const reason = text(240);
export const errorSchema = object({ code: z.string(), details: z.record(z.string(), z.unknown()).optional() });

const mediaKind = z.enum(mediaKinds);
const mediaItem = object({
  id: uuid,
  kind: mediaKind,
  contentType: z.enum(mediaTypes),
  sizeBytes: integer(1, 2097152),
  isPrimary: z.boolean(),
  dataUrl: z.string(),
  createdAt: instant,
});

export const routes = {
  health: { method: 'get', path: '/health', title: 'Check database readiness', response: success },
  login: {
    method: 'post',
    path: '/auth/login',
    title: 'Start a session for one organization',
    body: object({ email: z.email().max(254), password: z.string().min(1).max(128), organization: city }),
    response: tokens,
    example: { email: 'buyer@moradk.test', password: 'MoradkLocal!2026', organization: 'dokki-market' },
  },
  authCapabilities: {
    method: 'get',
    path: '/auth/capabilities',
    title: 'Read the buyer authentication methods enabled in this environment',
    response: object({ emailRegistration: z.boolean(), googleSignIn: z.boolean(), googleRegistration: z.boolean() }),
  },
  requestBuyerRegistration: {
    method: 'post',
    path: '/auth/register/request',
    title: 'Request a buyer registration code by email',
    body: object({ email: z.email().max(254) }),
    response: success,
  },
  confirmBuyerRegistration: {
    method: 'post',
    path: '/auth/register/confirm',
    title: 'Verify the email and create a buyer account pending business approval',
    body: object({
      email: z.email().max(254),
      code: token,
      name: text(120),
      business: text(120),
      slug: city,
      password: z.string().min(12).max(128),
    }),
    status: 201,
    response: tokens,
  },
  googleChallenge: {
    method: 'post',
    path: '/auth/google/challenge',
    title: 'Start a one-time Google authentication challenge',
    response: object({ nonce: z.string().regex(/^[a-f0-9]{64}$/) }),
  },
  googleExchange: {
    method: 'post',
    path: '/auth/google/exchange',
    title: 'Verify a Google credential and return eligible buyer organizations',
    body: object({ idToken: z.string().min(1).max(8192), nonce: z.string().regex(/^[a-f0-9]{64}$/) }),
    response: object({ proof: token, organizations: z.array(org), canRegister: z.boolean() }),
  },
  googleLogin: {
    method: 'post',
    path: '/auth/google/login',
    title: 'Start a buyer session for a linked Google account',
    body: object({ proof: token, organization: city }),
    response: tokens,
  },
  googleRegister: {
    method: 'post',
    path: '/auth/google/register',
    status: 201,
    title: 'Create a buyer account and submit its business for review',
    body: object({ proof: token, slug: city, business: text(120) }),
    response: tokens,
  },
  googleStatus: {
    method: 'get',
    path: '/auth/google/link',
    title: 'Check Google linking for the current buyer account',
    access: 'authenticated',
    response: object({ linked: z.boolean(), maskedEmail: z.string().nullable(), canUnlink: z.boolean() }),
  },
  googleLink: {
    method: 'post',
    path: '/auth/google/link',
    title: 'Link Google to the current buyer account after password confirmation',
    access: 'authenticated',
    body: object({ proof: token, password: z.string().min(1).max(128) }),
    response: success,
  },
  googleUnlink: {
    method: 'post',
    path: '/auth/google/unlink',
    title: 'Remove Google and revoke sessions created through it',
    access: 'authenticated',
    body: object({ password: z.string().min(1).max(128) }),
    response: success,
  },
  refresh: {
    method: 'post',
    path: '/auth/refresh',
    title: 'Rotate session credentials',
    body: refresh,
    response: tokens,
  },
  logout: {
    method: 'post',
    path: '/auth/logout',
    title: 'Revoke the refresh credential and associated access',
    body: refresh,
    response: success,
  },
  requestPasswordRecovery: {
    method: 'post',
    path: '/auth/password-recovery',
    title: 'Request a password recovery code for a business account',
    body: object({ email: z.string().trim().max(254).pipe(z.email()) }),
    response: success,
  },
  confirmPasswordRecovery: {
    method: 'post',
    path: '/auth/password-recovery/confirm',
    title: 'Set a new password and revoke existing sessions',
    body: object({ code: token, password: z.string().min(12).max(128) }),
    response: success,
  },
  requestAccountDeletion: {
    method: 'post',
    path: '/auth/account-deletion',
    title: 'Request a buyer account deletion code by email',
    body: object({ email: z.string().trim().max(254).pipe(z.email()) }),
    response: success,
  },
  confirmAccountDeletion: {
    method: 'post',
    path: '/auth/account-deletion/confirm',
    title: 'Delete a buyer account using its emailed confirmation code',
    body: object({ code: token }),
    response: success,
  },
  requestCurrentAccountDeletion: {
    method: 'post',
    path: '/account/deletion',
    title: 'Request a deletion code for the signed-in buyer',
    access: 'authenticated',
    response: success,
  },
  confirmCurrentAccountDeletion: {
    method: 'post',
    path: '/account/deletion/confirm',
    title: 'Delete the signed-in buyer account and revoke sessions',
    access: 'authenticated',
    body: object({ code: token }),
    response: success,
  },
  me: {
    method: 'get',
    path: '/me',
    title: 'Get active organization membership',
    access: 'authenticated',
    response: actor,
  },
  organization: {
    method: 'get',
    path: '/organizations/current',
    title: 'Get current organization approval',
    access: 'authenticated',
    response: org,
  },
  businessProfile: {
    method: 'get',
    path: '/organizations/current/profile',
    title: 'Read the current business profile',
    access: businessStaff,
    response: profile,
  },
  updateBusinessProfile: {
    method: 'put',
    path: '/organizations/current/profile',
    title: 'Update the current business name and contacts',
    access: businessStaff,
    body: profileInput,
    response: profile,
  },
  zones: {
    method: 'get',
    path: '/delivery-zones',
    title: 'List configured delivery zones',
    access: businessStaff,
    response: z.array(object({ code: city, name: z.string() })),
  },
  addresses: {
    method: 'get',
    path: '/organizations/current/addresses',
    title: 'List current buyer addresses',
    access: buyer,
    response: z.array(managedAddress),
  },
  addAddress: {
    method: 'post',
    path: '/organizations/current/addresses',
    title: 'Add a buyer delivery address',
    access: buyer,
    body: addressInput,
    response: managedAddress,
    status: 201,
    example: { zoneCode: 'dokki', label: 'المتجر', details: '١٠ شارع التحرير' },
  },
  updateAddress: {
    method: 'put',
    path: '/organizations/current/addresses/{id}',
    title: 'Edit an active delivery address',
    access: buyer,
    params: id,
    body: addressInput,
    response: managedAddress,
  },
  defaultAddress: {
    method: 'put',
    path: '/organizations/current/addresses/{id}/default',
    title: 'Set the default delivery address',
    access: buyer,
    params: id,
    response: managedAddress,
  },
  archiveAddress: {
    method: 'delete',
    path: '/organizations/current/addresses/{id}',
    title: 'Archive a delivery address and retain order history',
    access: buyer,
    params: id,
    response: success,
  },
  products: {
    method: 'get',
    path: '/catalog/products',
    title: 'Browse or search canonical products',
    access: buyer,
    query: object({ ...pagination, search: text(80).optional() }),
    response: page(product),
  },
  catalogSearch: {
    method: 'get',
    path: '/catalog/search',
    title: 'Search catalog by label, brand, variant or barcode',
    access: buyer,
    query: object({
      ...pagination,
      search: text(80).optional(),
      categoryId: uuid.optional(),
      brandId: uuid.optional(),
      saleUnit: text(25).optional(),
      addressId: uuid.optional(),
      availableOnly: z.enum(['true', 'false']).optional(),
    }),
    response: page(discoveryProduct),
  },
  catalogSuggestions: {
    method: 'get',
    path: '/catalog/search/suggestions',
    title: 'Find catalog suggestions and filter choices',
    access: buyer,
    query: object({ search: text(80).optional(), addressId: uuid.optional() }),
    response: object({
      categories: z.array(catalogFacet),
      brands: z.array(catalogFacet),
      suggestions: z.array(discoveryProduct),
    }),
  },
  catalogRecommendations: {
    method: 'get',
    path: '/catalog/recommendations',
    title: 'Suggest available products for a buyer address',
    access: buyer,
    query: object({ addressId: uuid, productId: uuid.optional() }),
    response: object({
      version: z.literal('catalog-v1'),
      items: z
        .array(
          discoveryProduct.extend({
            reason: z.enum(['featured', 'reorder', 'similar', 'complementary']),
          }),
        )
        .max(8),
    }),
  },
  product: {
    method: 'get',
    path: '/catalog/products/{id}',
    title: 'Get one canonical product',
    access: buyer,
    params: id,
    response: product,
  },
  offers: {
    method: 'get',
    path: '/catalog/products/{id}/offers',
    title: 'Browse product offers with optional address coverage',
    access: buyer,
    params: id,
    query: object({ ...pagination, addressId: uuid.optional() }),
    response: page(offer),
  },
  voiceSearch: {
    method: 'post',
    path: '/catalog/voice-search',
    title: 'Suggest catalog products from a transcript for buyer review',
    access: buyer,
    body: object({ transcript: voiceTranscript }),
    response: object({ lines: z.array(voiceSearchLine).min(1).max(maxVoiceLines) }),
    example: { transcript: 'عايز ٢ كرتونة زيت عباد الشمس و٣ أكياس أرز مصري' },
  },
  voiceTranscription: {
    method: 'post',
    path: '/catalog/voice-transcription',
    title: 'Transcribe up to 15 seconds of Arabic mono 16 kHz PCM WAV for buyer review',
    access: buyer,
    query: object({ provider: voiceProvider, mode: voiceMode.default('egyptian_arabic') }),
    audioBody: voiceAudioType,
    response: object({
      provider: voiceProvider,
      model: z.enum(['nova-3', 'whisper-large-v3']),
      transcript: voiceTranscript,
      processingMs: minor,
      audioMs: integer(0, 15000),
      detectedLanguage: z.string().nullable(),
      confidence: z.number().min(0).max(1).nullable(),
      estimatedCostUsd: z.number().nonnegative().nullable(),
    }),
  },
  voiceTranscriptionCapabilities: {
    method: 'get',
    path: '/catalog/voice-transcription',
    title: 'Check available voice transcription providers',
    access: buyer,
    response: object({ deepgramEnabled: z.boolean(), groqEnabled: z.boolean() }),
  },
  compareOffers: {
    method: 'post',
    path: '/recommendations/compare',
    title: 'Compare delivered prices for an exact quantity of one variant without changing the cart',
    access: buyer,
    body: comparison.pick({ variantId: true, baseUnits: true }).extend({ addressId: uuid }),
    response: comparison,
    example: {
      addressId: '90000000-0000-4000-8000-000000000001',
      variantId: '60000000-0000-4000-8000-000000000001',
      baseUnits: 24,
    },
  },
  compareBasket: {
    method: 'post',
    path: '/recommendations/basket',
    title: 'Compare delivered prices for the whole cart with each eligible supplier',
    access: buyer,
    body: basketComparison.pick({ addressId: true }),
    response: basketComparison,
    example: { addressId: '90000000-0000-4000-8000-000000000001' },
  },
  basketStrategies: {
    method: 'post',
    path: '/recommendations/strategies',
    title: 'Rank full-cart suppliers independently of optional split optimization',
    access: buyer,
    body: object({ addressId: uuid, allowMultipleSuppliers: z.boolean(), strategy: recommendationStrategy.optional() }),
    response: basketRecommendation,
    example: { addressId: '90000000-0000-4000-8000-000000000001', allowMultipleSuppliers: false, strategy: 'fastest' },
  },
  recommendation: {
    method: 'get',
    path: '/recommendations/{id}',
    title: 'Read an unexpired recommendation for the current buyer',
    access: buyer,
    params: id,
    response: basketRecommendation.extend({ recommendationId: uuid, snapshotExpiresAt: instant }),
  },
  selectRecommendation: {
    method: 'post',
    path: '/recommendations/{id}/feedback',
    title: 'Record the first available strategy selected for an unexpired recommendation',
    access: buyer,
    params: id,
    body: object({ strategy: recommendationStrategy }),
    response: recommendationSelection,
    example: { strategy: 'fastest' },
  },
  cart: { method: 'get', path: '/cart', title: 'Read the current single-supplier cart', access: buyer, response: cart },
  cartLine: {
    method: 'put',
    path: '/cart/lines/{offerId}',
    title: 'Set packs or remove with zero. Supplier replacement requires explicit confirmation',
    access: buyer,
    params: offerId,
    body: object({ packs: integer(0, maxSalePacks), replaceSupplier: z.boolean().optional() }),
    response: cart,
    example: { packs: 10 },
  },
  quote: {
    method: 'post',
    path: '/checkout/quotes',
    title: 'Price the current cart and address for cash on delivery',
    access: buyer,
    body: object({ addressId: uuid }),
    response: quote,
    status: 201,
    example: { addressId: '90000000-0000-4000-8000-000000000001' },
  },
  place: {
    method: 'post',
    path: '/orders',
    title: 'Place the COD order from an unexpired checkout quote',
    access: buyer,
    body: object({ quoteId: uuid }),
    headers: object({ 'idempotency-key': z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._:-]{7,127}$/) }),
    response: order,
    status: 201,
    example: { quoteId: '30000000-0000-4000-8000-000000000001' },
  },
  buyerOrders: {
    method: 'get',
    path: '/orders',
    title: 'List current buyer orders',
    access: buyer,
    query: list,
    response: page(order),
  },
  buyerOrder: {
    method: 'get',
    path: '/orders/{id}',
    title: 'Get a buyer order and status history',
    access: buyer,
    params: id,
    response: orderDetail,
  },
  cancel: {
    method: 'post',
    path: '/orders/{id}/cancel',
    title: 'Cancel a placed order before supplier acceptance',
    access: buyer,
    params: id,
    body: object({ reason }),
    response: order,
    example: { reason: 'تغيير موعد التسليم' },
  },
  supplierOrders: {
    method: 'get',
    path: '/supplier/orders',
    title: 'List orders assigned to the current supplier',
    access: supplier,
    query: list,
    response: page(order),
  },
  supplierOrder: {
    method: 'get',
    path: '/supplier/orders/{id}',
    title: 'Get a supplier order and status history',
    access: supplier,
    params: id,
    response: orderDetail,
  },
  transition: {
    method: 'post',
    path: '/supplier/orders/{id}/transitions',
    title: 'Record an allowed order transition',
    access: supplier,
    params: id,
    body: object({
      state: z.enum(['accepted', 'preparing', 'dispatched', 'delivered', 'rejected']),
      reason: reason.optional(),
    }),
    response: order,
    example: { state: 'accepted' },
  },
  supplierOffers: {
    method: 'get',
    path: '/supplier/offers',
    title: 'List the current supplier offers',
    access: supplier,
    query: list,
    response: page(managedOffer),
  },
  supplierDeliverySettings: {
    method: 'get',
    path: '/supplier/delivery-settings',
    title: 'Read the current supplier minimum and delivery coverage',
    access: supplier,
    response: deliverySettings.extend({ minimumSubtotalMinor: deliverySettings.shape.minimumSubtotalMinor.nullable() }),
  },
  updateSupplierDeliverySettings: {
    method: 'put',
    path: '/supplier/delivery-settings',
    title: 'Replace the current supplier minimum and delivery coverage',
    access: supplier,
    body: deliverySettings.refine(({ zones }) => new Set(zones.map(({ zoneCode }) => zoneCode)).size === zones.length, {
      path: ['zones'],
      message: 'Each delivery zone may appear once',
    }),
    response: deliverySettings,
  },
  supplierVariants: {
    method: 'get',
    path: '/supplier/catalog/variants',
    title: 'Find active catalog variants for supplier listings',
    access: supplier,
    query: object({ ...pagination, search: text(80).optional(), gtin: gtin.optional() }),
    response: page(catalogVariant.extend({ productId: uuid, productName: z.string() })),
  },
  offerCreate: {
    method: 'post',
    path: '/supplier/offers',
    title: 'Create an offer for an active catalog variant',
    access: supplier,
    body: offerInput,
    response: managedOffer,
    status: 201,
  },
  offerSku: {
    method: 'put',
    path: '/supplier/offers/{id}/sku',
    title: 'Assign or clear the current supplier SKU on an offer',
    access: supplier,
    params: id,
    body: object({ supplierSku }),
    response: managedOffer,
  },
  offerImport: {
    method: 'post',
    path: '/supplier/offers/import',
    title: 'Import supplier offers and return one result per row',
    access: supplier,
    body: importInput,
    response: importedRows,
  },
  offerUpdate: {
    method: 'put',
    path: '/supplier/offers/{id}',
    title: 'Replace quantity terms and optionally set on-hand packs including active holds',
    access: supplier,
    params: id,
    body: object({ ...offerFields, stockPacks: integer(0, 1000000000).optional() }),
    response: offer,
    example: { available: true, minimumPacks: 2, incrementPacks: 1, tiers: [{ fromPacks: 2, unitPriceMinor: 9800 }] },
  },
  offerStatus: {
    method: 'put',
    path: '/supplier/offers/{id}/status',
    title: 'Pause or resume one of the current supplier offers',
    access: supplier,
    params: id,
    body: activeStatus,
    response: managedOffer,
  },
  productCreate: {
    method: 'post',
    path: '/admin/catalog/products',
    title: 'Create a canonical product with aliases and variants',
    access: admin,
    body: productInput,
    response: product.extend({
      nameEn: text(120).optional(),
      active: z.boolean(),
      aliases: z.array(z.string()),
      variants: z.array(catalogVariant),
    }),
    status: 201,
  },
  productImport: {
    method: 'post',
    path: '/admin/catalog/products/import',
    title: 'Import canonical products and return one result per row',
    access: admin,
    body: importInput,
    response: importedRows,
  },
  productImportPreview: {
    method: 'post',
    path: '/admin/catalog/products/import/preview',
    title: 'Validate product import rows without committing them',
    access: admin,
    body: importInput,
    response: object({
      results: z.array(
        z.discriminatedUnion('status', [
          object({ row: integer(1, 20), status: z.literal('ready') }),
          object({
            row: integer(1, 20),
            status: z.literal('rejected'),
            code: z.string(),
            fields: z.array(validationField).optional(),
          }),
        ]),
      ),
    }),
  },
  adminVariants: {
    method: 'get',
    path: '/admin/catalog/products/{id}/variants',
    title: 'List product variants and duplicate resolutions',
    access: admin,
    params: id,
    query: list,
    response: page(managedVariant),
  },
  variantCreate: {
    method: 'post',
    path: '/admin/catalog/products/{id}/variants',
    title: 'Add a variant to an existing product',
    access: admin,
    params: id,
    body: variantInput,
    response: managedVariant,
    status: 201,
  },
  variantUpdate: {
    method: 'put',
    path: '/admin/catalog/variants/{id}',
    title: 'Edit a canonical variant and its barcode',
    access: admin,
    params: id,
    body: variantInput,
    response: managedVariant,
  },
  variantMerge: {
    method: 'post',
    path: '/admin/catalog/variants/{id}/merge',
    title: 'Resolve an unused duplicate variant into a compatible variant',
    access: admin,
    params: id,
    body: object({ targetVariantId: uuid, reason }),
    response: managedVariant,
  },
  productStatus: {
    method: 'put',
    path: '/admin/catalog/products/{id}/status',
    title: 'Activate or archive a canonical product',
    access: admin,
    params: id,
    body: activeStatus,
    response: activeStatus.extend({ id: uuid }),
  },
  businesses: {
    method: 'get',
    path: '/admin/businesses',
    title: 'List businesses for review',
    access: admin,
    query: object({ ...pagination, approval: approval.optional() }),
    response: page(org.extend({ kind: z.enum(['buyer', 'supplier']) })),
  },
  approve: {
    method: 'post',
    path: '/admin/businesses/{id}/approval',
    title: 'Record an audited business approval decision',
    access: admin,
    params: id,
    body: object({ state: z.enum(['approved', 'rejected']), reason }),
    response: org.extend({ kind: z.enum(['buyer', 'supplier']) }),
    example: { state: 'approved', reason: 'تمت مراجعة المستندات' },
  },
  jobs: {
    method: 'get',
    path: '/admin/jobs',
    title: 'Inspect transactional outbox jobs by status',
    access: admin,
    query: object({ ...pagination, status: jobState.default('dead') }),
    response: page(job),
  },
  accountEmailStatus: {
    method: 'get',
    path: '/admin/account-email',
    title: 'Check account email configuration and active queue counts',
    access: admin,
    response: object({ configured: z.boolean(), pending: minor, failed: minor, accepted: minor }),
  },
  operationsSummary: {
    method: 'get',
    path: '/admin/operations/summary',
    title: 'Inspect recent order state and the current notification queue',
    access: admin,
    query: object({ hours: queryInteger(1, 168).prefault('24') }),
    response: object({
      observedAt: instant,
      ordersFrom: instant,
      orders: object({
        placed: minor,
        accepted: minor,
        preparing: minor,
        dispatched: minor,
        delivered: minor,
        rejected: minor,
        cancelled: minor,
      }),
      outbox: object({
        ready: minor,
        scheduled: minor,
        leased: minor,
        expiredLeases: minor,
        dead: minor,
        oldestReadyAt: instant.nullable(),
      }),
    }),
  },
  auditEvents: {
    method: 'get',
    path: '/admin/audit-events',
    title: 'Read audit event metadata with optional action and subject filters',
    access: admin,
    query: object({
      limit: pagination.limit,
      before: auditCursor.optional(),
      action: z
        .string()
        .max(80)
        .regex(/^[a-z][a-z0-9_]*(?:\.[a-z][a-z0-9_]*)+$/)
        .optional(),
      subjectId: uuid.optional(),
    }),
    response: object({ items: z.array(auditEntry), nextBefore: auditCursor.nullable() }),
  },
  retry: {
    method: 'post',
    path: '/admin/jobs/{id}/retry',
    title: 'Retry a failed job with preserved attempt history',
    access: admin,
    params: id,
    body: empty,
    response: success,
  },
  organizationMediaList: {
    method: 'get',
    path: '/organizations/current/media',
    title: 'List uploaded images and documents for the active organization',
    access: 'authenticated',
    query: object({ kind: mediaKind.optional() }),
    response: object({ items: z.array(mediaItem) }),
  },
  organizationMediaUpload: {
    method: 'post',
    path: '/organizations/current/media',
    title: 'Upload an image or document for the active organization',
    access: 'authenticated',
    status: 201,
    query: object({ kind: mediaKind.default('document') }),
    binaryBody: mediaTypes,
    response: mediaItem,
  },
  organizationMediaPrimary: {
    method: 'put',
    path: '/organizations/current/media/{id}/primary',
    title: 'Mark an uploaded organization image as primary',
    access: 'authenticated',
    params: id,
    response: mediaItem,
  },
  organizationMediaDelete: {
    method: 'delete',
    path: '/organizations/current/media/{id}',
    title: 'Delete an uploaded organization image',
    access: 'authenticated',
    params: id,
    response: success,
  },
} satisfies Record<string, Route>;
