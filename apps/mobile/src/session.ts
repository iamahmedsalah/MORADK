import { ApiError, createSession } from '@moradk/api-client';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

const configuredUrl = process.env.EXPO_PUBLIC_API_URL?.trim() || undefined;
if (!__DEV__ && !/^https:\/\/\S+/i.test(configuredUrl ?? '')) {
  throw new Error('EXPO_PUBLIC_API_URL must be an HTTPS API URL in release builds');
}

const privateIpv4 =
  /^(?:10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3})$/;

function metroLanHost(hostUri?: string) {
  if (!hostUri) return undefined;
  try {
    const host = new URL('http://' + hostUri).hostname;
    return privateIpv4.test(host) ? host : undefined;
  } catch {
    return undefined;
  }
}

const metroHost = __DEV__ ? metroLanHost(Constants.expoConfig?.hostUri) : undefined;
const rawDevPort = Number(process.env.EXPO_PUBLIC_DEV_API_PORT);
const devPort = Number.isInteger(rawDevPort) && rawDevPort >= 1 && rawDevPort <= 65535 ? rawDevPort : 4000;
const fallbackHost = Platform.OS === 'android' ? '10.0.2.2' : '127.0.0.1';
const apiUrl = configuredUrl ?? `http://${metroHost ?? fallbackHost}:${devPort}/api/v1`;

const key = 'moradk.refresh.v1';
const protectedKey = 'moradk.refresh.biometric.v1';
const biometricMarker = 'moradk.biometric.enabled.v1';
const deviceOnly = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };
const protectedStorage = {
  requireAuthentication: true,
  keychainAccessible: SecureStore.WHEN_PASSCODE_SET_THIS_DEVICE_ONLY,
};
export const nativeDevelopmentClient = Constants.executionEnvironment !== ExecutionEnvironment.StoreClient;
export const canUseBiometrics =
  Platform.OS === 'ios' && nativeDevelopmentClient && SecureStore.canUseBiometricAuthentication();
let biometricEnabled = false;
let interactiveSignIn = false;

async function clearBiometric() {
  await SecureStore.deleteItemAsync(protectedKey);
  await SecureStore.deleteItemAsync(biometricMarker);
  biometricEnabled = false;
}

export const demoSignInEnabled =
  __DEV__ &&
  process.env.EXPO_PUBLIC_DEMO_ACCOUNTS === 'true' &&
  /^https?:\/\/(?:localhost|127\.0\.0\.1|10(?:\.\d{1,3}){3}|192\.168(?:\.\d{1,3}){2}|172\.(?:1[6-9]|2\d|3[01])(?:\.\d{1,3}){2})(?=[:/]|$)/i.test(
    apiUrl,
  );

export const session = createSession(apiUrl, {
  async get() {
    return biometricEnabled ? SecureStore.getItemAsync(protectedKey, protectedStorage) : SecureStore.getItemAsync(key);
  },
  async set(value) {
    if (value === null) {
      await SecureStore.deleteItemAsync(key);
      await clearBiometric();
    } else if (biometricEnabled && !interactiveSignIn) {
      // iOS prompts on updating an existing protected item. Rotate by creating a new item.
      await SecureStore.deleteItemAsync(protectedKey);
      await SecureStore.setItemAsync(protectedKey, value, protectedStorage);
    } else {
      await SecureStore.setItemAsync(key, value, deviceOnly);
      if (biometricEnabled) await clearBiometric();
    }
  },
});

if (__DEV__) {
  console.info('[MORADK mobile] API target', configuredUrl ? 'configured' : metroHost ? 'metro-lan' : 'emulator');
  const trace: Parameters<typeof session.api.use>[0] = {
    onRequest({ request, schemaPath }) {
      console.info('[MORADK mobile] request', request.method, schemaPath);
    },
    onResponse({ request, response, schemaPath }) {
      const requestId = response.headers.get('x-request-id');
      const safeId = requestId && /^[0-9a-f-]{36}$/i.test(requestId) ? requestId : undefined;
      console.info('[MORADK mobile] response', request.method, schemaPath, response.status, safeId ?? '');
    },
    onError({ request, schemaPath }) {
      console.info(
        '[MORADK mobile]',
        request.signal.aborted ? 'request cancelled' : 'API unreachable',
        request.method,
        schemaPath,
      );
    },
  };
  session.publicApi.use(trace);
  session.api.use(trace);
}

export async function hasBiometricSession() {
  biometricEnabled = Platform.OS === 'ios' && (await SecureStore.getItemAsync(biometricMarker)) !== null;
  return biometricEnabled;
}

export async function interactiveSession<T>(start: () => Promise<T>) {
  interactiveSignIn = true;
  try {
    return await start();
  } finally {
    interactiveSignIn = false;
  }
}

export async function setBiometricSession(enabled: boolean) {
  if (enabled) {
    if (!canUseBiometrics) throw new ApiError('BIOMETRIC_UNAVAILABLE');
    const { authenticateAsync } = await import('expo-local-authentication');
    const result = await authenticateAsync({ disableDeviceFallback: true });
    if (!result.success) return false;
  }
  await session.storeCurrent(async (refreshToken) => {
    if (enabled) {
      await SecureStore.setItemAsync(protectedKey, refreshToken, protectedStorage);
      try {
        await SecureStore.setItemAsync(biometricMarker, '1', deviceOnly);
        await SecureStore.deleteItemAsync(key);
        biometricEnabled = true;
      } catch (error) {
        await clearBiometric();
        throw error;
      }
    } else {
      await SecureStore.setItemAsync(key, refreshToken, deviceOnly);
      try {
        await clearBiometric();
      } catch (error) {
        await SecureStore.deleteItemAsync(key);
        throw error;
      }
    }
  });
  return true;
}
