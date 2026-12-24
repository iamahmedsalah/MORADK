import {
  applyDecorators,
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  HttpException,
  Ip,
  Param,
  Post,
  Put,
  Query,
  Req,
  type PipeTransform,
} from '@nestjs/common';
import type { Request } from 'express';
import { type z } from 'zod';

import { AccountActions } from './account-actions.js';
import { BuyerRegistration, emailRegistrationConfig } from './buyer-registration.js';
import { catalogSuggestions, recommendProducts, searchCatalog } from './catalog-discovery.js';
import { Catalog } from './catalog.js';
import { Commerce } from './commerce.js';
import { routes, type Route } from './contract.js';
import { Db } from './db.js';
import { fail } from './errors.js';
import { GoogleIdentity, googleCapabilities } from './google-identity.js';
import { Access, Current, Identity, Public, type Actor } from './identity.js';
import { Media } from './media.js';
import { openapi } from './openapi.js';
import { listAuditEvents, operationsSummary } from './operations.js';
import { Organizations } from './organizations.js';
import { Outbox } from './outbox.js';
import { Recommendations } from './recommendations.js';
import { VoiceTranscription } from './voice-transcription.js';

function validationFields(error: z.ZodError) {
  return error.issues.map((issue) => ({ path: issue.path.join('.'), code: issue.code }));
}

function parse<T extends z.ZodType>(schema: T, input: unknown): z.output<T> {
  const checked = schema.safeParse(input);
  if (!checked.success) {
    fail(400, 'VALIDATION_FAILED', { fields: validationFields(checked.error) });
  }
  return checked.data;
}

async function importRows<T extends z.ZodType>(
  rows: unknown[],
  schema: T,
  create: (input: z.output<T>) => Promise<{ id: string }>,
) {
  const results: z.output<typeof routes.productImport.response>['results'] = [];
  for (const [index, raw] of rows.entries()) {
    const row = index + 1;
    const input = schema.safeParse(raw);
    if (!input.success) {
      results.push({ row, status: 'rejected', code: 'VALIDATION_FAILED', fields: validationFields(input.error) });
      continue;
    }
    try {
      const { id } = await create(input.data);
      results.push({ row, status: 'imported', id });
    } catch (error) {
      if (!(error instanceof HttpException) || ![404, 409, 422].includes(error.getStatus())) throw error;
      const payload = error.getResponse();
      if (typeof payload !== 'object' || !('code' in payload) || typeof payload.code !== 'string') throw error;
      results.push({ row, status: 'rejected', code: payload.code });
    }
  }
  return { results };
}

const methods = { get: Get, post: Post, put: Put, delete: Delete };
function Endpoint(route: Route) {
  const handler = methods[route.method](route.path.replace(/\{(\w+)\}/g, ':$1'));
  const decorators = [handler, HttpCode(route.status ?? 200)];
  if (!route.access) decorators.push(Public());
  if (route.access && route.access !== 'authenticated') decorators.push(Access(route.access));
  return applyDecorators(...decorators);
}

// Express's parsed query can contain arrays. The same runtime schemas reject
// duplicates and unknown filters while documenting the supported values.
class QueryValidation implements PipeTransform {
  constructor(private readonly schema: z.ZodType) {}

  transform(input: unknown) {
    return parse(this.schema, input);
  }
}

@Controller()
export class HttpApi {
  constructor(
    private readonly db: Db,
    private readonly identity: Identity,
    private readonly google: GoogleIdentity,
    private readonly accounts: AccountActions,
    private readonly registration: BuyerRegistration,
    private readonly organizations: Organizations,
    private readonly catalog: Catalog,
    private readonly commerce: Commerce,
    private readonly outbox: Outbox,
    private readonly recommendations: Recommendations,
    private readonly transcription: VoiceTranscription,
    private readonly media: Media,
  ) {}

  @Endpoint(routes.health)
  async health() {
    try {
      await this.db.query('SELECT 1');
      return { success: true };
    } catch {
      fail(503, 'DATABASE_UNAVAILABLE');
    }
  }

  @Public()
  @Get('/openapi.json')
  apiDocument() {
    return openapi();
  }

  @Endpoint(routes.login)
  login(@Body() raw: unknown, @Ip() ip: string) {
    const { email, password, organization } = parse(routes.login.body, raw);
    return this.identity.login(email.toLowerCase(), password, organization, ip ?? 'local');
  }

  @Endpoint(routes.googleChallenge)
  googleChallenge(@Ip() ip: string) {
    return this.google.challenge(ip ?? 'local');
  }

  @Endpoint(routes.authCapabilities)
  authCapabilities() {
    return { emailRegistration: Boolean(emailRegistrationConfig()), ...googleCapabilities() };
  }

  @Endpoint(routes.requestBuyerRegistration)
  requestBuyerRegistration(@Body() raw: unknown, @Ip() ip: string) {
    return this.registration.request(parse(routes.requestBuyerRegistration.body, raw).email, ip ?? 'local');
  }

  @Endpoint(routes.confirmBuyerRegistration)
  confirmBuyerRegistration(@Body() raw: unknown, @Ip() ip: string) {
    return this.registration.confirm(parse(routes.confirmBuyerRegistration.body, raw), ip ?? 'local');
  }

  @Endpoint(routes.googleExchange)
  googleExchange(@Body() raw: unknown, @Ip() ip: string) {
    const { idToken, nonce } = parse(routes.googleExchange.body, raw);
    return this.google.exchange(idToken, nonce, ip ?? 'local');
  }

  @Endpoint(routes.googleLogin)
  googleLogin(@Body() raw: unknown) {
    const { proof, organization } = parse(routes.googleLogin.body, raw);
    return this.google.login(proof, organization);
  }

  @Endpoint(routes.googleRegister)
  googleRegister(@Body() raw: unknown) {
    const { proof, slug, business } = parse(routes.googleRegister.body, raw);
    return this.google.register(proof, slug, business);
  }

  @Endpoint(routes.googleStatus)
  googleStatus(@Current() actor: Actor) {
    return this.google.status(actor);
  }

  @Endpoint(routes.googleLink)
  googleLink(@Current() actor: Actor, @Body() raw: unknown, @Ip() ip: string) {
    const { proof, password } = parse(routes.googleLink.body, raw);
    return this.google.link(actor, proof, password, ip ?? 'local');
  }

  @Endpoint(routes.googleUnlink)
  googleUnlink(@Current() actor: Actor, @Body() raw: unknown, @Ip() ip: string) {
    return this.google.unlink(actor, parse(routes.googleUnlink.body, raw).password, ip ?? 'local');
  }

  @Endpoint(routes.refresh)
  refresh(@Body() raw: unknown) {
    return this.identity.refresh(parse(routes.refresh.body, raw).refreshToken);
  }

  @Endpoint(routes.logout)
  logout(@Body() raw: unknown) {
    return this.identity.logout(parse(routes.logout.body, raw).refreshToken);
  }

  @Endpoint(routes.requestPasswordRecovery)
  requestPasswordRecovery(@Body() raw: unknown, @Ip() ip: string) {
    return this.accounts.request('reset_password', parse(routes.requestPasswordRecovery.body, raw), ip ?? 'local');
  }

  @Endpoint(routes.confirmPasswordRecovery)
  confirmPasswordRecovery(@Body() raw: unknown, @Ip() ip: string) {
    const { code, password } = parse(routes.confirmPasswordRecovery.body, raw);
    return this.accounts.reset(code, password, ip ?? 'local');
  }

  @Endpoint(routes.requestAccountDeletion)
  requestAccountDeletion(@Body() raw: unknown, @Ip() ip: string) {
    return this.accounts.request('delete_account', parse(routes.requestAccountDeletion.body, raw), ip ?? 'local');
  }

  @Endpoint(routes.confirmAccountDeletion)
  confirmAccountDeletion(@Body() raw: unknown, @Ip() ip: string) {
    return this.accounts.remove(parse(routes.confirmAccountDeletion.body, raw).code, ip ?? 'local');
  }

  @Endpoint(routes.requestCurrentAccountDeletion)
  requestCurrentAccountDeletion(@Current() actor: Actor, @Ip() ip: string) {
    if (actor.role !== 'buyer_staff') fail(403, 'FORBIDDEN');
    return this.accounts.request('delete_account', { userId: actor.userId }, ip ?? 'local');
  }

  @Endpoint(routes.confirmCurrentAccountDeletion)
  confirmCurrentAccountDeletion(@Current() actor: Actor, @Body() raw: unknown, @Ip() ip: string) {
    if (actor.role !== 'buyer_staff') fail(403, 'FORBIDDEN');
    return this.accounts.remove(
      parse(routes.confirmCurrentAccountDeletion.body, raw).code,
      ip ?? 'local',
      actor.userId,
    );
  }

  @Endpoint(routes.me)
  me(@Current() actor: Actor) {
    return actor;
  }

  @Endpoint(routes.organization)
  organization(@Current() actor: Actor) {
    return {
      id: actor.organizationId,
      slug: actor.organizationSlug,
      name: actor.organizationName,
      approval: actor.approval,
    };
  }

  @Endpoint(routes.zones)
  zones() {
    return this.organizations.zones();
  }

  @Endpoint(routes.businessProfile)
  businessProfile(@Current() actor: Actor) {
    return this.organizations.profile(actor);
  }

  @Endpoint(routes.updateBusinessProfile)
  updateBusinessProfile(@Current() actor: Actor, @Body() raw: unknown) {
    return this.organizations.saveProfile(actor, parse(routes.updateBusinessProfile.body, raw));
  }

  @Endpoint(routes.addresses)
  addresses(@Current() actor: Actor) {
    return this.organizations.addresses(actor.organizationId);
  }

  @Endpoint(routes.addAddress)
  addAddress(@Current() actor: Actor, @Body() raw: unknown) {
    return this.organizations.addAddress(actor, parse(routes.addAddress.body, raw));
  }

  @Endpoint(routes.updateAddress)
  updateAddress(@Current() actor: Actor, @Param() params: unknown, @Body() raw: unknown) {
    const { id } = parse(routes.updateAddress.params, params);
    return this.organizations.updateAddress(actor, id, parse(routes.updateAddress.body, raw));
  }

  @Endpoint(routes.defaultAddress)
  defaultAddress(@Current() actor: Actor, @Param() params: unknown) {
    return this.organizations.defaultAddress(actor, parse(routes.defaultAddress.params, params).id);
  }

  @Endpoint(routes.archiveAddress)
  archiveAddress(@Current() actor: Actor, @Param() params: unknown) {
    return this.organizations.archiveAddress(actor, parse(routes.archiveAddress.params, params).id);
  }

  @Endpoint(routes.products)
  products(@Query(new QueryValidation(routes.products.query)) filter: z.output<typeof routes.products.query>) {
    return this.catalog.products(filter);
  }

  @Endpoint(routes.catalogSearch)
  catalogSearch(
    @Current() actor: Actor,
    @Query(new QueryValidation(routes.catalogSearch.query)) filter: z.output<typeof routes.catalogSearch.query>,
  ) {
    return searchCatalog(this.db, actor.organizationId, filter);
  }

  @Endpoint(routes.catalogSuggestions)
  catalogSuggestions(
    @Current() actor: Actor,
    @Query(new QueryValidation(routes.catalogSuggestions.query)) filter: z.output<
      typeof routes.catalogSuggestions.query
    >,
  ) {
    return catalogSuggestions(this.db, actor.organizationId, filter.search, filter.addressId);
  }

  @Endpoint(routes.catalogRecommendations)
  catalogRecommendations(
    @Current() actor: Actor,
    @Query(new QueryValidation(routes.catalogRecommendations.query)) filter: z.output<
      typeof routes.catalogRecommendations.query
    >,
  ) {
    return recommendProducts(this.db, actor.organizationId, filter.addressId, filter.productId);
  }

  @Endpoint(routes.product)
  product(@Param() raw: unknown) {
    return this.catalog.product(parse(routes.product.params, raw).id as string);
  }

  @Endpoint(routes.offers)
  offers(
    @Current() actor: Actor,
    @Param() raw: unknown,
    @Query(new QueryValidation(routes.offers.query)) filter: z.output<typeof routes.offers.query>,
  ) {
    return this.catalog.offers(
      parse(routes.offers.params, raw).id as string,
      actor.organizationId,
      filter.addressId,
      filter.limit,
      filter.offset,
    );
  }

  @Endpoint(routes.voiceSearch)
  voiceSearch(@Body() raw: unknown) {
    return this.catalog.voiceSearch(parse(routes.voiceSearch.body, raw).transcript);
  }

  @Endpoint(routes.voiceTranscription)
  voiceTranscription(
    @Req() request: Request,
    @Current() actor: Actor,
    @Query(new QueryValidation(routes.voiceTranscription.query)) filter: z.output<
      typeof routes.voiceTranscription.query
    >,
  ) {
    return this.transcription.transcribe(request, actor, filter.provider, filter.mode);
  }

  @Endpoint(routes.voiceTranscriptionCapabilities)
  voiceTranscriptionCapabilities() {
    return this.transcription.capabilities();
  }

  @Endpoint(routes.compareOffers)
  compareOffers(@Current() actor: Actor, @Body() raw: unknown) {
    const { addressId, variantId, baseUnits } = parse(routes.compareOffers.body, raw);
    return this.catalog.compare(actor.organizationId, addressId, variantId, baseUnits);
  }

  @Endpoint(routes.compareBasket)
  compareBasket(@Current() actor: Actor, @Body() raw: unknown) {
    const { addressId } = parse(routes.compareBasket.body, raw);
    return this.catalog.compareBasket(actor.organizationId, addressId);
  }

  @Endpoint(routes.basketStrategies)
  basketStrategies(@Current() actor: Actor, @Body() raw: unknown) {
    const { addressId, allowMultipleSuppliers, strategy } = parse(routes.basketStrategies.body, raw);
    return this.recommendations.create(actor, addressId, allowMultipleSuppliers, strategy);
  }

  @Endpoint(routes.recommendation)
  recommendation(@Current() actor: Actor, @Param() raw: unknown) {
    const { id } = parse(routes.recommendation.params, raw);
    return this.recommendations.get(actor.organizationId, id);
  }

  @Endpoint(routes.selectRecommendation)
  selectRecommendation(@Current() actor: Actor, @Param() params: unknown, @Body() raw: unknown) {
    const { id } = parse(routes.selectRecommendation.params, params);
    const { strategy } = parse(routes.selectRecommendation.body, raw);
    return this.recommendations.select(actor, id, strategy);
  }

  @Endpoint(routes.cart)
  cart(@Current() actor: Actor) {
    return this.commerce.cart(actor.organizationId);
  }

  @Endpoint(routes.cartLine)
  cartLine(@Current() actor: Actor, @Param() raw: unknown, @Body() body: unknown) {
    const { packs, replaceSupplier = false } = parse(routes.cartLine.body, body);
    return this.commerce.setLine(actor, parse(routes.cartLine.params, raw).offerId as string, packs, replaceSupplier);
  }

  @Endpoint(routes.quote)
  quote(@Current() actor: Actor, @Body() raw: unknown) {
    return this.commerce.quote(actor, parse(routes.quote.body, raw).addressId);
  }

  @Endpoint(routes.place)
  place(@Current() actor: Actor, @Headers('idempotency-key') key: string, @Body() raw: unknown) {
    const header = parse(routes.place.headers, { 'idempotency-key': key });
    return this.commerce.place(actor, header['idempotency-key'], parse(routes.place.body, raw).quoteId);
  }

  @Endpoint(routes.buyerOrders)
  buyerOrders(
    @Current() actor: Actor,
    @Query(new QueryValidation(routes.buyerOrders.query)) filter: z.output<typeof routes.buyerOrders.query>,
  ) {
    return this.commerce.list(actor, filter.limit, filter.offset);
  }

  @Endpoint(routes.buyerOrder)
  buyerOrder(@Current() actor: Actor, @Param() raw: unknown) {
    return this.commerce.order(actor, parse(routes.buyerOrder.params, raw).id as string);
  }

  @Endpoint(routes.cancel)
  cancel(@Current() actor: Actor, @Param() raw: unknown, @Body() body: unknown) {
    return this.commerce.transition(
      actor,
      parse(routes.cancel.params, raw).id as string,
      'cancelled',
      parse(routes.cancel.body, body).reason,
    );
  }

  @Endpoint(routes.supplierOrders)
  supplierOrders(
    @Current() actor: Actor,
    @Query(new QueryValidation(routes.supplierOrders.query)) filter: z.output<typeof routes.supplierOrders.query>,
  ) {
    return this.commerce.list(actor, filter.limit, filter.offset);
  }

  @Endpoint(routes.supplierOrder)
  supplierOrder(@Current() actor: Actor, @Param() raw: unknown) {
    return this.commerce.order(actor, parse(routes.supplierOrder.params, raw).id as string);
  }

  @Endpoint(routes.transition)
  transition(@Current() actor: Actor, @Param() raw: unknown, @Body() body: unknown) {
    const { state, reason } = parse(routes.transition.body, body);
    return this.commerce.transition(actor, parse(routes.transition.params, raw).id as string, state, reason);
  }

  @Endpoint(routes.supplierOffers)
  supplierOffers(
    @Current() actor: Actor,
    @Query(new QueryValidation(routes.supplierOffers.query)) filter: z.output<typeof routes.supplierOffers.query>,
  ) {
    return this.catalog.supplierOffers(actor.organizationId, filter.limit, filter.offset);
  }

  @Endpoint(routes.supplierDeliverySettings)
  supplierDeliverySettings(@Current() actor: Actor) {
    return this.organizations.deliverySettings(actor.organizationId);
  }

  @Endpoint(routes.updateSupplierDeliverySettings)
  updateSupplierDeliverySettings(@Current() actor: Actor, @Body() raw: unknown) {
    return this.organizations.saveDeliverySettings(actor, parse(routes.updateSupplierDeliverySettings.body, raw));
  }

  @Endpoint(routes.supplierVariants)
  supplierVariants(
    @Query(new QueryValidation(routes.supplierVariants.query)) filter: z.output<typeof routes.supplierVariants.query>,
  ) {
    return this.catalog.supplierVariants(filter);
  }

  @Endpoint(routes.offerCreate)
  offerCreate(@Current() actor: Actor, @Body() raw: unknown) {
    return this.catalog.createOffer(actor, parse(routes.offerCreate.body, raw));
  }

  @Endpoint(routes.offerUpdate)
  offerUpdate(@Current() actor: Actor, @Param() raw: unknown, @Body() body: unknown) {
    return this.catalog.updateOffer(
      actor,
      parse(routes.offerUpdate.params, raw).id as string,
      parse(routes.offerUpdate.body, body),
    );
  }

  @Endpoint(routes.offerStatus)
  offerStatus(@Current() actor: Actor, @Param() raw: unknown, @Body() body: unknown) {
    return this.catalog.setOfferStatus(
      actor,
      parse(routes.offerStatus.params, raw).id,
      parse(routes.offerStatus.body, body).active,
    );
  }

  @Endpoint(routes.offerSku)
  offerSku(@Current() actor: Actor, @Param() params: unknown, @Body() raw: unknown) {
    const { id } = parse(routes.offerSku.params, params);
    return this.catalog.updateOfferSku(actor, id, parse(routes.offerSku.body, raw).supplierSku);
  }

  @Endpoint(routes.offerImport)
  offerImport(@Current() actor: Actor, @Body() raw: unknown) {
    return importRows(parse(routes.offerImport.body, raw).rows, routes.offerCreate.body, (row) =>
      this.catalog.createOffer(actor, row),
    );
  }

  @Endpoint(routes.productCreate)
  productCreate(@Current() actor: Actor, @Body() raw: unknown) {
    return this.catalog.createProduct(actor, parse(routes.productCreate.body, raw));
  }

  @Endpoint(routes.productStatus)
  productStatus(@Current() actor: Actor, @Param() raw: unknown, @Body() body: unknown) {
    return this.catalog.setProductStatus(
      actor,
      parse(routes.productStatus.params, raw).id,
      parse(routes.productStatus.body, body).active,
    );
  }

  @Endpoint(routes.productImport)
  productImport(@Current() actor: Actor, @Body() raw: unknown) {
    return importRows(parse(routes.productImport.body, raw).rows, routes.productCreate.body, (row) =>
      this.catalog.createProduct(actor, row),
    );
  }

  @Endpoint(routes.productImportPreview)
  productImportPreview(@Current() actor: Actor, @Body() raw: unknown) {
    const { rows } = parse(routes.productImportPreview.body, raw);
    return this.catalog.previewProductImport(actor, async (create) => {
      const { results } = await importRows(rows, routes.productCreate.body, create);
      return {
        results: results.map((result) =>
          result.status === 'imported' ? { row: result.row, status: 'ready' as const } : result,
        ),
      };
    });
  }

  @Endpoint(routes.adminVariants)
  adminVariants(
    @Param() params: unknown,
    @Query(new QueryValidation(routes.adminVariants.query)) filter: z.output<typeof routes.adminVariants.query>,
  ) {
    return this.catalog.adminVariants(parse(routes.adminVariants.params, params).id, filter.limit, filter.offset);
  }

  @Endpoint(routes.variantCreate)
  variantCreate(@Current() actor: Actor, @Param() params: unknown, @Body() raw: unknown) {
    return this.catalog.createVariant(
      actor,
      parse(routes.variantCreate.params, params).id,
      parse(routes.variantCreate.body, raw),
    );
  }

  @Endpoint(routes.variantUpdate)
  variantUpdate(@Current() actor: Actor, @Param() params: unknown, @Body() raw: unknown) {
    return this.catalog.updateVariant(
      actor,
      parse(routes.variantUpdate.params, params).id,
      parse(routes.variantUpdate.body, raw),
    );
  }

  @Endpoint(routes.variantMerge)
  variantMerge(@Current() actor: Actor, @Param() params: unknown, @Body() raw: unknown) {
    const { targetVariantId, reason } = parse(routes.variantMerge.body, raw);
    return this.catalog.mergeVariant(actor, parse(routes.variantMerge.params, params).id, targetVariantId, reason);
  }

  @Endpoint(routes.businesses)
  businesses(@Query(new QueryValidation(routes.businesses.query)) filter: z.output<typeof routes.businesses.query>) {
    return this.organizations.businesses(filter.approval, filter.limit, filter.offset);
  }

  @Endpoint(routes.approve)
  approve(@Current() actor: Actor, @Param() raw: unknown, @Body() body: unknown) {
    const { state, reason } = parse(routes.approve.body, body);
    return this.organizations.approve(actor, parse(routes.approve.params, raw).id as string, state, reason);
  }

  @Endpoint(routes.jobs)
  jobs(@Query(new QueryValidation(routes.jobs.query)) filter: z.output<typeof routes.jobs.query>) {
    return this.outbox.jobs(filter.status, filter.limit, filter.offset);
  }

  @Endpoint(routes.accountEmailStatus)
  accountEmailStatus() {
    return this.accounts.deliveryStatus();
  }

  @Endpoint(routes.operationsSummary)
  operationsSummary(
    @Query(new QueryValidation(routes.operationsSummary.query)) filter: z.output<typeof routes.operationsSummary.query>,
  ) {
    return operationsSummary(this.db, filter.hours);
  }

  @Endpoint(routes.auditEvents)
  auditEvents(@Query(new QueryValidation(routes.auditEvents.query)) filter: z.output<typeof routes.auditEvents.query>) {
    return listAuditEvents(this.db, filter);
  }

  @Endpoint(routes.retry)
  retry(@Current() actor: Actor, @Param() raw: unknown, @Body() body: unknown) {
    parse(routes.retry.body, body);
    return this.outbox.retry(actor, parse(routes.retry.params, raw).id as string);
  }

  @Endpoint(routes.organizationMediaList)
  organizationMediaList(
    @Current() actor: Actor,
    @Query(new QueryValidation(routes.organizationMediaList.query)) filter: z.output<
      typeof routes.organizationMediaList.query
    >,
  ) {
    return this.media.list(actor, filter.kind);
  }

  @Endpoint(routes.organizationMediaUpload)
  organizationMediaUpload(
    @Req() request: Request,
    @Current() actor: Actor,
    @Query(new QueryValidation(routes.organizationMediaUpload.query)) filter: z.output<
      typeof routes.organizationMediaUpload.query
    >,
  ) {
    return this.media.upload(request, actor, filter.kind);
  }

  @Endpoint(routes.organizationMediaPrimary)
  organizationMediaPrimary(@Current() actor: Actor, @Param() raw: unknown) {
    return this.media.setPrimary(actor, parse(routes.organizationMediaPrimary.params, raw).id as string);
  }

  @Endpoint(routes.organizationMediaDelete)
  organizationMediaDelete(@Current() actor: Actor, @Param() raw: unknown) {
    return this.media.remove(actor, parse(routes.organizationMediaDelete.params, raw).id as string);
  }
}
