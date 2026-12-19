# MTS-04 — Devices, Integrations, Automation, Workspace и Memory

Версия: 1.0-draft | Дата: 18.12.2026

## 1. Назначение

Описать подсистемы, связывающие пользователя с устройствами, внешними сервисами, повторяемыми процессами, рабочими данными и контекстом.

## 2. Device Management

Device Registry хранит device identity, owner/account, platform, OS version, agent version, capabilities, health, last_seen, pairing state и revoked_at. Capabilities подтверждаются агентом и не должны считаться доступными, если их состояние устарело.

Функции: pairing, health, capability discovery, policy assignment, task dispatch, result receipt, version management, revoke, device history. Статусы: pending_pairing, active, degraded, offline, update_required, revoked. Offline не равен ошибке; задачи должны иметь политику ожидания/expiry.

## 3. Integrations

Каждая интеграция — адаптер с manifest:
- provider identity и версия;
- scopes и authorization flow;
- операции и schemas;
- rate limits и idempotency;
- data classification;
- webhook/event support;
- health, disconnect, revoke;
- error mapping и retry semantics.

Категории: AI providers, office, browser, cloud storage, email, calendar, CRM, messaging, project management, design, developer platforms, analytics и compute.

Секреты и refresh tokens — только в SecretStore; UI получает безопасный connection status. OAuth state/PKCE, redirect URI allowlist, least privilege, token rotation и revocation обязательны. Не включать интеграцию, пока не пройдены sandbox/contract/security tests.

## 4. Automation

Workflow definition — версионируемый граф typed steps:
- manual, schedule, event triggers;
- conditions, branches, loops with bounded iteration;
- approvals;
- retries, timeouts, compensation;
- notification;
- run history, logs, artifacts and version pinning.

Каждый workflow run фиксирует definition version, trigger event, inputs, step state, attempts, outputs, approvals, costs и terminal state. Изменение workflow не меняет уже запущенный run. Защита от циклов, runaway costs и duplicate triggers обязательна.

## 5. Workspace

Workspace объединяет projects, folders, documents, tables, presentations, code, images, video, archives, local references, cloud objects, agent outputs and workflow artifacts.

Файлы представлены метаданными и ссылкой на storage adapter. Для локальных файлов хранится reference/handle и состояние доступности; не заявлять, что файл загружен в облако, если это не так. Поддержать версии, ownership, ACL, content type, size, checksum, provenance, retention, export/delete.

Artifacts имеют producer task/agent, version, source references, validation status и relationship to project. Результаты агента нельзя автоматически публиковать/рассылать без соответствующего grant.

## 6. Memory

Типы:
- Task Memory: временный контекст конкретной задачи.
- Project Memory: утверждённые факты и решения проекта.
- User Preferences: явные настройки пользователя.
- Episodic History: история действий и результатов с retention.
- Knowledge Memory: извлечённые сведения из документов с provenance.
- Workflow Memory: проверенные повторно используемые шаблоны.

Каждая запись имеет source, confidence, created/updated, scope, sensitivity, retention, consent basis и deletion policy. Разделять факты, гипотезы и выводы модели. Пользователь может просматривать, исправлять, экспортировать и удалять допустимые записи. Не использовать чувствительные данные для маршрутизации модели без разрешённой политики.

## 7. Синхронизация

События устройств и интеграций имеют event_id, source, sequence/version, occurred_at, received_at, correlation_id и schema_version. Обрабатывать at-least-once delivery с дедупликацией. Конфликты разрешать через versioning/explicit merge, не молча перезаписывать данные.

## 8. Приёмка MTS-04

- Устройство регистрируется, отображает capabilities и может быть отозвано.
- Интеграция показывает фактический статус и scopes.
- Workflow воспроизводим по сохранённой версии.
- Workspace различает local references и cloud objects.
- Artifact имеет provenance и validation state.
- Memory поддерживает inspect/correct/export/delete в пределах политики.
- Повторная доставка событий не создаёт повторных операций.
