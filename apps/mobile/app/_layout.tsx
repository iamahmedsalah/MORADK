import { LocaleProvider as RouterLocaleProvider } from 'expo-router';
import { StatusBar } from 'react-native';

import { Application } from '../src/application';
import { LocaleProvider, useLocale } from '../src/locale';
import { ThemeProvider, useTheme } from '../src/theme';

export default function Layout() {
  return (
    <LocaleProvider>
      <ThemeProvider>
        <Navigation />
      </ThemeProvider>
    </LocaleProvider>
  );
}

function Navigation() {
  const { direction } = useLocale();
  const { dark } = useTheme();
  return (
    <RouterLocaleProvider direction={direction}>
      <StatusBar barStyle={dark ? 'light-content' : 'dark-content'} />
      <Application />
    </RouterLocaleProvider>
  );
}
