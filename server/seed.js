import "dotenv/config";
import bcrypt from "bcryptjs";
import { initDb, get, run, transaction } from "./db.js";

await initDb();

const adminEmail = "admin@example.com";
const memberEmail = "member@example.com";

if (!get("SELECT id FROM users WHERE email = ?", [adminEmail])) {
  await transaction(async () => {
    const adminPassword = await bcrypt.hash("password123", 10);
    const memberPassword = await bcrypt.hash("password123", 10);
    const admin = await run("INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, 'Admin')", [
      "Aarav Admin",
      adminEmail,
      adminPassword
    ]);
    const member = await run("INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, 'Member')", [
      "Meera Member",
      memberEmail,
      memberPassword
    ]);
    const project = await run("INSERT INTO projects (name, description, owner_id) VALUES (?, ?, ?)", [
      "Launch Website",
      "Coordinate design, development, testing, and go-live tasks.",
      admin.id
    ]);
    await run("INSERT INTO project_members (project_id, user_id, role) VALUES (?, ?, 'Admin')", [project.id, admin.id]);
    await run("INSERT INTO project_members (project_id, user_id, role) VALUES (?, ?, 'Member')", [project.id, member.id]);
    await run(
      "INSERT INTO tasks (project_id, title, description, status, priority, assigned_to, due_date, created_by) VALUES (?, ?, ?, ?, ?, ?, date('now', '+2 day'), ?)",
      [project.id, "Finalize landing page", "Complete responsive UI and content polish.", "In Progress", "High", member.id, admin.id]
    );
    await run(
      "INSERT INTO tasks (project_id, title, description, status, priority, assigned_to, due_date, created_by) VALUES (?, ?, ?, ?, ?, ?, date('now', '-1 day'), ?)",
      [project.id, "QA auth flow", "Check signup, login, and protected routes.", "Todo", "Medium", admin.id, admin.id]
    );
  });
}

console.log("Seed complete.");
