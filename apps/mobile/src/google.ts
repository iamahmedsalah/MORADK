import { ApiError, expectData } from '@moradk/api-client';
import { Platform } from 'react-native';

import { nativeDevelopmentClient, session } from './session';

const webClientId = process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID?.trim();
const iosClientId = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID?.trim();
let requestingProof = false;

export const googleAvailable =
  nativeDevelopmentClient && Boolean(webClientId) && (Platform.OS === 'android' || (__DEV__ && Boolean(iosClientId)));

export async function googleProof() {
  if (!googleAvailable || !webClientId || requestingProof) return;
  requestingProof = true;
  try {
    const { GoogleOneTapSignIn, isSuccessResponse, isErrorWithCode, statusCodes } =
      await import('react-native-nitro-google-signin');
    if (Platform.OS === 'android') {
      try {
        await GoogleOneTapSignIn.checkPlayServices();
      } catch (error) {
        if (isErrorWithCode(error) && error.code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE) {
          throw new ApiError('GOOGLE_PLAY_SERVICES_UNAVAILABLE');
        }
        throw error;
      }
    }
    const { nonce } = expectData(await session.publicApi.POST('/auth/google/challenge'));
    GoogleOneTapSignIn.configure({ webClientId, iosClientId, nonce });
    const result = await GoogleOneTapSignIn.presentExplicitSignIn();
    if (result.type === 'cancelled') return;
    if (!isSuccessResponse(result) || !result.data.idToken) throw new ApiError('GOOGLE_CREDENTIAL_INVALID');
    return expectData(
      await session.publicApi.POST('/auth/google/exchange', { body: { nonce, idToken: result.data.idToken } }),
    );
  } finally {
    requestingProof = false;
  }
}

export type GoogleProof = NonNullable<Awaited<ReturnType<typeof googleProof>>>;
