# ADR-002 — StartTechPro unified ecosystem and integrated Computer Use

Дата: 18.12.2026  
Статус: принятое архитектурное решение; физические схемы, API contracts и platform implementation проходят отдельный technical review.  
Область: вся экосистема StartTechPro и её внутренние функциональные подсистемы.

## Контекст

В предыдущих формулировках CONNECTOR местами описывался как интеллектуальный слой, который расширяет StartTechPro, а Computer Use/Local Agent — как отдельный будущий продуктовый runtime. Такое описание допускает ошибочную архитектурную трактовку: создание отдельного приложения, backend, identity, workspace или параллельной инфраструктуры.

Это противоречит целевой концепции. StartTechPro должна развиваться как одна интеллектуальная цифровая экосистема. CONNECTOR — одна из фундаментальных функциональных составляющих её общей сути, а не отдельный продукт внутри или рядом с ней.

## Решения

### D-01. Единая экосистема, CONNECTOR как внутренняя capability

Принято.

- StartTechPro — единая продуктовая, доменная, пользовательская и операционная экосистема.
- CONNECTOR — внутренняя фундаментальная функциональная составляющая StartTechPro, отвечающая за интеллектуальное понимание намерений, планирование, координацию и исполнение задач.
- CONNECTOR не является отдельным приложением, самостоятельным продуктом, параллельным backend, отдельной базой данных, отдельной identity-системой или вторым Workspace.
- Его Core, AI Engine, Model Router, Orchestrator, Agent Management, Computer Use, Device Management, Integrations, Automation, Memory, Security и Monitoring реализуются как внутренние capability-модули общей архитектуры.
- Web, Portal, Internal и будущие интерфейсы остаются поверхностями StartTechPro и используют общие contracts.
- Существующие Projects, Billing, Identity, Support, Operations и другие домены сохраняют свои source-of-truth. CONNECTOR вызывает их через application services/ports и не дублирует их бизнес-логику.

### D-02. Единая модель аккаунтов и совместных пространств

Принято.

- Каждому существующему пользователю соответствует один Personal Account.
- Модель с первого дня поддерживает Organization Accounts, multiple Memberships и shared Workspaces.
- `auth.users.id` остаётся legacy Principal ID на переходном этапе.
- Существующие `user_id`, финансовые ownership и RLS policies не переименовываются и не мигрируются автоматически.
- Физическая схема, FK, uniqueness, RLS и backfill требуют отдельного schema/security review.

### D-03. Гибридный первый вертикальный срез с Computer Use

Принято.

Первая рабочая вертикаль — не cloud-only. Это единый гибридный сценарий StartTechPro:

1. Запрос пользователя через существующую поверхность.
2. Разрешение Principal, Personal Account и Workspace scope.
3. Durable task и versioned plan в общем Task Runtime.
4. Policy evaluation и разрешённое чтение данных.
5. Передача типизированной ограниченной команды на paired Local Agent.
6. Computer Use в пределах разрешённой сессии на одной выбранной desktop OS.
7. Создание/сохранение артефакта.
8. Независимая проверка фактического результата локальным verifier.
9. Запись evidence, событий и результата в общий Workspace/task timeline.

Computer Use Engine и Local Agent входят в архитектуру и первый проверяемый рабочий срез. Это не отдельное приложение и не факультативное расширение.

### D-04. Безопасные границы первого среза

Первый срез не включает:
- платежи, кошельки, подписки и возвраты;
- новые внешние инфраструктурные сервисы или создание Yandex resources;
- произвольный shell/terminal и unrestricted browser/UI control;
- автономные публикации, отправку сообщений, destructive delete/overwrite и другие критические внешние эффекты;
- универсальное управление всеми ОС и приложениями.

Первый desktop target выбирается только после технического spike по OS APIs, accessibility, security, packaging, signing, update и consent UX. Каждая операция требует центральной policy decision и локальной проверки; критические действия — явного подтверждения.

### D-05. Существующие домены и инфраструктурные ограничения сохраняются

Принято.

- Не создавать дублирующие Project, Billing, Identity или Workspace domains.
- Не удалять Supabase legacy code/schema до отдельного миграционного плана и приёмки.
- Не подключать новые внешние сервисы в этой фазе; Yandex остаётся будущим направлением выбора после отдельного исследования.
- Не менять production runtime и SQL migrations в рамках этого ADR.

## Последствия и обязательные инженерные действия

1. Master Architecture, Product Strategy, Canonical Domain Model, MTS-03 и codebase/security audits должны отражать единую экосистему и hybrid first slice.
2. API/event contracts должны одинаково представлять cloud и local execution targets.
3. Device Identity и Local Agent должны быть привязаны к существующему Principal/Account/Workspace через серверно проверяемые membership и policy.
4. Task timeline, artifacts, audit и monitoring должны объединять cloud и local evidence.
5. Требуются отдельные threat model и тесты против prompt injection, confused deputy, replay, device spoofing, cross-account access, local privilege escalation и unsafe UI actions.
6. До runtime implementation необходимо включить CI для `connector/architecture-foundation` и PR этой ветки, не меняя release target.
7. Никакие production migrations, external resources, credentials, billing changes или merge не входят в это решение.

## Acceptance criteria архитектурного решения

- Ни один документ или implementation plan не описывает CONNECTOR как самостоятельное приложение/продукт.
- Нет дублирующей identity/account/workspace модели.
- Первый E2E включает реальное локальное устройство и Computer Use на одном desktop target.
- Команда локального агента typed, authenticated, expiring, idempotent, policy-gated и locally validated.
- Результат проверяется независимо от model/agent self-report.
- Финансовые и критические внешние операции остаются вне первого среза.
- Все изменения проходят contract, security, regression и hybrid E2E gates.