# MTS-01 — Общая архитектура, инфраструктура и технологические границы

Версия: 1.0-draft | Дата: 18.12.2026  
Статус: проект технической спецификации; не является разрешением на подключение внешних сервисов.

## 1. Цель

Определить физические и логические границы CONNECTOR, правила взаимодействия облачной центральной части и локальных исполнителей, инфраструктурные порты, требования к данным и условия будущего выбора поставщика.

## 2. Контекст

CONNECTOR работает поверх существующих ОС, приложений и облачных сервисов. Это не новая ОС и не универсальный удалённый shell. Центральный контур управляет задачами и политиками; локальные агенты предоставляют строго ограниченные capabilities; UI отображает состояние и собирает решения человека.

StartTechPro остаётся существующей экосистемой с публичным сайтом, клиентским пространством, внутренней операционной панелью и финансовыми/проектными процессами. CONNECTOR предоставляет им общее интеллектуальное ядро по мере миграции.

## 3. Архитектурные слои

1. Experience: Web, Portal, Internal, позже desktop/mobile clients.
2. API Edge: versioned REST, realtime events, rate limiting, request identity.
3. Application Core: users, workspaces, projects, tasks, approvals, policies.
4. Intelligence: AI Engine, Model Router, Agent Runtime, Orchestrator.
5. Execution Gateway: typed tool contracts, cloud integrations, device gateway.
6. Data: relational records, object artifacts, event/outbox, search/index, memory.
7. Infrastructure adapters: identity, database, object storage, queue, secrets, telemetry, model providers.
8. Local runtime: agent core, OS adapters, controllers, local policy, verifier.

## 4. Обязательные внутренние порты

- IdentityPort: authenticate, refresh, revoke, service identity.
- AuthorizationPort: authorize(subject, action, resource, context).
- RepositoryPort: transactions, tenant scoping, optimistic concurrency.
- ObjectStoragePort: upload/download metadata, versioning, retention.
- QueuePort: enqueue, ack, retry, dead-letter, visibility timeout.
- RealtimePort: publish/subscribe typed events.
- SecretReferencePort: issue/revoke references; never expose raw secrets to UI.
- ModelProviderPort: capabilities, structured output, streaming, usage, cancellation.
- IntegrationPort: authorize, execute typed operation, health, disconnect.
- DeviceGatewayPort: register, heartbeat, deliver command, revoke, report.
- ObservabilityPort: traces, metrics, structured logs.

Порты принадлежат доменному/application слою; адаптеры — инфраструктурному. UI не импортирует SDK провайдера.

## 5. Данные и tenancy

Все пользовательские сущности имеют owner/account scope. Организационные сценарии требуют Account + Membership + Role/Policy, а не только user_id. Доступ к объекту проверяется на сервере на каждом запросе. Tenant ID из браузера не считается доверенным.

Транзакционные записи, workflow state, ledger и audit не смешиваются с кэшом. Объекты файлов хранятся отдельно от метаданных. Секреты хранятся в специализированном хранилище после выбора инфраструктуры; в БД — только ссылки/идентификаторы и безопасные метаданные.

Обязательные свойства: миграции с forward/backward планом, уникальные ограничения, foreign keys, индексы под реальные запросы, soft-delete только там, где оправдан, retention policy, экспорт и удаление пользовательских данных.

## 6. Надёжность

- Transactional outbox для публикации доменных событий.
- Идемпотентные команды и ключи дедупликации.
- Durable workflow state; in-memory state допустим только для локального теста.
- Явные timeout, retry budget, exponential backoff и dead-letter handling.
- Optimistic concurrency/version для редактируемых ресурсов.
- Cancellation token и безопасная остановка активных шагов.
- Компенсационные действия для частично выполненных процессов; не обещать rollback внешнего мира, если провайдер не поддерживает его.

## 7. Инфраструктурная позиция

Сейчас не подключать Supabase, Firebase, Yandex Cloud или любой новый инфраструктурный продукт. Не создавать новые облачные аккаунты, ресурсы, ключи или миграции под предполагаемого провайдера.

Будущая целевая инфраструктура — сервисы Яндекса. До выбора необходимо сравнить управляемую реляционную БД, object storage, очередь/stream, identity, secrets, compute, observability, регион, SLA, цену, backup/restore, ограничения и переносимость. Названия сервисов не фиксируются этим документом.

Существующая Supabase-схема остаётся legacy-источником до отдельного плана миграции. Нельзя удалять её, пока не описаны data mapping, экспорт, проверка целостности, dual-run/переход, rollback и судьба финансовых данных.

## 8. Сетевые границы

- Все внешние API через адаптеры с allowlist и egress policy.
- Локальный агент инициирует исходящее защищённое соединение; входящие порты закрыты по умолчанию.
- Секреты не помещаются в URL, логи, клиентский bundle или telemetry payload.
- Realtime события не являются командой на исполнение без отдельной аутентификации и policy check.
- Команды подписываются/аутентифицируются, имеют TTL, nonce, device binding и idempotency key.

## 9. Технологические критерии выбора

Выбор технологии оценивается по: security model, maturity, SLA, region/data residency, operational burden, cost at expected scale, SDK quality, observability, portability, recovery, lock-in, compliance and exit strategy.

## 10. Приёмка MTS-01

- Контракты портов описаны и не содержат vendor-specific типов.
- Потоки данных и trust boundaries нанесены на диаграмму.
- Для каждой сущности определены owner/tenant и retention.
- Для каждого внешнего эффекта определена идемпотентность и retry policy.
- Документирован migration/rollback strategy.
- Никакой новый облачный сервис не подключён в рамках этого этапа.
