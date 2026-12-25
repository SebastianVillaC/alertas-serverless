# Serverless alerts

[Versión en español](README.md) · [![CI](https://github.com/SebastianVillaC/alertas-serverless/actions/workflows/ci.yml/badge.svg)](https://github.com/SebastianVillaC/alertas-serverless/actions/workflows/ci.yml)

Notifies people before a task is due, and keeps notifying them once it is overdue. Built with Node.js, TypeScript, AWS Lambda, SQS, DynamoDB and Terraform.

This is a personal learning project. All data is fictitious. The code and the linked documents are in Spanish.

## The problem
Reviewing access, renewing certificates and testing backups are easy to forget. A reminder sounds simple, but two things make it hard:

- **Not losing notifications** when the destination is down.
- **Not repeating them** when a process runs twice or a queue delivers the same message twice.

## How it works
```mermaid
flowchart LR
  U([Client]) -->|JWT| G[API Gateway] --> A[api Lambda<br/>NestJS]
  A --> D[(DynamoDB)]
  H[EventBridge<br/>daily, 8:00] --> P[programador Lambda<br/>scheduler]
  P -->|reads pending tasks| D
  P -->|one message per notification| Q[[SQS]]
  Q --> N[notificador Lambda<br/>notifier]
  N -->|reserves and stores the result| D
  N -->|POST| W([Webhook or email])
  Q -->|after 3 attempts| X[[DLQ]]
  X --> C[CloudWatch alarm] --> S([Email through SNS])
```

A **rule** says when to notify: for example 7, 3 and 1 days before, and every 2 days once overdue. Each **task** uses one rule. `notificador` reserves each notification in DynamoDB before sending it, so a repeated message does not reach the person again. Notifications go out by webhook or email, chosen at deployment.

## Run it locally
You need Node 26 and Docker. No AWS account is required.

```sh
cp .env.example .env
npm ci
npm run local
```

The API documentation is at <http://127.0.0.1:3000/docs>. In another terminal:

```sh
npm run datos       # creates fictitious rules and tasks
npm run programar   # runs the daily check: notifications appear in the first terminal
npm run token       # issues a token to call the API
```

## Measured results
One measurement on AWS (`us-east-1`) on December 24, 2026, with 1,000 fictitious tasks and the webhook channel. The receiver ran on a computer in Colombia behind a tunnel, so delivery times include that connection.

| Round | Delivered | Duplicates | In the DLQ | Last notification |
|---|---|---|---|---|
| Normal | 1,000 | 0 | 0 | 32.4 s |
| Same check, run again | 0 | 0 | 0 | – |
| 100 notifications fail the first time | 1,000 | 0 | 0 | 385.5 s |

In the last round, the 100 rejected notifications were delivered on the second attempt. They take longer because the queue waits 6 minutes before retrying.

- **API:** when creating tasks, half of the requests completed within 106 ms and 95% within 157 ms, measured from Colombia.
- **Lambda errors:** 0 in 1,683 invocations.
- **Cold starts:** there are few samples, so treat them as a rough guide.

| Lambda | Samples | Init time |
|---|---|---|
| `api`, with NestJS | 2 | 1.5 and 1.8 s |
| `programador` | 1 | 0.4 s |
| `notificador` | 8 | 0.2 to 0.4 s |

[How to repeat the measurement](docs/medicion.md) (in Spanish).

## Decisions
| Decision | Reason |
|---|---|
| [Hexagonal, in a single package](docs/adr/0001-hexagonal-en-un-solo-paquete.md) | The logic is tested without AWS, and ESLint keeps layers apart |
| [Three Lambdas](docs/adr/0002-tres-lambdas.md) | Each has its own permissions and timeouts; only the API uses NestJS |
| [SQS instead of Kafka](docs/adr/0003-sqs.md) | One consumer, built-in retries and no fixed cost |
| [DynamoDB with a single table](docs/adr/0004-dynamodb-una-tabla.md) | The queries are known in advance |
| [Idempotency through conditional writes](docs/adr/0005-idempotencia.md) | Prevents duplicates without another service |
| [JWT validated in the API](docs/adr/0006-jwt.md) | Protects the API without building a user system |
| [Webhook URL set by configuration](docs/adr/0007-url-del-webhook.md) | Stops a client from sending requests elsewhere |
| [Email through Resend](docs/adr/0008-correo-con-resend.md) | A second channel on the same port, with no new dependencies |

## Known limits
- **It does not guarantee exactly-once delivery.** If the process dies after sending and before saving the result, the retry repeats the notification. It carries the same `Idempotency-Key` so the receiver can discard it.
- **The webhook is not signed:** the receiver cannot verify who sent it.
- **By email, Resend's free plan allows 100 notifications per day.** Bounces are not recorded.
- **There are no users or roles.** Anyone with the secret can issue tokens.
- **The API relies on an experimental Lambda option** to load NestJS 12, which is ESM-only. AWS excludes functions that use it from its SLA. Moving the project to ESM would remove it.
- **No alarm fires if the daily check never runs.** One fires only if it runs and fails.
- **The DLQ alarm notifies once.** It does not notify again until the queue is emptied and receives new messages.

## Cost
Estimated at under **1 USD per month** for low usage in `us-east-1`, before the free tier: about 0.40 for alarms, 0.26 for Lambda polling the queue and 0.10 for everything else. There is no NAT Gateway, VPC or always-on server. A budget sends an alert at 1 USD.

## Deployment
GitHub Actions deploys with Terraform after a manual approval and with no stored AWS keys: it uses temporary credentials through OIDC. [Step-by-step guide](docs/despliegue.md) (in Spanish).

## Tests
```sh
npm test                    # unit tests, no Docker
docker compose up -d --wait
npm run test:integracion    # against DynamoDB Local and ElasticMQ
```
