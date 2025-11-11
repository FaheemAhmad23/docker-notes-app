# Dockerized Notes App (Nginx + Node/Express + MySQL)

A minimal multi-user note-taking web app with JWT auth. Stack:
- **Nginx** serves the frontend and proxies `/api` to the backend.
- **Node/Express** API with MySQL (mysql2), bcrypt password hashing, JWT auth.
- **MySQL 8** for data storage.

## Quick start
1. Install Docker & Docker Compose.
2. In this folder, run:
   ```bash
   docker compose up -d --build
   ```
3. Open http://localhost:8080 to use the app.

Default MySQL credentials are set in `docker-compose.yml`. Change them for production and set a strong `JWT_SECRET`.

## API
- `POST /api/register` { email, password }
- `POST /api/login` { email, password }
- `GET /api/notes` (Bearer token)
- `POST /api/notes` { title, body } (Bearer token)
- `PUT /api/notes/:id` { title, body } (Bearer token)
- `DELETE /api/notes/:id` (Bearer token)

## Notes
- Data persists in the named volume `db_data`.
- Nginx serves static files from `./frontend` and proxies `/api` to the API container.
- For HTTPS, place your certs in a custom Nginx config or terminate TLS upstream.