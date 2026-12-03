# SBOMS Technical Demonstration — Plan & Script


## 0. Verified current state (checked, not assumed)

| Item | Result |
|---|---|
| Frontend (Next.js) | http://localhost:3000 → 200, title "SBOMS — Service Booking & Order Management" |
| Backend API | http://localhost:8000/health → `{"status":"ok"}` |
| Customer login | `customer@sboms.com` / `Customer123!` → 200, JWT issued |
| Admin login | `admin@sboms.com` / `Admin123!` → 200, JWT issued |
| Seed data | 8 services, 3 bookings (2 PENDING, 1 CONFIRMED), demo chat thread (7 messages), customer notifications |
| Redis | PONG on port 6380 (cache active) |
| Admin stats | 2 users, 8 active services, 3 bookings, per-status breakdown working |
| Frontend routes | `/login`, `/register`, `/services`, `/services/[id]`, `/bookings`, `/bookings/new`, `/chat`, `/dashboard`, `/admin`, `/admin/services`, `/admin/bookings`, `/admin/chat` — all present |
| Booking state machine | `VALID_TRANSITIONS` map in `backend/app/services/booking_service.py` enforces PENDING→CONFIRMED→IN_PROGRESS→COMPLETED; invalid transitions → 409 |
| Partial unique index | `uq_active_booking_slot` on `(service_id, scheduled_at)` WHERE status IN (PENDING, CONFIRMED, IN_PROGRESS) — confirmed in `alembic/versions/2137710b4de9_initial_schema.py` |
| RBAC | `backend/app/api/deps.py`: `get_current_user`, `get_current_admin`, disabled-account check, WWW-Authenticate on 401 |
| Redis fallback | `backend/app/core/cache.py`: 1s timeouts, RedisError → log warning and continue without cache |
| WebSocket hub | `backend/app/realtime.py`: per-user connection sets, `run_coroutine_threadsafe` publish from sync threadpool, stale socket cleanup |

Minor finding: `/favicon.ico` returns 404 (console noise only, cosmetic).

## 1. Recording plan (5:30 target)

| Time | Section | Content |
|---|---|---|
| 00:00–00:25 | Intro | Project name, stack, what it does (customer books, admin manages) |
| 00:25–00:50 | Running app | Health endpoint, Swagger at /docs, landing page |
| 00:50–02:00 | Customer workflow | Login, dashboard, services (search + category + price + pagination), service detail, create booking, booking history, cancel |
| 02:00–02:45 | Validation & errors | Bad login, duplicate registration, past-date booking, duplicate slot 409, empty search result, invalid admin transition 409 |
| 02:45–04:00 | Admin workflow | Admin dashboard stats, create service, edit service, deactivate, booking lifecycle PENDING→CONFIRMED→IN_PROGRESS→COMPLETED |
| 04:00–04:40 | Realtime | Two browser contexts: customer sends chat message, admin receives live, replies, customer receives; notification bell |
| 04:40–05:15 | Architecture tour | Project structure, layering, key decisions (30–45s of code only) |
| 05:15–05:30 | Wrap-up | Challenges, tests (33 pytest), trade-offs |

## 2. Browser interaction checklist (Playwright MCP)

### Part A — Customer
1. Navigate to http://localhost:3000 → redirects to /login
2. Screenshot login page
3. Fill email `customer@sboms.com`, password `Customer123!` → Sign in
4. Screenshot dashboard (counts + next appointments)
5. Open /services; type in search box "clean" (debounced)
6. Apply category filter; apply price filter (min/max); change sort
7. Reset filters; navigate pagination
8. Open a service detail page; screenshot
9. Click Book → /bookings/new?serviceId=… ; pick future date/time, notes; submit
10. Screenshot booking history with new PENDING booking
11. Open details modal; screenshot
12. Cancel the new booking; confirm dialog; verify CANCELLED badge

### Part B — Validation & errors
1. Log out. On /login submit wrong password → inline error (401)
2. Register with `customer@sboms.com` (existing email) → duplicate email error
3. Register with weak password / mismatched confirm → client validation
4. Booking form with a past date → rejected ("Booking time must be in the future")
5. Book the exact same slot already taken → 409 slot_unavailable
6. Search services for gibberish ("zzzz") → EmptyState component
7. (Admin phase) try status PENDING → COMPLETED → 409 invalid_status_transition
8. Ownership: open booking details of another user's booking via API with customer token → 403 (shown via Swagger, safe)

### Part C — Admin
1. Log out customer; log in `admin@sboms.com` / `Admin123!`
2. Screenshot admin dashboard (KPI cards, status pipeline, recent bookings)
3. /admin/services → Create service (name, category, price, duration, description)
4. Edit that service (change price)
5. Deactivate it; verify it disappears from customer-facing list but stays in admin table
6. /admin/bookings → filters; open the pending booking created in Part A (or seeded #3)
7. Transition: PENDING → CONFIRMED → screenshot; → IN_PROGRESS; → COMPLETED
8. Attempt invalid transition (reopen COMPLETED) → 409 error surfaced in UI
9. Screenshot updated booking detail

### Part D — Realtime
1. Keep admin context open on /admin/chat
2. New isolated browser context (or second tab after logout): customer on /chat
3. Customer sends "Hi, can you confirm my booking?"
4. Verify message appears in admin inbox without refresh (WebSocket)
5. Admin replies; verify it appears on customer side live
6. Show notification bell unread badge increment on customer side; open notifications

### Part E — Architecture (terminal/editor, brief)
- `docker compose ps`-style view (or note services running)
- `tree` of backend/app and frontend/app
- Show: `api/v1/bookings.py` (thin router) vs `services/booking_service.py` (rules) vs `schemas/booking.py` vs `models/booking.py`
- `alembic/versions/` — 2 migrations; highlight partial index line
- `core/cache.py` — fallback logic
- `realtime.py` — connection hub
- `core/exceptions.py` — error envelope
- `pytest -q` → 33 passed (run once before recording; show output)

## 3. Narration script (natural, simple English)

**Intro (0:00):** "Hi, I'm [name]. This is SBOMS, a service booking and order management system I built with FastAPI, Next.js 14, PostgreSQL and Redis. Customers browse and book services, and administrators manage the full booking lifecycle. Let me show you how it works."

**Running app (0:25):** "The stack is running locally: the API health check returns OK, and the frontend is up. The API is fully documented with Swagger. I'll demo through the real UI — everything you see is hitting the live backend."

**Customer (0:50):** "First, the customer flow. I log in — authentication is JWT with role-based access control. The dashboard shows my upcoming, pending and completed bookings. Under services I can search, filter by category and price, sort and paginate. I open a service and create a booking for a future date. The server snapshots the current price, so later price changes don't affect existing bookings. My booking appears in history as PENDING, with details, and I can cancel it — cancellation is only allowed in PENDING or CONFIRMED."

**Errors (2:00):** "Error handling is deliberate throughout. Wrong credentials give a clean 401. Registering an existing email fails. A booking in the past is rejected server-side. Booking a slot that's already taken returns 409 — there's a partial unique index in Postgres that makes this race-proof. A search with no matches shows a proper empty state, not a blank page. And invalid status transitions, like reopening a completed booking, return 409 with a consistent error body."

**Admin (2:45):** "Now the admin. The dashboard aggregates live statistics. I create a new service, edit its price, and deactivate it — it's a soft delete, so historical bookings stay intact. In booking management I take the booking I just created through the lifecycle: confirmed, in progress, completed. Every transition is validated against a state machine, and the customer gets a notification at each step."

**Realtime (4:00):** "There's realtime support chat over an authenticated WebSocket. I have the customer on the left and the admin inbox on the right. The customer sends a message — the admin sees it instantly, no refresh. The admin replies — the customer receives it live, and the notification badge updates."

**Architecture (4:40):** "The backend is layered: routers only handle HTTP, services hold business rules, Pydantic schemas validate, and SQLAlchemy models define the data. Alembic manages migrations. Redis caches the service catalogue and fails gracefully to the database if it goes down. The WebSocket hub tracks connections per user and pushes chat and notification events. Errors go through one centralized handler with a consistent shape. The pytest suite covers auth, RBAC, the booking state machine, slot conflicts and the WebSocket — 33 tests, all passing."

**Close (5:15):** "The main trade-offs I'm aware of: tokens live in localStorage for the demo — production would use refresh-token rotation — and the WebSocket hub is in-process, so multi-instance scaling would need Redis pub/sub. Thanks for watching."

## 4. Test accounts & demo data

| Role | Email | Password |
|---|---|---|
| Admin | admin@sboms.com | Admin123! |
| Customer | customer@sboms.com | Customer123! |

Pre-existing demo data (do not delete): 8 services, bookings #1 (CONFIRMED Deep Home Cleaning), #2 (PENDING Express Car Wash), #3 (PENDING Air Conditioner Service), 1 chat conversation with 7 messages, customer + admin notifications.

For the demo we create then cancel/complete throwaway items:
- 1 new customer booking (cancelled by customer at the end of Part A)
- 1 new booking for admin lifecycle (completed in Part C) — or reuse seeded #3
- 1 new admin service "Demo Lawn Mowing" (edited, then deactivated — deactivation is the soft delete, safe)

## 5. Technical decision explanations (verified against source)

1. **Sync SQLAlchemy** — booking flows are short and transactional; simpler to reason about and test; API stays stateless.
2. **Price snapshot** — `price_at_booking` column stores the agreed price at booking time; later service price changes can't rewrite history.
3. **Soft delete for services** — `DELETE /services/{id}` sets `is_active=false`; historical bookings keep valid references.
4. **Partial unique index** — `uq_active_booking_slot` on `(service_id, scheduled_at)` applies only to active statuses; cancelled slots can be re-booked, and races between two concurrent bookings collapse into an IntegrityError → 409.
5. **Ownership + RBAC** — `_ensure_owner_or_admin` checks `user_id`; `get_current_admin` guards every admin route; the client hides actions but the server re-enforces.
6. **Redis optional** — 1-second timeouts; every cache call is wrapped in try/except RedisError and falls back to the database; a failed cache never fails a request.
7. **Notifications** — written to PostgreSQL after the domain change commits (transactional outbox pattern), then pushed over WebSocket; notification failure is logged, never rolled back.
8. **WebSocket hub** — `ConnectionManager` keeps a set of sockets per user; `publish` is called from sync threadpool code, so it schedules `send_to_users` onto the event loop with `run_coroutine_threadsafe`; dead sockets are pruned.
9. **409 for invalid transitions** — 409 Conflict means "request conflicts with current resource state," which is exactly what an illegal state change is; clients can distinguish validation (422) from state conflicts (409).
10. **Error consistency** — one AppException type + FastAPI exception handlers produce `{detail, code, errors?, request_id}` with X-Request-ID and X-Process-Time on every response.

## 6. Genuine challenges & solutions

1. **Concurrency-safe slot booking.** A pre-check ("is this slot free?") loses under two simultaneous requests. Solution: the partial unique index in Postgres as the source of truth, with the service layer translating IntegrityError into 409 — verified in `booking_service.py` (IntegrityError import + catch) and the initial migration.
2. **Realtime from a sync codebase.** Booking and chat logic run in FastAPI's sync threadpool, but `websocket.send_json` must run on the event loop. Solution: the hub binds the main loop at startup and `publish` schedules coroutine execution thread-safely (`realtime.py`), plus stale-socket cleanup so one dead client can't break fan-out.
3. **Keeping completed bookings valid when services change.** Editing or deleting a service must not corrupt history. Solution: price snapshots on bookings, soft delete for services, and `ON DELETE RESTRICT` foreign keys.

## 7. Screenshots to capture (into `demo/screenshots/`)

1. 01-login.png — login page
2. 02-dashboard.png — customer dashboard
3. 03-services.png — services with filters
4. 04-service-detail.png — service detail
5. 05-booking-form.png — booking form
6. 06-bookings.png — booking history (new PENDING)
7. 07-booking-cancelled.png — cancelled state
8. 08-login-error.png — invalid credentials
9. 09-empty-search.png — no-results empty state
10. 10-admin-dashboard.png — admin stats
11. 11-admin-services.png — service CRUD table
12. 12-admin-lifecycle.png — booking mid-transition
13. 13-chat-customer.png + 14-chat-admin.png — live chat both sides
15. 15-notifications.png — notification bell/feed
16. 16-swagger.png — API docs

## 8. OBS recording checklist

- OBS Studio → Scene: "SBOMS Demo", sources: Browser Window (Chrome 1920×1080) + optional Terminal (small, for pytest)
- 1920×1080 @ 30fps, x264, bitrate 6000 kbps
- Browser: single window, 100–110% zoom, bookmarks bar hidden, only demo tabs
- Close personal tabs; no other sessions logged in
- Never show: .env contents, JWT strings, tokens in devtools. When logging in, the demo credentials are public README values — acceptable to type on screen; type passwords without narrating them
- Mouse: slow, deliberate; pause on the element you're describing
- Mic: test 10s before starting; record room quiet
- Do a 60s rehearsal of the chat part first (two contexts) — it's the riskiest segment
- Record one take; if a flow breaks, investigate, fix nothing in source, note it, re-record that segment only

## 9. Execution order (once approved)

1. Run `pytest -q` in backend (capture output for the video)
2. Execute Parts A→D with Playwright MCP, capturing screenshots as listed
3. Verify each 409/403/empty state actually appears; record honest results
4. Compile findings report (anything broken → documented)
5. Hand you the narration script + checklist for your recording session
