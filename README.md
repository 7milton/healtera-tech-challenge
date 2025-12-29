# Healtera Tech Challenge – Queue-Enabled Two-Factor API

This project is a minimal Nest.js API that publishes 2FA challenge events to a swappable queue layer. One or more queue providers can be active at a time, selected via environment variables. No auth, no persistence, and no UI.

## Features
- **Queue abstraction** – `QueueService` publishes to one or more `QueueProvider` backends (SQS, RabbitMQ, SQL, or in-memory).
- **Dynamic providers** – `QueueModule` selects providers from env vars, so swapping infra is a config change.
- **Typed config + validation** – configuration is typed and validated on startup.
- **Local infra** – Docker Compose runs the API with Localstack (SQS), RabbitMQ, and Postgres, including queue bootstrap scripts.

## Architecture
```
src/
├── config/
│   ├── queue.config.ts
│   └── two-factor.config.ts
├── queue/
│   ├── providers/
│   │   ├── in-memory.queue-provider.ts
│   │   ├── rabbitmq.queue-provider.ts
│   │   ├── sql.queue-provider.ts
│   │   └── sqs.queue-provider.ts
│   ├── queue.module.ts
│   ├── queue.service.ts
│   └── queue.types.ts
└── two-factor/
    ├── dto/
    ├── entities/
    ├── two-factor.controller.ts
    ├── two-factor.service.ts
    └── two-factor.subscriber.ts
```

## Configuration
Copy `.env.example` to `.env` and adjust as needed.

| Variable | Purpose |
| --- | --- |
| `QUEUE_PROVIDER` | Active provider(s) (`sqs`, `rabbitmq`, `sql`, `memory`). Comma-separated for multiple. |
| `SQS_*` | Region, endpoint, credentials, and visibility/wait times for SQS. |
| `RABBITMQ_URI`, `RABBITMQ_PREFETCH`, `RABBITMQ_HEARTBEAT` | RabbitMQ connection details. |
| `SQL_CONNECTION_STRING`, `SQL_TABLE_NAME`, `SQL_POLL_INTERVAL_MS`, `SQL_VISIBILITY_TIMEOUT_SECONDS`, `SQL_MAX_BATCH_SIZE` | SQL queue settings (Postgres). |
| `DATABASE_URL` | Alternative connection string for the SQL provider. |
| `TWO_FACTOR_QUEUE_NAME` | Queue used for 2FA challenge events. |
| `TWO_FACTOR_DEFAULT_EXPIRY_SECONDS` | Default TTL if `expiresAt` is omitted. |
| `TWO_FACTOR_SUBSCRIBER_ENABLED` | Toggle built-in subscriber. |

## Running locally
1. `cp .env.example .env`
2. Start infra: `docker compose up localstack rabbitmq postgres`
   If you are not using SQL, set `QUEUE_PROVIDER` to a non-SQL value and omit `postgres`.
3. Install dependencies: `npm install`
4. Start the API: `npm run start:dev`
5. Send a challenge:
   ```bash
   curl -X POST http://localhost:3000/two-factor/challenges \
     -H 'Content-Type: application/json' \
     -d '{
       "userId": "user-123",
       "destination": "+12065551212",
       "channel": "sms",
       "code": "123456"
     }'
   ```

To run everything with one command:
```bash
docker compose up --build
```

## Docker Compose notes
The Localstack container runs `docker/localstack/init-queues.sh` on startup to create the queue in `TWO_FACTOR_QUEUE_NAME`. SQL tables are created automatically on startup by the SQL provider. RabbitMQ, Postgres, and the API expose their default ports (`5672`, `15672`, `5432`, `3000`).

## API quick reference
### `POST /two-factor/challenges`
Payload:
```json
{
  "userId": "user-123",
  "destination": "+12065551212",
  "channel": "sms",
  "code": "123456",
  "totp": "123456",
  "expiresAt": "2025-01-01T12:00:00.000Z",
  "metadata": { "ip": "127.0.0.1" }
}
```
- `channel` is one of: `sms`, `email`, `app`.
- Provide either `code` or `totp` (or both); `expiresAt` is optional.

### `GET /two-factor/providers`
Returns the active provider names.

## Switching queue implementations
Set `QUEUE_PROVIDER` in `.env` (or your container env). No code changes required.

Example: SQL only
```
QUEUE_PROVIDER=sql
SQL_CONNECTION_STRING=postgres://postgres:postgres@localhost:5432/queue
```

Example: RabbitMQ only
```
QUEUE_PROVIDER=rabbitmq
RABBITMQ_URI=amqp://guest:guest@localhost:5672
```

Example: SQS + RabbitMQ
```
QUEUE_PROVIDER=sqs,rabbitmq
SQS_ENDPOINT=http://localhost:4566
RABBITMQ_URI=amqp://guest:guest@localhost:5672
```

## Adding another provider
1. Implement the `QueueProvider` interface (`src/queue/queue.types.ts`).
2. Add the provider name to `QueueProviderName` and the allowlist in `src/config/queue.config.ts`.
3. Add config + env validation for new provider settings.
4. Register the provider in `src/queue/queue.module.ts`.
5. Document the new env vars in `README.md` and `.env.example`.

## Testing
| Command | Scope |
| --- | --- |
| `npm test` | Unit tests for queue behavior (in-memory provider) and 2FA domain logic. |
| `npm run test:e2e` | HTTP contract tests with mocked queue service. |
| `docker compose up --build` | Integration workflow with Localstack + RabbitMQ + Postgres. |

The in-memory provider keeps unit tests fast and deterministic, while Docker Compose provides a ready-to-use environment for end-to-end validation with real queues.
