import "dotenv/config";
import express from "express";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import mongoose from "mongoose";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as seedData from "./data.js";
import { AdminSession, Project, Skill, Experience, Message } from "./models.js";
import { seedIfEmpty } from "./seed.js";
import { matchJD } from "./match.js";

const dir = path.dirname(fileURLToPath(import.meta.url));
const mongoUri = process.env.MONGODB_URI?.trim();
const useDb = Boolean(mongoUri);
if (useDb) {
  await mongoose.connect(mongoUri);
  await seedIfEmpty();
} else {
  console.warn("MONGODB_URI nahi mila: memory mode (contact form band)");
}

const app = express();
app.set("trust proxy", 1);
app.use(helmet({
  crossOriginResourcePolicy: { policy: "cross-origin" },
  contentSecurityPolicy: false
}));
app.use("/api", (req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  next();
});
app.use(express.json({ limit: "20kb" }));

const adminSessionDurationMs = 8 * 60 * 60 * 1000;
const adminSessionCookie = "admin_session";

const requireDatabase = (req, res, next) => {
  if (!useDb) return res.status(503).json({ data: { error: "Project editing requires MongoDB. Configure MONGODB_URI and restart the server." } });
  next();
};

const requireAdmin = async (req, res, next) => {
  const cookie = req.headers.cookie?.split(";").map(part => part.trim())
    .find(part => part.startsWith(`${adminSessionCookie}=`));
  const token = cookie?.slice(adminSessionCookie.length + 1);
  if (!token) {
    return res.status(401).json({ data: { error: "Please sign in to manage projects." } });
  }
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const session = await AdminSession.findOne({
    _id: tokenHash,
    expiresAt: { $gt: new Date() }
  }).lean();
  if (!session) {
    setAdminCookie(res, "", 0);
    return res.status(401).json({ data: { error: "Please sign in to manage projects." } });
  }
  req.adminSessionToken = token;
  next();
};

const setAdminCookie = (res, token, maxAge) => {
  const secure = process.env.NODE_ENV === "production" ? " Secure;" : "";
  res.setHeader("Set-Cookie", `${adminSessionCookie}=${token}; HttpOnly; SameSite=Strict; Path=/api/admin; Max-Age=${maxAge};${secure}`);
};

const passwordMatches = (candidate, expected) => {
  const candidateHash = createHash("sha256").update(candidate).digest();
  const expectedHash = createHash("sha256").update(expected).digest();
  return timingSafeEqual(candidateHash, expectedHash);
};

const projectSlug = title => title.toLowerCase().normalize("NFKD")
  .replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "project";

function readProjectInput(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { error: "Enter valid project details." };
  }
  const title = String(input.title ?? "").trim();
  const summary = String(input.summary ?? "").trim();
  const description = String(input.description ?? "").trim();
  if (!title || title.length > 120) return { error: "Project title is required (maximum 120 characters)." };
  if (!summary || summary.length > 500) return { error: "Short summary is required (maximum 500 characters)." };
  if (description.length > 5000) return { error: "Description must be 5,000 characters or fewer." };

  if (input.stack != null && !Array.isArray(input.stack)) return { error: "Technologies must be a list." };
  const stack = Array.isArray(input.stack) ? input.stack : [];
  const technologies = [...new Set(stack.map(item => String(item).trim()).filter(Boolean))];
  if (technologies.length > 20 || technologies.some(item => item.length > 40)) {
    return { error: "Add up to 20 technologies, each no longer than 40 characters." };
  }

  const links = {};
  for (const key of ["live", "code"]) {
    const value = String(input[key] ?? "").trim();
    if (!value) {
      links[key] = "";
      continue;
    }
    try {
      const url = new URL(value);
      if (!["http:", "https:"].includes(url.protocol)) throw new Error();
    } catch {
      return { error: `${key === "live" ? "Live project" : "Source code"} link must be a valid HTTP or HTTPS URL.` };
    }
    links[key] = value;
  }

  return { project: { title, summary, description, stack: technologies, ...links } };
}

const handleProjectWriteError = (error, res, next) => {
  if (error?.code === 11000) return res.status(409).json({ data: { error: "A project with this title already exists." } });
  next(error);
};

const read = (req, Model, name, sort = { order: 1 }) => useDb
  ? Model.find({}, { _id: 0 }).sort(sort).lean()
  : seedData[name];

app.get("/api/profile", async (req, res) =>
  res.json({ data: seedData.profile }));
app.get("/api/projects", async (req, res) => res.json({ data: await read(req, Project, "projects") }));
app.get("/api/skills", async (req, res) => res.json({ data: await read(req, Skill, "skills", { _id: 1 }) }));
app.get("/api/experience", async (req, res) => res.json({ data: await read(req, Experience, "experience") }));

app.post("/api/admin/login", rateLimit({ windowMs: 15 * 60_000, limit: 5 }), async (req, res) => {
  const expectedPassword = process.env.ADMIN_PASSWORD;
  if (!useDb || !expectedPassword || expectedPassword.trim().length < 16) {
    return res.status(503).json({ data: { error: "Configure MONGODB_URI and an ADMIN_PASSWORD of at least 16 characters to enable the project editor." } });
  }
  const candidate = typeof req.body?.password === "string" ? req.body.password : "";
  if (!passwordMatches(candidate, expectedPassword)) {
    return res.status(401).json({ data: { error: "Incorrect password." } });
  }
  const token = randomBytes(32).toString("base64url");
  await AdminSession.create({
    _id: createHash("sha256").update(token).digest("hex"),
    expiresAt: new Date(Date.now() + adminSessionDurationMs)
  });
  setAdminCookie(res, token, adminSessionDurationMs / 1000);
  res.json({ data: { ok: true } });
});

app.get("/api/admin/projects", requireDatabase, requireAdmin, async (req, res) => {
  const projects = await Project.find({}, { _id: 0 }).sort({ order: 1 }).lean();
  res.json({ data: projects });
});

app.post("/api/admin/projects", requireDatabase, requireAdmin, async (req, res, next) => {
  const { project, error } = readProjectInput(req.body);
  if (error) return res.status(400).json({ data: { error } });
  try {
    const lastProject = await Project.findOne().sort({ order: -1 }).select({ order: 1 }).lean();
    const saved = await Project.create({ ...project, slug: projectSlug(project.title), order: (lastProject?.order ?? 0) + 1 });
    res.status(201).json({ data: { ...project, slug: saved.slug, order: saved.order } });
  } catch (writeError) {
    handleProjectWriteError(writeError, res, next);
  }
});

app.put("/api/admin/projects/:slug", requireDatabase, requireAdmin, async (req, res, next) => {
  const { project, error } = readProjectInput(req.body);
  if (error) return res.status(400).json({ data: { error } });
  try {
    const saved = await Project.findOneAndUpdate(
      { slug: req.params.slug },
      { ...project, slug: projectSlug(project.title) },
      { returnDocument: "after", runValidators: true, projection: { _id: 0 } }
    ).lean();
    if (!saved) return res.status(404).json({ data: { error: "Project not found." } });
    res.json({ data: saved });
  } catch (writeError) {
    handleProjectWriteError(writeError, res, next);
  }
});

app.delete("/api/admin/projects/:slug", requireDatabase, requireAdmin, async (req, res) => {
  const deleted = await Project.findOneAndDelete({ slug: req.params.slug });
  if (!deleted) return res.status(404).json({ data: { error: "Project not found." } });
  res.json({ data: { ok: true } });
});

app.post("/api/admin/logout", requireDatabase, requireAdmin, async (req, res) => {
  await AdminSession.deleteOne({
    _id: createHash("sha256").update(req.adminSessionToken).digest("hex")
  });
  setAdminCookie(res, "", 0);
  res.json({ data: { ok: true } });
});

app.post("/api/match", rateLimit({ windowMs: 60_000, limit: 20 }), async (req, res) => {
  const jd = String(req.body?.jd ?? "").slice(0, 8000);
  if (jd.trim().length < 20) return res.status(400).json({ data: { error: "Please paste the full job description." } });
  const skills = await read(req, Skill, "skills", { _id: 1 });
  const projects = await read(req, Project, "projects");
  res.json({ data: matchJD(jd, skills, projects) });
});

app.post("/api/chat", rateLimit({ windowMs: 60_000, limit: 30 }), async (req, res) => {
  const message = String(req.body?.message ?? "").trim().slice(0, 500).toLowerCase();
  if (!message) return res.status(400).json({ data: { error: "Please enter a question." } });
  const profile = seedData.profile;
  const projects = await read(req, Project, "projects");
  const skills = await read(req, Skill, "skills", { _id: 1 });
  const experience = await read(req, Experience, "experience");
  let answer;
  if (/project|built|work/i.test(message)) {
    answer = `Aditya's portfolio projects include ${projects.map(p => p.title).join(", ")}. ${projects[0]?.summary ?? ""}`;
  } else if (/skill|technolog|stack|know/i.test(message)) {
    answer = `Aditya works across ${skills.flatMap(s => s.items).join(", ")}.`;
  } else if (/experience|intern|education|study/i.test(message)) {
    answer = experience.length
      ? `Verified portfolio experience: ${experience.map(e => `${e.title} at ${e.org} (${e.period})`).join("; ")}. Education: ${profile.batch}.`
      : `Aditya is in the ${profile.batch}.`;
  } else if (/contact|email|reach|hire|available|opportun/i.test(message)) {
    answer = profile.email
      ? `Aditya is open to software developer opportunities. You can reach him at ${profile.email}.`
      : "Aditya is open to fresher software developer opportunities. Use the contact form to send a message.";
  } else {
    answer = `${profile.name} is a ${profile.role}. ${profile.tagline} He is based around ${profile.locations}.`;
  }
  res.json({ data: { answer } });
});

app.post("/api/contact", rateLimit({ windowMs: 15 * 60_000, limit: 5 }), async (req, res) => {
  if (!useDb) return res.status(503).json({ data: { error: "The contact form is unavailable right now." } });
  const { name, email, body } = req.body ?? {};
  try {
    await Message.create({ name: String(name ?? ""), email: String(email ?? ""), body: String(body ?? "") });
    res.status(201).json({ data: { ok: true } });
  } catch (e) {
    if (e.name !== "ValidationError") throw e;
    res.status(400).json({ data: { error: "Please enter your name, a valid email and a message." } });
  }
});

app.use("/api", (req, res) => res.status(404).json({ data: { error: "Route not found" } }));

const dist = path.join(dir, "../client/dist");
app.use(express.static(dist));
app.use((req, res) => res.sendFile(path.join(dist, "index.html")));
app.use((err, req, res, next) => {
  console.error(err);
  res.status(err.status || 500).json({ data: { error: "Server error" } });
});

const port = process.env.PORT || 5000;
if (!process.env.VERCEL) app.listen(port, () => console.log(`http://localhost:${port}`));

export { app };
