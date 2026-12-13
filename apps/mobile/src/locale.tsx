import { ApiError, cairoTime, egp, errorMessage, stateName, unitName } from '@moradk/api-client';
import { getLocales } from 'expo-localization';
import * as SecureStore from 'expo-secure-store';
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { StartupLoading } from './brand-loading';
import { englishErrors, messages } from './messages';

export type Language = 'ar' | 'en';
type PluralCategory = 'zero' | 'one' | 'two' | 'few' | 'many' | 'other';

const preference = 'moradk.language.v1';
const englishStates: typeof stateName = {
  placed: 'Awaiting supplier',
  accepted: 'Accepted',
  preparing: 'Preparing',
  dispatched: 'Out for delivery',
  delivered: 'Delivered',
  rejected: 'Rejected',
  cancelled: 'Cancelled',
};

const englishUnits: Record<string, readonly [singular: string, plural: string]> = {
  carton: ['carton', 'cartons'],
  bundle: ['bundle', 'bundles'],
  bag: ['bag', 'bags'],
  box: ['box', 'boxes'],
  bottle: ['bottle', 'bottles'],
  piece: ['piece', 'pieces'],
};

const isLanguage = (value: unknown): value is Language => value === 'ar' || value === 'en';

// Wrap interpolated values in Unicode FSI/PDI isolates so LTR/RTL text does not bleed.
export const isolate = (value: string) => `\u2068${value}\u2069`;

function selectPlural(value: number, english: boolean): PluralCategory {
  const abs = Math.abs(value);
  if (english) return abs === 1 ? 'one' : 'other';
  if (abs === 0) return 'zero';
  if (abs === 1) return 'one';
  if (abs === 2) return 'two';
  if (Number.isInteger(abs)) {
    const mod100 = abs % 100;
    if (mod100 >= 3 && mod100 <= 10) return 'few';
    if (mod100 >= 11 && mod100 <= 99) return 'many';
  }
  return 'other';
}

function languageTools(language: Language) {
  const english = language === 'en';
  const locale = english ? 'en-EG' : 'ar-EG';
  const decimals = new Intl.NumberFormat(locale);
  const percentages = new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 2 });
  const number = (value: number) => decimals.format(value);

  return {
    language,
    direction: (english ? 'ltr' : 'rtl') as 'ltr' | 'rtl',
    t: (key: keyof typeof messages, values: Record<string, string> = {}) =>
      messages[key][english ? 1 : 0].replace(/\{(\w+)\}/g, (slot, name: string) =>
        values[name] === undefined ? slot : isolate(values[name]),
      ),
    number,
    percent: (fraction: number) => percentages.format(fraction),
    amount: (minor: number) => egp(minor, locale),
    date: (value: string) => cairoTime(value, 'Africa/Cairo', locale),
    dayCount: (days: number) => {
      const form = selectPlural(days, english);
      if (english) return `${number(days)} ${form === 'one' ? 'day' : 'days'}`;
      if (form === 'one') return 'يوم واحد';
      if (form === 'two') return 'يومين';
      if (form === 'few') return `${number(days)} أيام`;
      if (form === 'many') return `${number(days)} يومًا`;
      return `${number(days)} يوم`;
    },
    unit: (code: string, count = 1) => {
      if (!english) return unitName[code] ?? code;
      const forms = englishUnits[code];
      if (!forms) return code;
      return forms[Math.abs(count) === 1 ? 0 : 1];
    },
    orderState: (state: keyof typeof stateName) => (english ? englishStates : stateName)[state],
    problem: (error: unknown) => {
      if (!english) return errorMessage(error);
      if (error instanceof ApiError) return englishErrors[error.code] ?? 'Could not complete the action. Try again.';
      return 'Check your connection and try again.';
    },
  };
}

type LocaleValue = ReturnType<typeof languageTools> & {
  changeLanguage: (next: Language) => Promise<void>;
};

const LocaleContext = createContext<LocaleValue | null>(null);

export function LocaleProvider({ children }: { children: ReactNode }) {
  const [language, setLanguage] = useState<Language>();
  const [fallback] = useState<Language>(() => {
    const preferred = getLocales().find(({ languageCode }) => isLanguage(languageCode));
    return preferred?.languageCode === 'en' ? 'en' : 'ar';
  });

  useEffect(() => {
    let mounted = true;

    void SecureStore.getItemAsync(preference)
      .catch(() => null)
      .then((stored) => {
        if (mounted) setLanguage(isLanguage(stored) ? stored : fallback);
      });

    return () => {
      mounted = false;
    };
  }, [fallback]);

  const value = useMemo<LocaleValue | null>(() => {
    if (!language) return null;
    return {
      ...languageTools(language),
      async changeLanguage(next: Language) {
        if (next === language) return;
        await SecureStore.setItemAsync(preference, next);
        setLanguage(next);
      },
    };
  }, [language]);

  if (!value) return <StartupLoading label={messages.loading[fallback === 'en' ? 1 : 0]} />;
  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
}

export function useLocale() {
  const locale = useContext(LocaleContext);
  if (!locale) throw new Error('Missing MORADK locale');
  return locale;
}
