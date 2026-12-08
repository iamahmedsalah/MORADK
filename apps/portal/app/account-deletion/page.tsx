import type { Metadata } from 'next';

import { AccountRequest } from '../account-request';

export const metadata: Metadata = {
  title: 'حذف حساب المشتري | MORADK',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

export default function AccountDeletion() {
  return <AccountRequest deleting />;
}
