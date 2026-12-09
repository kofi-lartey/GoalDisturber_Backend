# Frontend API Inventory (GoalDistuber)

Based on a full scan of `frontend/src` (routes/pages, `AuthContext`, `useCurriculumProgress`, `goalInsights`, goal-wall/goal-detail data, import/parse flow, nudges/alerts/settings, and all `localStorage`/`sessionStorage` keys).

## Current frontend state (what the backend must replace)
- **Auth (demo-only, local):** `gd_users`, `gd_pending`, `gd_reset`, `gd_session`, `gd_otp_hint` (`AuthContext.jsx`, Login/SignUp/VerifyOtp/Forgot/Reset).
- **Goals/plans (local):** `goal-disturber-description` (describe draft), `goal-disturber-ai-answer` (AI plan text), `goal-disturber-parse-draft` / `goal-disturber-saved-goal` (parsed/saved plan), saved-goal read by Goals/Wall/GoalDetail.
- **Progress/completion (local):** `goal-disturber-curriculum-progress-v1` keyed by `{curriculumId}:{itemId}` (`useCurriculumProgress`); `goal-disturber-month-progress` (`MonthDetailPage`).
- **Social/local engagement:** `goal-disturber-goal-detail-<id>` (likes/comments/resources per goal detail), like state in GoalWall local component state.
- **Nudges/alerts (derived local):** `goal-disturber-nudge-statuses`, `goal-disturber-unread-nudges`; alerts/nudges computed client-side from progress.
- **UI prefs:** `theme`, sidebar expanded.
- **Static/catalog data in bundle:** curricula (`curriculum.ai-ml.js`), goal-wall catalog (`goals.unified.js`), checklists, system config.
- **No HTTP client today** (no `fetch`/`axios`/`VITE_` API base). All "dynamic" behavior is local.

## Global conventions (apply to all APIs)
- Base: `/api/v1`. JSON. Auth: `Authorization: Bearer <access_token>`; refresh via HttpOnly secure cookie (or refresh token endpoint for mobile/RN).
- IDs: UUID/ULID. Timestamps: ISO-8601 UTC. Optimistic/offline-safe writes accept `clientMutationId` (idempotency key).
- Pagination: `?cursor=&limit=` -> `{ items, nextCursor }`.
- Errors: `{ error: { code, message, details? } }`.
- Sync/offline: every mutable resource returns `updatedAt`, `version` (or etag); list endpoints support `?updatedSince=`.
- Ownership/visibility: goal resources enforce `visibility` (`public|private`) and owner.

---

## Build order (recommended)

### Phase 0 — Foundation (build first)
| # | Method | Endpoint | Purpose | Used by / replaces |
|---|---|---|---|---|
| 0.1 | GET | `/health` | Liveness/readiness. | Ops/deploy. |
| 0.2 | GET | `/config/public` | Public runtime config/feature flags (push enabled, channels available, vapid public key, app versions). | App bootstrap / PWA + RN. |
| 0.3 | GET | `/me` | Current session user + profile summary. | `AuthProvider` bootstrap (`gd_session`). |
| 0.4 | POST | `/auth/signup` | Create pending signup, send OTP. Body: `{ fullName, nickname, email, age, sex, passcode }`. | `SignUp.jsx` / `AuthContext.signup`. |
| 0.5 | POST | `/auth/otp/verify` | Verify signup OTP; create user; return session. Body: `{ nickname, code }`. | `VerifyOtp.jsx`. |
| 0.6 | POST | `/auth/otp/resend` | Resend signup OTP. Body: `{ nickname }`. | `VerifyOtp.jsx`. |
| 0.7 | POST | `/auth/login` | Login with nickname + passcode; return tokens + user. | `Login.jsx`. |
| 0.8 | POST | `/auth/refresh` | Rotate access token (and refresh). | Silent session restore / RN. |
| 0.9 | POST | `/auth/logout` | Revoke session/refresh token. | Profile/Settings logout. |
| 0.10 | POST | `/auth/password/forgot` | Request reset OTP (non-enumerating). Body: `{ nickname }`. | `ForgotPassword.jsx`. |
| 0.11 | POST | `/auth/password/reset` | Verify reset code + set new passcode. Body: `{ nickname, code, newPasscode }`. | `ResetPassword.jsx`. |
| 0.12 | GET | `/me/profile` | Full profile. | `ProfilePage`, `SettingsPage`. |
| 0.13 | PATCH | `/me/profile` | Update profile (name, email, avatar, age/sex as allowed). | Profile/settings edit. |
| 0.14 | PATCH | `/me/password` | Change passcode (authenticated). | Settings > Account. |
| 0.15 | DELETE | `/me` | Delete account (and data/export option). | Settings > Privacy/Account. |

### Phase 1 — Core goal system (main product)
| # | Method | Endpoint | Purpose | Used by / replaces |
|---|---|---|---|---|
| 1.1 | GET | `/catalog/curricula` | List available curriculum templates (AI/ML, Photoshop, etc.). | `curriculum.ai-ml.js` catalog. |
| 1.2 | GET | `/catalog/curricula/:curriculumId` | Full curriculum (months/weeks/resources/quizzes/climax/reward). | Curriculum/Month/Checklist/Today/Dashboard. |
| 1.3 | POST | `/goals` | Create a goal (from describe/import/parse flow). Body: `{ title, category, level, durationMonths, startDate, visibility, source: 'template'|'ai_plan', curriculumId?, plan? }`. | `ParsePage.saveGoal`, `Describe/Import` flow. |
| 1.4 | GET | `/goals` | List my goals (filters: `status`, `visibility`, `q`). | `GoalsPage`, dashboard/profile. |
| 1.5 | GET | `/goals/:goalId` | Goal detail (plan, metadata, ownership, stats). | `GoalDetailPage`, MonthDetail. |
| 1.6 | PATCH | `/goals/:goalId` | Update goal metadata/plan (owner; visibility locked after create per current UI rule). | Parse/edit (before/after save per rule). |
| 1.7 | DELETE | `/goals/:goalId` | Archive/delete goal. | Goals management. |
| 1.8 | GET | `/goals/:goalId/plan` | Normalized plan structure (months/weeks/tasks/quizzes/climax/rewards). | Parse/Month/Checklist/GoalDetail. |
| 1.9 | PUT | `/goals/:goalId/plan` | Save/replace parsed plan (from Parse page). | `ParsePage` draft->save. |
| 1.10 | GET | `/goals/:goalId/progress` | Progress summary: overall %, months done, done/total, streak, last activity. | Dashboard/Today/Calendar/Profile/GoalDetail. |
| 1.11 | GET | `/goals/:goalId/progress/items` | Item-level completion state (map of itemId -> done/at). `?updatedSince=` for sync. | Replaces `goal-disturber-curriculum-progress-v1`. |
| 1.12 | PUT | `/goals/:goalId/progress/items/:itemId` | Set/toggle completion (idempotent). Body: `{ done, completedAt?, clientMutationId }`. | `useCurriculumProgress.toggle`, MonthDetail/CourseModule/MonthlyChecklist/Today. |
| 1.13 | POST | `/goals/:goalId/progress/items/batch` | Batch completion updates (offline sync replay). | PWA/RN sync queue. |
| 1.14 | GET | `/goals/:goalId/months/:monthId/progress` | Month-level progress. | Month/Curriculum views. |
| 1.15 | POST | `/goals/:goalId/checkins` | Record daily/weekly check-in (mood, note, next action). | `CheckInCard` / accountability. |
| 1.16 | GET | `/goals/:goalId/checkins` | Check-in history (calendar/heatmap). | Calendar/insights. |
| 1.17 | GET | `/goals/:goalId/activity` | Activity feed (task_completed, quiz_passed, climax_shipped, comment). | GoalDetail activity feed. |
| 1.18 | GET | `/me/dashboard` | Aggregated dashboard payload: active goals, next items, top alerts, nudges summary, today schedule. | `DashboardPage` (one-call bootstrap). |
| 1.19 | GET | `/me/today` | Today's queue/next incomplete items across goals (filter by goal). | `TodayPage` / `flattenIncomplete` server-side. |
| 1.20 | GET | `/me/insights` | Consistency/pace metrics, heatmap data, per-goal pace. | `CalendarPage` (replaces deterministic fake heatmap). |

### Phase 2 — Goal Wall & social (public/community)
| # | Method | Endpoint | Purpose | Used by / replaces |
|---|---|---|---|---|
| 2.1 | GET | `/wall/goals` | Public goal-wall feed. Filters: `q`, `username`, `planTitle`, `visibility=public`, `category`, `sort`, `cursor`. | `GoalWallPage`, `GoalWall.jsx`, Wall filters. |
| 2.2 | GET | `/wall/goals/:goalId` | Public goal detail (access-controlled; private only for owner). | `GoalDetailPage` resolve + access control. |
| 2.3 | POST | `/wall/goals/:goalId/likes` | Like a goal (idempotent). | GoalDetail/GoalCard like. |
| 2.4 | DELETE | `/wall/goals/:goalId/likes` | Unlike. | Like toggle. |
| 2.5 | GET | `/wall/goals/:goalId/comments` | List comments (threaded, paged). | GoalDetail comments. |
| 2.6 | POST | `/wall/goals/:goalId/comments` | Add comment/reply. Body: `{ body, parentId?, clientMutationId }`. | GoalDetail composer/reply. |
| 2.7 | DELETE | `/wall/goals/:goalId/comments/:commentId` | Delete own comment (moderation/owner rules). | Comment management. |
| 2.8 | GET | `/wall/goals/:goalId/resources` | List goal resources. | GoalDetail resources. |
| 2.9 | POST | `/wall/goals/:goalId/resources` | Add resource (owner). Body: `{ title, url, kind? }`. | GoalDetail add resource. |
| 2.10 | DELETE | `/wall/goals/:goalId/resources/:resourceId` | Remove resource (owner). | GoalDetail remove resource. |
| 2.11 | GET | `/wall/leaderboard` | Top streaks/consistency. | `LeaderboardCard` / `goals.unified` streaks. |
| 2.12 | GET | `/wall/live` | Live/public check-ins feed. | `LiveFeedCard`. |
| 2.13 | GET | `/wall/stats` | Aggregate stats (active goals, weekly check-ins %). | `GOAL_WALL_STATS`. |

### Phase 3 — Nudges, alerts & notifications (proactive system)
| # | Method | Endpoint | Purpose | Used by / replaces |
|---|---|---|---|---|
| 3.1 | GET | `/me/notification-preferences` | Get nudge/alert preferences (channels, quiet hours, timezone, escalation, frequency). | `SettingsPage` (Notifications/Integrations). |
| 3.2 | PUT | `/me/notification-preferences` | Update preferences. Body: `{ timezone, quietHours, channels:{inApp,push,email,sms,whatsapp,telegram,...}, escalationRules, dailySummary }`. | Settings save. |
| 3.3 | GET | `/me/notifications` | Notification/nudge inbox. Filters: `status=unread|read|done`, `type`, `cursor`. | `NudgesPage`. |
| 3.4 | GET | `/me/notifications/unread-count` | Badge count. | Sidebar badge (`goal-disturber-unread-nudges`). |
| 3.5 | PATCH | `/me/notifications/:id` | Mark read/done/dismissed. Body: `{ status }`. | `NudgesPage` mark read/done. |
| 3.6 | POST | `/me/notifications/mark-all-read` | Bulk mark read. | Nudges UX. |
| 3.7 | GET | `/me/alerts` | Computed/served disturbance alerts (overdue/slipping/streak/milestone). | `AlertsPage` / `buildAlerts`. |
| 3.8 | POST | `/me/push-subscriptions` | Register Web Push subscription (PWA). Body: `{ endpoint, keys:{p256dh,auth}, userAgent, platform:'web' }`. | PWA Web Push. |
| 3.9 | DELETE | `/me/push-subscriptions/:id` | Unregister subscription. | Push opt-out/device cleanup. |
| 3.10 | POST | `/me/devices` | Register device/app client (web/RN/desktop/extension). Body: `{ platform, appVersion, pushToken?, capabilities[] }`. | RN/mobile/desktop/extension. |
| 3.11 | PATCH | `/me/devices/:deviceId` | Update token/capabilities/last seen. | Token refresh. |
| 3.12 | DELETE | `/me/devices/:deviceId` | Revoke device. | Logout/device management. |
| 3.13 | POST | `/me/nudges/test` | Send a test nudge to selected channel (owner only, rate-limited). | Settings "Test notification". |
| 3.14 | POST | `/webhooks/inbound/:provider` | Inbound provider webhooks (WhatsApp/Telegram/SMS delivery status, replies like DONE/SNOOZE). | Channel delivery/status sync. |

### Phase 4 — Calendar & external nudge channels
| # | Method | Endpoint | Purpose | Used by / replaces |
|---|---|---|---|---|
| 4.1 | GET | `/me/calendar/events` | Calendar view of planned tasks/check-ins/nudges. `?from=&to=`. | Calendar page real schedule. |
| 4.2 | POST | `/me/calendar/export.ics` (or GET) | Generate `.ics` for goal/check-ins/focus blocks (offline-friendly download). | "Add to calendar" (no OAuth). |
| 4.3 | POST | `/integrations/google-calendar/connect` | Start OAuth. | Settings integrations. |
| 4.4 | GET | `/integrations/google-calendar/callback` | OAuth callback. | OAuth completion. |
| 4.5 | POST | `/integrations/google-calendar/sync` | Create/update focus blocks & reminders. | Calendar auto-blocks. |
| 4.6 | POST | `/integrations/microsoft-calendar/connect` | Start OAuth. | Settings integrations. |
| 4.7 | GET | `/integrations/microsoft-calendar/callback` | OAuth callback. | OAuth completion. |
| 4.8 | GET | `/me/integrations` | Connected integrations/channels status. | Settings. |
| 4.9 | DELETE | `/me/integrations/:provider` | Disconnect integration. | Settings. |
| 4.10 | POST | `/me/integrations/email/verify` | Verify/confirm email channel. | Email nudge opt-in. |
| 4.11 | POST | `/me/integrations/telegram/link` | Issue Telegram link/deep-link token. | Telegram bot pairing. |
| 4.12 | POST | `/me/integrations/whatsapp/opt-in` | WhatsApp opt-in/number capture (compliance). | WhatsApp channel. |

### Phase 5 — Offline-first / sync (PWA + React Native)
| # | Method | Endpoint | Purpose | Used by / replaces |
|---|---|---|---|---|
| 5.1 | POST | `/sync/pull` | Pull changes since cursor. Body: `{ cursor, collections:[goals,progress,notifications,checkins,...] }`. | PWA/RN initial + incremental sync. |
| 5.2 | POST | `/sync/push` | Push queued local mutations (idempotent by `clientMutationId`). Body: `{ mutations:[...] }`. | Offline queue replay. |
| 5.3 | GET | `/sync/cursor` | Current server cursor / watermark. | Sync bootstrap. |
| 5.4 | POST | `/sync/conflicts/resolve` (optional) | Resolve conflict (or use deterministic rule: last-write-wins per item, server-wins for permissions). | Multi-device edge cases. |

### Phase 6 — AI / plan generation (optional but matches current flow)
| # | Method | Endpoint | Purpose | Used by / replaces |
|---|---|---|---|---|
| 6.1 | POST | `/ai/plan/generate` | Generate plan from goal brief (server-side LLM call). Body: `{ goalTitle, category, durationMonths, level, startDate, context, outcome }`. | `Describe/Import` (alternative to copy-paste). |
| 6.2 | POST | `/ai/plan/parse` | Parse raw AI text into normalized plan JSON (same parser rules as frontend). | `ParsePage` / validation consistency. |
| 6.3 | POST | `/ai/nudges/compose` (optional) | Generate personalized nudge copy. | Nudge quality. |

### Phase 7 — Admin / ops (internal)
| # | Method | Endpoint | Purpose |
|---|---|---|---|
| 7.1 | POST | `/internal/scheduler/run` | Trigger scheduler tick (cron/worker invokes). |
| 7.2 | POST | `/internal/notifications/dispatch` | Dispatch queued notifications to channels. |
| 7.3 | GET | `/admin/metrics` | Delivery/open/completion metrics. |
| 7.4 | POST | `/admin/catalog/curricula` | Manage curriculum catalog (if not static). |

---

## Minimal data models (to support the above)
- **User:** `id, nickname, fullName, email, age, sex, status, createdAt`.
- **Goal:** `id, ownerId, title, category, level, durationMonths, startDate, visibility, source, curriculumId?, createdAt, updatedAt`.
- **PlanMonth/Week/Item:** normalized from Parse page (`month.goal`, `weeks[].learn/read/task`, `quizzes[]`, `projects[]/climax`, `rewards[]`).
- **ProgressItem:** `goalId, itemId, done, completedAt, updatedAt, clientMutationId`.
- **Checkin:** `goalId, userId, type, note, createdAt`.
- **Nudge/Notification:** `id, userId, goalId?, type, channel, title, message, href, status, scheduledFor, sentAt`.
- **NotificationPreference:** `userId, timezone, quietHours, channels, escalation, digest`.
- **PushSubscription/Device:** endpoint/token, platform, capabilities.
- **Social:** `Like(goalId,userId)`, `Comment(id,goalId,userId,parentId,body,createdAt)`, `Resource(id,goalId,title,url,kind)`.

## Key implementation notes (from frontend behavior)
- **Privacy rule is enforced in UI:** Parse page says visibility "cannot be changed after saving" — backend should enforce this (or explicitly allow owner change and update UI).
- **Access control:** Goal detail is public if `visibility==='public'` else owner-only (`GoalDetailPage`); wall feed exposes only public goals by default.
- **Progress source of truth:** move `useCurriculumProgress` from localStorage to `/goals/:id/progress/items` (+ batch/sync). Keep item IDs stable (`{curriculumId}:{itemId}` style or server IDs mapped).
- **Nudges/alerts:** can remain computed initially, but store status/delivery (`read/done/sent`) server-side for cross-device/RN parity.
- **Offline/PWA/RN parity:** use the same mutation envelope (`clientMutationId`, `updatedAt`, `version`) so the web PWA IndexedDB queue and React Native offline store replay through the same `/sync/*` (or batch) endpoints.
- **Security:** passcode hashing server-side (Argon2id/bcrypt); never return OTP in production; rate-limit auth/OTP/reset/test-nudge endpoints.
