/**
 * Локальное распознавание через Hermes: тот же faster-whisper, что настроен в
 * `stt.local` (модель small, language ru, CPU/int8). Аудио не покидает машину.
 *
 * Реализация не импортирует Python-модули: она запускает Hermes venv и просит
 * `speech.transcription.transcriber.transcribe_audio` распознать временный WAV.
 * @module dsh-pet/src/host/voice/builtin-hermes-asr
 */
import { execFile } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { registerSpeechProvider, resolveSpeechProvider } from './speech-registry.ts';
import { SpeechUnavailableError, type SpeechProvider } from './speech-types.ts';

/** id провайдера в конфиге (`speechProvider: hermes`). */
export const HERMES_ASR_PROVIDER_ID = 'hermes';

const PY_CODE = [
  'import os, sys',
  "root = os.environ.get('HERMES_AGENT_ROOT') or os.path.join(os.environ.get('LOCALAPPDATA', ''), 'hermes', 'hermes-agent')",
  'sys.path.insert(0, root)',
  'from speech.transcription.transcriber import transcribe_audio',
  "r = transcribe_audio(sys.argv[1], source='dsh-pet')",
  "if not r.get('success'):",
  "    sys.stderr.write(str(r.get('error') or 'transcription failed'))",
  '    sys.exit(1)',
  "sys.stdout.write(r.get('transcript', '') or '')",
].join('\n');

function pythonPath(): string {
  const explicit = process.env.HERMES_PYTHON;
  if (explicit) return explicit;
  const local = process.env.LOCALAPPDATA ?? '';
  return join(local, 'hermes', 'hermes-agent', 'venv', 'Scripts', 'python.exe');
}

/** 识别实现；能力缺失（нет venv/модуля）→ `unsupported`, сбой распознавания → ошибка. */
export function createHermesAsrProvider(): SpeechProvider {
  return {
    id: HERMES_ASR_PROVIDER_ID,
    name: 'Hermes (faster-whisper)',
    timeoutMs: 120_000,
    async transcribe({ audio, signal }) {
      if (!audio.length) return '';
      let dir: string;
      try {
        dir = await mkdtemp(join(tmpdir(), 'dsh-pet-asr-'));
      } catch (error) {
        throw new SpeechUnavailableError(`hermes asr temp dir failed: ${String(error)}`);
      }
      const file = join(dir, 'speech.wav');
      try {
        await writeFile(file, audio);
        return await new Promise<string>((resolve, reject) => {
          execFile(
            pythonPath(),
            ['-c', PY_CODE, file],
            { timeout: 120_000, signal, windowsHide: true, maxBuffer: 1 << 20 },
            (error, stdout, stderr) => {
              if (error) {
                reject(new Error(`hermes asr: ${String(stderr || error.message).trim()}`));
                return;
              }
              resolve(String(stdout).trim());
            },
          );
        });
      } finally {
        await rm(dir, { recursive: true, force: true });
      }
    },
  };
}

/** Регистрирует провайдер один раз; повторный вызов ничего не делает. */
export function ensureHermesAsrProvider(): void {
  if (resolveSpeechProvider(HERMES_ASR_PROVIDER_ID)) return;
  registerSpeechProvider(createHermesAsrProvider());
}
