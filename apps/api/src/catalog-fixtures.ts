import type { Db } from './db.js';
import { seed, seedIds } from './seed.js';

const departments = [
  {
    ar: 'أرز وحبوب',
    en: 'Rice and grains',
    arItems: ['أرز مصري', 'أرز بسمتي', 'أرز بني', 'شعير', 'شوفان', 'ذرة', 'برغل', 'عدس', 'حمص', 'فول'],
    enItems: [
      'Egyptian rice',
      'Basmati rice',
      'Brown rice',
      'Barley',
      'Oats',
      'Corn',
      'Bulgur',
      'Lentils',
      'Chickpeas',
      'Fava beans',
    ],
    unit: 'kg',
    sizes: [1, 5, 10],
    saleUnit: 'bag',
  },
  {
    ar: 'زيوت',
    en: 'Cooking oils',
    arItems: [
      'زيت عباد الشمس',
      'زيت ذرة',
      'زيت زيتون',
      'زيت خليط',
      'زيت كانولا',
      'زيت سمسم',
      'زيت صويا',
      'زيت نخيل',
      'زيت جوز الهند',
      'زيت بذرة قطن',
    ],
    enItems: [
      'Sunflower oil',
      'Corn oil',
      'Olive oil',
      'Blended oil',
      'Canola oil',
      'Sesame oil',
      'Soy oil',
      'Palm oil',
      'Coconut oil',
      'Cottonseed oil',
    ],
    unit: 'L',
    sizes: [1, 2, 5],
    saleUnit: 'carton',
  },
  {
    ar: 'مشروبات ساخنة',
    en: 'Hot drinks',
    arItems: [
      'شاي أسود',
      'شاي أخضر',
      'شاي نعناع',
      'قهوة تركي',
      'بن محوج',
      'كاكاو',
      'ينسون',
      'كركديه',
      'بابونج',
      'قرفة',
    ],
    enItems: [
      'Black tea',
      'Green tea',
      'Mint tea',
      'Turkish coffee',
      'Spiced coffee',
      'Cocoa',
      'Anise',
      'Hibiscus',
      'Chamomile',
      'Cinnamon',
    ],
    unit: 'kg',
    sizes: [0.1, 0.25, 0.5],
    saleUnit: 'box',
  },
  {
    ar: 'مشروبات باردة',
    en: 'Cold drinks',
    arItems: [
      'مياه معدنية',
      'عصير مانجو',
      'عصير جوافة',
      'عصير برتقال',
      'عصير تفاح',
      'عصير كوكتيل',
      'مياه غازية',
      'ليمون بالنعناع',
      'عصير عنب',
      'عصير رمان',
    ],
    enItems: [
      'Mineral water',
      'Mango juice',
      'Guava juice',
      'Orange juice',
      'Apple juice',
      'Mixed juice',
      'Sparkling water',
      'Mint lemonade',
      'Grape juice',
      'Pomegranate juice',
    ],
    unit: 'L',
    sizes: [0.25, 1, 1.5],
    saleUnit: 'carton',
  },
  {
    ar: 'معلبات',
    en: 'Canned food',
    arItems: [
      'فول مدمس',
      'فاصوليا بيضاء',
      'أرز بالخلطة',
      'تونة قطع',
      'سردين',
      'حمص معلب',
      'ذرة حلوة',
      'بازلاء',
      'طماطم مقطعة',
      'صلصة طماطم',
    ],
    enItems: [
      'Canned fava beans',
      'White beans',
      'Seasoned rice',
      'Chunk tuna',
      'Sardines',
      'Canned chickpeas',
      'Sweet corn',
      'Peas',
      'Chopped tomatoes',
      'Tomato paste',
    ],
    unit: 'kg',
    sizes: [0.2, 0.4, 0.8],
    saleUnit: 'carton',
  },
  {
    ar: 'مكرونة ودقيق',
    en: 'Pasta and flour',
    arItems: [
      'مكرونة قلم',
      'اسباجتي',
      'مكرونة خواتم',
      'شعرية',
      'لسان عصفور',
      'دقيق أبيض',
      'دقيق قمح كامل',
      'سميد',
      'نشا',
      'بقْسماط',
    ],
    enItems: [
      'Penne',
      'Spaghetti',
      'Pasta rings',
      'Vermicelli',
      'Orzo',
      'White flour',
      'Whole wheat flour',
      'Semolina',
      'Starch',
      'Breadcrumbs',
    ],
    unit: 'kg',
    sizes: [0.4, 1, 5],
    saleUnit: 'bag',
  },
  {
    ar: 'وجبات خفيفة',
    en: 'Snacks',
    arItems: [
      'بسكويت سادة',
      'بسكويت شوكولاتة',
      'ويفر فانيليا',
      'ويفر بندق',
      'مقرمشات جبنة',
      'شيبسي ملح',
      'شيبسي خل',
      'فشار',
      'مكسرات مشكلة',
      'سوداني',
    ],
    enItems: [
      'Plain biscuits',
      'Chocolate biscuits',
      'Vanilla wafer',
      'Hazelnut wafer',
      'Cheese crackers',
      'Salt crisps',
      'Vinegar crisps',
      'Popcorn',
      'Mixed nuts',
      'Peanuts',
    ],
    unit: 'kg',
    sizes: [0.05, 0.125, 0.25],
    saleUnit: 'box',
  },
  {
    ar: 'منظفات',
    en: 'Cleaning supplies',
    arItems: [
      'سائل أطباق',
      'جل غسيل',
      'منعم ملابس',
      'مطهر أرضيات',
      'منظف زجاج',
      'مزيل دهون',
      'منظف حمام',
      'مبيض',
      'صابون يدين',
      'منظف أسطح',
    ],
    enItems: [
      'Dish soap',
      'Laundry gel',
      'Fabric softener',
      'Floor disinfectant',
      'Glass cleaner',
      'Degreaser',
      'Bathroom cleaner',
      'Bleach',
      'Hand soap',
      'Surface cleaner',
    ],
    unit: 'L',
    sizes: [0.5, 1, 3],
    saleUnit: 'carton',
  },
];

const brands = [
  'نخيل',
  'موج',
  'سنابل',
  'قمم',
  'بسمة',
  'ندى',
  'فجر',
  'دار',
  'جذور',
  'كنز',
  'حبة',
  'صفا',
  'وفرة',
  'ثمار',
  'صباح',
];

function fixtureId(group: string, index: number) {
  return `d42000${group}-0000-4000-8000-${String(index).padStart(12, '0')}`;
}

export async function seedCatalogFixtures(db: Db) {
  await seed(db);
  // These identity namespaces belong exclusively to this explicit local fixture command.
  const products = departments.flatMap((department, category) =>
    department.arItems.flatMap((name, item) =>
      brands.map((brand, brandIndex) => {
        const index = category * 150 + item * 15 + brandIndex + 1;
        return {
          id: fixtureId('01', index),
          category: department.ar,
          brand: `${brand} للتجربة`,
          name,
          nameEn: department.enItems[item],
          variants: department.sizes.slice(0, index <= 100 ? 3 : 2).map((size, pack) => ({
            id: fixtureId('02', index * 10 + pack),
            name: `${size} ${department.unit}`,
            baseUnit: department.unit,
            size,
            offers: [seedIds.supplier, seedIds.otherSupplier].map((supplier, offer) => ({
              id: fixtureId('03', index * 100 + pack * 10 + offer),
              supplier,
              saleUnit: department.saleUnit,
              unitsPerPack: pack ? 6 : 12,
              minimumPacks: 2 + offer,
              priceMinor: 18500 + category * 1200 + item * 400 + brandIndex * 100 + pack * 700 + offer * 325,
            })),
          })),
        };
      }),
    ),
  );
  const variants = products.flatMap((product) =>
    product.variants.map(({ offers: _offers, ...variant }) => ({ ...variant, productId: product.id })),
  );
  const offers = products.flatMap((product) =>
    product.variants.flatMap((variant) => variant.offers.map((offer) => ({ ...offer, variantId: variant.id }))),
  );
  const aliases = products.flatMap((product) => [
    { productId: product.id, alias: product.nameEn },
    { productId: product.id, alias: `${product.name} ${product.brand}` },
  ]);

  await db.tx(async (connection) => {
    await connection.query('SELECT pg_advisory_xact_lock(681562923)');
    await connection.query(
      `INSERT INTO categories (name, name_en)
      SELECT ar, en FROM jsonb_to_recordset($1::jsonb) AS d(ar text, en text)
      ON CONFLICT (name) DO UPDATE SET name_en = COALESCE(categories.name_en, EXCLUDED.name_en)`,
      [JSON.stringify(departments.map(({ ar, en }) => ({ ar, en })))],
    );
    await connection.query(`INSERT INTO catalog_complements (category_id, related_category_id)
      SELECT c.id, r.id FROM (VALUES ('أرز وحبوب','زيوت'), ('زيوت','أرز وحبوب'),
        ('مكرونة ودقيق','معلبات'), ('معلبات','مكرونة ودقيق'), ('مشروبات باردة','وجبات خفيفة'),
        ('مشروبات ساخنة','وجبات خفيفة'), ('وجبات خفيفة','مشروبات باردة')) AS pair(category, related)
      JOIN categories c ON c.name = pair.category JOIN categories r ON r.name = pair.related ON CONFLICT DO NOTHING`);
    await connection.query('INSERT INTO brands (name) SELECT unnest($1::text[]) ON CONFLICT DO NOTHING', [
      brands.map((brand) => `${brand} للتجربة`),
    ]);
    await connection.query(
      `INSERT INTO canonical_products (id, name, name_en, brand_id, category_id)
      SELECT p.id, p.name, p."nameEn", b.id, c.id
      FROM jsonb_to_recordset($1::jsonb) AS p(id uuid, name text, "nameEn" text, brand text, category text)
      JOIN brands b ON b.name = p.brand JOIN categories c ON c.name = p.category ON CONFLICT (id) DO NOTHING`,
      [JSON.stringify(products.map(({ variants: _variants, ...product }) => product))],
    );
    await connection.query(
      `INSERT INTO product_aliases (product_id, alias)
      SELECT "productId", alias FROM jsonb_to_recordset($1::jsonb) AS a("productId" uuid, alias text) ON CONFLICT DO NOTHING`,
      [JSON.stringify(aliases)],
    );
    await connection.query(
      `INSERT INTO product_variants (id, product_id, name, base_unit, base_size)
      SELECT id, "productId", name, "baseUnit", size FROM jsonb_to_recordset($1::jsonb)
      AS v(id uuid, "productId" uuid, name text, "baseUnit" text, size numeric) ON CONFLICT (id) DO NOTHING`,
      [JSON.stringify(variants)],
    );
    await connection.query(
      `INSERT INTO supplier_offers (id, supplier_id, variant_id, sale_unit,
      units_per_pack, minimum_packs, increment_packs, tax_basis_points, tax_included)
      SELECT id, supplier, "variantId", "saleUnit", "unitsPerPack", "minimumPacks", 1, 0, true
      FROM jsonb_to_recordset($1::jsonb) AS f(id uuid, supplier uuid, "variantId" uuid, "saleUnit" text,
        "unitsPerPack" integer, "minimumPacks" integer) ON CONFLICT (id) DO NOTHING`,
      [JSON.stringify(offers)],
    );
    await connection.query(
      `INSERT INTO offer_price_tiers (offer_id, from_packs, unit_price_minor)
      SELECT id, "minimumPacks", "priceMinor" FROM jsonb_to_recordset($1::jsonb)
      AS f(id uuid, "minimumPacks" integer, "priceMinor" integer) ON CONFLICT DO NOTHING`,
      [JSON.stringify(offers)],
    );
    await connection.query(
      `INSERT INTO availability_records (offer_id, available, expires_at)
      SELECT unnest($1::uuid[]), true, now() + interval '7 days' ON CONFLICT (offer_id) DO UPDATE
      SET available = true, observed_at = now(), expires_at = EXCLUDED.expires_at`,
      [offers.map(({ id }) => id)],
    );
  });
  return { products: products.length, variants: variants.length, offers: offers.length };
}
