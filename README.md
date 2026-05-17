# Team Task Manager

Full-stack assignment project for managing teams, projects, and tasks with authentication, role-based access control, relational data, and a production-ready Railway deployment path.

## Features

- Signup and login with JWT authentication
- Admin and Member roles
- Admin-only project creation
- Project team management with per-project Admin/Member access
- Task creation, assignment, priority, due date, and status tracking
- Member task status updates
- Dashboard totals for projects, task status, overdue work, and priority queue
- REST API with validation and relational SQL tables

## Tech Stack

- Frontend: React, Vite, CSS, lucide-react
- Backend: Node.js, Express
- Database: SQLite via `sql.js`
- Auth: JWT, bcryptjs
- Validation: Zod

## Local Setup

```bash
npm install
cp .env.example .env
npm run seed
npm run build
npm start
```

Open `http://localhost:3000`.

Demo users after seeding:

- Admin: `admin@example.com` / `password123`
- Member: `member@example.com` / `password123`

## Scripts

- `npm run dev` starts the API and Vite dev server
- `npm run build` builds the React frontend into `dist`
- `npm start` serves the API and built frontend from one Express server
- `npm run seed` creates demo users, a project, members, and sample tasks

## REST API

Auth:

- `POST /api/auth/signup`
- `POST /api/auth/login`
- `GET /api/auth/me`

Users and dashboard:

- `GET /api/users`
- `GET /api/dashboard`

Projects:

- `GET /api/projects`
- `POST /api/projects` Admin only
- `GET /api/projects/:id`
- `POST /api/projects/:projectId/members` Project Admin only

Tasks:

- `POST /api/projects/:projectId/tasks` Project Admin only
- `PATCH /api/tasks/:id` Project Admin or assigned member

## Railway Deployment

1. Push this project to GitHub.
2. Create a new Railway project from the GitHub repo.
3. Add these environment variables:

```bash
JWT_SECRET=use-a-long-random-production-secret
DATABASE_FILE=./data/team-task-manager.sqlite
```

4. Railway will run:

```bash
npm install
npm run build
npm start
```

5. After deployment, open the generated Railway URL and create the first Admin account from the signup screen.

## Submission Checklist

- Live URL: add Railway URL here
- GitHub repo: add repository URL here
- Demo video: record 2-5 minutes covering signup/login, Admin project creation, member assignment, task creation, status updates, and dashboard progress

