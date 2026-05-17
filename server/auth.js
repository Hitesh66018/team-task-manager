import jwt from "jsonwebtoken";
import { get, query } from "./db.js";

const jwtSecret = process.env.JWT_SECRET || "dev-secret-change-me";

export function signToken(user) {
  return jwt.sign({ id: user.id, role: user.role }, jwtSecret, { expiresIn: "7d" });
}

export function publicUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role
  };
}

export function requireAuth(req, res, next) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;

  if (!token) {
    return res.status(401).json({ message: "Authentication required." });
  }

  try {
    const payload = jwt.verify(token, jwtSecret);
    const user = get("SELECT id, name, email, role FROM users WHERE id = ?", [payload.id]);
    if (!user) return res.status(401).json({ message: "Invalid session." });
    req.user = user;
    next();
  } catch {
    res.status(401).json({ message: "Invalid or expired session." });
  }
}

export function requireAdmin(req, res, next) {
  if (req.user.role !== "Admin") {
    return res.status(403).json({ message: "Admin access required." });
  }
  next();
}

export function requireProjectAccess(role = "Member") {
  return (req, res, next) => {
    const projectId = Number(req.params.projectId || req.params.id);
    const memberships = query(
      "SELECT role FROM project_members WHERE project_id = ? AND user_id = ?",
      [projectId, req.user.id]
    );
    const membership = memberships[0];
    const isGlobalAdmin = req.user.role === "Admin";

    if (!membership && !isGlobalAdmin) {
      return res.status(404).json({ message: "Project not found." });
    }

    if (role === "Admin" && !isGlobalAdmin && membership?.role !== "Admin") {
      return res.status(403).json({ message: "Project admin access required." });
    }

    req.projectRole = isGlobalAdmin ? "Admin" : membership?.role;
    next();
  };
}
