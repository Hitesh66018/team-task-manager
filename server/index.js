import "dotenv/config";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import cors from "cors";
import bcrypt from "bcryptjs";
import { initDb, get, query, run, transaction } from "./db.js";
import { publicUser, requireAdmin, requireAuth, requireProjectAccess, signToken } from "./auth.js";
import { loginSchema, memberSchema, projectSchema, signupSchema, taskSchema, validate } from "./validators.js";

const app = express();
const port = process.env.PORT || 3000;
const __dirname = path.dirname(fileURLToPath(import.meta.url));

app.use(cors());
app.use(express.json());

app.get("/api/health", (req, res) => {
  res.json({ ok: true, name: "Team Task Manager" });
});

app.post("/api/auth/signup", validate(signupSchema), async (req, res) => {
  const { name, email, password, role } = req.body;
  const existing = get("SELECT id FROM users WHERE email = ?", [email]);
  if (existing) return res.status(409).json({ message: "Email is already registered." });

  const passwordHash = await bcrypt.hash(password, 10);
  const result = await run(
    "INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)",
    [name, email, passwordHash, role]
  );
  const user = get("SELECT id, name, email, role FROM users WHERE id = ?", [result.id]);
  res.status(201).json({ token: signToken(user), user: publicUser(user) });
});

app.post("/api/auth/login", validate(loginSchema), async (req, res) => {
  const user = get("SELECT * FROM users WHERE email = ?", [req.body.email]);
  if (!user || !(await bcrypt.compare(req.body.password, user.password_hash))) {
    return res.status(401).json({ message: "Invalid email or password." });
  }
  res.json({ token: signToken(user), user: publicUser(user) });
});

app.get("/api/auth/me", requireAuth, (req, res) => {
  res.json({ user: publicUser(req.user) });
});

app.get("/api/users", requireAuth, (req, res) => {
  res.json({
    users: query("SELECT id, name, email, role, created_at AS createdAt FROM users ORDER BY name")
  });
});

app.get("/api/projects", requireAuth, (req, res) => {
  const rows = query(
    `
      SELECT p.id, p.name, p.description, p.owner_id AS ownerId, p.created_at AS createdAt,
        COALESCE((SELECT role FROM project_members WHERE project_id = p.id AND user_id = ?), 'Admin') AS myRole,
        (SELECT COUNT(*) FROM tasks WHERE project_id = p.id) AS taskCount,
        (SELECT COUNT(*) FROM tasks WHERE project_id = p.id AND status = 'Done') AS doneCount,
        (SELECT COUNT(*) FROM project_members WHERE project_id = p.id) AS memberCount
      FROM projects p
      WHERE ? = 'Admin' OR EXISTS (
        SELECT 1 FROM project_members WHERE project_id = p.id AND user_id = ?
      )
      ORDER BY p.created_at DESC
    `,
    [req.user.id, req.user.role, req.user.id]
  );
  res.json({ projects: rows });
});

app.post("/api/projects", requireAuth, requireAdmin, validate(projectSchema), async (req, res) => {
  const project = await transaction(async () => {
    const result = await run("INSERT INTO projects (name, description, owner_id) VALUES (?, ?, ?)", [
      req.body.name,
      req.body.description,
      req.user.id
    ]);
    await run("INSERT INTO project_members (project_id, user_id, role) VALUES (?, ?, 'Admin')", [
      result.id,
      req.user.id
    ]);
    return get("SELECT id, name, description, owner_id AS ownerId, created_at AS createdAt FROM projects WHERE id = ?", [
      result.id
    ]);
  });
  res.status(201).json({ project });
});

app.get("/api/projects/:id", requireAuth, requireProjectAccess(), (req, res) => {
  const project = get(
    "SELECT id, name, description, owner_id AS ownerId, created_at AS createdAt FROM projects WHERE id = ?",
    [req.params.id]
  );
  const members = query(
    `
      SELECT u.id, u.name, u.email, pm.role, pm.joined_at AS joinedAt
      FROM project_members pm
      JOIN users u ON u.id = pm.user_id
      WHERE pm.project_id = ?
      ORDER BY pm.role, u.name
    `,
    [req.params.id]
  );
  const tasks = query(
    `
      SELECT t.id, t.title, t.description, t.status, t.priority, t.due_date AS dueDate,
        t.created_at AS createdAt, t.updated_at AS updatedAt,
        assignee.id AS assigneeId, assignee.name AS assigneeName,
        creator.name AS creatorName
      FROM tasks t
      LEFT JOIN users assignee ON assignee.id = t.assigned_to
      JOIN users creator ON creator.id = t.created_by
      WHERE t.project_id = ?
      ORDER BY CASE t.status WHEN 'Todo' THEN 1 WHEN 'In Progress' THEN 2 ELSE 3 END, t.due_date IS NULL, t.due_date
    `,
    [req.params.id]
  );
  res.json({ project: { ...project, myRole: req.projectRole }, members, tasks });
});

app.post("/api/projects/:projectId/members", requireAuth, requireProjectAccess("Admin"), validate(memberSchema), async (req, res) => {
  const user = get("SELECT id FROM users WHERE id = ?", [req.body.userId]);
  if (!user) return res.status(404).json({ message: "User not found." });

  await run(
    `
      INSERT INTO project_members (project_id, user_id, role)
      VALUES (?, ?, ?)
      ON CONFLICT(project_id, user_id) DO UPDATE SET role = excluded.role
    `,
    [req.params.projectId, req.body.userId, req.body.role]
  );
  res.status(201).json({ message: "Member saved." });
});

app.post("/api/projects/:projectId/tasks", requireAuth, requireProjectAccess("Admin"), validate(taskSchema), async (req, res) => {
  if (req.body.assignedTo) {
    const member = get("SELECT user_id FROM project_members WHERE project_id = ? AND user_id = ?", [
      req.params.projectId,
      req.body.assignedTo
    ]);
    if (!member) return res.status(400).json({ message: "Assignee must be a project member." });
  }

  const result = await run(
    `
      INSERT INTO tasks (project_id, title, description, status, priority, assigned_to, due_date, created_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `,
    [
      req.params.projectId,
      req.body.title,
      req.body.description,
      req.body.status,
      req.body.priority,
      req.body.assignedTo || null,
      req.body.dueDate || null,
      req.user.id
    ]
  );
  res.status(201).json({ task: get("SELECT * FROM tasks WHERE id = ?", [result.id]) });
});

app.patch("/api/tasks/:id", requireAuth, validate(taskSchema.partial()), async (req, res) => {
  const task = get("SELECT * FROM tasks WHERE id = ?", [req.params.id]);
  if (!task) return res.status(404).json({ message: "Task not found." });

  const membership = get("SELECT role FROM project_members WHERE project_id = ? AND user_id = ?", [
    task.project_id,
    req.user.id
  ]);
  const canManage = req.user.role === "Admin" || membership?.role === "Admin";
  const isAssignee = task.assigned_to === req.user.id;
  if (!canManage && !isAssignee) return res.status(403).json({ message: "Not allowed to update this task." });

  const allowed = canManage ? req.body : { status: req.body.status };
  const next = {
    title: allowed.title ?? task.title,
    description: allowed.description ?? task.description,
    status: allowed.status ?? task.status,
    priority: allowed.priority ?? task.priority,
    assignedTo: allowed.assignedTo === undefined ? task.assigned_to : allowed.assignedTo,
    dueDate: allowed.dueDate === undefined ? task.due_date : allowed.dueDate
  };

  if (next.assignedTo) {
    const member = get("SELECT user_id FROM project_members WHERE project_id = ? AND user_id = ?", [
      task.project_id,
      next.assignedTo
    ]);
    if (!member) return res.status(400).json({ message: "Assignee must be a project member." });
  }

  await run(
    `
      UPDATE tasks
      SET title = ?, description = ?, status = ?, priority = ?, assigned_to = ?, due_date = ?, updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `,
    [next.title, next.description, next.status, next.priority, next.assignedTo || null, next.dueDate || null, req.params.id]
  );
  res.json({ task: get("SELECT * FROM tasks WHERE id = ?", [req.params.id]) });
});

app.get("/api/dashboard", requireAuth, (req, res) => {
  const params = [req.user.id, req.user.role];
  const projectAccessWhere = "WHERE (? = 'Admin' OR EXISTS (SELECT 1 FROM project_members pm WHERE pm.project_id = p.id AND pm.user_id = ?))";
  const stats = get(
    `
      SELECT
        COUNT(DISTINCT t.id) AS totalTasks,
        COUNT(DISTINCT CASE WHEN t.status = 'Todo' THEN t.id END) AS todoTasks,
        COUNT(DISTINCT CASE WHEN t.status = 'In Progress' THEN t.id END) AS inProgressTasks,
        COUNT(DISTINCT CASE WHEN t.status = 'Done' THEN t.id END) AS doneTasks,
        COUNT(DISTINCT CASE WHEN t.status != 'Done' AND t.due_date < date('now') THEN t.id END) AS overdueTasks,
        COUNT(DISTINCT p.id) AS totalProjects
      FROM projects p
      LEFT JOIN tasks t ON t.project_id = p.id
      ${projectAccessWhere}
    `,
    [req.user.role, req.user.id]
  );
  const myTasks = query(
    `
      SELECT t.id, t.title, t.status, t.priority, t.due_date AS dueDate, p.name AS projectName,
        assignee.name AS assigneeName
      FROM tasks t
      JOIN projects p ON p.id = t.project_id
      LEFT JOIN users assignee ON assignee.id = t.assigned_to
      ${projectAccessWhere} AND (t.assigned_to = ? OR ? = 'Admin')
      ORDER BY t.due_date IS NULL, t.due_date, t.updated_at DESC
      LIMIT 8
    `,
    [req.user.role, req.user.id, req.user.id, req.user.role]
  );
  res.json({ stats, myTasks });
});

app.use(express.static(path.join(__dirname, "..", "dist")));
app.get(/.*/, (req, res) => {
  res.sendFile(path.join(__dirname, "..", "dist", "index.html"));
});

await initDb();
app.listen(port, () => {
  console.log(`Team Task Manager running on port ${port}`);
});
