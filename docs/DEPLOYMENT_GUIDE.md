# ASTROCODE — Deployment Guide

> Tagline: **"CHILL, PILL and CODE"**

## 1. Prerequisites
- Java 21+ (verified on JDK 25.0.2 with `--release 21`)
- Node.js 20+ (verified on Node v24.15.0)
- Docker & Docker Compose (verified on Docker 29.10.1)

## 2. Environment Configuration
1. Copy `.env.example` to `.env`:
   ```bash
   cp .env.example .env
   ```
2. Replace all placeholder secrets before deploying outside local development:
   - `DB_HOST`, `DB_PORT`, `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD`, `DB_SSLMODE`, `DB_POOL_MAX_SIZE`: Database settings.
     - For **Supabase**, use the **Shared/Session Pooler** host on port `5432` (not transaction pooler port `6543`, so Flyway advisory locks and JDBC prepared statements work reliably), set `DB_SSLMODE=require`, and keep `DB_POOL_MAX_SIZE=5` (`.env` / container env). Note that special characters in your DB password only need percent-encoding inside `postgresql://...` URIs, not when passed separately via `POSTGRES_PASSWORD`.
   - `JWT_SECRET`: Unique random 256-bit+ secret (enforced at startup by `JwtService` whenever `SPRING_PROFILES_ACTIVE=prod`).
   - `GITHUB_TOKEN_ENCRYPTION_KEY`: Dedicated secret for encrypting stored GitHub OAuth tokens independently of `JWT_SECRET`.
   - `COOKIE_SECURE=true`: Required in HTTPS deployments so `devsync_refresh` cookies carry the `Secure` attribute.
   - `CORS_ALLOWED_ORIGINS`: Exact production origin (e.g., `https://devsync.example.com`).
3. Configure external integrations as needed:
   - **Code Execution**: **OnlineCompiler.io API** is the sole execution provider: set `ONLINECOMPILER_API_KEY` (required for live runs) and optional `ONLINECOMPILER_API_URL`, `ONLINECOMPILER_JAVA_COMPILER`, `ONLINECOMPILER_PYTHON_COMPILER`, `ONLINECOMPILER_C_COMPILER`, `ONLINECOMPILER_CPP_COMPILER`.
   - **AI Assistant**: `AI_PROVIDER` (`mock` | `openai` | `gemini` | `anthropic`), `AI_API_KEY`, primary `AI_MODEL=gemini-3.5-flash-lite`, verified free-tier `AI_FALLBACK_MODELS=gemini-3.1-flash-lite,gemini-3.6-flash`, `AI_VERIFY_FALLBACK_MODELS=true`, bounded rate/quota caps (`AI_RATE_LIMIT_PER_MIN=10`, `AI_USER_DAILY_LIMIT=100`, `AI_GLOBAL_RATE_LIMIT_PER_MIN=12`, `AI_GLOBAL_DAILY_LIMIT=900`, `AI_MAX_CONCURRENT_REQUESTS=4`), and `AI_MAX_OUTPUT_TOKENS=1024`. Optional `AI_API_URL` overrides the upstream base URL. Keep billing disabled on Google AI Studio to remain strictly on the free tier.
   - **GitHub OAuth**: Register a GitHub OAuth App with callback `https://astrocode.example.com/github/callback` and set `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `GITHUB_REDIRECT_URI`, and `GITHUB_SCOPES=repo`.
   - **WebRTC NAT Traversal / SFU**: Set `WEBRTC_STUN_URL`, `WEBRTC_TURN_URL` (`turns:...`), `WEBRTC_TURN_USERNAME`, `WEBRTC_TURN_CREDENTIAL`, and optional `WEBRTC_MODE=livekit` + `LIVEKIT_URL`.

## 3. Local Development Startup
```bash
docker compose up -d postgres
mvn -f backend/pom.xml spring-boot:run
npm --prefix frontend run dev -- --port 5173
```
- Frontend: `http://localhost:5173`
- Backend API: `http://localhost:8080`

## 4. Containerized Stack (`docker-compose.yml`)
1. `docker compose config` validates service orchestration (`postgres` -> `backend` -> `frontend`).
2. `docker-compose.yml` binds PostgreSQL (`5432`) and Spring Boot (`8080`) to `127.0.0.1` by default (`HOST_BIND=127.0.0.1`) so external requests enter through Nginx (`3000:80`).
3. Build and boot containers:
   ```bash
   docker compose up --build -d
   ```
   *Note: If your host network sits behind a corporate TLS inspection proxy, add your root CA certificate to Docker Desktop / the build environment so `docker.io` base image pulls (`eclipse-temurin`, `node`, `nginx`) succeed.*

## 5. Production JAR + Static Preview Mode (Non-Docker Host Deployment)
```bash
mvn -f backend/pom.xml -DskipTests package
npm --prefix frontend run build
```
Run the backend with `SPRING_PROFILES_ACTIVE=prod` and `.env` variables exported:
```bash
java -jar backend/target/devsync-backend-0.1.0-SNAPSHOT.jar
```
Serve `frontend/dist` behind Nginx using [frontend/nginx.conf](file:///c:/Users/DELL/OneDrive/Desktop/DEVSYNC/frontend/nginx.conf).

## 6. HTTPS, Reverse Proxy & WebSockets
Browsers require HTTPS for `COOKIE_SECURE=true` and WebRTC camera/microphone/screen capture outside localhost.
- Terminate TLS (Let's Encrypt / cloud ACM) using [deploy/nginx-https.conf](file:///c:/Users/DELL/OneDrive/Desktop/DEVSYNC/deploy/nginx-https.conf).
- Keep `server.forward-headers-strategy: native` (configured in `application.yml`).
- Ensure `Upgrade` / `Connection: upgrade` and `proxy_read_timeout 3600s` / `proxy_send_timeout 3600s` remain enabled on `/ws/` for `/ws/yjs/*`, `/ws/rooms/*`, and `/ws/interviews/*`.

## 7. Health Checks & Backups
- API & Database readiness: `GET /api/health` (`{"status":"UP","database":"UP"}`)
- Spring Actuator probes: `GET /actuator/health`
- Persist and snapshot the `devsync_pgdata` Docker volume (or point `DB_HOST` to managed PostgreSQL with automated point-in-time recovery). Flyway migrations `V1`–`V11` execute automatically on startup (including backward-compatible interview enhancements in `V11__interview_enhancements.sql`).

## 8. Cloud Deployment: Supabase + Render + Netlify

ASTROCODE includes ready-to-use Blueprint and Edge configs: [render.yaml](file:///c:/Users/DELL/OneDrive/Desktop/DEVSYNC/render.yaml), [netlify.toml](file:///c:/Users/DELL/OneDrive/Desktop/DEVSYNC/netlify.toml), and [frontend/public/_redirects](file:///c:/Users/DELL/OneDrive/Desktop/DEVSYNC/frontend/public/_redirects).

### Step 1: Supabase PostgreSQL (Already Provisioned)
- Use Supabase's **Shared / Session Pooler** host on **port `5432`** (e.g. `aws-0-ap-southeast-1.pooler.supabase.com`), `DB_SSLMODE=verify-full`, `DB_SSL_FACTORY=org.postgresql.ssl.DefaultJavaSSLFactory`, `DB_POOL_MAX_SIZE=5`, `DB_POOL_MIN_IDLE=1`.
- The backend image imports `Supabase Root 2021 CA` (`backend/src/main/resources/certs/supabase-prod-ca-2021.crt`) into the JVM truststore (`cacerts`) and runs `PostgresTlsInitializer` at startup to pre-warm TLS 1.3/X25519/PKIX primitives before HikariCP/Flyway open connections, preventing Supavisor's ~2-second post-`SSLRequest` handshake timeout on CPU-throttled containers (`0.1` vCPU).

### Step 2: Deploy Backend on Render (`astrocode-backend`)
1. Push your latest commits to GitHub (`https://github.com/Himanshu-stac/ASTROCODE.git`).
2. In **Render Dashboard -> New + -> Blueprint** (or **Web Service** using Docker `backend/Dockerfile`, context `backend`, region `Singapore` for low latency to `ap-southeast-1`), connect your GitHub repository — Render reads [render.yaml](file:///c:/Users/DELL/OneDrive/Desktop/DEVSYNC/render.yaml).
3. **Important if updating an existing Render service**:
   - Remove any manually added `SPRING_DATASOURCE_URL`, `SPRING_DATASOURCE_USERNAME`, `SPRING_DATASOURCE_PASSWORD` variables (or set `SPRING_DATASOURCE_URL` explicitly to `jdbc:postgresql://aws-0-ap-southeast-1.pooler.supabase.com:5432/postgres?sslmode=verify-full&sslfactory=org.postgresql.ssl.DefaultJavaSSLFactory&tcpKeepAlive=true&connectTimeout=15&socketTimeout=60`) so `application.yml` / `application-prod.yml` controls SSL and socket parameters cleanly.
   - Remove any `JAVA_TOOL_OPTIONS` forcing `-Djdk.tls.client.protocols=TLSv1.2`; TLS 1.3 works cleanly with `PostgresTlsInitializer` and eliminates extra handshake round trips.
4. Fill in the prompted `sync: false` secrets:
   - `POSTGRES_PASSWORD`: Your raw Supabase database password (verify it matches your active Supabase database password)
   - `DB_SSLMODE=verify-full` and `DB_SSL_FACTORY=org.postgresql.ssl.DefaultJavaSSLFactory`
   - `ONLINECOMPILER_API_KEY`: Your OnlineCompiler.io API key
   - `CORS_ALLOWED_ORIGINS`: Temporary placeholder (update immediately after Netlify gives your live URL, e.g., `https://astrocode.netlify.app`)
   - Optional: `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `GITHUB_REDIRECT_URI` (`https://<your-site>.netlify.app/github/callback`), `AI_PROVIDER=gemini`, `AI_MODEL=gemini-3.5-flash-lite`, `AI_FALLBACK_MODELS=gemini-3.1-flash-lite,gemini-3.6-flash`, `AI_API_KEY` (stored only in Render backend env; keep AI Studio billing off for free-tier safety)
5. Verify `https://<your-render-service>.onrender.com/api/health` returns `{"status":"UP","service":"astrocode-backend","database":"UP"}`.

### Step 3: Deploy Frontend on Netlify
1. In **Netlify -> Add new site -> Import an existing project**, connect your GitHub repo (`netlify.toml` auto-sets `base = "frontend"`, `command = "npm ci && npm run build"`, `publish = "dist"`).
2. Add **Site Environment Variables** before deploying:
   - `VITE_API_BASE_URL=https://<your-render-service>.onrender.com/api`
   - `VITE_WS_BASE_URL=wss://<your-render-service>.onrender.com/ws`
3. Deploy site and note your HTTPS origin (e.g. `https://<your-site>.netlify.app`).

### Step 4: Final Cross-Origin Link Check
1. On **Render**, set:
   - `CORS_ALLOWED_ORIGINS=https://<your-site>.netlify.app` *(exact origin, no trailing slash)*
   - `COOKIE_SECURE=true` and `COOKIE_SAME_SITE=None` *(or use the `/api/*` proxy rule in `netlify.toml` with `VITE_API_BASE_URL=/api` and `COOKIE_SAME_SITE=Lax` so Safari ITP never blocks refresh cookies)*
   - Update `GITHUB_REDIRECT_URI=https://<your-site>.netlify.app/github/callback` (if using GitHub OAuth)
2. Trigger a manual deploy on Render (and clear-cache redeploy on Netlify if you changed `VITE_*` vars).

---

## 9. Transactional Email (Brevo) & Safe Verification Rollout

ASTROCODE sends transactional emails strictly over HTTPS via **Brevo's REST API** (avoiding outbound SMTP port restrictions on Render's free tier) backed by an encrypted PostgreSQL outbox (`email_outbox`).

### Environment Variables Reference
| Variable | Default | Purpose |
|---|---|---|
| `EMAIL_ENABLED` | `false` | Master toggle for outbox queueing & dispatch |
| `EMAIL_PROVIDER` | `mock` (`brevo` on Render) | Active provider implementation (`brevo` \| `mock`) |
| `BREVO_API_KEY` | *(empty — Render secret)* | Brevo transactional API key (backend-only) |
| `EMAIL_FROM_NAME` | `ASTROCODE` | Verified sender display name |
| `EMAIL_FROM_ADDRESS` | *(empty — Render env)* | Verified Brevo sender email address |
| `APP_FRONTEND_URL` | `https://astrocodee.netlify.app` | Trusted origin used inside email action links |
| `EMAIL_VERIFICATION_REQUIRED` | `false` | Enforces mandatory verification before protected REST/WS access |
| `EMAIL_VERIFICATION_EXPIRY_HOURS` | `24` | Verification link TTL |
| `EMAIL_VERIFICATION_RESEND_COOLDOWN_SECONDS` | `60` | Minimum wait between verification resends |
| `PASSWORD_RESET_EXPIRY_MINUTES` | `30` | Password reset link TTL |
| `PASSWORD_RESET_RESEND_COOLDOWN_SECONDS` | `60` | Minimum wait between reset requests |
| `COLLABORATION_INVITE_EXPIRY_DAYS` | `7` | Project invitation TTL |
| `COLLABORATION_INVITE_RESEND_COOLDOWN_SECONDS` | `60` | Minimum wait between invitation resends |
| `EMAIL_DAILY_LIMIT` | `300` | Daily free-tier ceiling (reserves 20% headroom for critical auth emails) |
| `EMAIL_MAX_RETRIES` | `3` | Maximum bounded retry attempts on 429/5xx/timeouts |
| `EMAIL_OUTBOX_ENABLED` | `true` | Persists outbound jobs in `email_outbox` for restart recovery |
| `EMAIL_OUTBOX_ENCRYPTION_KEY` | *(empty — Render secret)* | Dedicated 32-char/base64 secret for AES-256-GCM outbox payloads |
| `NOTIFICATIONS_ENABLED` | `true` | Enables persistent in-app notifications & `/ws/notifications` |

### Staged Production Rollout Procedure (Do NOT Skip Stages)
1. **Provision Brevo (Free Tier)**:
   - Create a free Brevo account -> **Transactional -> Settings / Senders & IP -> Senders** -> add and verify your sender email address (and domain SPF/DKIM records if using a custom domain).
   - Go to **SMTP & API -> API Keys** -> **Generate a new API key**.
2. **Configure Render Backend Environment (`astrocode-backend`)**:
   - Set `BREVO_API_KEY`, `EMAIL_FROM_ADDRESS`, `EMAIL_FROM_NAME=ASTROCODE`, `APP_FRONTEND_URL=https://astrocodee.netlify.app`.
   - Generate an independent 32+ byte secret (`openssl rand -base64 32`) for `EMAIL_OUTBOX_ENCRYPTION_KEY`.
   - Ensure `EMAIL_PROVIDER=brevo`. Keep `EMAIL_VERIFICATION_REQUIRED=false` initially.
3. **Stage D — Controlled Real Email Testing**:
   - Set `EMAIL_ENABLED=true` and `EMAIL_VERIFICATION_REQUIRED=false`. Redeploy Render.
   - Verify Flyway migrations `V12` and `V13` complete cleanly via `GET /api/health`.
   - Test registration verification links, password reset emails, and collaboration invitation emails end-to-end; verify inbox arrival and Netlify deep links work without auto-consuming tokens.
4. **Stage E — Mandatory Verification Enforcement**:
   - Confirm existing legacy accounts in `users` (`verification_required = FALSE` set automatically by `V12`) can still sign in cleanly and voluntarily verify via `/profile`.
   - Flip `EMAIL_VERIFICATION_REQUIRED=true` in Render and redeploy. Verify new unverified registrations cannot call `/api/projects` or `/ws/*` until confirmed, while verified accounts & consent-based invitations work smoothly.
5. **Never commit actual API keys, passwords, or `.env` files to GitHub, and keep paid Brevo add-ons disabled.**
