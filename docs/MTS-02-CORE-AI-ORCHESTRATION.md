# MTS-02 — CONNECTOR Core, AI Engine, Model Router, Orchestrator и Agent Management

Версия: 1.0-draft | Дата: 18.12.2026

## 1. Цель

Специфицировать центральный интеллект и управляющий контур, превращающий естественный запрос в проверяемый план и управляемое исполнение.

## 2. CONNECTOR Core

Ответственность:
- жизненный цикл пользователей, accounts, sessions и workspaces;
- единая модель задач и событий;
- correlation/causation IDs;
- координация доменных модулей;
- управление конфигурацией и feature policies;
- контроль состояния компонентов;
- публикация доменных событий;
- единый audit context.

Core не вызывает конкретные LLM SDK и не исполняет shell/GUI команды. Он делегирует через application services и typed ports.

## 3. AI Engine

Конвейер обработки:
1. Normalize request: язык, вложения, контекст и пользовательские ограничения.
2. Intent classification: цель, тип задачи, домен, риск, чувствительность.
3. Context retrieval: только разрешённые источники с provenance.
4. Ambiguity detection: вопросы пользователю, если недостающие сведения влияют на безопасность или результат.
5. Decomposition: атомарные шаги, зависимости и expected outputs.
6. Risk and permission analysis.
7. Plan proposal: стоимость/задержка/ресурсы и контрольные точки.
8. Result evaluation: соответствие критериям и доказательства.

AI не является источником полномочий. Модель может предложить действие, но право на него вычисляет Policy Engine.

## 4. Model Router

Унифицированный ModelProvider contract: provider/model IDs, capabilities, context window, modalities, structured output, streaming, tool calling, cancellation, usage metering, health and error taxonomy.

Routing inputs:
- требуемые capabilities (reasoning, general, coding, vision, audio, embedding, local);
- качество по benchmark/evaluation для конкретной задачи;
- latency SLO;
- цена и бюджет;
- доступность/health;
- контекстное окно и ограничения формата;
- privacy class и допустимость передачи данных;
- регион и политика организации;
- ручное предпочтение пользователя.

Router должен возвращать объяснимую причину выбора и альтернативы. Fallback допускается только на совместимую модель и в рамках той же privacy policy. Не отправлять sensitive data внешней модели без разрешённой политики/согласия.

Не фиксировать одного провайдера. OpenAI, Anthropic, Google, DeepSeek, Qwen и локальные модели — кандидаты адаптеров, а не жёсткие зависимости.

## 5. Orchestrator

Модель исполнения — durable state machine / workflow graph:
- Plan, Step, Dependency, Executor, Attempt, Checkpoint, Approval, Artifact.
- sequential, parallel, hierarchical patterns;
- bounded concurrency, deadlines, retry budget, cancellation;
- idempotency keys на уровне действия;
- pause/resume и human review;
- compensation для внешних операций;
- dead-letter и ручное восстановление;
- сохранение входов/выходов с безопасной редукцией секретов.

Канонический жизненный цикл Task:
- нетерминальные состояния: `requested`, `planning`, `awaiting_approval`, `queued`, `running`, `waiting`, `verifying`, `retrying`, `cancelling`;
- терминальные состояния: `succeeded`, `partially_succeeded`, `failed`, `cancelled`, `expired`.

Переходы разрешаются только серверной state machine согласно матрице в `docs/CONNECTOR_CANONICAL_DOMAIN_MODEL.md` и `docs/STARTTECHPRO_P0_API_EVENT_DEVICE_CONTRACTS.md`. Дополнительные обязательные инварианты:
- `waiting` требует непустой `waiting_reason`;
- повторная попытка создаёт новый Attempt; завершённая попытка не сбрасывается и не переиспользуется;
- новая версия плана неизменяема после создания, а изменение плана требует повторной проверки применимости approval к точному action digest и версии policy;
- `succeeded` допустим только после независимой проверки всех обязательных postconditions;
- `partially_succeeded` допустим только после reconciliation, когда подтверждённые побочные эффекты отделены от безопасно остановленной оставшейся работы;
- неизвестный результат внешнего side effect требует reconciliation, а не слепого retry.

`draft`, `completed` и `partially_completed` не являются состояниями CONNECTOR Task. `completed` может встречаться в отдельном жизненном цикле Device Command, но не должен использоваться как синоним Task.

Состояние в памяти процесса не является production storage. Рестарт worker не должен терять план, историю попыток или статус операции.

## 6. Agent Management

Агент = версионированная конфигурация исполнителя:
- специализация и цели;
- system/developer instructions, versioned;
- model policy;
- разрешённые tools и schemas;
- permission ceiling;
- context sources;
- budget, timeout, max steps;
- evaluation criteria;
- owner, lifecycle, health, audit.

Агент не получает полномочия шире пользователя/задачи. Межагентная передача — typed artifact/message с provenance и проверкой. Агентские outputs недоверенные до валидации.

Начальные роли из текущего StartTechPro (Analyst, Architect, Designer, Developer, QA, Publisher) могут быть сохранены как catalog presets, но должны быть переосмыслены как CONNECTOR agents и не считаться работающими до реальных provider/tool calls.

## 7. Multi-agent coordination

Main Orchestrator распределяет подзадачи и собирает результаты. Каждый worker имеет ограниченный scope, context, tools, budget и критерии. Нельзя параллелить операции с конфликтующими write-set без locking/optimistic concurrency. Aggregator проверяет полноту, противоречия, происхождение источников и качество.

## 8. Usage and cost

Каждый model call записывает provider, model, operation, input/output usage, latency, retries, outcome, cost estimate/actual when available, project/task scope. Бюджеты задаются на пользователя, workspace, проект и задачу. Hard budget stop должен блокировать новые вызовы, а не скрывать уже возникшие расходы.

## 9. Текущая реализация и миграция

В `packages/orchestrator` уже есть роли, default chains, типы и последовательный AgentOrchestrator. Выявленные ограничения:
- `callAgent` — development mock; production без настроенного provider завершается ошибкой;
- state и memory — in-memory Map;
- цепочка последовательная; параллельная и иерархическая семантика не реализована полноценно;
- нет подтверждённого Model Router, usage accounting и durable workflow engine.

План: сначала contracts и тесты состояния; затем provider adapter и model router; затем durable orchestration; далее agent tool runtime, parallel execution, evaluator и usage metering. Не заменять mock фиктивным «успешным» ответом.

## 10. Приёмка MTS-02

- Реальный model call подтверждается provider trace и usage record.
- Router учитывает capability, privacy, budget и health.
- Задача переживает перезапуск worker.
- Retry не дублирует внешние эффекты.
- Agent tools ограничены schema и grants.
- Human approval нельзя обойти выводом модели.
- Все результаты имеют provenance и evaluation status.
