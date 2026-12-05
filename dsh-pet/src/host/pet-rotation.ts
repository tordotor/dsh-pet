/**
 * Ротация видимых питомцев: раз в минуту показывает следующего по кругу.
 *
 * Смена display перезапускает desktop-helper (requestRestart внутри setPetDisplay),
 * поэтому чаще раза в минуту окно не живёт. Список берём из merged-конфига:
 * порядок стабилен, новые паки подхватываются без перезапуска.
 * @module dsh-pet/src/host/pet-rotation
 */
import { findPetInstance, readAllConfig, saveUserConfig } from './config.ts';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolveConfigLayer } from './routes/config/layer.ts';
import type { PetRouteDeps } from './routes/types.ts';
import { setPetDisplay } from './routes/config/display.ts';

const ROTATE_MS = 60_000;

type RotationLog = { info(message: string): void; warn(message: string): void };

/** Переносит position на целевого питомца: новый персонаж появляется там же, где стоял предыдущий. */
async function writePetPosition(
  deps: PetRouteDeps,
  log: RotationLog,
  id: string,
  position: unknown,
): Promise<void> {
  try {
    const merged = readAllConfig(deps.configPaths);
    const hit = findPetInstance(merged, id);
    if (!hit) return;
    const resolved = resolveConfigLayer(deps, hit.entry);
    if (!resolved.ok) return;
    const layerPets = Array.isArray(hit.conf.pets) ? (hit.conf.pets as Record<string, unknown>[]) : [];
    const pets = layerPets.map((p) => (String(p.id) === id ? { ...p, position } : p));
    const clean = saveUserConfig({ pets }, resolved.layer.existing);
    if (!clean) return;
    await mkdir(resolved.layer.dir, { recursive: true });
    await writeFile(resolved.layer.path, JSON.stringify(clean, null, 2), 'utf8');
  } catch (e) {
    log.warn(`[dsh-pet] не удалось перенести позицию: ${e instanceof Error ? e.message : String(e)}`);
  }
}

/** Запускает таймер ротации; возвращает остановку (для тестов и dispose). */
export function startPetRotation(deps: PetRouteDeps, log: RotationLog): () => void {
  let cursor = 0;
  const input = (id: string, display: string) => ({
    url: new URL('http://127.0.0.1/dsh-pet-7340/pet-display'),
    rest: 'pet-display',
    method: 'POST',
    body: JSON.stringify({ id, display }),
  });
  const tick = async () => {
    try {
      const merged = readAllConfig(deps.configPaths);
      const pets = Object.values(merged).flatMap((c) =>
        Array.isArray(c.pets) ? (c.pets as Record<string, unknown>[]) : [],
      );
      const ids = pets.map((p) => String(p.id)).filter(Boolean);
      if (ids.length < 2) return;
      const target = ids[cursor++ % ids.length];
      const current = pets.find((p) => String(p.id) !== target && String(p.display ?? 'none') !== 'none');
      if (current?.position) await writePetPosition(deps, log, target, current.position);
      for (const p of pets) {
        const id = String(p.id);
        if (id !== target && String(p.display ?? 'none') !== 'none') {
          await setPetDisplay(deps, input(id, 'none'));
        }
      }
      await setPetDisplay(deps, input(target, 'both'));
      log.info(`[dsh-pet] ротация питомцев: ${target}`);
    } catch (e) {
      log.warn(`[dsh-pet] ротация не удалась: ${e instanceof Error ? e.message : String(e)}`);
    }
  };
  const timer = setInterval(() => void tick(), ROTATE_MS);
  return () => clearInterval(timer);
}
