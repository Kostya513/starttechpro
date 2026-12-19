# StartTechPro — WP-15 Financial Obligation Ledger

**Версия:** 1.0  
**Статус:** WP-15A утверждён; WP-15B реализован и принят; WP-15C — проектирование  
**Рабочая ветка:** connector/architecture-foundation  
**Архитектурный baseline:** 997c1f0007432f44c99bd506d3c46c3e4b5c3999  
**Решения владельца продукта:** единый реестр для всей экосистемы; существующее Finance остаётся единственным источником истины по движению денег.

## 1. Назначение и границы

Financial Obligation Ledger (FOL) — единый внутренний домен StartTechPro для регистрации подтверждённых финансовых событий, возникновения обязательств, воспроизводимого расчёта сумм, корректировок и исполнения обязательств.

FOL входит в bounded context Billing & Finance. Это не отдельное приложение, не второй кошелёк, не альтернативный финансовый ledger и не самостоятельная платёжная система.

### 1.1. Разделение ответственности

| Контур | Источник истины за |
|---|---|
| Домен-источник (AI Runtime, Payments, Projects, Licensing, Partner и др.) | Факт исходного бизнес-события и его первичные доказательства |
| Financial Obligation Ledger | Достоверность принятого события, расчёт, версия правил, размер и жизненный цикл обязательства |
| Существующий Finance | Денежный баланс, фактические wallet mutations, платежи, возвраты, долги и финансовая сверка |
| CONNECTOR | Запросы на выполнение и потребление через разрешённые интерфейсы; не создаёт финансовые доказательства и не изменяет ledger напрямую |

Канонические денежные записи остаются в существующих сущностях: user_wallets, wallet_transactions, payments, subscriptions, subscription_history, payment_refunds и связанных финансовых механизмах.

FOL не хранит баланс, не создаёт второй денежный ledger и не объявляет обязательство оплаченным по факту HTTP-ответа, лога, намерения или ответа AI-модели.

### 1.2. Область охвата

Целевая модель общая для всех доменов, создающих измеримые обязательства, включая:
- потребление AI и других платных вычислительных возможностей;
- подписки и периодические начисления;
- инфраструктурные и проектные услуги;
- White Label royalty;
- партнёрские комиссии и иные вознаграждения;
- возвраты, корректировки и компенсационные обязательства;
- инвестиционные выплаты и другие финансовые сценарии — только после подтверждения их коммерческой, договорной и правовой модели.

Единый реестр не означает, что все перечисленные сценарии включаются одновременно. Каждый источник подключается отдельным адаптером после подтверждения владельца события, доказательства, формулы, тарифа и тестов.

### 1.3. Первоначальный рабочий охват

Первая реализация должна создать общий каркас и подключить только те сценарии, для которых доказательства и бизнес-правила подтверждены.

AI Usage пока заблокирован реальным биллингом до появления доверенного AI-provider adapter и утверждённой тарифной политики.

White Label royalty заблокирован до появления канонического источника выручки лицензиата и утверждения договорной базы расчёта.

Существующие YooKassa payment/refund flows и partner commission settlement сохраняются без параллельного начисления. Их подключение к FOL выполняется отдельными совместимыми адаптациями после регрессионного аудита.

## 2. Архитектурные инварианты

1. **Один Finance.** Все фактические изменения баланса и wallet ledger выполняются только существующими или специально расширенными атомарными финансовыми механизмами.
2. **Доказательство прежде начисления.** Обязательство нельзя создать на основании суммы, переданной произвольным вызывающим кодом.
3. **Неизменяемость происхождения.** Принятое исходное событие нельзя переписать или удалить; ошибка исправляется новым корректирующим событием.
4. **Воспроизводимость расчёта.** Обязательство хранит ссылку на неизменяемую версию политики и полный нормализованный снимок входов расчёта.
5. **Идемпотентность на всех границах.** Повтор источника, расчёта, команды settlement или callback не создаёт повторное обязательство или повторное движение денег.
6. **Разделение обязательства и исполнения.** Зафиксированное обязательство может оставаться открытым, если исполнение запрещено, недоступно или требует сверки.
7. **Никакого обхода WP-14A.** Новое дебетовое списание Principal проходит через существующую lifecycle-защиту. Никакой специальный bypass для AI или royalty не создаётся.
8. **Историческая совместимость.** Существующие Principal IDs, legacy user ownership, финансовые транзакции, возвраты и история не переписываются.
9. **Никакого двойного учёта.** Уже исполненные операции не создают второе движение при подключении FOL.
10. **Fail closed.** Неизвестный источник, тариф, валюта, модель, единица измерения, Principal или состояние доказательства не превращаются в стандартную сумму или ставку по умолчанию.

## 3. Каноническая модель данных

Предлагается additive schema. Точные SQL-типы, индексы, CHECK constraints, FK и grants фиксируются в WP-15B перед миграцией.

### 3.1. financial_source_events

Регистрирует нормализованное подтверждённое событие из доверенного домена или внешнего провайдера.

Основные поля:
- id;
- source_domain и source_event_type;
- source_event_key — устойчивый ключ события в исходном домене;
- provider_name и provider_event_id — если применимо;
- principal_id — Principal, к которому относится событие, если применимо;
- project_id — опциональная ссылка на существующий Project;
- occurred_at и received_at;
- verification_method и verified_at;
- payload_schema_version;
- normalized_evidence — allowlisted JSONB с нормализованными данными, не произвольный payload;
- evidence_digest — криптографический digest нормализованного доказательства;
- correlation_id;
- supersedes_event_id — для корректирующих/замещающих событий, если применимо.

Ограничения:
- уникальность source_domain + source_event_key;
- отдельная уникальность provider_name + provider_event_id, когда provider ID существует;
- событие принимается только через доверенный source adapter или узкий server-side RPC;
- UPDATE/DELETE запрещены;
- повтор с тем же ключом и тем же digest возвращает исходное событие;
- повтор с тем же ключом, но другим digest — конфликт и security/audit signal;
- сырые prompt, секреты, API keys, полный provider response, IP/UA и лишние персональные данные не сохраняются в normalized_evidence.

Источник события не должен принимать caller-supplied amount как доказательство стоимости. Входные метрики и факты проверяются адаптером, а сумма рассчитывается отдельно.

### 3.2. financial_pricing_policies

Версионированный реестр правил, по которым рассчитываются обязательства.

Основные поля:
- id;
- policy_code и version;
- obligation_type;
- source_domain;
- currency;
- effective_from и effective_to;
- status: draft, approved, retired;
- calculation_engine_version;
- parameters — структурированный JSONB с проверяемой схемой;
- policy_digest;
- approved_at и approved_by;
- created_at.

Правила:
- draft можно редактировать до утверждения;
- approved policy неизменяема;
- изменение цены или формулы создаёт новую версию;
- ретроактивное применение новой версии запрещено без отдельного решения и корректирующей процедуры;
- выбор политики производится по явно заданному бизнес-времени исходного события и согласованным effective dates;
- исполняемый код никогда не интерпретирует произвольный текст/формулу из JSONB через eval;
- отсутствие подходящей approved policy блокирует создание исполнимого обязательства.

Существующие AI_TOKEN_RATES и white_label_licenses.royalty_rate не считаются автоматически утверждёнными финансовыми политиками. Их единицы измерения, периоды действия и договорная применимость требуют отдельной сверки.

### 3.3. financial_obligations

Каноническая запись возникшего обязательства.

Основные поля:
- id;
- obligation_key — глобально уникальный идемпотентный ключ;
- obligation_type;
- source_domain;
- debtor_party_type и creditor_party_type: principal, platform или external;
- debtor_principal_id и creditor_principal_id — nullable, обязательны при соответствующем party_type;
- debtor_external_ref и creditor_external_ref — nullable, обязательны для external party;
- amount_minor — положительная целая сумма в минимальных единицах валюты;
- currency;
- pricing_policy_id;
- calculation_snapshot — неизменяемые входные метрики, применённая ставка, версия формулы, округление и итог;
- due_at — nullable до утверждения политики срока;
- status;
- created_at;
- correlation_id.

В первой реализации wallet settlement поддерживает только отношения Principal ↔ platform:
- Principal debtor / platform creditor — wallet debit;
- platform debtor / Principal creditor — wallet credit.

External counterparties допускаются моделью для расширения, но внешние выплаты и provider settlements не включаются в первую реализацию без отдельного платёжного контракта.

Обязательные ограничения:
- amount_minor > 0;
- валюта соответствует поддерживаемому settlement rail; существующий wallet RPC сейчас принимает RUB;
- party type и party ID согласованы CHECK constraints;
- ссылки на Principal защищены от удаления через RESTRICT и связаны с существующим Principal lifecycle;
- ссылки на Project используют RESTRICT, если присутствуют;
- obligation_key уникален;
- создание повторного обязательства по той же бизнес-операции запрещено;
- immutable поля нельзя менять после создания.

### 3.4. financial_obligation_items

Детализация одного обязательства. Позволяет объединить несколько исходных событий или компонент расчёта без потери происхождения.

Основные поля:
- id;
- obligation_id;
- source_event_id;
- pricing_policy_id;
- metric_code;
- quantity и unit;
- unit_rate_snapshot;
- amount_minor;
- currency;
- calculation_input_snapshot;
- created_at.

Каждая строка должна объяснять, какое измерение, из какого события, по какой версии политики и с каким округлением сформировало итог. Сумма строк должна совпадать с суммой обязательства согласно утверждённым правилам округления.

Строки после создания неизменяемы. Исправления оформляются adjustment/compensating obligation.

### 3.5. financial_obligation_adjustments

Append-only корректировки открытых обязательств.

Поля:
- id;
- obligation_id;
- adjustment_key;
- adjustment_type: increase или decrease;
- amount_minor;
- currency;
- reason_code;
- source_event_id — если корректировка вызвана новым подтверждённым событием;
- evidence_digest;
- created_by_principal_id или доверенный system actor;
- approved_by и approved_at, если требуется разделение полномочий;
- created_at.

Ограничения:
- корректировка не удаляет и не переписывает исходную сумму;
- изменение суммы уже полностью исполненного обязательства оформляется отдельным компенсирующим обязательством, а не редактированием истории;
- уменьшение не может сделать outstanding amount отрицательным;
- ручные корректировки без кода причины и полномочий запрещены.

### 3.6. financial_obligation_settlements

Попытки исполнения обязательства и подтверждённый результат.

Поля:
- id;
- obligation_id;
- settlement_key;
- settlement_method: wallet_debit, wallet_credit, provider или manual;
- amount_minor;
- currency;
- status: pending, succeeded, failed, unknown;
- wallet_transaction_id — nullable FK на существующую wallet_transactions;
- payment_id / refund reference — nullable ссылки на существующие финансовые операции, когда применимо;
- provider_reference;
- failure_code;
- initiated_at и completed_at;
- correlation_id.

Правила:
- wallet_transaction_id уникален и связывается с конкретным исполнением;
- FOL не пишет в user_wallets или wallet_transactions напрямую;
- wallet debit/credit выполняется существующим атомарным Finance RPC или его узко расширенной версией;
- settlement success фиксируется только вместе с подтверждённым результатом финансовой операции;
- failed не означает, что деньги не могли уйти у внешнего провайдера: при неопределённом результате ставится unknown и требуется reconciliation;
- повтор с тем же settlement_key возвращает прежнюю попытку;
- новая попытка после однозначного failed получает новый ключ попытки, но не создаёт новое обязательство;
- частичное исполнение возможно только если оно явно разрешено policy и ограничено outstanding amount.

### 3.7. financial_obligation_events

Append-only история жизненного цикла обязательства:
- obligation_created;
- adjustment_created / adjustment_approved;
- settlement_started;
- settlement_succeeded / settlement_failed / settlement_unknown;
- disputed / dispute_resolved;
- cancelled / written_off — только при наличии утверждённой политики и полномочий.

Событие содержит obligation_id, event_type, actor/system identity, timestamp, correlation_id и минимальные структурированные детали.

Текущее status в financial_obligations является проекцией этой истории и изменяется только через узкие RPC. Нельзя полагаться только на текущее поле status без event history.

## 4. Жизненный цикл и правила расчёта

### 4.1. Source event

1. Домен-источник подтверждает бизнес-событие.
2. Source adapter проверяет происхождение, Principal/scope, уникальность и формат.
3. Adapter формирует allowlisted normalized_evidence и digest.
4. Узкий RPC регистрирует событие.
5. Идентичный повтор возвращает прежнюю запись; несовпадающий повтор отклоняется.

Внешние HTTP-вызовы не выполняются внутри SQL-транзакции регистрации события.

### 4.2. Obligation

1. Расчётный сервис выбирает approved policy по source event и business time.
2. Проверяет schema version и метрики.
3. Вычисляет amount_minor детерминированным versioned calculation engine.
4. Сохраняет calculation snapshot и line items.
5. Создаёт obligation и append-only event атомарно.
6. При отсутствии политики, метрики или допустимого диапазона obligation не становится исполнимым.

### 4.3. Статусы обязательства

| Статус | Значение |
|---|---|
| open | Обязательство зафиксировано, исполнение ещё не подтверждено |
| partially_settled | Подтверждена только часть суммы, если это разрешено policy |
| settled | Вся допустимая сумма исполнена |
| disputed | Исполнение приостановлено до разрешения спора |
| cancelled | Обязательство отменено по разрешённому основанию и с аудитом |
| written_off | Обязательство закрыто по отдельно утверждённой политике списания долга |

Переходы выполняются только через серверные RPC и сопровождаются financial_obligation_events. Нельзя напрямую переключить status из клиентского API.

### 4.4. Settlement и недостаточный баланс

- Недостаточный баланс не отменяет исходное доказательство и обязательство.
- Обязательство остаётся open; финансовая операция не проводится.
- Автоматический частичный debit не включается без отдельного продуктового решения.
- Повторная попытка должна использовать то же обязательство и новый settlement attempt key только после однозначного результата предыдущей попытки.
- При неизвестном результате сначала проводится reconciliation; слепой повтор запрещён.

### 4.5. Корректировки и возвраты

- Исходный source event и calculation snapshot остаются неизменными.
- Новый подтверждённый refund/chargeback/usage correction создаёт новое корректирующее событие.
- Для уже settled obligation создаётся отдельное компенсирующее обязательство противоположного направления.
- Существующая YooKassa refund lifecycle и её атомарные wallet reversals остаются authoritative. FOL может ссылаться на них, но не создаёт второй refund ledger.
- Commission reversal продолжает следовать существующей refund semantics до отдельного безопасного переноса в FOL.

## 5. Principal lifecycle и WP-14A

WP-14A остаётся обязательной защитой.

- Любое новое wallet debit обязательства Principal проходит через существующий deduct_wallet_atomic lifecycle gate и блокируется для неактивного Principal.
- FOL не может вызвать приватный внутренний debit механизм в обход публичной политики и не может самостоятельно менять wallet balance.
- При closure_requested ранее подтверждённое обязательство сохраняется, но новый debit не выполняется.
- Не создаётся автоматический обход для начисленного AI usage или White Label royalty.
- Системные credits и settlement существующих provider obligations не блокируются глобальным запретом service_role; однако каждый credit должен иметь доверенный source event и валидное обязательство.
- Политика обработки accrued obligations при закрытии аккаунта, включая сроки, уведомления, dispute, удержание и допустимость последующего исполнения, требует отдельного правового/коммерческого решения. WP-15 не придумывает правовое основание и не включает автоматическое списание после закрытия.

## 6. Доверие, RLS и полномочия

### 6.1. Доступ

- anon: никакого доступа;
- authenticated: только SELECT собственных разрешённых obligation projections, если это необходимо продукту; никаких INSERT/UPDATE/DELETE;
- service_role: минимальный SELECT и EXECUTE на конкретные RPC; прямой DML к каноническим таблицам не предоставляется без доказанной необходимости;
- privileged database owner: владелец узких SECURITY DEFINER функций, не доступный приложению напрямую.

### 6.2. SECURITY DEFINER требования

Каждый definer RPC:
- SET search_path = pg_catalog, pg_temp;
- schema-qualified objects and types;
- REVOKE EXECUTE FROM PUBLIC, anon, authenticated;
- GRANT EXECUTE только конкретной доверенной роли;
- actor/Principal извлекается из auth.uid() для пользовательских операций или из проверенного server context;
- не принимает caller-supplied status, verified flag, settlement result, actor id или произвольную сумму как доказательство;
- проверяет все ownership и source references внутри одной транзакции;
- использует row locks в документированном стабильном порядке.

### 6.3. Append-only

Для source events, policy revisions после approval, obligation items, adjustments и obligation events запрещены UPDATE/DELETE. Изменение policy создаёт новую версию. Ошибки и возвраты выражаются новыми событиями.

Для settlement/obligation current state допускаются только ограниченные state transitions через RPC с соответствующей append-only записью.

### 6.4. Данные и приватность

Не сохранять:
- API keys, credentials, authorization headers;
- полный текст пользовательских prompt и private model output как финансовое доказательство;
- сырые provider payload без необходимости и allowlist;
- IP/UA;
- произвольный user-controlled JSON как доказательство суммы.

Хранить только минимальные метрики, идентификаторы запроса, нормализованные provider usage fields, суммы, тарифные снимки и хеши доказательств. Retention и legal hold следуют отдельной утверждённой матрице данных.

## 7. Source adapter contracts

### 7.1. AI Usage adapter

Обязательный вход:
- внутренний execution/request ID, созданный сервером до вызова;
- Principal и разрешённый Project/Workspace scope;
- provider и точный model identifier;
- provider request/response ID, если предоставлен;
- фактические provider usage metrics: input/output/cached/reasoning tokens и другие billable units, если провайдер их официально возвращает;
- timestamp и provider response status;
- валидированный schema version.

Требования:
- caller не может сам сообщить итоговую стоимость;
- неизвестная модель или отсутствующая usage metric приводит к unbillable/quarantine outcome, а не к fallback rate;
- provider usage и user-facing price — разные значения и должны храниться/рассчитываться отдельно;
- pricing policy фиксирует billable metric, единицы, rate, currency, markup, rounding и effective interval;
- повтор одного execution ID не создаёт повторного события или обязательства;
- неудачный/отменённый вызов тарифицируется только по утверждённой политике и подтверждённому usage.

Текущий orchestrator содержит симулированный runtime; в production вызов блокируется без реального LLM provider. Поэтому реальный AI billing не активируется до готовности runtime adapter, контрактных тестов и approved pricing policy.

### 7.2. White Label revenue adapter

Обязательный источник:
- подтверждённый payment/sales event клиента лицензиата;
- уникальный transaction/event ID;
- идентификатор licensee и лицензии;
- currency и фактическая сумма;
- canonical final payment state;
- refund/chargeback linkage;
- business timestamp;
- подтверждённый снимок договорных условий.

Требования:
- произвольный clientRevenue из вызывающего кода запрещён;
- статистика, аналитика, заявленная выручка или статус заказа не равны подтверждённому денежному поступлению;
- royalty rate фиксируется по действующей версии договора на момент события;
- refund/chargeback создаёт корректирующее событие и перерасчёт согласно договору;
- события в разных валютах не конвертируются без утверждённого FX source, timestamp и rounding policy.

В текущем репозитории не обнаружен канонический поток платежей клиентов White Label licensee. Текущая white_label_licenses хранит mutable royalty_rate, но не доказывает версию договора и базу начисления. Поэтому White Label adapter и автоматический royalty settlement остаются заблокированными до утверждения коммерческой базы и появления source-of-truth revenue event.

### 7.3. Другие источники

- Subscription: существующий payments/subscriptions/refund lifecycle остаётся authoritative; перенос начислений требует доказать совместимость с webhook idempotency и refund logic.
- Partner commission: текущий process_yookassa_payment начисляет wallet credit в одной транзакции с subscription settlement; FOL не должен повторить это начисление. Перенос допускается только как единая транзакционная замена с сохранением commission reversal semantics.
- Infrastructure/project charges: подключаются после появления подтверждённого provider/service result и цены; mock provisioning никогда не создаёт source event или obligation.
- Investment/dividend/payout: остаются вне первой реализации до подтверждения договорной, регуляторной и операционной модели.
- Manual adjustment: только узкая административная операция с verified staff authorization, reason code и, где нужно, dual approval. Канонический staff authorization domain пока не подтверждён.

## 8. Транзакционные и интеграционные контракты

Целевые узкие операции:
1. register source event — idempotent insert/return;
2. create obligation — only from verified event + approved policy;
3. add adjustment — append-only, permissioned;
4. settle obligation — lock obligation, calculate outstanding, call existing Finance atomic operation, persist settlement and event atomically;
5. reconcile settlement — resolve unknown state against authoritative wallet/provider records;
6. read obligation projection — scoped read without mutation.

### 8.1. Locking

Предлагаемый порядок для wallet settlement:
1. financial_obligations row;
2. relevant wallet transaction/settlement idempotency receipt;
3. user_wallets row through existing atomic Finance function;
4. Principal lifecycle row through existing WP-14A gate.

Все функции, которые затрагивают те же сущности, должны соблюдать совместимый lock order. Финальный SQL lock plan фиксируется в WP-15B и проверяется concurrency tests.

### 8.2. Атомарность

В одной DB transaction должны быть атомарны:
- wallet mutation через существующий Finance primitive;
- запись wallet_transactions существующим механизмом;
- запись financial_obligation_settlements;
- изменение obligation status/projection;
- append-only obligation event.

Если wallet operation неуспешна, settlement не помечается succeeded. Если внешний provider outcome неизвестен, settlement получает unknown и уходит в reconciliation, а не в повторное списание.

### 8.3. Асинхронная обработка

Наличие действующего production worker/cron для FOL не подтверждено. Поэтому архитектура не должна предполагать, что очередь уже существует.

Open obligations должны быть долговечными и обнаружимыми для повторной обработки. До подтверждения worker deployment и его security model автоматический массовый settlement не включается. Worker/claim loop — отдельный технический подэтап с доказуемой идемпотентностью, bounded retries, backoff, lease expiry и reconciliation.

## 9. Миграционная стратегия и совместимость

- Новая схема добавляется отдельной миграцией после 022; ожидаемый номер — 023, если branch baseline не изменился.
- Миграции 001–022 не переписываются.
- Existing user_id/Principal ownership не мигрирует в новый Account.
- Existing user_wallets, wallet_transactions, payments, refunds, subscription and partner records не удаляются и не пересчитываются.
- Автоматический backfill исторических обязательств запрещён до отдельного reconciliation plan: существующие транзакции не всегда содержат полный source evidence и pricing snapshot.
- FOL начинает вести доказуемую историю с момента подключения конкретного source adapter.
- Legacy operations могут ссылаться на FOL постепенно, только после проверки исторических данных и доказательства отсутствия двойного начисления.
- Никакие внешние Supabase migrations не выполняются в рамках repository implementation/CI.

## 10. Пошаговый технический план

### WP-15A — спецификация и архитектурные контракты
Результат: этот документ; утверждённые границы, сущности, статусы, security, lifecycle и migration strategy.

### WP-15B — additive database foundation
Работы:
- создать source event, pricing policy, obligation, item, adjustment, settlement и obligation event tables;
- задать CHECK/FK/unique constraints и индексы;
- обеспечить Principal/project deletion RESTRICT;
- добавить RLS, table grants и narrow server-only RPC;
- append-only triggers и immutable approved policy;
- SQL тесты ACL, RLS, idempotency, tamper resistance, FK, amount/currency invariants и rollback.
Не делать backfill и не запускать автоматический settlement.

### WP-15C — obligation calculation engine
Работы:
- versioned deterministic calculators;
- schema validation normalized evidence;
- integer minor-unit arithmetic and explicit rounding;
- policy selection by effective interval;
- snapshot/replay tests;
- unknown model/metric/policy fail-closed tests.
Не подключать live AI billing без provider adapter.

### WP-15D — AI Usage source adapter
Предпосылки:
- реальный provider runtime;
- server-issued execution IDs;
- verified provider usage response;
- approved tariff schedule and units.
Работы: ingest event → calculate obligation → persist; settlement remains gated until full lifecycle tests and separate activation approval.

### WP-15E — White Label revenue adapter
Предпосылки:
- canonical client revenue/payment source;
- versioned approved license terms;
- approved royalty base, currency, refunds and FX policy.
Работы: ingest confirmed revenue/refund events → calculate royalty obligation → persist. No automated debit before separate approval.

### WP-15F — Finance settlement integration
Работы:
- narrow wallet debit/credit settlement RPC;
- link settlement to wallet_transactions;
- enforce WP-14A lifecycle gates;
- preserve payment/refund/commission behavior;
- insufficient balance, retries, unknown outcomes and reconciliation.
No direct wallet balance mutation from FOL.

### WP-15G — legacy source migration and broader ecosystem coverage
Only after source-by-source audit:
- subscriptions and renewals;
- partner commissions and reversal;
- infrastructure/project consumption;
- other approved financial domains.
Each adapter must preserve existing transaction and refund semantics. No big-bang rewrite.

### WP-15H — worker, reconciliation and operational readiness
- verify runtime/cron/worker environment before implementation;
- bounded processing, locking/lease and retries;
- reconciliation reports for open/unknown/duplicate/conflicting events;
- operational alerting and authorized manual review;
- documented recovery and idempotent replay.
No production activation until environment and operator authorization are confirmed.

## 11. Test and acceptance matrix

### Database/security
- anon/authenticated cannot write any FOL table or invoke privileged RPC;
- service_role has only documented SELECT/EXECUTE permissions;
- every definer function pins search_path and schema-qualifies objects;
- actor and Principal cannot be forged;
- append-only source evidence, approved policies, items and events cannot be modified/deleted;
- Principal closure and Auth deletion preserve all obligation evidence;
- project deletion cannot cascade obligation evidence;
- RLS prevents cross-Principal reads.

### Correctness
- exact source replay returns same event;
- same key with different digest fails;
- unknown policy/model/currency/metric fails closed;
- calculation replay produces byte-equivalent normalized snapshot and same amount;
- line-item total equals obligation total;
- duplicate obligation creation returns same obligation;
- adjustment cannot over-reduce outstanding;
- settled obligation is not rewritten;
- compensation creates a new linked obligation.

### Settlement and concurrency
- one obligation cannot debit twice under concurrent requests;
- same settlement key returns same wallet transaction;
- failed debit does not create successful settlement;
- insufficient balance leaves obligation open;
- Principal closure blocks new wallet debit through WP-14A;
- system credit to an eligible beneficiary preserves existing credit semantics;
- unknown provider result requires reconciliation before retry;
- refunds/chargebacks do not duplicate reversals;
- existing wallet/refund concurrency suites remain green.

### Integration/regression
- existing payment/refund SQL suite remains green;
- partner commission is not double-credited;
- payment settlement and refund paths remain authoritative;
- existing account closure and privileged lifecycle suites remain green;
- TypeScript, unit tests, lint and production build pass;
- all migrations 001–023 apply on disposable PostgreSQL;
- source branch ecosystem-v1 remains unchanged.

### Acceptance evidence
Each WP records exact commit, tested HEAD, CI run, migration range, test list, diff scope and explicit non-deployment statement. A green CI on a prior code HEAD does not certify later code changes.

## 12. Open business and policy decisions — implementation gates

These questions must be resolved by the relevant product, finance, legal or operational owner. Engineering must not invent answers.

1. AI tariff: provider/model catalog, billable token categories, rates, markup, units, currency, rounding, minimum charge and effective dates.
2. AI failure semantics: whether partial provider usage on failed/cancelled requests is billable and under which provider evidence.
3. White Label royalty base: gross or net receipts; tax/VAT; payment fees; refunds; chargebacks; discounts; currency conversion; settlement period.
4. White Label contract authority: approved terms version, effective period, license suspension/termination and dispute rules.
5. Due date and collection policy: when an obligation becomes payable, grace period, retry policy and service restriction.
6. Insufficient balance: whether obligation remains open, whether/when service is restricted, and whether any partial settlement is allowed.
7. Closure: treatment of obligations accrued before closure, notification, dispute, retention and legally permitted settlement.
8. Write-off/waiver: who can authorize it, reason codes, approval thresholds and accounting treatment.
9. Supported currencies and FX source. Current wallet debit primitive is RUB-only.
10. Staff authorization and separation of duties. A canonical staff authorization domain was not verified in the current repository audit.
11. Retention, legal hold, export and deletion policy for evidence and financial records.

Until the relevant decisions are approved, corresponding policy rows remain absent/unapproved and the source adapter cannot create executable charges.

## 13. Explicit non-goals

WP-15 does not:
- replace or redesign wallet, payments, refunds or YooKassa settlement;
- create a second balance or money ledger;
- deploy migrations to live Supabase;
- enable self-service billing, real AI charges or White Label royalty collection;
- invent contract terms, tariff rates, tax rules or retention periods;
- perform account closure, anonymization, deletion or purge;
- bypass Principal lifecycle restrictions;
- create new branches or modify ecosystem-v1;
- claim a worker, cron, provider or production configuration exists without repository and environment evidence.

## 14. Final architecture decision

WP-15 establishes one ecosystem-wide Financial Obligation Ledger inside Billing & Finance. It records verified source events, immutable calculation snapshots, obligations, adjustments and settlement evidence. Existing Finance remains the sole authority for actual money movement.

Implementation is additive and staged. AI Usage and White Label are the first candidate adapters, but each remains gated by missing provider/source evidence and approved commercial policy. Existing subscription, refund and partner commission flows are preserved until an adapter can replace them atomically without double accounting.

**WP-15A specification status:** architecture and implementation plan prepared. WP-15B has since been implemented and accepted; see `docs/STARTTECHPRO_WP15B_IMPLEMENTATION_AND_SECURITY_ACCEPTANCE.md`.

## 15. WP-15B implementation disposition

**Status:** ACCEPTED — additive SQL foundation and disposable PostgreSQL CI verification.

Delivered:
- `supabase/migrations/023_financial_obligation_ledger_foundation.sql`;
- `supabase/tests/financial_obligation_ledger_security.sql`;
- `supabase/tests/financial_obligation_ledger_concurrency.sh`;
- CI workflow integration.

Seven FOL tables, FK RESTRICT protections, private RLS, least-privilege table grants, append-only evidence/history, immutable approved policy revisions, full-request idempotency and narrow server-only RPC contracts are implemented.

CI run [#50405758979](https://github.com/Kostya513/starttechpro/actions/runs/50405758979) passed on tested code HEAD `d4480ce9bbf03ecf1033c1ec1f01a7417799b4a7`. This includes all migrations 001–023, FOL security/idempotency tests, concurrent first-write and obligation creation tests, existing payment/refund and wallet concurrency tests, account closure and WP-14A regression suites, TypeScript, unit tests, lint and production build.

The implementation creates settlement intents only. It does not move money. Finance remains the sole source of truth for actual monetary movement.

Migration 023 has not been deployed to live Supabase. No live user, wallet, payment, refund, provider or production configuration was changed.

**Next:** WP-15C — deterministic, versioned calculation engine and evidence validation.

## 16. WP-15C — deterministic calculation engine (implemented and accepted)

**Design:** `docs/STARTTECHPRO_WP15C_DETERMINISTIC_CALCULATION_ENGINE_DESIGN.md`  
**Implementation acceptance:** `docs/STARTTECHPRO_WP15C_IMPLEMENTATION_AND_CI_ACCEPTANCE.md`  
**Status:** implemented; CI accepted on tested code HEAD `f27780fed68407fde08ac12182a7b72b1f86db39`.  
**CI:** [run #50470942670](https://github.com/Kostya513/starttechpro/actions/runs/50470942670).

The internal `@starttechpro/financial-engine` workspace package now provides pure deterministic calculation and normalized evidence validation. It uses canonical decimal strings, BigInt/rational arithmetic, explicit rounding, PostgreSQL numeric boundaries, canonical JSON/SHA-256 digests, a closed source/event/schema registry, exact-one approved policy resolution and a closed v1 calculator registry.

Implemented calculators: `unit_rate.v1`, `percentage_of_basis.v1`, `fixed_amount.v1`. V1 remains RUB-only, uses two minor-unit decimal places and caps quantity precision at eight fractional digits. Unknown policy, schema, unit, calculator, engine version or currency fails closed. Fifteen dedicated regression tests and all repository CI checks passed.

The engine returns typed calculation results only. It does not persist obligations, execute settlement, call Finance RPCs or move money. The policy/evidence SHA-256 digest is an integrity checksum, not a digital signature or proof of external-provider authenticity. Trusted policy loading and authenticated source adapters remain required before production obligation creation.

No approved tariff was seeded. AI Usage and White Label adapters remain disabled. Legacy billing behavior remains unchanged. No migration, live database, production account, wallet, payment, refund or external provider was changed or contacted.

**Next:** separately design the trusted server-side policy/evidence boundary and the writer that passes only engine-produced typed results to WP-15B `create_financial_obligation`. Commercial policy approval and settlement remain independent gates.


## 17. WP-15D.1 — trusted integration audit (complete; implementation awaits approval)

**Audit:** `docs/STARTTECHPRO_WP15D1_TRUSTED_FOL_INTEGRATION_AUDIT.md`  
**Audited branch HEAD:** `63e2e2e9fad68d795a569cb5501b2d3b223f9c2a`  
**Status:** read-only audit complete; WP-15D.2 technical plan proposed.

The audit found no runtime integration between `@starttechpro/financial-engine` and FOL. Migration 023 exposes service_role-only write RPCs and private SELECT access, but no policy authoring/approval workflow. The source-event RPC sets `verified_at` and accepts a caller-provided verification_method; it does not authenticate a provider or adapter. The database evidence digest and WP-15C TypeScript evidence digest use different canonical projections and must remain distinct or be unified by a versioned cross-runtime hash contract. The obligation RPC validates storage invariants and amount totals, not the correctness of the calculation formula.

The WP-15C result also needs an explicit `sourceEventId` on each calculation line before it can map safely to the required SQL item foreign key. The writer must parse and validate the exact engine snapshot, not reconstruct its financial values.

Existing AI Usage and White Label functions remain untrusted for FOL input. Existing YooKassa payment and partner commission settlement must not be re-emitted into FOL without a separate double-accounting design.

**Proposed WP-15D.2:** add a shared `packages/financial-ledger` orchestration/ports package, a server-only Supabase adapter, approved-policy reader, trusted adapter interface, explicit digest mapping, source-event reader/recorder and one calculate-and-create operation that passes only the engine-produced result to `create_financial_obligation`.

No policy approval, commercial tariff, AI Usage/White Label/YooKassa adapter, settlement, wallet operation, worker, live migration or production activation is included. The complete technical sequence and acceptance tests are in the audit document.

**Next:** obtain approval for WP-15D.2 implementation plan before changing code or database schema.


## 18. WP-15D.2 — trusted integration foundation (implemented and accepted)

**Acceptance:** `docs/STARTTECHPRO_WP15D2_IMPLEMENTATION_AND_CI_ACCEPTANCE.md`  
**Accepted code HEAD:** `586d3e65f6716b1d036718aa73a7017ebb0b8053`  
**CI:** [Run #50480112044 — successful](https://github.com/Kostya513/starttechpro/actions/runs/50480112044).

Implemented `packages/financial-ledger` with a static allowlist registry keyed by exact source domain, event type and schema version; adapter-owned obligation type/direction/verification metadata; strict approved-policy row mapping and digest verification; source-event persistence/read-back; separate database ledger and engine evidence digests; explicit sourceEventId calculation-line mapping; and a single engine-result-only obligation writer to the existing FOL RPC. The Portal Supabase repository adapter is server-only and uses the existing service-role client and narrow RPCs.

The database policy parameter projection is defined as `{ calculatorId, roundingMode, values }`; the mapper rejects unknown envelope fields, non-approved policies, invalid effective timestamps and digest mismatch. The source-event read-back is compared with the digest recomputed from the trusted adapter draft and persisted ID, so altered evidence fails before obligation creation.

CI passed package tests/type validation, repository-wide TypeScript, unit tests, lint, production build and disposable PostgreSQL migrations 001–023 with all existing security, financial, concurrency and project-version suites.

**Boundary:** no production source adapter, approved tariff, policy authoring workflow, legacy billing migration, settlement, wallet/payment operation, worker, public API or live deployment was activated. WP-15D.2 is an accepted integration foundation only; commercial and production billing gates remain open.
