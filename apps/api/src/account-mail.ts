import { createHmac } from 'node:crypto';

import { Injectable } from '@nestjs/common';

import { sha256 } from './db.js';
import { log } from './runtime.js';

export type AccountPurpose = 'reset_password' | 'delete_account';
type MailPurpose = AccountPurpose | 'register_buyer';
export type MailJob = { id: string; purpose: MailPurpose; email: string; codeHash: string };

export function accountMailConfig() {
  const { ACCOUNT_ACTION_SECRET: secret, ACCOUNT_EMAIL_FROM: from, RESEND_API_KEY: apiKey } = process.env;
  if (!secret || !/^[a-f0-9]{64}$/i.test(secret) || !from?.trim() || !apiKey?.trim()) return;
  return { secret: Buffer.from(secret, 'hex'), from, apiKey };
}

type MailConfig = NonNullable<ReturnType<typeof accountMailConfig>>;

export function accountCode(id: string, purpose: MailPurpose, secret: Buffer) {
  return createHmac('sha256', secret).update(`moradk/account/${purpose}/${id}`).digest('base64url');
}

const subjects: Record<MailPurpose, [english: string, arabic: string]> = {
  reset_password: ['reset your password', 'تغيير كلمة المرور'],
  delete_account: ['delete your buyer account', 'حذف حساب المشتري'],
  register_buyer: ['confirm your buyer registration', 'تأكيد تسجيل حساب المشتري'],
};

@Injectable()
export class AccountMail {
  async deliver({ id, purpose, email, codeHash }: MailJob, config: MailConfig) {
    const code = accountCode(id, purpose, config.secret);
    try {
      if (sha256(code) !== codeHash) throw new Error('Account action key changed');
      await this.send({ id, purpose, email, code }, config);
      return true;
    } catch {
      log('worker', 'warn', 'account_mail.delivery_failed', { actionId: id });
      return false;
    }
  }

  async send(input: { id: string; purpose: MailPurpose; email: string; code: string }, config: MailConfig) {
    const [action, arabic] = subjects[input.purpose];
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(5000),
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        'Content-Type': 'application/json',
        'Idempotency-Key': `moradk-account/${input.id}`,
      },
      body: JSON.stringify({
        from: config.from,
        to: [input.email],
        subject: `MORADK · ${arabic}`,
        text: `رمز ${arabic} في مورادك:\n\n${input.code}\n\nThe code to ${action} is above. Copy it into the MORADK form within 15 minutes. Ignore this email if you did not request the change.\nانسخ الرمز في نموذج مورادك خلال ١٥ دقيقة. تجاهل الرسالة لو لم تطلب الإجراء.`,
      }),
    });
    await response.body?.cancel();
    if (!response.ok) throw new Error('Account email delivery failed');
  }
}
