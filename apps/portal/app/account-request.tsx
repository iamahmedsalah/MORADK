'use client';

import { ApiError, createSession, errorMessage, expectData } from '@moradk/api-client';
import { type FormEvent, useRef, useState } from 'react';

const { publicApi } = createSession('/api/v1');

export function AccountRequest({ deleting }: { deleting: boolean }) {
  const [english, setEnglish] = useState(false);
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [step, setStep] = useState<'email' | 'code' | 'complete'>('email');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<unknown>();
  const submitting = useRef(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setFailure(undefined);
    try {
      if (step === 'email') {
        const path = deleting ? '/auth/account-deletion' : '/auth/password-recovery';
        expectData(await publicApi.POST(path, { body: { email: email.trim() } }));
        setStep('code');
      } else {
        const body = { code: code.trim() };
        if (deleting) expectData(await publicApi.POST('/auth/account-deletion/confirm', { body }));
        else expectData(await publicApi.POST('/auth/password-recovery/confirm', { body: { ...body, password } }));
        setCode('');
        setEmail('');
        setPassword('');
        setStep('complete');
      }
    } catch (error) {
      setFailure(error);
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  const errors: Record<string, string> = {
    ACCOUNT_CODE_INVALID: 'This code is invalid or expired. Request a new code.',
    ACCOUNT_EMAIL_UNAVAILABLE: 'Email service is unavailable. Try again later.',
    LOGIN_RATE_LIMITED: 'Too many attempts. Try again in 15 minutes.',
  };
  const error = failure instanceof ApiError ? errors[failure.code] : undefined;
  const title = deleting
    ? english
      ? 'Delete your buyer account'
      : 'حذف حساب المشتري'
    : english
      ? 'Reset your password'
      : 'تغيير كلمة المرور';
  const completion = deleting
    ? english
      ? 'Your buyer account was deleted and all sessions ended.'
      : 'تم حذف حساب المشتري وإنهاء كل الجلسات.'
    : english
      ? 'Password changed. Sign in with your new password.'
      : 'تم تغيير كلمة المرور. سجّل الدخول بكلمة المرور الجديدة.';
  const confirmation = deleting
    ? english
      ? 'Confirm account deletion'
      : 'تأكيد حذف الحساب'
    : english
      ? 'Save new password'
      : 'حفظ كلمة المرور الجديدة';
  const validCode = /^[A-Za-z0-9_-]{43}$/.test(code.trim()) && (deleting || password.length >= 12);
  return (
    <main className="account-deletion" lang={english ? 'en' : 'ar'} dir={english ? 'ltr' : 'rtl'}>
      <section aria-labelledby="account-request-title">
        <div className="account-deletion-header">
          <p className="muted">MORADK</p>
          <button className="secondary" lang={english ? 'ar' : 'en'} type="button" onClick={() => setEnglish(!english)}>
            {english ? 'العربية' : 'English'}
          </button>
        </div>
        <h1 id="account-request-title">{title}</h1>
        {step === 'complete' ? (
          <output>{completion}</output>
        ) : (
          <>
            {deleting && (
              <p>
                {english
                  ? 'This removes your sign-in details and access. Business order records are retained.'
                  : 'هيتم حذف بيانات تسجيل دخولك وإيقاف وصولك للحساب. سجلات طلبات المنشأة هتفضل محفوظة.'}
              </p>
            )}
            <form onSubmit={(event) => void submit(event)}>
              {step === 'email' ? (
                <label>
                  {english ? 'Account email' : 'البريد الإلكتروني للحساب'}
                  <input
                    type="email"
                    dir="ltr"
                    autoComplete="email"
                    required
                    maxLength={254}
                    value={email}
                    disabled={busy}
                    onChange={(event) => setEmail(event.target.value)}
                  />
                </label>
              ) : (
                <>
                  <output>
                    {english
                      ? 'If your account is eligible, an email will arrive with a code valid for 15 minutes.'
                      : 'لو حسابك مؤهل، هتوصلك رسالة فيها رمز صالح لمدة ١٥ دقيقة.'}
                  </output>
                  <label>
                    {english ? 'Email code' : 'الرمز المرسل بالبريد'}
                    <input
                      type="text"
                      dir="ltr"
                      autoComplete="one-time-code"
                      spellCheck={false}
                      required
                      value={code}
                      disabled={busy}
                      onChange={(event) => setCode(event.target.value)}
                    />
                  </label>
                  {!deleting && (
                    <label>
                      {english ? 'New password (at least 12 characters)' : 'كلمة مرور جديدة (١٢ حرفًا على الأقل)'}
                      <input
                        type="password"
                        dir="ltr"
                        autoComplete="new-password"
                        minLength={12}
                        maxLength={128}
                        required
                        value={password}
                        disabled={busy}
                        onChange={(event) => setPassword(event.target.value)}
                      />
                    </label>
                  )}
                </>
              )}
              {failure !== undefined && (
                <p className="account-deletion-error" role="alert">
                  {english
                    ? (error ?? 'Could not complete the action. Check your details and try again.')
                    : errorMessage(failure)}
                </p>
              )}
              <button className="primary" disabled={busy || (step === 'code' && !validCode)}>
                {busy
                  ? english
                    ? 'Working…'
                    : 'جارٍ التنفيذ…'
                  : step === 'email'
                    ? english
                      ? 'Send email code'
                      : 'إرسال رمز إلى البريد'
                    : confirmation}
              </button>
              {step === 'code' && (
                <button
                  className="secondary"
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setCode('');
                    setPassword('');
                    setFailure(undefined);
                    setStep('email');
                  }}
                >
                  {english ? 'Back to email' : 'رجوع للبريد الإلكتروني'}
                </button>
              )}
            </form>
          </>
        )}
      </section>
    </main>
  );
}
