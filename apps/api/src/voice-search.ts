import { fail } from './errors.js';
import { maxSalePacks } from './pricing.js';

export const maxVoiceLines = 10;
export const maxVoiceCandidates = 5;
export const voiceUnits = ['carton', 'bag', 'bundle', 'box', 'bottle', 'piece'] as const;
type VoiceUnit = (typeof voiceUnits)[number];

const units = new Map<string, VoiceUnit>(
  (
    [
      ['carton', 'كرتونة', 'كارتونة', 'كارتونه', 'كرتونه', 'كرتون', 'كراتين', 'cartons', 'cases'],
      ['bag', 'كيس', 'اكياس', 'شيكارة', 'شكاير', 'bags'],
      ['bundle', 'عبوة', 'عبوات', 'pack', 'packs', 'bundles'],
      ['box', 'علبة', 'علب', 'boxes'],
      ['bottle', 'زجاجة', 'زجاجات', 'ازازة', 'ازايز', 'bottles'],
      ['piece', 'قطعة', 'قطع', 'pieces'],
    ] satisfies [VoiceUnit, ...string[]][]
  ).flatMap(([unit, ...aliases]) => [unit, ...aliases].map((alias) => [alias, unit] as const)),
);

const dualCartons = new Set(['كرتونتين', 'كارتونتين', 'كرتونيتن', 'كارتونيتن']);
const singleCartons = new Set(['كرتونة', 'كارتونة', 'كرتونه', 'كارتونه']);

const spokenQuantities = new Map<string, number>(
  [
    ['واحد', 'واحدة', 'one'],
    ['اتنين', 'اثنين', 'اتنتين', 'اثنتين', 'two'],
    ['تلات', 'تلاتة', 'تلت', 'تلتة', 'ثلاث', 'ثلاثة', 'three'],
    ['اربع', 'اربعة', 'four'],
    ['خمس', 'خمسة', 'five'],
    ['ست', 'ستة'],
    ['سبع', 'سبعة'],
    ['تمان', 'تمانية', 'ثمان', 'ثمانية'],
    ['تسع', 'تسعة'],
    ['عشر', 'عشرة', 'ten'],
    ['حداشر', 'احداشر'],
    ['اتناشر', 'اثناشر'],
    ['تلتاشر', 'تلاتاشر'],
    ['اربتاشر', 'اربعتاشر'],
    ['خمستاشر'],
    ['ستاشر'],
    ['سبعتاشر'],
    ['تمانتاشر', 'ثمانتاشر'],
    ['تسعتاشر'],
    ['عشرين', 'عشرون'],
  ].flatMap((words, index) => words.map((word) => [word, index + 1] as const)),
);

function voiceWord(value: string) {
  return value
    .toLowerCase()
    .replace(/[أإآ]/gu, 'ا')
    .replace(/[\p{M}ـ]/gu, '');
}

// Strip only a recognized prefix with a product after it. Leave bare codes and names alone.
export function cartonRequest(value: string) {
  const words = value.trim().split(/\s+/u);
  const first = voiceWord(words[0]);
  const explicit =
    spokenQuantities.get(first) ?? (/^[0-9٠-٩۰-۹]+$/u.test(first) ? Number(normalizeDigits(first)) : undefined);
  const offset = explicit === undefined ? 0 : 1;
  const pack = voiceWord(words[offset] ?? '');
  const dual = dualCartons.has(pack);
  if (!dual && !singleCartons.has(pack) && !(offset && units.get(pack) === 'carton')) return;
  const rest = words
    .slice(offset + 1)
    .join(' ')
    .replace(/^of\s+/iu, '');
  if (!rest || /^[\p{Nd}]+$/u.test(rest) || units.has(voiceWord(rest)) || dualCartons.has(voiceWord(rest))) return;
  const count = explicit ?? (dual ? 2 : 1);
  return {
    term: rest,
    quantity: count >= 1 && count <= maxSalePacks && (!dual || count === 2) ? count : null,
    unit: 'carton' as const,
  };
}

function normalizeDigits(value: string) {
  return value.replace(/[٠-٩۰-۹]/gu, (digit) => String('٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹'.indexOf(digit) % 10));
}

export function parseVoiceTranscript(transcript: string) {
  const separated = transcript.replace(/\s+و\s*(?=(\S+)\s+(\S+)\s+\S)/gu, (conjunction, amount, pack) =>
    spokenQuantities.has(voiceWord(amount)) && units.has(voiceWord(pack)) ? '\n' : conjunction,
  );
  const sources = separated
    .split(/[\r\n;؛،]+|(?<![0-9٠-٩۰-۹]),|,(?![0-9٠-٩۰-۹])|\s+و\s*(?=[0-9٠-٩۰-۹])/u)
    .map((part) => part.trim())
    .filter(Boolean);
  if (!sources.length || sources.length > maxVoiceLines) {
    fail(400, 'VALIDATION_FAILED', { fields: [{ path: 'transcript', code: 'custom' }] });
  }

  return sources.map((source) => {
    const priceRequest = /^(?:شوف|هات)\s+(?:أرخص|ارخص)\s+مورد\s+عنده\s+/u;
    const intent = priceRequest.test(source) ? ('compare_price' as const) : ('find_product' as const);
    const phrase = source
      .replace(priceRequest, '')
      .replace(/^(?:عايز[ةه]?|عاوز[ةه]?|محتاج[ةه]?|هاتلي|هات\s+لي|[أا]ريد|i (?:need|want))\s+/iu, '')
      .replace(/[.!?؟…]+$/u, '')
      .trimEnd()
      .replace(/\s+/gu, ' ');
    const carton = cartonRequest(phrase);
    if (carton)
      return { source, ...voiceProductDetails(carton.term), quantity: carton.quantity, unit: carton.unit, intent };
    const parsed = /^(?<digits>[0-9٠-٩۰-۹]+)(?: (?<rest>.+))?$/u.exec(phrase)?.groups;
    if (!parsed) {
      const [first, pack, ...productWords] = phrase.split(' ');
      const quantity = spokenQuantities.get(voiceWord(first));
      const unit = pack ? units.get(voiceWord(pack)) : undefined;
      if (quantity && unit && productWords.length) {
        return {
          source,
          ...voiceProductDetails(productWords.join(' ').replace(/^of\s+/iu, '')),
          quantity,
          unit,
          intent,
        };
      }
      return { source, ...voiceProductDetails(phrase), quantity: null, unit: null, intent };
    }

    const digits = normalizeDigits(parsed.digits);
    const count = Number(digits);
    const quantity = count >= 1 && count <= maxSalePacks ? count : null;
    const rest = parsed.rest ?? '';
    const [first, ...productWords] = rest.split(' ');
    const unit = units.get(voiceWord(first)) ?? null;
    const term = unit ? productWords.join(' ').replace(/^of\s+/iu, '') : rest;
    return { source, ...voiceProductDetails(term), quantity, unit, intent };
  });
}

function voiceProductDetails(term: string) {
  const tokens = term.split(' ');
  const size =
    /(?:^| )((?:(?:واحد[ةه]?|نص|[\p{Nd}]+(?:[.٫][\p{Nd}]+)?) )?(?:لتر|كيلو|كيلوجرام|جرام|مل|مللي|liters?|kilograms?|kg|ml))$/iu.exec(
      term,
    )?.[1];
  const descriptors = tokens.map((token) => voiceWord(token));
  const glass = descriptors.some((token) => ['ازاز', 'زجاج', 'glass'].includes(token));
  const plastic = descriptors.some((token) => ['بلاستيك', 'بلاستك', 'plastic'].includes(token));
  const packaging = glass === plastic ? undefined : glass ? ('glass' as const) : ('plastic' as const);
  const name = (size ? term.slice(0, -size.length).trimEnd() : term).split(' ');
  if (packaging) {
    const descriptor = name.findIndex((token) =>
      ['ازاز', 'زجاج', 'glass', 'بلاستيك', 'بلاستك', 'plastic'].includes(voiceWord(token)),
    );
    if (descriptor !== -1) name.splice(descriptor, 1);
  }
  const nameTerm = name.join(' ').trim() || term;
  return { term: nameTerm, originalTerm: nameTerm !== term ? term : undefined, packaging, size };
}
