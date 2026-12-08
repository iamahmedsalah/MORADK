import type { Metadata } from 'next';

import { AccountRequest } from '../account-request';

export const metadata: Metadata = {
  title: 'تغيير كلمة المرور | MORADK',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

export default function PasswordRecovery() {
  return <AccountRequest deleting={false} />;
}
