/**
 * Путь к Python Hermes, в котором стоит faster-whisper. Hermes ставит venv в
 * `installs/<hash>/environments/<hash>/venv`, поэтому путь ищется, а не
 * хардкодится; `HERMES_PYTHON` перекрывает поиск.
 * @module dsh-pet/src/host/voice/hermes-python
 */
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

/** Возвращает python.exe из venv, где установлен faster_whisper. */
export function resolveHermesPython(): string {
  const explicit = process.env.HERMES_PYTHON;
  if (explicit) return explicit;
  const local = process.env.LOCALAPPDATA ?? '';
  const installs = join(local, 'hermes', 'installs');
  try {
    for (const install of readdirSync(installs)) {
      const envs = join(installs, install, 'environments');
      if (!existsSync(envs)) continue;
      for (const env of readdirSync(envs)) {
        const venv = join(envs, env, 'venv');
        const python = join(venv, 'Scripts', 'python.exe');
        if (existsSync(python) && existsSync(join(venv, 'Lib', 'site-packages', 'faster_whisper'))) {
          return python;
        }
      }
    }
  } catch {
    // Каталога installs нет — ниже вернём старый путь и дадим понятную ошибку.
  }
  return join(local, 'hermes', 'hermes-agent', 'venv', 'Scripts', 'python.exe');
}
