import type { ConfigContext, ExpoConfig } from 'expo/config';

export default ({ config }: ConfigContext): ExpoConfig => {
  const iosClientId = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID?.trim();
  const reverseScheme = iosClientId?.split('.').reverse().join('.');
  if (!reverseScheme) return config;

  return {
    ...config,
    plugins: [...(config.plugins ?? []), ['react-native-nitro-google-signin', { iosUrlScheme: reverseScheme }]],
  };
};
