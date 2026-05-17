import React, { useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  AlertCircle,
  CheckCircle2,
  Clock3,
  FolderKanban,
  LogOut,
  Plus,
  Shield,
  Users
} from "lucide-react";
import "./styles.css";

const apiBase = "";
const statuses = ["Todo", "In Progress", "Done"];
const priorities = ["Low", "Medium", "High"];

function App() {
  const [session, setSession] = useState(() => {
    const saved = localStorage.getItem("ttm-session");
    return saved ? JSON.parse(saved) : null;
  });
  const [authMode, setAuthMode] = useState("login");

  useEffect(() => {
    if (session) localStorage.setItem("ttm-session", JSON.stringify(session));
    else localStorage.removeItem("ttm-session");
  }, [session]);

  if (!session) {
    return <AuthScreen mode={authMode} setMode={setAuthMode} onSession={setSession} />;
  }

  return <Workspace session={session} setSession={setSession} />;
}

function useApi(session) {
  return async (url, options = {}) => {
    const response = await fetch(`${apiBase}${url}`, {
      ...options,
      headers: {
        "Content-Type": "application/json",
        ...(session?.token ? { Authorization: `Bearer ${session.token}` } : {}),
        ...(options.headers || {})
      }
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.message || "Request failed");
    return data;
  };
}

function AuthScreen({ mode, setMode, onSession }) {
  const [form, setForm] = useState({ name: "", email: "", password: "", role: "Admin" });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setError("");
    setLoading(true);
    try {
      const payload = mode === "signup" ? form : { email: form.email, password: form.password };
      const response = await fetch(`/api/auth/${mode === "signup" ? "signup" : "login"}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Authentication failed");
      onSession(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="auth-shell">
      <section className="auth-panel">
        <div>
          <p className="eyebrow">Team Task Manager</p>
          <h1>{mode === "signup" ? "Create your workspace account" : "Welcome back"}</h1>
          <p className="muted">Plan projects, assign work, and track progress with Admin and Member access.</p>
        </div>

        <form onSubmit={submit} className="stack">
          {mode === "signup" && (
            <>
              <label>
                Name
                <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
              </label>
              <label>
                Role
                <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
                  <option>Admin</option>
                  <option>Member</option>
                </select>
              </label>
            </>
          )}
          <label>
            Email
            <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required />
          </label>
          <label>
            Password
            <input
              type="password"
              value={form.password}
              minLength={6}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              required
            />
          </label>
          {error && <div className="error">{error}</div>}
          <button className="primary" disabled={loading}>
            {loading ? "Please wait..." : mode === "signup" ? "Sign up" : "Log in"}
          </button>
        </form>

        <button className="link-button" onClick={() => setMode(mode === "signup" ? "login" : "signup")}>
          {mode === "signup" ? "Already have an account? Log in" : "Need an account? Sign up"}
        </button>
        <div className="demo-note">
          Demo after seeding: <strong>admin@example.com</strong> / <strong>password123</strong>
        </div>
      </section>
    </main>
  );
}

function Workspace({ session, setSession }) {
  const api = useApi(session);
  const [dashboard, setDashboard] = useState(null);
  const [projects, setProjects] = useState([]);
  const [users, setUsers] = useState([]);
  const [selectedProjectId, setSelectedProjectId] = useState(null);
  const [selectedProject, setSelectedProject] = useState(null);
  const [error, setError] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);

  const isAdmin = session.user.role === "Admin";

  useEffect(() => {
    Promise.all([api("/api/dashboard"), api("/api/projects"), api("/api/users")])
      .then(([dash, projectData, userData]) => {
        setDashboard(dash);
        setProjects(projectData.projects);
        setUsers(userData.users);
        if (!selectedProjectId && projectData.projects[0]) setSelectedProjectId(projectData.projects[0].id);
      })
      .catch((err) => setError(err.message));
  }, [refreshKey]);

  useEffect(() => {
    if (!selectedProjectId) return;
    api(`/api/projects/${selectedProjectId}`)
      .then((data) => setSelectedProject(data))
      .catch((err) => setError(err.message));
  }, [selectedProjectId, refreshKey]);

  function refresh() {
    setRefreshKey((key) => key + 1);
  }

  return (
    <main className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <FolderKanban />
          <div>
            <strong>Task Manager</strong>
            <span>{session.user.role}</span>
          </div>
        </div>
        <nav>
          {projects.map((project) => (
            <button
              key={project.id}
              className={project.id === selectedProjectId ? "active" : ""}
              onClick={() => setSelectedProjectId(project.id)}
            >
              <span>{project.name}</span>
              <small>{project.doneCount}/{project.taskCount}</small>
            </button>
          ))}
        </nav>
        <button className="ghost" onClick={() => setSession(null)}>
          <LogOut size={18} /> Log out
        </button>
      </aside>

      <section className="content">
        <header className="topbar">
          <div>
            <p className="eyebrow">Dashboard</p>
            <h2>Hi, {session.user.name}</h2>
          </div>
          <div className="role-pill">
            <Shield size={16} /> {session.user.role}
          </div>
        </header>

        {error && <div className="error">{error}</div>}
        {dashboard && <Dashboard data={dashboard} />}

        <div className="split">
          <section>
            <div className="section-head">
              <h3>Projects</h3>
              {isAdmin && <ProjectForm api={api} onDone={refresh} />}
            </div>
            <div className="project-grid">
              {projects.map((project) => <ProjectCard key={project.id} project={project} onClick={() => setSelectedProjectId(project.id)} />)}
            </div>
          </section>

          {selectedProject && (
            <ProjectDetail
              data={selectedProject}
              users={users}
              api={api}
              onDone={refresh}
              canManage={isAdmin || selectedProject.project.myRole === "Admin"}
            />
          )}
        </div>
      </section>
    </main>
  );
}

function Dashboard({ data }) {
  const items = [
    ["Projects", data.stats.totalProjects, <FolderKanban />],
    ["Total tasks", data.stats.totalTasks, <CheckCircle2 />],
    ["In progress", data.stats.inProgressTasks, <Clock3 />],
    ["Overdue", data.stats.overdueTasks, <AlertCircle />]
  ];

  return (
    <>
      <section className="metrics">
        {items.map(([label, value, icon]) => (
          <div className="metric" key={label}>
            {icon}
            <span>{label}</span>
            <strong>{value || 0}</strong>
          </div>
        ))}
      </section>
      <section className="task-strip">
        <h3>Priority queue</h3>
        <div>
          {data.myTasks.length ? data.myTasks.map((task) => <TaskRow task={task} key={task.id} compact />) : <p className="muted">No assigned tasks yet.</p>}
        </div>
      </section>
    </>
  );
}

function ProjectForm({ api, onDone }) {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ name: "", description: "" });

  async function submit(event) {
    event.preventDefault();
    await api("/api/projects", { method: "POST", body: JSON.stringify(form) });
    setForm({ name: "", description: "" });
    setOpen(false);
    onDone();
  }

  if (!open) {
    return <button className="icon-button" title="New project" onClick={() => setOpen(true)}><Plus size={18} /></button>;
  }

  return (
    <form className="inline-form" onSubmit={submit}>
      <input placeholder="Project name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
      <input placeholder="Description" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
      <button className="primary">Create</button>
    </form>
  );
}

function ProjectCard({ project, onClick }) {
  const progress = project.taskCount ? Math.round((project.doneCount / project.taskCount) * 100) : 0;
  return (
    <button className="project-card" onClick={onClick}>
      <strong>{project.name}</strong>
      <span>{project.description || "No description"}</span>
      <div className="progress"><i style={{ width: `${progress}%` }} /></div>
      <small>{project.memberCount} members · {progress}% complete</small>
    </button>
  );
}

function ProjectDetail({ data, users, api, onDone, canManage }) {
  const { project, members, tasks } = data;

  return (
    <section className="detail">
      <div className="section-head">
        <div>
          <h3>{project.name}</h3>
          <p className="muted">{project.description}</p>
        </div>
        <div className="role-pill"><Users size={16} /> {members.length}</div>
      </div>

      <div className="members">
        {members.map((member) => (
          <span key={member.id}>{member.name} <small>{member.role}</small></span>
        ))}
      </div>

      {canManage && (
        <div className="forms">
          <TaskForm api={api} projectId={project.id} members={members} onDone={onDone} />
          <MemberForm api={api} projectId={project.id} users={users} onDone={onDone} />
        </div>
      )}

      <div className="kanban">
        {statuses.map((status) => (
          <div className="lane" key={status}>
            <h4>{status}</h4>
            {tasks.filter((task) => task.status === status).map((task) => (
              <TaskCard key={task.id} task={task} api={api} onDone={onDone} canManage={canManage} />
            ))}
          </div>
        ))}
      </div>
    </section>
  );
}

function TaskForm({ api, projectId, members, onDone }) {
  const [form, setForm] = useState({ title: "", description: "", status: "Todo", priority: "Medium", assignedTo: "", dueDate: "" });

  async function submit(event) {
    event.preventDefault();
    await api(`/api/projects/${projectId}/tasks`, {
      method: "POST",
      body: JSON.stringify({ ...form, assignedTo: form.assignedTo || null, dueDate: form.dueDate || null })
    });
    setForm({ title: "", description: "", status: "Todo", priority: "Medium", assignedTo: "", dueDate: "" });
    onDone();
  }

  return (
    <form className="tool-form" onSubmit={submit}>
      <h4>New task</h4>
      <input placeholder="Task title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required />
      <textarea placeholder="Description" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
      <div className="form-grid">
        <select value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })}>{priorities.map((p) => <option key={p}>{p}</option>)}</select>
        <select value={form.assignedTo} onChange={(e) => setForm({ ...form, assignedTo: e.target.value })}>
          <option value="">Unassigned</option>
          {members.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}
        </select>
        <input type="date" value={form.dueDate} onChange={(e) => setForm({ ...form, dueDate: e.target.value })} />
      </div>
      <button className="primary">Add task</button>
    </form>
  );
}

function MemberForm({ api, projectId, users, onDone }) {
  const [form, setForm] = useState({ userId: "", role: "Member" });

  async function submit(event) {
    event.preventDefault();
    await api(`/api/projects/${projectId}/members`, { method: "POST", body: JSON.stringify(form) });
    setForm({ userId: "", role: "Member" });
    onDone();
  }

  return (
    <form className="tool-form compact-form" onSubmit={submit}>
      <h4>Add member</h4>
      <select value={form.userId} onChange={(e) => setForm({ ...form, userId: e.target.value })} required>
        <option value="">Select user</option>
        {users.map((user) => <option key={user.id} value={user.id}>{user.name} ({user.role})</option>)}
      </select>
      <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
        <option>Member</option>
        <option>Admin</option>
      </select>
      <button className="primary">Save member</button>
    </form>
  );
}

function TaskCard({ task, api, onDone, canManage }) {
  async function updateStatus(status) {
    await api(`/api/tasks/${task.id}`, { method: "PATCH", body: JSON.stringify({ status }) });
    onDone();
  }

  return (
    <article className="task-card">
      <TaskRow task={task} />
      <select value={task.status} onChange={(e) => updateStatus(e.target.value)} disabled={!canManage && !task.assigneeId}>
        {statuses.map((status) => <option key={status}>{status}</option>)}
      </select>
    </article>
  );
}

function TaskRow({ task, compact = false }) {
  const overdue = task.dueDate && task.status !== "Done" && new Date(task.dueDate) < new Date(new Date().toISOString().slice(0, 10));
  return (
    <div className={compact ? "task-row compact" : "task-row"}>
      <strong>{task.title}</strong>
      <span>{task.projectName || task.description || "No details"}</span>
      <small className={overdue ? "overdue" : ""}>
        {task.priority} · {task.assigneeName || "Unassigned"} {task.dueDate ? `· due ${task.dueDate}` : ""}
      </small>
    </div>
  );
}

createRoot(document.getElementById("root")).render(<App />);
