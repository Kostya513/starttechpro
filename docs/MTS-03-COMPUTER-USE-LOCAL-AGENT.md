# MTS-03 — Computer Use Engine, Local Agent и OS Adapters

Версия: 1.0-draft | Дата: 18.12.2026

## 1. Цель и границы

Определить встроенный локальный исполнительный контур единой экосистемы StartTechPro. Computer Use Engine и Local Agent — не отдельное приложение или самостоятельный продукт, а функциональные компоненты общей архитектуры StartTechPro, управляемые общими Identity, Workspace, Task Runtime, Policy, Approval и Audit contracts. Local Agent — ограниченный исполнитель, а не универсальный удалённый администратор. Гибридный Local Agent + Computer Use входит в первый проверяемый рабочий вертикальный сценарий. Первый desktop target выбирается после технического spike и оценки доступности API/Accessibility; поддержка всех ОС одновременно не заявляется.

## 2. Компоненты Local Agent

- Agent Core: lifecycle, config, version, health, update state.
- Device Identity: ключ устройства, регистрация, ротация и revoke.
- Device Discovery: ОС, версия, архитектура, доступные capabilities.
- OS Adapter: platform-specific API.
- App Discovery: разрешённый перечень приложений и capabilities.
- Screen Capture: только при явном разрешении и индикаторе активной сессии.
- UI Inspector: accessibility tree прежде чем применять computer vision.
- Input Controller: клавиатура/мышь/окна через allowlisted actions.
- Browser Controller: browser automation в отдельном профиле/контексте.
- File Controller: операции в разрешённых каталогах.
- Terminal Controller: выключен по умолчанию; типизированные команды и sandbox, никакого произвольного shell.
- Permission Manager: локальные grants и пользовательские подтверждения.
- Action Validator: schema, path allowlist, command allowlist, risk classification.
- Result Verifier: проверка фактического состояния после действия.
- Sync Engine: безопасная синхронизация событий и артефактов.

## 3. Предпочтение способов управления

1. Официальный API приложения/сервиса.
2. OS API / native automation interface.
3. Accessibility API.
4. Браузерная автоматизация.
5. Computer vision.
6. Визуальная эмуляция ввода — последний резерв.

Не обходить системные разрешения, sandbox, consent dialogs или механизмы защиты ОС.

## 4. Регистрация и доверие устройства

1. Пользователь начинает pairing в авторизованном интерфейсе.
2. Агент генерирует device key локально.
3. Сервер выдаёт одноразовый короткоживущий pairing challenge.
4. Пользователь подтверждает устройство и его capabilities.
5. Устройство получает ограниченную идентичность и policy bundle.
6. Heartbeat и attestation/health report поддерживают статус.
7. При revoke сервер прекращает выдачу команд; агент блокирует локальные grants и удаляет сессию.

Устройство не считается подключённым только по факту установки агента.

## 5. Command protocol

Каждая команда включает:
- command_id, task_id, device_id, schema_version;
- action type и validated arguments;
- requested grant / policy reference;
- issued_at, expires_at, nonce, idempotency_key;
- required confirmation level;
- expected postcondition;
- audit correlation ID.

Агент проверяет подпись/подлинность, TTL, nonce, устройство, локальную политику и аргументы. Неизвестные команды отклоняются. Повторная команда с тем же idempotency key не повторяет внешний эффект.

## 6. Permission model

Облачная policy и локальная policy должны обе разрешать действие. Пользовательские разрешения ограничиваются каталогом, файлом/папкой, приложением, устройством, временем и типом операции.

Screen capture, microphone, camera, clipboard, keylogging-like capture и sensitive directories требуют отдельного явного consent и видимого состояния. Скрытое наблюдение запрещено.

L1 read, L2 prepare, L3 bounded execute, L4 critical confirmation. Нельзя выводить полномочия из режима «Autonomous» без конкретного grant.

## 7. File and terminal safety

- Path canonicalization и защита от traversal/symlink escape.
- Разрешённые корневые каталоги.
- Запрет доступа к credential stores, system directories и приватным данным без отдельной политики.
- Atomic write/temporary file + verification.
- Удаление/перезапись — отдельный approval.
- Terminal execution по умолчанию disabled; позже — изолированный sandbox, фиксированный набор команд, resource limits и полный audit.
- Никаких команд, собранных напрямую из текста модели без schema validation.

## 8. Computer Use loop

Observe → Interpret → Propose action → Policy check → Approval if needed → Execute → Observe again → Verify postcondition → Record evidence. Если состояние не соответствует ожидаемому, остановить цепочку или перепланировать; не продолжать на предположении.

## 9. Platform support

- Windows, macOS, Linux: отдельные adapters, capabilities и тестовые матрицы.
- Android: только разрешённые Android APIs/Accessibility и пользовательские grants; ограничения фонового исполнения отражаются явно.
- iOS: ограниченная интеграция через доступные системные механизмы, share/action extensions, shortcuts и явные подтверждения; не обещать универсальное управление UI и файлами.
- Web: основной control plane, но не эквивалент локального агента.

## 10. Update, recovery, emergency stop

Обновления подписаны, staged и rollback-capable. Агент поддерживает watchdog и безопасное восстановление. Emergency stop прекращает выдачу новых задач, отменяет pending commands, просит активный исполнитель остановиться и локально блокирует новые действия до повторной авторизации. Нельзя обещать остановку операции, которую ОС/внешнее приложение уже необратимо завершило.

## 11. Приёмка MTS-03

Дополнительное условие интеграции: Local Agent регистрируется в общей экосистеме StartTechPro и привязывается к Principal/Account/Workspace через серверно проверенную membership/policy; отдельные CONNECTOR users, accounts, workspace или автономный backend не создаются. Первый hybrid E2E должен пройти от общей задачи StartTechPro до локального ограниченного действия, проверки результата и записи evidence в общий task timeline/audit.

- Нельзя выполнить неизвестную/просроченную/повторную команду.
- Revoke блокирует дальнейшее исполнение.
- Локальная политика не обходится серверным grant.
- File controller не выходит за разрешённые каталоги.
- Каждое действие имеет before/after evidence и audit record.
- Emergency stop проверен на queued, running и disconnected состояниях.
- Поддержка каждой ОС подтверждена отдельным тестовым набором.
