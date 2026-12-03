# dsh-pet — русская ветка

Форк [PC2005-cloud/dsh-pet](https://github.com/PC2005-cloud/dsh-pet) версии **0.4.10**, ветка `ru`.
Цель — полностью русский интерфейс и речь без китайских подписей.

## Что уже переведено

- Контекстное меню: 13 пунктов (`src/shared/menu/catalog.ts`).
- Названия мемов: 25 подписей (`src/shared/menu/memes.ts`).
- Категории действий и группы событий (`src/shared/menu/tree.ts`).
- 114 имён анимаций (`ANIM_LABELS` в `src/shared/menu/tree.ts`).
- Голоса Edge TTS: Светлана (по умолчанию), Дария, Дмитрий (`src/host/voice/voices.ts`).

## Что переводится отдельно (пока не в git)

Standalone-страница `/standalone-ai/` и Electron-helper собираются из `lib/*.js` и
`runtime/electron-helper/*.js`; их русские строки накатываются патчем после сборки.
При обновлении upstream патч нужно применять повторно. Перенос этих строк в `src` — следующий шаг.

## Сборка

```bash
pnpm install --frozen-lockfile
npm run bundle
npm run build:desktop-core
```

`lib/` и `runtime/electron-helper/shared-core.js` — артефакты сборки, в git не входят.

## Установка в Hermes (Windows)

1. `hermes dsh-pet stop`
2. Заменить `<HERMES_HOME>/plugin-data/dsh-pet/runtime/node_modules/dsh-pet` собранным пакетом.
3. Накатить русский патч страницы/helper.
4. `hermes dsh-pet start`, проверить `/health` (версия) и `/standalone-ai/`.

## Синхронизация с upstream

```bash
git fetch upstream
git rebase upstream/main
```

Конфликты вероятны в `src/shared/menu/*` и `src/host/voice/voices.ts` — там наши правки.

## Лицензия

Код — MIT. Материалы dsh-pet — CC BY-NC-SA 4.0. Персонажи (в т.ч. Нэчжа) — IP правообладателей,
для личного использования; публикация пакета требует проверки прав.
