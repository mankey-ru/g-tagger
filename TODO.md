# TODO

- [3] **ПЕРВЫЙ ПРИОРИТЕТ.** Протестировать, отревьюить и закоммитить незакоммиченный WIP (на 2026-10-09 лежит
  в index и working tree): `src/main.ts` (переименование stats, `request_delay`, рефакторинг
  `getAllKindsOfNames`, `fixWin1251` для album и т.д.), `src/string-utils.ts`, `src/types/global.d.ts`,
  `src/index.ts`, `src/copy-notfound.ts`, `package.json`, `test/*.test.ts`. Продумать тесты: что покрыто
  `test/fixWin1251.test.ts` и `test/normalizeTitle.test.ts`, чего не хватает. Заодно решить судьбу
  `.lnk`-ярлыков, `tmp/`, `src/.npmrc`, `mcps/`, `g-tagger.code-workspace` (коммитить или в `.gitignore`).
- [6] После одного прохода по большой коллекции удалить из `src/main.ts` временную очистку `TRSN`/`COMM`
  (блок `TEMPORARY` в `tagsToUpdate`) и строку про неё в README.
- [10] Запасной поиск по одному артисту с проверкой треклиста (`findMatchingTrack`) - для названий, где е/ё есть
  в каждом слове (например, "Серебряный ребенок"): стадия 5.0 из пункта 9 их пропускает. Discogs отдаёт много
  релизов артиста, поэтому ограничить число проверяемых релизов. См. TODO в `src/discogs-search.ts` про `qValue`.

# DONE

- [1] ~~Кастомные теги `gtagger_version` и `gtagger_stage` в файл не пишутся: node-id3 молча отбрасывает
  ключи, которые не являются алиасом и не являются 4-символьным frame ID
  (`node_modules/node-id3/src/ID3Helpers.js`, проверка `frameIdentifier.length !== 4`).
  Перевести их на `TXXX` через `userDefinedText: [{ description: 'GTAGGER_VERSION', value }]`.
  Заодно починить `areTagsEqual` в `src/main.ts`: сейчас он сравнивает с ключами, которых `ID3.read()`
  никогда не вернёт (`gtagger_stage`, `country`), поэтому файл перезаписывается при каждом прогоне.
  Сравнивать нужно реальные frames, в том числе элементы `userDefinedText` по `description`.~~ Сделано: версия и stage - в JSON `TXXX:GTAGGER`.
- [2] ~~Версия g-tagger не видна в Windows Explorer, хотя комментарий в `src/main.ts` (над `tagsToUpdate`) утверждает
  обратное. Проверено чтением Shell properties тестового файла: Explorer не показывает ни `COMM`
  (`comment: { text, language: 'eng' }`, как пишет node-id3), ни `TRSN` (`internetRadioName`).
  Разобраться, почему Explorer не видит `COMM`: пустой `shortText`, другой `language`, кодировка текста.
  Если не выйдет - перенести версию в frame, который Explorer показывает (см. таблицу в README),
  и поправить комментарий в коде и README.~~ Сделано: версия в `TCOP` (Copyright).
- [4] ~~**ВТОРОЙ ПРИОРИТЕТ.** В URL remote `origin` открытым текстом лежит GitHub token (виден в `git remote -v`
  и `.git/config`). Отозвать токен на GitHub (Settings -> Developer settings -> Personal access tokens),
  затем `git remote set-url origin https://github.com/mankey-ru/g-tagger.git` и авторизоваться через
  Git Credential Manager.~~ Сделано 2026-10-25: URL без токена, push через GCM, токен отозван.
- [5] ~~пофиксить звёздочки в глоб-паттерне~~ Сделано 2026-11-05: `"test/**/*.test.ts"` в кавычках, глоб раскрывает `node --test`.
- [7] ~~Тестовые треки переехали из `D:\GTAGGER_TEST_TRACKS` в `test-tracks/` в корне репо: поправить дефолт `--output` в `src/copy-notfound.ts`, добавить `test-tracks/` в `.gitignore`.~~ Сделано 2026-11-05.
- [8] ~~Убрать хардкод путей из `package.json`: коллекция -> `DEFAULT_MUSIC_DIR` в `.env` (дефолт аргумента `[dir]`), `P:\GTAGGER_TEST_TRACKS` -> `test-tracks`, удалить `start-all`/`dev-all`.~~ Сделано 2026-11-05.
- [9] ~~Бага с ё/е: "Ребенок Рожденный Сиять" не ищется, а "Ребёнок Рождённый Сиять" - да. Discogs сравнивает
  ё и е строго (проверено на API 2026-11-05), а в теге файла они смешаны ("Ребёнок рожденный"), поэтому замена
  ё->е не поможет. Тесты уже есть и помечены `todo` (`test/discogs-search.test.ts`, кейс `yo-mixed-title`).
  Идея фикса: локальные сравнения через ё->е (`findMatchingTrack`), плюс запасной поиск по словам без е/ё
  (`track=сиять` находит релиз 15726928) с проверкой треклиста. После фикса - `npm run record-fixtures`, убрать `todo`.~~ Сделано 2026-11-05: стадия поиска 5.0 (слова без е/ё, только с совпадением трека в треклисте), `findMatchingTrack` сравнивает без учёта ё/е и пунктуации.
- [11] ~~В некоторых треках в тег тайтла попадает расширение, пример: `test-tracks/ТРИЖДЫ ТРИ - АЙ-АЙ-АЙ (1979).mp3`,
  `title = "АЙ-АЙ-АЙ (1979).mp3"`.~~ Сделано 2026-11-05: расширение пришло из источника, не от g-tagger. `removeAudioExtension` в `getAllKindsOfNames` убирает его из тайтла: поиск по тегам находит релиз на стадии 1.0 вместо 2.1, исправленный тайтл пишется обратно в тег.
