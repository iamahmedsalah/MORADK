'use client';

import {
  ApiError,
  cairoTime,
  createSession,
  egp,
  errorMessage,
  expectData,
  stateName,
  unitName,
  type Business,
  type Job,
  type Me,
  type Offer,
  type Order,
} from '@moradk/api-client';
import Link from 'next/link';
import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react';

type Session = ReturnType<typeof createSession>;
type Tab = 'orders' | 'offers' | 'businesses' | 'jobs';
const labels: Record<Tab, string> = {
  orders: 'الطلبات',
  offers: 'العروض',
  businesses: 'المنشآت',
  jobs: 'مهام المعالجة',
};
type Page<T> = { items: T[]; nextOffset: number | null };
const pageSize = 25;

function formText(data: FormData, name: string) {
  const value = data.get(name);
  return typeof value === 'string' ? value : '';
}

function Brand() {
  return (
    <div className="brand">
      <span className="brand-mark" aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
      <strong>مورادك</strong>
    </div>
  );
}

export default function Portal() {
  const [session] = useState(() => createSession('/api/v1'));
  const [me, setMe] = useState<Me>();
  const [tab, setTab] = useState<Tab>('orders');
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setProblem('');
    setBusy(true);
    const values = new FormData(event.currentTarget);
    try {
      const actor = await session.login({
        email: formText(values, 'email'),
        password: formText(values, 'password'),
        organization: formText(values, 'organization'),
      });
      if (actor.role === 'buyer_staff' || actor.approval !== 'approved') {
        await session.logout();
        throw new ApiError(actor.role === 'buyer_staff' ? 'FORBIDDEN' : 'BUSINESS_APPROVAL_REQUIRED');
      }
      setTab(actor.role === 'platform_admin' ? 'businesses' : 'orders');
      setMe(actor);
    } catch (error) {
      setProblem(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  const signOut = useCallback(() => {
    setMe(undefined);
    setProblem('');
    void session.logout();
  }, [session]);

  if (!me) {
    return (
      <main className="login">
        <section className="identity-panel">
          <Brand />
          <div className="identity-copy">
            <p className="eyebrow">سوق الجملة للمنشآت</p>
            <h1>
              بوابة <br />
              العمليات
            </h1>
            <p>تابع طلبات الجملة، حدّث عروضك، وراجع حالة المنشآت من مكان واحد.</p>
          </div>
          <div className="panel-grid" aria-hidden="true" />
        </section>
        <section className="login-form">
          <form onSubmit={signIn}>
            <h2>تسجيل الدخول</h2>
            <p className="muted">أدخل بيانات حساب المورد أو الإدارة.</p>
            <label>
              البريد الإلكتروني
              <input name="email" dir="ltr" type="email" autoComplete="username" required />
            </label>
            <label>
              معرّف المنشأة
              <input name="organization" dir="ltr" autoCapitalize="none" required />
            </label>
            <label>
              كلمة المرور
              <input name="password" dir="ltr" type="password" autoComplete="current-password" required />
            </label>
            {problem && (
              <p className="notice error" role="alert">
                {problem}
              </p>
            )}
            <button className="primary full" disabled={busy}>
              {busy ? 'جارٍ تسجيل الدخول…' : 'دخول إلى البوابة'}
            </button>
            <Link href="/password-recovery">نسيت كلمة المرور؟</Link>
          </form>
        </section>
      </main>
    );
  }

  const tabs: Tab[] = me.role === 'platform_admin' ? ['businesses', 'jobs'] : ['orders', 'offers'];
  return (
    <div className="shell">
      <aside className="sidebar">
        <Brand />
        <p className="organization">{me.organizationName}</p>
        <nav aria-label="أقسام البوابة">
          {tabs.map((id) => (
            <button key={id} aria-current={tab === id ? 'page' : undefined} onClick={() => setTab(id)}>
              {labels[id]}
            </button>
          ))}
        </nav>
        <button className="sign-out" onClick={signOut}>
          تسجيل الخروج
        </button>
      </aside>
      <main className="workspace">
        <header className="topbar">
          <span>بوابة {me.role === 'platform_admin' ? 'الإدارة' : 'المورد'}</span>
          <span>{me.userName}</span>
        </header>
        <div className="workspace-content">
          <h1>{labels[tab]}</h1>
          <Panel key={tab} session={session} tab={tab} onExpired={signOut} />
        </div>
      </main>
    </div>
  );
}

type Entry = Order | Offer | Business | Job;
function Panel({ session, tab, onExpired }: { session: Session; tab: Tab; onExpired: () => void }) {
  const [page, setPage] = useState<Page<Entry>>();
  const [offset, setOffset] = useState(0);
  const [revision, setRevision] = useState(0);
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const [jobStatus, setJobStatus] = useState<Job['status']>('dead');
  const [pendingOnly, setPendingOnly] = useState(true);
  function clearPage() {
    setPage(undefined);
    setProblem('');
  }

  function reload() {
    clearPage();
    setRevision((value) => value + 1);
  }

  function changePage(offset: number) {
    clearPage();
    setOffset(offset);
  }

  useEffect(() => {
    let live = true;
    const query = { limit: pageSize, offset };
    async function load() {
      const { api } = session;
      let fetched: Page<Entry>;
      if (tab === 'orders') fetched = expectData(await api.GET('/supplier/orders', { params: { query } }));
      else if (tab === 'offers') fetched = expectData(await api.GET('/supplier/offers', { params: { query } }));
      else if (tab === 'businesses')
        fetched = expectData(
          await api.GET('/admin/businesses', {
            params: { query: { ...query, approval: pendingOnly ? 'pending' : undefined } },
          }),
        );
      else fetched = expectData(await api.GET('/admin/jobs', { params: { query: { ...query, status: jobStatus } } }));
      if (live) setPage(fetched);
    }
    void load().catch((error: unknown) => {
      if (!live) return;
      if (error instanceof ApiError && error.status === 401) onExpired();
      else setProblem(errorMessage(error));
    });
    return () => {
      live = false;
    };
  }, [tab, session, offset, revision, jobStatus, pendingOnly, onExpired]);

  async function update(action: () => Promise<unknown>) {
    setProblem('');
    setBusy(true);
    try {
      await action();
      if (offset && page?.items.length === 1) setOffset((value) => Math.max(0, value - pageSize));
      reload();
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) onExpired();
      else setProblem(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="toolbar">
        {tab === 'jobs' && (
          <label className="filter">
            حالة المعالجة
            <select
              value={jobStatus}
              onChange={(event) => {
                setJobStatus(event.target.value as Job['status']);
                changePage(0);
              }}
            >
              <option value="dead">فشلت</option>
              <option value="pending">بانتظار المعالجة</option>
              <option value="leased">قيد المعالجة</option>
              <option value="completed">اكتملت</option>
            </select>
          </label>
        )}
        {tab === 'businesses' && (
          <label className="check">
            <input
              type="checkbox"
              checked={pendingOnly}
              onChange={(event) => {
                setPendingOnly(event.target.checked);
                changePage(0);
              }}
            />{' '}
            بانتظار المراجعة فقط
          </label>
        )}
        <button className="secondary" onClick={reload} disabled={busy}>
          تحديث القائمة
        </button>
      </div>
      {problem && (
        <p className="notice error" role="alert">
          {problem}
        </p>
      )}
      {!page && !problem && <output className="notice">جارٍ تحميل القائمة…</output>}
      {page?.items.length === 0 && <p className="notice">لا توجد عناصر في هذه القائمة.</p>}
      <div className="entries">
        {page?.items.map((row) => (
          <article className="entry" key={row.id}>
            {tab === 'orders' && <OrderRow order={row as Order} busy={busy} session={session} update={update} />}
            {tab === 'offers' && <OfferRow offer={row as Offer} busy={busy} session={session} update={update} />}
            {tab === 'businesses' && (
              <BusinessRow business={row as Business} busy={busy} session={session} update={update} />
            )}
            {tab === 'jobs' && <JobRow job={row as Job} busy={busy} session={session} update={update} />}
          </article>
        ))}
      </div>
      {(offset > 0 || page?.nextOffset != null) && (
        <div className="pagination">
          <button
            className="secondary"
            disabled={!offset || busy}
            onClick={() => changePage(Math.max(0, offset - pageSize))}
          >
            السابق
          </button>
          <button
            className="secondary"
            disabled={page?.nextOffset == null || busy}
            onClick={() => changePage(page?.nextOffset ?? 0)}
          >
            التالي
          </button>
        </div>
      )}
    </>
  );
}

type Controls = { busy: boolean; session: Session; update: (action: () => Promise<unknown>) => Promise<void> };
const nextOrder = {
  placed: 'accepted',
  accepted: 'preparing',
  preparing: 'dispatched',
  dispatched: 'delivered',
} as const;
const nextLabel = {
  accepted: 'قبول الطلب',
  preparing: 'بدء التجهيز',
  dispatched: 'تأكيد الشحن',
  delivered: 'تأكيد التسليم',
};

function EntryHeader({ title, detail, status }: { title: ReactNode; detail: ReactNode; status: string }) {
  return (
    <div className="entry-header">
      <div>
        <h2>{title}</h2>
        <p className="muted">{detail}</p>
      </div>
      <span className="status">{status}</span>
    </div>
  );
}

function OrderRow({ order, busy, session, update }: Controls & { order: Order }) {
  const [rejecting, setRejecting] = useState(false);
  const next = nextOrder[order.state as keyof typeof nextOrder];
  const change = (state: typeof next | 'rejected', reason?: string) =>
    update(async () =>
      expectData(
        await session.api.POST('/supplier/orders/{id}/transitions', {
          params: { path: { id: order.id } },
          body: { state, ...(reason && { reason }) },
        }),
      ),
    );
  return (
    <>
      <EntryHeader
        title={
          <>
            طلب <bdi>{order.id.slice(0, 8)}</bdi>
          </>
        }
        detail={
          <>
            {cairoTime(order.createdAt)} · {order.snapshot.address.label}
          </>
        }
        status={stateName[order.state]}
      />
      <div className="order-data">
        <strong>{egp(order.snapshot.totals.totalMinor)}</strong>
        <span>الدفع عند التسليم · غير محصّل</span>
      </div>
      <details>
        <summary>عرض بيانات التسليم والأصناف</summary>
        <p>{order.snapshot.address.details}</p>
        <ul>
          {order.snapshot.lines.map((line) => (
            <li key={line.offerId}>
              {line.productName}، {line.variantName} · {line.packs} {unitName[line.saleUnit] ?? line.saleUnit} ×{' '}
              {line.unitsPerPack}
            </li>
          ))}
        </ul>
      </details>
      {next && (
        <div className="actions">
          <button className="primary" disabled={busy} onClick={() => void change(next)}>
            {nextLabel[next]}
          </button>
          {order.state === 'placed' && (
            <button className="secondary" disabled={busy} onClick={() => setRejecting(!rejecting)}>
              رفض الطلب
            </button>
          )}
        </div>
      )}
      {rejecting && <ReasonForm busy={busy} label="تأكيد الرفض" onSubmit={(reason) => change('rejected', reason)} />}
    </>
  );
}

function ReasonForm({
  busy,
  label,
  onSubmit,
}: {
  busy: boolean;
  label: string;
  onSubmit: (reason: string) => Promise<void>;
}) {
  return (
    <form
      className="actions"
      onSubmit={(event) => {
        event.preventDefault();
        void onSubmit(formText(new FormData(event.currentTarget), 'reason'));
      }}
    >
      <input name="reason" aria-label="سبب القرار" placeholder="سبب القرار" maxLength={240} required />
      <button className="primary" disabled={busy}>
        {label}
      </button>
    </form>
  );
}

function OfferRow({ offer, busy, session, update }: Controls & { offer: Offer }) {
  const [tiers, setTiers] = useState(offer.tiers);
  return (
    <>
      <EntryHeader
        title={offer.productName}
        detail={`${offer.variantName} · ${offer.unitsPerPack} وحدات في كل ${unitName[offer.saleUnit] ?? offer.saleUnit}`}
        status={offer.available ? 'متاح بتأكيد المورد' : 'غير متاح أو بحاجة إلى تحديث'}
      />
      <p className="muted">آخر تحديث للتوفر {cairoTime(offer.availabilityObservedAt)}</p>
      <details>
        <summary>تعديل السعر والتوفر</summary>
        <form
          className="editor"
          onSubmit={(event) => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            void update(async () =>
              expectData(
                await session.api.PUT('/supplier/offers/{id}', {
                  params: { path: { id: offer.id } },
                  body: {
                    available: data.has('available'),
                    minimumPacks: Number(data.get('minimum')),
                    incrementPacks: Number(data.get('increment')),
                    tiers,
                  },
                }),
              ),
            );
          }}
        >
          <label className="check">
            <input type="checkbox" name="available" defaultChecked={offer.available} /> متاح للطلب
          </label>
          <div className="two">
            <label>
              الحد الأدنى للعبوات
              <input name="minimum" type="number" min="1" max="10000" defaultValue={offer.minimumPacks} required />
            </label>
            <label>
              مضاعف الزيادة
              <input name="increment" type="number" min="1" max="10000" defaultValue={offer.incrementPacks} required />
            </label>
          </div>
          {tiers.map((tier, index) => (
            <div className="tier" key={index}>
              <label>
                من عدد العبوات
                <input
                  type="number"
                  min="1"
                  max="10000"
                  value={tier.fromPacks || ''}
                  required
                  onChange={(event) =>
                    setTiers(
                      tiers.map((row, i) => (i === index ? { ...row, fromPacks: Number(event.target.value) } : row)),
                    )
                  }
                />
              </label>
              <label>
                سعر العبوة بالقرش
                <input
                  type="number"
                  min="1"
                  max="2147483647"
                  value={tier.unitPriceMinor || ''}
                  required
                  onChange={(event) =>
                    setTiers(
                      tiers.map((row, i) =>
                        i === index ? { ...row, unitPriceMinor: Number(event.target.value) } : row,
                      ),
                    )
                  }
                />
              </label>
              <button
                type="button"
                className="secondary"
                disabled={tiers.length < 2}
                onClick={() => setTiers(tiers.filter((_, i) => i !== index))}
              >
                حذف
              </button>
            </div>
          ))}
          <div className="actions">
            <button
              type="button"
              className="secondary"
              disabled={tiers.length >= 20}
              onClick={() => setTiers([...tiers, { fromPacks: 0, unitPriceMinor: 0 }])}
            >
              إضافة شريحة
            </button>
            <button className="primary" disabled={busy}>
              حفظ العرض
            </button>
          </div>
        </form>
      </details>
    </>
  );
}

const approvalNames = { pending: 'بانتظار المراجعة', approved: 'معتمدة', rejected: 'مرفوضة' };
function BusinessRow({ business, busy, session, update }: Controls & { business: Business }) {
  const [decision, setDecision] = useState<'approved' | 'rejected'>();
  return (
    <>
      <EntryHeader
        title={business.name}
        detail={
          <>
            {business.kind === 'supplier' ? 'مورد' : 'مشتري'} · <bdi>{business.slug}</bdi>
          </>
        }
        status={approvalNames[business.approval]}
      />
      <div className="actions">
        <button
          className="primary"
          disabled={busy || business.approval === 'approved'}
          onClick={() => setDecision('approved')}
        >
          اعتماد
        </button>
        <button
          className="secondary"
          disabled={busy || business.approval === 'rejected'}
          onClick={() => setDecision('rejected')}
        >
          رفض
        </button>
      </div>
      {decision && (
        <ReasonForm
          busy={busy}
          label={decision === 'approved' ? 'تأكيد الاعتماد' : 'تأكيد الرفض'}
          onSubmit={(reason) =>
            update(async () =>
              expectData(
                await session.api.POST('/admin/businesses/{id}/approval', {
                  params: { path: { id: business.id } },
                  body: { state: decision, reason },
                }),
              ),
            )
          }
        />
      )}
    </>
  );
}

const jobNames = { pending: 'بانتظار المعالجة', leased: 'قيد المعالجة', completed: 'اكتملت', dead: 'فشلت' };
function JobRow({ job, busy, session, update }: Controls & { job: Job }) {
  const state = job.eventType.replace('order.', '') as Order['state'];
  return (
    <>
      <EntryHeader
        title={
          <>
            إشعار طلب <bdi>{job.orderId.slice(0, 8)}</bdi>
          </>
        }
        detail={
          <>
            {stateName[state]} · {job.attempts} محاولة من {job.attemptLimit}
          </>
        }
        status={jobNames[job.status]}
      />
      <p className="muted">
        {cairoTime(job.createdAt)} {job.lastError && <bdi>{job.lastError}</bdi>}
      </p>
      {job.status === 'dead' && (
        <button
          className="secondary"
          disabled={busy}
          onClick={() =>
            void update(async () =>
              expectData(
                await session.api.POST('/admin/jobs/{id}/retry', {
                  params: { path: { id: job.id } },
                  body: {},
                }),
              ),
            )
          }
        >
          إعادة المحاولة
        </button>
      )}
    </>
  );
}
