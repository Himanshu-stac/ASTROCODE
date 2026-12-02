# DevSync — Deployment Guide

## 1. Prerequisites
- Java 21+ (verified on JDK 25.0.2 with `--release 21`)
- Node.js 20+ (verified on Node v24.15.0)
- Docker & Docker Compose (verified on Docker 29.10.1)

## 2. Environment Configuration
1. Copy `.env.example` to `.env`:
   ```bash
   cp .env.example .env
   ```
2. Update database credentials and secrets before deploying outside local development.

## 3. Local Development Startup

### Option A: PostgreSQL in Docker + Local Backend & Frontend
```bash
docker compose up -d postgres
cd backend && ./mvnw spring-boot:run
cd frontend && npm run dev
```

### Option B: Full Containerized Stack
```bash
docker compose up --build -d
```
- Frontend: `http://localhost:3000` (Docker) or `http://localhost:5173` (Vite dev)
- Backend API: `http://localhost:8080`
- Health check: `http://localhost:8080/api/health`
- Actuator health: `http://localhost:8080/actuator/health`
