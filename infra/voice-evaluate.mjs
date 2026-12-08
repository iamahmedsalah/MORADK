import { readFile, realpath } from 'node:fs/promises';
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

const transcriptionDeadline = 45000;
const maximumWaveSize = 480044;

function words(value) {
  return value
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[أإآٱ]/gu, 'ا')
    .replace(/ى/gu, 'ي')
    .replace(/[\p{M}ـ]/gu, '')
    .replace(/[٠-٩۰-۹]/gu, (digit) => String('٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹'.indexOf(digit) % 10))
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
}

function editDistance(reference, hypothesis) {
  let previous = Array.from({ length: hypothesis.length + 1 }, (_, index) => index);
  for (const [row, word] of reference.entries()) {
    const next = [row + 1];
    for (const [column, token] of hypothesis.entries()) {
      next.push(Math.min(next[column] + 1, previous[column + 1] + 1, previous[column] + Number(token !== word)));
    }
    previous = next;
  }
  return previous[hypothesis.length];
}

export function scoreVoiceClip(clip, transcript, lines, report) {
  const reference = words(clip.transcript);
  report.referenceWords += reference.length;
  const errors = editDistance(reference, words(transcript));
  report.wordErrors += errors;
  report.clipsWithWordErrors += Number(errors > 0);
  report.referenceItems += clip.items.length;
  report.extraLines += Math.max(0, lines.length - clip.items.length);
  for (const [index, item] of clip.items.entries()) {
    const line = lines[index];
    if (!line) continue;
    if (line.candidates.slice(0, 5).some(({ id }) => id === item.productId)) report.productHitsAt5 += 1;
    if (item.quantity === line.quantity && item.unit === line.unit) report.exactQuantities += 1;
    if (item.quantity === line.quantity && item.unit === line.unit && line.candidates[0]?.id === item.productId) {
      report.exactFirstItems += 1;
    }
  }
}

async function readWave(root, name) {
  const path = await realpath(resolve(root, name));
  const child = relative(root, path);
  if (!child || isAbsolute(child) || child === '..' || child.startsWith(`..${sep}`))
    throw new Error('Clip outside the evaluation directory');
  const data = await readFile(path);
  if (
    data.length <= 44 ||
    data.length > maximumWaveSize ||
    data.length % 2 ||
    data.toString('ascii', 0, 4) !== 'RIFF' ||
    data.toString('ascii', 8, 16) !== 'WAVEfmt ' ||
    data.readUInt16LE(20) !== 1 ||
    data.readUInt16LE(22) !== 1 ||
    data.readUInt32LE(24) !== 16000 ||
    data.readUInt16LE(34) !== 16 ||
    data.toString('ascii', 36, 40) !== 'data' ||
    data.readUInt32LE(40) !== data.length - 44
  ) {
    throw new Error('Use canonical mono PCM WAV at 16 kHz, up to 15 seconds');
  }
  return data;
}

async function transcribe(profile, wav, origin, accessToken) {
  const url = new URL('/api/v1/catalog/voice-transcription', origin);
  url.searchParams.set('provider', profile.engine);
  if (profile.mode) url.searchParams.set('mode', profile.mode);
  const response = await fetch(url, {
    method: 'POST',
    signal: AbortSignal.timeout(transcriptionDeadline),
    redirect: 'error',
    body: wav,
    headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'audio/wav' },
  });
  const result = await response.json();
  if (response.status === 422 && result.code === 'VOICE_TRANSCRIPT_EMPTY') return { transcript: '' };
  if (!response.ok || typeof result.transcript !== 'string') throw new Error('Voice evaluation request failed');
  return result;
}

function validate(manifest) {
  if (
    !Array.isArray(manifest.profiles) ||
    !manifest.profiles.length ||
    !Array.isArray(manifest.clips) ||
    !manifest.clips.length
  ) {
    throw new Error('Provide profiles and labeled clips');
  }
  const profiles = new Set();
  for (const { id, engine, mode } of manifest.profiles) {
    if (
      typeof id !== 'string' ||
      !/^[a-z0-9-]{1,40}$/.test(id) ||
      profiles.has(id) ||
      !['deepgram', 'groq'].includes(engine) ||
      (mode !== undefined && mode !== 'egyptian_arabic' && (engine !== 'deepgram' || mode !== 'multilingual'))
    ) {
      throw new Error('Invalid evaluation profile');
    }
    profiles.add(id);
  }
  const speakers = new Map();
  for (const { speaker, split, file, transcript, items } of manifest.clips) {
    if (
      typeof speaker !== 'string' ||
      !speaker.trim() ||
      !['dev', 'test'].includes(split) ||
      typeof file !== 'string' ||
      typeof transcript !== 'string' ||
      !Array.isArray(items) ||
      (speakers.has(speaker) && speakers.get(speaker) !== split)
    )
      throw new Error('Invalid clip or speaker shared across splits');
    for (const item of items) {
      if (
        !/^[0-9a-f-]{36}$/i.test(item.productId) ||
        !Number.isInteger(item.quantity) ||
        item.quantity < 1 ||
        !['carton', 'bag', 'bundle', 'box', 'bottle', 'piece'].includes(item.unit)
      )
        throw new Error('Invalid labeled product, quantity or pack');
    }
    speakers.set(speaker, split);
  }
}

export async function evaluateVoice(file, flags, env = process.env) {
  const path = await realpath(file);
  const source = await readFile(path, 'utf8');
  let manifest;
  try {
    manifest = JSON.parse(source);
  } catch {
    throw new Error('The evaluation manifest must contain valid JSON');
  }
  validate(manifest);
  if (!flags.includes('--allow-cloud')) throw new Error('Cloud evaluation requires --allow-cloud and clip consent');
  const split = flags.includes('--dev') ? 'dev' : 'test';
  const clips = manifest.clips.filter((clip) => clip.split === split && clip.consentCloud === true);
  if (!clips.length) throw new Error('The selected split has no eligible evaluation clips');
  const origin = new URL(env.MORADK_VOICE_API_ORIGIN ?? 'http://127.0.0.1:4000');
  if (
    !['http:', 'https:'].includes(origin.protocol) ||
    !['127.0.0.1', 'localhost', '[::1]'].includes(origin.hostname) ||
    origin.username ||
    origin.password ||
    !env.MORADK_VOICE_ACCESS_TOKEN
  )
    throw new Error('Set a loopback API origin and approved test buyer token');
  const probe = await fetch(new URL('/api/v1/me', origin), {
    signal: AbortSignal.timeout(5000),
    redirect: 'error',
    headers: { Authorization: `Bearer ${env.MORADK_VOICE_ACCESS_TOKEN}` },
  });
  if (!probe.ok) throw new Error('Could not authenticate the evaluation buyer');
  const actor = await probe.json();
  if (actor.role !== 'buyer_staff' || actor.approval !== 'approved') throw new Error('Use an approved test buyer');
  const reports = [];
  for (const profile of manifest.profiles) {
    const report = {
      profile: profile.id,
      clips: clips.length,
      errors: 0,
      empty: 0,
      referenceWords: 0,
      wordErrors: 0,
      clipsWithWordErrors: 0,
      referenceItems: 0,
      productHitsAt5: 0,
      exactQuantities: 0,
      exactFirstItems: 0,
      extraLines: 0,
    };
    const times = [];
    const costs = [];
    for (const clip of clips) {
      let transcript = '';
      let lines = [];
      try {
        const wave = await readWave(dirname(path), clip.file);
        const started = performance.now();
        const result = await transcribe(profile, wave, origin, env.MORADK_VOICE_ACCESS_TOKEN);
        times.push(performance.now() - started);
        transcript = result.transcript;
        if (Number.isFinite(result.estimatedCostUsd)) costs.push(result.estimatedCostUsd);
        if (transcript.length > 400) throw new Error('Transcript exceeds the client contract');
        if (transcript) {
          const response = await fetch(new URL('/api/v1/catalog/voice-search', origin), {
            method: 'POST',
            redirect: 'error',
            signal: AbortSignal.timeout(5000),
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${env.MORADK_VOICE_ACCESS_TOKEN}` },
            body: JSON.stringify({ transcript }),
          });
          if (!response.ok) throw new Error('Catalog evaluation failed');
          const result = await response.json();
          if (!Array.isArray(result.lines)) throw new Error('Unexpected catalog evaluation response');
          lines = result.lines;
        } else report.empty += 1;
      } catch {
        report.errors += 1;
      }
      scoreVoiceClip(clip, transcript, lines, report);
    }
    times.sort((a, b) => a - b);
    reports.push({
      ...report,
      wordErrorRate: report.referenceWords ? report.wordErrors / report.referenceWords : null,
      productRecallAt5: report.referenceItems ? report.productHitsAt5 / report.referenceItems : null,
      quantityAndUnitAccuracy: report.referenceItems ? report.exactQuantities / report.referenceItems : null,
      p50Ms: times.length ? Math.round(times[Math.ceil(times.length * 0.5) - 1]) : null,
      p95Ms: times.length ? Math.round(times[Math.ceil(times.length * 0.95) - 1]) : null,
      estimatedCostUsd: costs.length ? Number(costs.reduce((total, cost) => total + cost, 0).toFixed(6)) : null,
      estimatedCostClips: costs.length,
    });
  }
  return { split, cloudConsentOnly: true, reports };
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try {
    const [file, ...flags] = process.argv.slice(2);
    if (!file || flags.some((flag) => !['--dev', '--allow-cloud'].includes(flag))) {
      throw new Error('Usage: pnpm voice:evaluate <manifest.json> [--dev] [--allow-cloud]');
    }
    console.log(JSON.stringify(await evaluateVoice(file, flags), null, 2));
  } catch (error) {
    // Always redact request details, recordings and authentication values from terminal output.
    console.error(
      error instanceof Error && !('code' in error) ? error.message : 'Could not read or run the evaluation input',
    );
    process.exitCode = 1;
  }
}
