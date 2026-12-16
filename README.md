# Drive — frontend

Angular 22 + Tailwind 4 frontend for the Spring Boot drive API (`../drive`).

## Run

1. Start the database (`docker compose up -d` in `../drive`) and the API: `./mvnw spring-boot:run` (port 8080).
2. `npm install`, then `npm start`: http://localhost:4202 (`/api` is proxied to 8080).

## Local demo account

Seeded on the local database only, for trying the UI:

- email: `demo@drive.test`
- password: `Demo-3b8dcec8e29a`
