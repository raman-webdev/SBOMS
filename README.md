# SBOMS — Service Booking & Order Management System

A full-stack service booking platform where **customers** browse and book services, then track
their orders, while **administrators** manage services and the complete booking lifecycle.

| Layer | Stack |
|---|---|
| Backend | Python 3.12, FastAPI, SQLAlchemy 2.0, Alembic, Pydantic v2 |
| Frontend | Next.js 14 (App Router), TypeScript, Tailwind CSS, Axios |
| Database | PostgreSQL 16 |
| Cache | Redis 7 (optional, graceful fallback) |
| Auth | JWT (HS256) + Role-Based Access Control |
| Realtime | Authenticated WebSocket + in-app notifications |
| Tests | Pytest + FastAPI TestClient |
| DevOps | Docker, Docker Compose |

---

## 1. Quick start (Docker — recommended)

```bash
cp .env.example .env
sed -i "s|^SECRET_KEY=.*|SECRET_KEY=$(python3 -c 'import secrets;print(secrets.token_urlsafe(48))')|" .env
docker compose up --build
```

`.env` is git-ignored and is the only place the JWT signing key lives. Compose refuses to start
without `SECRET_KEY`.

| Service | URL |
|---|---|
| Frontend | http://localhost:3000 |
| API | http://localhost:8000 |
| Swagger docs | http://localhost:8000/docs |
| ReDoc | http://localhost:8000/redoc |
| Health check | http://localhost:8000/health |

The API container waits for PostgreSQL, runs `alembic upgrade head`, seeds demo data
(idempotently) and then starts Uvicorn. Redis is used for service listing/detail caching and the
API continues normally if Redis is unavailable.

### Demo credentials

| Role | Email | Password |
|---|---|---|
| Admin | `admin@sboms.com` | `Admin123!` |
| Customer | `customer@sboms.com` | `Customer123!` |

The seed also creates 8 services across 5 categories, 3 demo bookings, a demo support
conversation and a few notifications for the customer and admin.

---

## 2. Local development (without Docker for the apps)

### 2.1 Start PostgreSQL + Redis

```bash
docker compose up -d db redis
```

This exposes PostgreSQL on host port **5434** and Redis on **6380** (compose-internal ports stay
`5432`/`6379`). The `backend/.env.example` already points at these host ports.

> Prefer an existing PostgreSQL? Create a database/user and set `DATABASE_URL` accordingly.
> Redis is optional — set `CACHE_ENABLED=false` to run without it.

### 2.2 Backend

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env

alembic upgrade head
python -m app.seed
uvicorn app.main:app --reload --port 8000
```

### 2.3 Frontend

```bash
cd frontend
npm install
cp .env.example .env.local     # NEXT_PUBLIC_API_URL=http://localhost:8000/api/v1
npm run dev
```

Open http://localhost:3000.

### 2.4 Tests & type checks

```bash
cd backend && source .venv/bin/activate && pytest -q
cd frontend && npm run typecheck && npm run build
```

The backend test suite uses an isolated in-memory SQLite database (no PostgreSQL/Redis required)
and currently contains **33 passing tests** covering auth, RBAC, service CRUD/filtering,
booking ownership, the state machine, slot conflicts, cancellation and re-booking of freed slots,
chat history, notification read state and authenticated WebSocket delivery.

### 2.5 Browser end-to-end check (optional)

With the stack running and demo data seeded:

```bash
cd frontend
npm install
npm run test:e2e        # set BASE_URL / API_URL / CHROME_PATH if not using defaults
```

This drives the real UI through admin service creation, customer booking + cancellation, the admin
`PENDING → CONFIRMED → IN_PROGRESS → COMPLETED` lifecycle, a live customer/admin chat exchange,
the notification bell, and asserts that reopening a completed booking returns
`409 invalid_status_transition`. It creates a small amount of throwaway data, so run it against a
demo database.

---

## 3. Architecture

```
┌────────────────────────┐        HTTPS / JSON        ┌─────────────────────────────┐
│ Next.js 14 (TS)        │ ─────────────────────────► │ FastAPI  /api/v1            │
│  • App Router          │   Bearer JWT               │  • Routers (HTTP layer)     │
│  • AuthProvider        │ ◄───────────────────────── │  • Pydantic schemas         │
│  • Protected routes    │                            │  • Service layer (rules)    │
│  • Axios + interceptors│                            │  • SQLAlchemy 2 ORM         │
└────────────────────────┘                            └──────────┬──────────┬───────┘
                                                                 │          │
                                                        ┌────────▼───┐  ┌───▼────────┐
                                                        │ PostgreSQL │  │ Redis       │
                                                        │ (source of │  │ (cache,     │
                                                        │  truth)    │  │  optional)  │
                                                         └────────────┘  └────────────┘
```

The browser also opens an authenticated WebSocket at `/api/v1/ws?token=…`. The API keeps an
in-process connection hub per user, persists chat messages and notifications in PostgreSQL, and
pushes events (`chat.message`, `chat.read`, `notification`) to the recipient's open tabs. Socket
writes are scheduled thread-safely because HTTP handlers and chat writes run in FastAPI's sync
threadpool.

### Backend layering

- **Routers** (`app/api/v1/*`) — HTTP concerns only: status codes, query params, dependencies.
- **Dependencies** (`app/api/deps.py`) — JWT extraction, current user, admin guard, optional user.
- **Schemas** (`app/schemas/*`) — request validation and response serialisation (Pydantic v2).
- **Services** (`app/services/*`) — business rules (state machine, ownership, slot conflicts,
  price snapshotting, cache invalidation, query building).
- **Models** (`app/models/*`) — SQLAlchemy 2 typed models, constraints and indexes.
- **Core** (`app/core/*`) — settings, password/JWT security, centralized exceptions, logging, cache.
- **Realtime** (`app/realtime.py`) — per-user WebSocket connection hub and thread-safe fan-out.
- **Alembic** — versioned schema migrations.

### Key technical decisions

| Decision | Why |
|---|---|
| **Synchronous SQLAlchemy** | Booking flows are short and transactional; sync sessions are simpler to reason about and test. The API is stateless and can be scaled horizontally behind a process manager. |
| **Integer surrogate IDs** | Simple, index-friendly, adequate for this domain. Public IDs are never used for authorization — ownership is checked against `user_id`. |
| **Price snapshot (`price_at_booking`)** | A service price can change later; an order must retain the price agreed at booking time. |
| **Soft delete for services** | `DELETE /services/{id}` deactivates a service so historical bookings remain valid and referentially intact. |
| **Partial unique index** | `(service_id, scheduled_at)` is unique **only** for active statuses (`PENDING`, `CONFIRMED`, `IN_PROGRESS`). Cancelled slots can be re-booked; duplicates race into a `409`. |
| **Custom exception type + handlers** | One consistent error envelope (`detail`, `code`, optional `errors`, `request_id`) and correct status codes across the API. |
| **Redis with fallback** | Service listings/details are read-heavy; short TTLs plus prefix invalidation on admin mutations. Redis errors never break requests. |
| **Client route guards + server enforcement** | The UI hides/disables actions by role, but **every** restricted operation is enforced again server-side. |
| **One conversation per customer** | Support chat is a durable thread between a customer and the admin team. Messages and notifications are persisted before they are broadcast. |
| **Notification outbox is transactional** | Booking lifecycle and chat events write notification rows after the domain change commits, then publish live events. Notification failures are logged and never roll back a booking. |
| **In-process WebSocket hub** | Simple and dependency-free for a single API process. Horizontal scaling would swap the publish path for Redis pub/sub while keeping the same event contract. |

---

## 4. Database design

```
users 1 ──────< bookings >────── 1 services
users 1 ────── 1 conversations 1 ──────< chat_messages >────── 1 users
users 1 ──────< notifications
```

```mermaid
erDiagram
    USERS ||--o{ BOOKINGS : places
    SERVICES ||--o{ BOOKINGS : "is booked in"
    USERS ||--o| CONVERSATIONS : owns
    CONVERSATIONS ||--o{ CHAT_MESSAGES : contains
    USERS ||--o{ CHAT_MESSAGES : sends
    USERS ||--o{ NOTIFICATIONS : receives

    USERS {
        int id PK
        string email UK
        string hashed_password
        string full_name
        enum role "CUSTOMER | ADMIN"
        bool is_active
        timestamptz created_at
        timestamptz updated_at
    }

    SERVICES {
        int id PK
        string name
        text description
        string category
        numeric price "10,2 >= 0"
        int duration_minutes "> 0"
        bool is_active
        timestamptz created_at
        timestamptz updated_at
    }

    BOOKINGS {
        int id PK
        int user_id FK
        int service_id FK
        timestamptz scheduled_at
        enum status "PENDING|CONFIRMED|IN_PROGRESS|COMPLETED|CANCELLED"
        text notes
        numeric price_at_booking
        timestamptz created_at
        timestamptz updated_at
    }

    CONVERSATIONS {
        int id PK
        int customer_id FK,UK
        timestamptz created_at
        timestamptz updated_at
    }

    CHAT_MESSAGES {
        int id PK
        int conversation_id FK
        int sender_id FK
        text body
        timestamptz read_at
        timestamptz created_at
    }

    NOTIFICATIONS {
        int id PK
        int user_id FK
        string type
        string title
        text body
        json data
        bool is_read
        timestamptz created_at
        timestamptz updated_at
    }
```

Constraints and relationships:

- `users.email` — unique index (case-insensitive lookup is applied in the service layer).
- `bookings.user_id → users.id` and `bookings.service_id → services.id` — `ON DELETE RESTRICT`.
- `services.price >= 0`, `services.duration_minutes > 0`, `bookings.price_at_booking >= 0`.
- `uq_active_booking_slot` — partial unique index on `(service_id, scheduled_at)` for non-terminal
  statuses.
- `conversations.customer_id` — unique index (one support thread per customer).
- `chat_messages`, `conversations` and `notifications` use `ON DELETE CASCADE` from their owner;
  message senders use `ON DELETE RESTRICT`.
- Indexes on foreign keys, status, scheduled time, service name/category, user email, unread
  notifications and `(conversation_id, created_at)` for message history.
- All tables have `created_at` / `updated_at` timestamps (UTC, timezone-aware in PostgreSQL);
  chat messages only need `created_at`.

Apply the schema with:

```bash
cd backend && alembic upgrade head
```

---

## 5. Booking lifecycle & business rules

```mermaid
stateDiagram-v2
    [*] --> PENDING: customer creates booking
    PENDING --> CONFIRMED: admin confirms
    PENDING --> CANCELLED: customer cancels / admin cancels
    CONFIRMED --> IN_PROGRESS: admin starts work
    CONFIRMED --> CANCELLED: customer cancels / admin cancels
    IN_PROGRESS --> COMPLETED: admin completes
    COMPLETED --> [*]
    CANCELLED --> [*]
```

Rules enforced in `app/services/booking_service.py`:

1. Only authenticated users can create bookings.
2. `scheduled_at` must be timezone-aware (naive values are interpreted as UTC) and in the future.
3. Only active services can be booked.
4. A service cannot have two active bookings for the same instant — pre-check **and** a partial
   unique index; races return `409 slot_unavailable`.
5. Customers can read/cancel only their own bookings (`403` otherwise); admins are allowed.
6. Customers may cancel only `PENDING` or `CONFIRMED` bookings.
7. Admins follow the same transition map; skipped or terminal transitions return
   `409 invalid_status_transition`.
8. Completed and cancelled bookings are terminal — no implicit reopening.
9. Registration always creates a `CUSTOMER`; the `role` field cannot be mass-assigned.

---

## 6. API overview

Base URL: `/api/v1` · Interactive docs: `/docs` · OpenAPI JSON: `/openapi.json`

| Module | Method & path | Access | Notes |
|---|---|---|---|
| Auth | `POST /auth/register` | Public | Creates a customer; returns `201` |
| Auth | `POST /auth/login` | Public | OAuth2 form (`username` = email) → Bearer JWT |
| Auth | `GET /auth/me` | Authenticated | Current profile |
| Services | `GET /services` | Public | Search `q`, `category`, `min_price`, `max_price`, `is_active`, sort, pagination |
| Services | `GET /services/{id}` | Public | Inactive services are only visible to admins |
| Services | `GET /services/categories` | Public | Distinct active categories |
| Services | `POST /services` | Admin | Create |
| Services | `PATCH /services/{id}` | Admin | Partial update |
| Services | `DELETE /services/{id}` | Admin | Soft delete / deactivate → `204` |
| Bookings | `POST /bookings` | Authenticated | Create; server snapshots price |
| Bookings | `GET /bookings` | Authenticated | Own bookings; status + date filters, sort, pagination |
| Bookings | `GET /bookings/{id}` | Owner / Admin | Details |
| Bookings | `POST /bookings/{id}/cancel` | Owner / Admin | Only PENDING/CONFIRMED |
| Admin | `GET /admin/bookings` | Admin | All bookings; status/date/user/service/`q` filters |
| Admin | `GET /admin/bookings/{id}` | Admin | Any booking |
| Admin | `PATCH /admin/bookings/{id}/status` | Admin | Validated transition |
| Admin | `GET /admin/stats` | Admin | Dashboard counts + per-status breakdown |
| Users | `GET /users` | Admin | `q`, `role`, `is_active`, sort, pagination |
| Chat | `GET /chat/conversation` | Customer | Own thread + recent messages; marks it read |
| Chat | `POST /chat/messages` | Customer | Persist and broadcast a message |
| Chat | `POST /chat/read` | Customer | Mark incoming messages read |
| Admin Chat | `GET /admin/chat/conversations` | Admin | Inbox with last message + unread count |
| Admin Chat | `GET /admin/chat/conversations/{customer_id}` | Admin | Thread history; marks it read |
| Admin Chat | `POST /admin/chat/conversations/{customer_id}/messages` | Admin | Reply to a customer |
| Admin Chat | `POST /admin/chat/conversations/{customer_id}/read` | Admin | Mark customer messages read |
| Notifications | `GET /notifications` | Authenticated | Latest feed + unread count |
| Notifications | `POST /notifications/{id}/read` | Authenticated | Mark one notification read |
| Notifications | `POST /notifications/read-all` | Authenticated | Clear the unread badge |
| Realtime | `WS /ws?token=…` | Authenticated | `chat.send`, `chat.read`; receives live events |
| Health | `GET /health` | Public | DB connectivity |

### Response conventions

- Paginated collections: `{ items, total, page, page_size, pages }`.
- Errors: `{ detail, code, errors?, request_id }` with meaningful status codes
  (`400/401/403/404/409/422/500`).
- Every response carries `X-Request-ID` (echoed from the request when supplied) and
  `X-Process-Time`.

### Example

```bash
# Login (OAuth2 password form)
TOKEN=$(curl -s -X POST http://localhost:8000/api/v1/auth/login \
  -H 'Content-Type: application/x-www-form-urlencoded' \
  -d 'username=customer@sboms.com&password=Customer123!' \
  | jq -r .access_token)

# Browse services
curl "http://localhost:8000/api/v1/services?q=clean&sort_by=price&order=asc"

# Create a booking
curl -X POST http://localhost:8000/api/v1/bookings \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"service_id":1,"scheduled_at":"2030-01-15T10:30:00Z","notes":"Gate code 1234"}'
```

---

## 7. Frontend

Pages (Next.js App Router):

- `/login`, `/register` — validated forms and API error handling.
- `/dashboard` — customer snapshot: upcoming/completed/pending counts, next appointments.
- `/services` — debounced search, category/price filters, sorting, pagination, skeleton/empty/error
  states.
- `/services/[id]` — service detail and booking CTA.
- `/bookings/new?serviceId=…` — date/time + notes form, client validation, slot-conflict errors.
- `/bookings` — history with status/date filters, details modal, guarded cancellation.
- `/admin` — KPI cards, status pipeline, recent bookings.
- `/admin/services` — create/edit modal, activate/deactivate, filtered management table.
- `/admin/bookings` — all bookings, filters, details modal and transition-safe status updates.
- `/chat` — customer support thread with live messages and read receipts.
- `/admin/chat` — support inbox with per-customer unread counts, live thread and replies.

Shared concerns:

- `AuthProvider` persists the JWT and hydrates the user from `/auth/me`.
- `RealtimeProvider` opens the authenticated WebSocket, reconnects with backoff, owns the
  notification feed/unread badge and exposes `sendChat` / `sendChatRead` plus a subscribe hook.
- `NotificationBell` in the app header shows live unread counts and deep-links to bookings or chat.
- `ChatPanel` is shared by the customer and admin threads (bubbles, timestamps, Enter-to-send).
- Axios request interceptor attaches the Bearer token; response interceptor clears the session and
  redirects on `401`.
- `ProtectedRoute` gates the authenticated shell; `/admin/*` is role-gated.
- Reusable UI kit: `Button`, `Input`, `Select`, `Textarea`, `Card`, `Badge`, `StatusBadge`, `Modal`,
  `ConfirmDialog`, `Pagination`, `EmptyState`, `ErrorState`, skeletons, toasts.
- Responsive layout with a collapsible sidebar and mobile-friendly tables/cards.

> Token storage note: the demo stores the JWT in `localStorage` for simplicity. A production
> hardening step is to move to short-lived access tokens in memory plus a `HttpOnly`, `Secure`
> refresh-token cookie and CSRF protection.

---

## 8. Security

- Passwords hashed with **bcrypt** (cost 12), never returned by the API.
- JWT access tokens signed with HS256, include `sub`, `role`, `iat`, `exp`, `type`, and expire after
  120 minutes by default. Expired/invalid tokens return `401` with `WWW-Authenticate: Bearer`.
- Role checks are dependency-based (`get_current_admin`) and applied to every admin route.
- Ownership checks for booking reads/cancellations prevent horizontal privilege escalation.
- Registration ignores any client-supplied `role`; admins are created only through seeding.
- Pydantic schemas use explicit allow-listed fields; unknown fields are ignored, preventing mass
  assignment (`role`, `user_id`, `status`, `price_at_booking` cannot be injected by customers).
- Account deactivation (`is_active=false`) is enforced on token resolution.
- CORS is an explicit origin allow-list; security headers are added by middleware.
- No runtime secrets are committed — `.env` files are git-ignored, `SECRET_KEY` is required from
  the environment (no code fallback), and `.env.example` documents the variables. The seed account
  passwords are intentionally public demo credentials and should be changed for any real deployment.
  Tests generate a random per-run signing key and never use a shared secret.
- WebSocket connections require a valid bearer token in the connection query string and close with
  code `4401` when authentication fails. Chat REST endpoints re-check ownership/role on every call.
- Generic `500` responses hide internal details while the full stack trace is logged with the
  request ID.

---

## 9. Performance & concurrency notes

- Pagination + whitelisted sorting on all list endpoints; counts use `COUNT(*)` over the same
  filters.
- `selectinload` eager-loads booking → service/user to avoid N+1 queries.
- Indexed foreign keys, status, schedule, email, name and category columns.
- Redis caches service list/detail payloads with short TTLs and invalidates `services:*` on admin
  mutations; failures fall back to the database.
- Concurrency-safe booking slots via the partial unique index and `IntegrityError → 409`.
- Realtime fan-out is O(open sockets for the target users); messages are persisted first and the
  notification feed is paged to the latest 30 items.
- Stateless HTTP instances scale horizontally; PostgreSQL handles write serialization. WebSocket
  fan-out is currently per API process — for multiple processes/instances, move `manager.publish`
  to Redis pub/sub so each process relays events to its own sockets.
- For much higher traffic: managed Postgres with read replicas, Redis for hot reads, background
  workers for email/push notifications, and rate limiting at the edge.
- `pool_pre_ping` avoids stale connections after database restarts.

---

## 10. Tests

```bash
cd backend && pytest -q
# 33 passed
```

Coverage highlights:

- Registration/login, duplicate email, weak password, invalid/expired token, disabled account.
- Role escalation attempts are ignored; admin-only endpoints reject customers.
- Service CRUD, soft delete visibility, search/filter/sort/pagination, empty update rejection.
- Booking creation, price snapshot, past-time rejection, ownership isolation.
- Duplicate active slot conflict; cancelled slots can be reused.
- Customer cancellation rules vs terminal states.
- Admin lifecycle transitions (valid path, skipped transition, reopen rejection).
- Admin booking filters and dashboard statistics.
- Customer/admin chat permissions, unread counts, read state and notification fan-out.
- Booking lifecycle notifications for customers and admins.
- Authenticated WebSocket chat delivery, live notifications and rejected unauthenticated sockets.

---

## 11. Project structure

```
SBOMS/
├── backend/
│   ├── app/
│   │   ├── api/            # deps + v1 routers (auth, services, bookings, chat, admin)
│   │   ├── core/           # config, security, exceptions, logging, Redis cache
│   │   ├── db/             # declarative base + session
│   │   ├── models/         # User, Service, Booking, Conversation, ChatMessage, Notification
│   │   ├── schemas/        # Pydantic v2 request/response models
│   │   ├── services/       # business logic + notification/chat services
│   │   ├── realtime.py     # authenticated WebSocket connection hub
│   │   ├── main.py         # app factory, middleware, lifespan, handlers
│   │   └── seed.py         # idempotent demo data
│   ├── alembic/            # migrations
│   ├── tests/              # pytest suite
│   ├── requirements.txt
│   └── Dockerfile
├── frontend/
│   ├── app/                # App Router routes
│   ├── components/         # UI kit, layout, chat panel, auth guard, notification bell
│   ├── context/            # AuthProvider, ToastProvider, RealtimeProvider
│   ├── lib/                # axios client, types, formatting, validation, transitions
│   ├── scripts/e2e.cjs     # optional browser end-to-end check
│   └── Dockerfile
├── docs/screenshots/       # submission screenshots
├── docker-compose.yml
├── .env.example
└── README.md
```

---

## 12. Environment variables

| Variable | Where | Default | Purpose |
|---|---|---|---|
| `DATABASE_URL` | backend | local Postgres | SQLAlchemy connection string |
| `REDIS_URL` | backend | `redis://127.0.0.1:6379/0` | Cache connection |
| `CACHE_ENABLED` | backend | `true` | Toggle Redis caching |
| `CACHE_TTL_SECONDS` | backend | `60` | Service cache TTL |
| `SECRET_KEY` | backend/compose | **required** (no fallback) | JWT signing key — generate per environment |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | backend | `120` | Token lifetime |
| `CORS_ORIGINS` | backend | `localhost:3000` + `127.0.0.1:3000` | Comma-separated browser origins |
| `SEED_*` | backend | demo values | Seed admin/customer credentials |
| `NEXT_PUBLIC_API_URL` | frontend | `http://localhost:8000/api/v1` | Browser-facing API base URL (baked at build time) |
| `POSTGRES_*` | compose | `sboms` | Compose database credentials |

---

## 13. Screenshots

| Login | Customer dashboard |
|---|---|
| ![Login](docs/screenshots/01-login.png) | ![Dashboard](docs/screenshots/02-dashboard.png) |

| Services | Booking form |
|---|---|
| ![Services](docs/screenshots/03-services.png) | ![Booking](docs/screenshots/04-booking.png) |

| My bookings | Admin overview |
|---|---|
| ![My bookings](docs/screenshots/07-my-bookings.png) | ![Admin](docs/screenshots/05-admin-dashboard.png) |

| Admin services | Admin bookings |
|---|---|
| ![Admin services](docs/screenshots/08-admin-services.png) | ![Admin bookings](docs/screenshots/06-admin-bookings.png) |

| Admin booking detail | Customer support chat |
|---|---|
| ![Admin booking detail](docs/screenshots/09-admin-booking-detail.png) | ![Customer chat](docs/screenshots/10-customer-chat.png) |

| Admin support inbox | Notification centre |
|---|---|
| ![Admin chat](docs/screenshots/11-admin-chat.png) | ![Notifications](docs/screenshots/12-notifications.png) |

See `docs/screenshots/` for the full set.

---

## 14. Deliberate trade-offs / next steps

Implemented in this submission: core requirements, Redis caching, realtime customer/admin chat,
in-app notifications, Pytest suite, Docker Compose, seed data, centralized errors/logging, Swagger.

Not included (would be next): refresh-token rotation, rate limiting, email/push/background
notifications, Redis pub/sub for multi-process WebSocket fan-out, CI pipeline, deployed environment.
The code is structured so these can be added without changing the domain model.

---

## 15. Suggested demo flow

1. Sign in as the **customer** using the demo credentials listed above.
2. Browse `/services`, filter by category/price, open a service, create a booking.
3. Show the booking in **My bookings**, open details, cancel an eligible booking.
4. Try to cancel a completed/cancelled booking or book a taken slot to show error handling.
5. Sign out and sign in as **admin**.
6. Show dashboard stats, create/edit/deactivate a service, then open **Booking management**.
7. Move a booking through `CONFIRMED → IN_PROGRESS → COMPLETED` and show that invalid transitions are
   rejected.
8. Open the notification bell to show live booking updates and the seeded unread items.
9. In a second browser as the customer, open **Support chat** and send a message. As admin, open
   **Support inbox** and reply — both sides update live and the customer receives a notification.
10. Visit `/docs` to demonstrate the OpenAPI contract and bearer authorization.
