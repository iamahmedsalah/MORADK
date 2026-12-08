export const voiceSeconds = 15;
export const voiceSampleRate = 16000;
export const voicePcmLimit = voiceSeconds * voiceSampleRate * 2;

export function voiceWave(pcm: Uint8Array) {
  if (!pcm.length || pcm.length > voicePcmLimit || pcm.length % 2 !== 0) throw new RangeError('Invalid PCM length');
  const wav = new ArrayBuffer(44 + pcm.length);
  const header = new DataView(wav);
  header.setUint32(0, 0x52494646); // RIFF
  header.setUint32(4, wav.byteLength - 8, true);
  header.setUint32(8, 0x57415645); // WAVE
  header.setUint32(12, 0x666d7420); // fmt
  header.setUint32(16, 16, true);
  header.setUint16(20, 1, true);
  header.setUint16(22, 1, true);
  header.setUint32(24, voiceSampleRate, true);
  header.setUint32(28, voiceSampleRate * 2, true);
  header.setUint16(32, 2, true);
  header.setUint16(34, 16, true);
  header.setUint32(36, 0x64617461); // data
  header.setUint32(40, pcm.length, true);
  new Uint8Array(wav, 44).set(pcm);
  return wav;
}
