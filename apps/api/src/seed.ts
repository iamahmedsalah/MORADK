import { Db } from './db.js';
import { hashPassword } from './password.js';

export const seedIds = {
  buyer: '10000000-0000-4000-8000-000000000001',
  otherBuyer: '10000000-0000-4000-8000-000000000002',
  supplier: '20000000-0000-4000-8000-000000000001',
  otherSupplier: '20000000-0000-4000-8000-000000000002',
  admin: '30000000-0000-4000-8000-000000000001',
  pending: '10000000-0000-4000-8000-000000000003',
  oil: '40000000-0000-4000-8000-000000000001',
  rice: '40000000-0000-4000-8000-000000000002',
  tea: '40000000-0000-4000-8000-000000000003',
  oilCarton: '50000000-0000-4000-8000-000000000001',
  oilBundle: '50000000-0000-4000-8000-000000000002',
  oilSmall: '50000000-0000-4000-8000-000000000003',
  riceBag: '50000000-0000-4000-8000-000000000004',
  teaBox: '50000000-0000-4000-8000-000000000005',
  address: '90000000-0000-4000-8000-000000000001',
  otherAddress: '90000000-0000-4000-8000-000000000002',
};
export const localPassword = 'MoradkLocal!2026';

export async function seed(db: Db) {
  const ids = seedIds;
  const accounts = [
    [ids.buyer, 'dokki-market', 'سوق الدقي', 'buyer', 'approved', 'buyer', 'buyer_staff'],
    [ids.otherBuyer, 'giza-market', 'ماركت الجيزة', 'buyer', 'approved', 'buyer2', 'buyer_staff'],
    [ids.supplier, 'nile-wholesale', 'النيل للجملة', 'supplier', 'approved', 'supplier', 'supplier_staff'],
    [ids.otherSupplier, 'delta-wholesale', 'دلتا للتوريدات', 'supplier', 'approved', 'supplier2', 'supplier_staff'],
    [ids.admin, 'moradk-admin', 'إدارة مورادك', 'admin', 'approved', 'admin', 'platform_admin'],
    [ids.pending, 'pending-market', 'متجر الميدان', 'buyer', 'pending', 'pending', 'buyer_staff'],
  ];
  const passwords = await Promise.all(accounts.map(() => hashPassword(localPassword)));
  await db.tx(async (connection) => {
    await connection.query('SELECT pg_advisory_xact_lock(681562922)');
    for (const [index, [id, slug, name, kind, approval, email, role]] of accounts.entries()) {
      const created = await connection.query(
        `INSERT INTO organizations (id, slug, name, kind, approval)
        VALUES ($1,$2,$3,$4,$5) ON CONFLICT (id) DO NOTHING`,
        [id, slug, name, kind, approval],
      );
      if (created.rowCount) {
        await connection.query(
          `INSERT INTO business_approvals (organization_id, state, reason)
          VALUES ($1,$2,'Local evaluation fixture')`,
          [id, approval],
        );
      }
      await connection.query(
        `INSERT INTO users (email, name, password_hash) VALUES ($1,$2,$3)
        ON CONFLICT (email) DO NOTHING`,
        [`${email}@moradk.test`, name, passwords[index]],
      );
      await connection.query(
        `INSERT INTO memberships SELECT id, $1, $2 FROM users WHERE email = $3
        ON CONFLICT DO NOTHING`,
        [id, role, `${email}@moradk.test`],
      );
    }
    await connection.query(`INSERT INTO delivery_zones VALUES
      ('dokki','الدقي'), ('giza','الجيزة'), ('nasr-city','مدينة نصر') ON CONFLICT DO NOTHING`);
    await connection.query(
      `INSERT INTO addresses (id, organization_id, zone_code, label, details, is_default)
      SELECT fixture.*, NOT EXISTS (SELECT 1 FROM addresses a WHERE a.organization_id = fixture.organization_id
        AND a.archived_at IS NULL)
      FROM (VALUES ($1::uuid,$2::uuid,'dokki','المتجر','١٠ شارع التحرير، الدقي'),
        ($3::uuid,$4::uuid,'giza','المتجر','٢٢ شارع الهرم، الجيزة')) AS fixture(id, organization_id, zone_code, label, details)
      ON CONFLICT DO NOTHING`,
      [ids.address, ids.buyer, ids.otherAddress, ids.otherBuyer],
    );
    await connection.query(
      `INSERT INTO categories (name) VALUES ('زيوت'), ('أرز وحبوب'), ('مشروبات ساخنة') ON CONFLICT DO NOTHING`,
    );
    await connection.query(`INSERT INTO brands (name) VALUES ('روابي'), ('الحصاد'), ('مندرة') ON CONFLICT DO NOTHING`);
    await connection.query(`INSERT INTO catalog_complements (category_id, related_category_id)
      SELECT c.id, r.id FROM (VALUES ('أرز وحبوب','زيوت'), ('زيوت','أرز وحبوب')) AS pair(category, related)
      JOIN categories c ON c.name = pair.category JOIN categories r ON r.name = pair.related ON CONFLICT DO NOTHING`);
    const products = [
      [ids.oil, 'زيت عباد الشمس', 'زيوت', 'روابي', 'sunflower oil'],
      [ids.rice, 'أرز مصري', 'أرز وحبوب', 'الحصاد', 'egyptian rice'],
      [ids.tea, 'شاي أسود', 'مشروبات ساخنة', 'مندرة', 'black tea'],
    ];
    for (const [id, name, category, brand, alias] of products) {
      await connection.query(
        `INSERT INTO canonical_products (id, name, category_id, brand_id)
        SELECT $1,$2,c.id,b.id FROM categories c, brands b WHERE c.name = $3 AND b.name = $4
        ON CONFLICT DO NOTHING`,
        [id, name, category, brand],
      );
      await connection.query('INSERT INTO product_aliases VALUES ($1,$2) ON CONFLICT DO NOTHING', [id, alias]);
    }
    await connection.query(`INSERT INTO unit_definitions VALUES ('L','لتر'), ('kg','كيلوغرام'), ('carton','كرتونة'),
      ('bundle','عبوة'), ('bag','شيكارة'), ('box','علبة') ON CONFLICT DO NOTHING`);
    const oilOne = '60000000-0000-4000-8000-000000000001';
    const oilHalf = '60000000-0000-4000-8000-000000000002';
    const riceKilo = '60000000-0000-4000-8000-000000000003';
    const teaQuarter = '60000000-0000-4000-8000-000000000004';
    await connection.query(
      `INSERT INTO product_variants (id, product_id, name, base_unit, base_size) VALUES
      ($1,$2,'زجاجة ١ لتر','L',1), ($3,$2,'زجاجة ٥٠٠ مل','L',0.5),
      ($4,$5,'كيس ١ كيلو','kg',1), ($6,$7,'عبوة ٢٥٠ غرام','kg',0.25) ON CONFLICT DO NOTHING`,
      [oilOne, ids.oil, oilHalf, riceKilo, ids.rice, teaQuarter, ids.tea],
    );
    await connection.query(
      `WITH created AS (
        INSERT INTO supplier_terms VALUES ($1,50000), ($2,30000) ON CONFLICT DO NOTHING RETURNING supplier_id
      )
      INSERT INTO coverage
      SELECT fixture.* FROM (VALUES
        ($1::uuid,'dokki',4500,250000,2), ($1::uuid,'giza',6000,270000,3), ($2::uuid,'dokki',3500,160000,1),
        ($2::uuid,'nasr-city',5000,NULL,2)
      ) AS fixture(supplier_id, zone_code, shipping_minor, free_shipping_from_minor, delivery_days)
      JOIN created USING (supplier_id)`,
      [ids.supplier, ids.otherSupplier],
    );
    const offers = [
      {
        id: ids.oilCarton,
        supplier: ids.supplier,
        variant: oilOne,
        unit: 'carton',
        count: 12,
        minimum: 2,
        increment: 1,
        tax: 1400,
        included: true,
        tiers: [
          [2, 114000],
          [5, 110000],
          [10, 105000],
        ],
      },
      {
        id: ids.oilBundle,
        supplier: ids.otherSupplier,
        variant: oilOne,
        unit: 'bundle',
        count: 6,
        minimum: 2,
        increment: 2,
        tax: 1400,
        included: false,
        tiers: [
          [2, 49200],
          [6, 47500],
        ],
      },
      {
        id: ids.oilSmall,
        supplier: ids.otherSupplier,
        variant: oilHalf,
        unit: 'carton',
        count: 12,
        minimum: 1,
        increment: 1,
        tax: 1400,
        included: true,
        tiers: [[1, 65500]],
      },
      {
        id: ids.riceBag,
        supplier: ids.supplier,
        variant: riceKilo,
        unit: 'bag',
        count: 10,
        minimum: 1,
        increment: 1,
        tax: 0,
        included: true,
        tiers: [
          [1, 31500],
          [4, 30000],
        ],
      },
      {
        id: ids.teaBox,
        supplier: ids.otherSupplier,
        variant: teaQuarter,
        unit: 'box',
        count: 10,
        minimum: 1,
        increment: 1,
        tax: 1400,
        included: true,
        tiers: [[1, 79500]],
      },
    ];
    for (const offer of offers) {
      const created = await connection.query(
        `INSERT INTO supplier_offers (id, supplier_id, variant_id, sale_unit,
        units_per_pack, minimum_packs, increment_packs, tax_basis_points, tax_included) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
        ON CONFLICT DO NOTHING`,
        [
          offer.id,
          offer.supplier,
          offer.variant,
          offer.unit,
          offer.count,
          offer.minimum,
          offer.increment,
          offer.tax,
          offer.included,
        ],
      );
      if (!created.rowCount) continue;
      for (const [from, price] of offer.tiers) {
        await connection.query('INSERT INTO offer_price_tiers VALUES ($1,$2,$3)', [offer.id, from, price]);
      }
      await connection.query(
        `INSERT INTO availability_records (offer_id, available, expires_at)
        VALUES ($1,true,now() + interval '7 days')`,
        [offer.id],
      );
    }
  });
}
