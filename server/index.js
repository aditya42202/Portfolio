import "dotenv/config";
import express from "express";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import mongoose from "mongoose";
import nodemailer from "nodemailer";
import { v2 as cloudinary } from "cloudinary";
import multer from "multer";
import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as seedData from "./data.js";
import { AdminSession, Project, Skill, Experience, Profile, SocialLinks, Resume, Message } from "./models.js";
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
const cloudinaryCredentials = {
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME?.trim(),
  api_key: process.env.CLOUDINARY_API_KEY?.trim(),
  api_secret: process.env.CLOUDINARY_API_SECRET?.trim()
};
const missingCloudinaryCredentials = Object.entries(cloudinaryCredentials)
  .filter(([, value]) => !value)
  .map(([key]) => key);
if (missingCloudinaryCredentials.length === 0) {
  cloudinary.config({
    ...cloudinaryCredentials,
    secure: true
  });
} else if (!process.env.VERCEL) {
  console.error("Cloudinary is not configured; missing environment variables.", {
    missing: missingCloudinaryCredentials
  });
}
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
  const token = await getAdminSessionToken(req);
  if (!token) {
    setAdminCookie(res, "", 0);
    return res.status(401).json({ data: { error: "Please sign in to manage your portfolio." } });
  }
  req.adminSessionToken = token;
  next();
};

const getAdminSessionToken = async req => {
  const cookie = req.headers.cookie?.split(";").map(part => part.trim())
    .find(part => part.startsWith(`${adminSessionCookie}=`));
  const token = cookie?.slice(adminSessionCookie.length + 1);
  if (!token) return null;
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const session = await AdminSession.findOne({
    _id: tokenHash,
    expiresAt: { $gt: new Date() }
  }).lean();
  return session ? token : null;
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

const isCloudinaryConfigured = () =>
  missingCloudinaryCredentials.length === 0;

const redactSecrets = value => {
  let message = String(value || "Unknown provider error");
  const secrets = [
    process.env.CLOUDINARY_API_KEY,
    process.env.CLOUDINARY_API_SECRET,
    process.env.RESEND_API_KEY,
    process.env.SMTP_USER,
    process.env.SMTP_PASS
  ].filter(Boolean);
  for (const secret of secrets) message = message.split(secret).join("[REDACTED]");
  return message;
};

const providerErrorDetails = error => {
  const providerError = error?.error || error;
  return {
    code: providerError?.http_code ?? providerError?.responseCode ?? providerError?.code ??
      error?.http_code ?? error?.responseCode ?? error?.code ?? null,
    message: redactSecrets(providerError?.message || error?.message)
  };
};

const logCloudinaryError = (operation, error) => {
  console.error(`Cloudinary ${operation} failed.`, providerErrorDetails(error?.cause || error));
};

const validateCloudinaryConnection = async () => {
  if (!isCloudinaryConfigured()) return;
  try {
    await cloudinary.api.ping();
    console.info("Cloudinary credentials and API connection verified.");
  } catch (error) {
    logCloudinaryError("startup authentication check", error);
  }
};

if (!process.env.VERCEL) void validateCloudinaryConnection();

const fileUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 }
});

const uploadToCloudinary = (file, options) => new Promise((resolve, reject) => {
  const stream = cloudinary.uploader.upload_stream({
    folder: process.env.CLOUDINARY_FOLDER || "portfolio",
    ...options
  }, (error, result) => {
    if (error) return reject(new CloudinaryStorageError(error));
    try {
      const secureUrl = new URL(result?.secure_url);
      if (secureUrl.protocol !== "https:" || !result?.public_id) {
        throw new Error("Cloudinary returned an invalid secure image result.");
      }
      resolve(result);
    } catch (resultError) {
      reject(new CloudinaryStorageError(resultError));
    }
  });
  stream.end(file.buffer);
});

const cloudinaryDiagnosticBuffer = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADUlEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC",
  "base64"
);

class CloudinaryStorageError extends Error {
  constructor(cause) {
    super("Cloudinary could not complete the file operation.", { cause });
    this.name = "CloudinaryStorageError";
  }
}

const deleteCloudinaryAsset = async (publicId, resourceType = "image") => {
  if (!publicId) return;
  if (!isCloudinaryConfigured()) throw new Error("Cloudinary is not configured to manage the stored upload.");
  try {
    const result = await cloudinary.uploader.destroy(publicId, { resource_type: resourceType });
    if (result.result !== "ok" && result.result !== "not found") {
      throw new Error(`Cloudinary could not delete asset: ${result.result}`);
    }
  } catch (error) {
    if (error instanceof CloudinaryStorageError) throw error;
    throw new CloudinaryStorageError(error);
  }
};

const deleteReplacedCloudinaryAsset = async (publicId, resourceType = "image") => {
  try {
    await deleteCloudinaryAsset(publicId, resourceType);
  } catch (error) {
    logCloudinaryError("old asset cleanup after successful replacement", error);
  }
};

const validHttpUrl = value => {
  if (!value) return true;
  try {
    return ["http:", "https:"].includes(new URL(value).protocol);
  } catch {
    return false;
  }
};

const readProfileInput = input => {
  if (!input || typeof input !== "object" || Array.isArray(input)) return { error: "Enter valid profile details." };
  const profile = {};
  const fields = {
    name: 100, role: 120, tagline: 500, about: 5000,
    education: 200, batch: 100, locations: 300, email: 254
  };
  for (const [field, maxLength] of Object.entries(fields)) {
    const value = typeof input[field] === "string" ? input[field].trim() : "";
    if ((field === "name" || field === "role") && !value) {
      return { error: `${field === "name" ? "Full name" : "Professional designation"} is required.` };
    }
    if (value.length > maxLength) return { error: `${field} must be ${maxLength} characters or fewer.` };
    profile[field] = value;
  }
  if (profile.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(profile.email)) {
    return { error: "Enter a valid contact email address." };
  }
  if (input.photo != null && typeof input.photo !== "string") return { error: "Profile image URL is invalid." };
  const photo = String(input.photo || "").trim();
  if (photo.length > 2000 || !validHttpUrl(photo)) return { error: "Profile image must be a valid HTTP or HTTPS URL." };
  const photoPublicId = String(input.photoPublicId || "").trim();
  if (photoPublicId.length > 255 || (photoPublicId && !/^[A-Za-z0-9_./-]+$/.test(photoPublicId))) {
    return { error: "Profile image metadata is invalid." };
  }
  if (typeof input.availability !== "boolean") return { error: "Availability must be enabled or disabled." };
  return { profile: { ...profile, photo, photoPublicId, availability: input.availability } };
};

const readSocialLinksInput = input => {
  if (!input || typeof input !== "object" || Array.isArray(input)) return { error: "Enter valid social links." };
  const links = {};
  for (const field of ["github", "linkedin", "leetcode", "website"]) {
    const value = typeof input[field] === "string" ? input[field].trim() : "";
    if (value.length > 2000 || !validHttpUrl(value)) return { error: `${field} must be a valid HTTP or HTTPS URL.` };
    links[field] = value;
  }
  const email = typeof input.email === "string" ? input.email.trim() : "";
  if (email.length > 254 || (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) {
    return { error: "Enter a valid social contact email address." };
  }
  links.email = email;
  return { links };
};

const readSkillInput = input => {
  if (!input || typeof input !== "object" || Array.isArray(input)) return { error: "Enter valid skill details." };
  const group = String(input.group ?? "").trim();
  if (!group || group.length > 80) return { error: "Skill category is required (maximum 80 characters)." };
  if (!Array.isArray(input.items)) return { error: "Skills must be provided as a list." };
  const items = [...new Set(input.items.map(item => String(item).trim()).filter(Boolean))];
  if (items.length > 40 || items.some(item => item.length > 60)) {
    return { error: "Add up to 40 skills, each no longer than 60 characters." };
  }
  const order = Number(input.order ?? 0);
  if (!Number.isInteger(order) || order < 0 || order > 9999) return { error: "Display order must be a whole number from 0 to 9999." };
  return { skill: { group, items, order } };
};

const readExperienceInput = input => {
  if (!input || typeof input !== "object" || Array.isArray(input)) return { error: "Enter valid experience details." };
  const title = String(input.title ?? "").trim();
  const org = String(input.org ?? "").trim();
  const period = String(input.period ?? input.duration ?? "").trim();
  const description = String(input.description ?? "").trim();
  if (!title || title.length > 120) return { error: "Designation is required (maximum 120 characters)." };
  if (!org || org.length > 120) return { error: "Organization is required (maximum 120 characters)." };
  if (!period || period.length > 120) return { error: "Duration is required (maximum 120 characters)." };
  if (description.length > 3000) return { error: "Description must be 3,000 characters or fewer." };
  const order = Number(input.order ?? 0);
  if (!Number.isInteger(order) || order < 0 || order > 9999) return { error: "Display order must be a whole number from 0 to 9999." };
  return { experience: { title, org, period, description, order } };
};

const isValidDocumentId = id => mongoose.isObjectIdOrHexString(id);

const hasPdfSignature = buffer => buffer.subarray(0, 5).toString("ascii") === "%PDF-";
const isValidImage = file => {
  const extension = path.extname(file.originalname).toLowerCase();
  const mimeExtensions = {
    "image/jpeg": [".jpg", ".jpeg"],
    "image/png": [".png"],
    "image/webp": [".webp"]
  };
  if (!mimeExtensions[file.mimetype]?.includes(extension)) return false;
  const bytes = file.buffer;
  if (file.mimetype === "image/jpeg") return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (file.mimetype === "image/png") return bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  return bytes.subarray(0, 4).toString("ascii") === "RIFF" && bytes.subarray(8, 12).toString("ascii") === "WEBP";
};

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

  const thumbnail = String(input.thumbnail ?? "").trim();
  if (thumbnail.length > 2000 || !validHttpUrl(thumbnail)) return { error: "Project thumbnail must be a valid HTTP or HTTPS URL." };
  const thumbnailPublicId = String(input.thumbnailPublicId || "").trim();
  if (thumbnailPublicId.length > 255 || (thumbnailPublicId && !/^[A-Za-z0-9_./-]+$/.test(thumbnailPublicId))) {
    return { error: "Project thumbnail metadata is invalid." };
  }
  const order = Number(input.order ?? 0);
  if (!Number.isInteger(order) || order < 0 || order > 9999) return { error: "Display order must be a whole number from 0 to 9999." };
  return { project: { title, summary, description, stack: technologies, thumbnail, thumbnailPublicId, order, ...links } };
}

const handleProjectWriteError = (error, res, next) => {
  if (error?.code === 11000) return res.status(409).json({ data: { error: "A project with this title already exists." } });
  next(error);
};

const read = (req, Model, name, sort = { order: 1 }) => useDb
  ? Model.find({}, { _id: 0, thumbnailPublicId: 0 }).sort(sort).lean()
  : seedData[name];

const getPortfolioProfile = async () => {
  const profile = useDb ? await Profile.findById("portfolio", { _id: 0, photoPublicId: 0 }).lean() : seedData.profile;
  const links = useDb
    ? await SocialLinks.findById("portfolio", { _id: 0 }).lean()
    : {
      github: seedData.profile.github || "",
      linkedin: seedData.profile.linkedin || "",
      leetcode: "",
      website: "",
      email: seedData.profile.email || ""
    };
  const resume = useDb ? await Resume.findById("portfolio").lean() : null;
  const downloadUrl = resume && isCloudinaryConfigured()
    ? cloudinary.url(resume.publicId, {
      cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
      secure: true,
      resource_type: "raw",
      flags: "attachment"
    })
    : resume?.url || (!useDb ? seedData.profile.resume : "");
  return {
    ...(profile || seedData.profile),
    ...links,
    email: links?.email || profile?.email || "",
    resume: downloadUrl || ""
  };
};

app.get("/api/profile", async (req, res) => res.json({ data: await getPortfolioProfile() }));
app.get("/api/projects", async (req, res) => res.json({ data: await read(req, Project, "projects") }));
app.get("/api/skills", async (req, res) => res.json({ data: await read(req, Skill, "skills", { order: 1, _id: 1 }) }));
app.get("/api/experience", async (req, res) => res.json({ data: await read(req, Experience, "experience") }));
app.get("/api/social-links", async (req, res) => {
  const data = useDb
    ? await SocialLinks.findById("portfolio", { _id: 0 }).lean()
    : {
      github: seedData.profile.github || "",
      linkedin: seedData.profile.linkedin || "",
      leetcode: "",
      website: "",
      email: seedData.profile.email || ""
    };
  res.json({ data: data || { github: "", linkedin: "", leetcode: "", website: "", email: "" } });
});
app.get("/api/resume", async (req, res) => {
  const resume = useDb ? await Resume.findById("portfolio").lean() : null;
  if (!resume) return res.json({ data: !useDb && seedData.profile.resume ? { url: seedData.profile.resume } : null });
  const downloadUrl = isCloudinaryConfigured()
    ? cloudinary.url(resume.publicId, {
      cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
      secure: true,
      resource_type: "raw",
      flags: "attachment"
    })
    : resume.url;
  res.json({ data: {
    url: resume.url,
    downloadUrl,
    fileName: resume.fileName,
    bytes: resume.bytes,
    uploadedAt: resume.uploadedAt
  } });
});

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
  const projects = await Project.find({}, { thumbnailPublicId: 0 }).sort({ order: 1 }).lean();
  res.json({ data: projects });
});

app.get("/api/admin/session", requireDatabase, async (req, res) => {
  const token = await getAdminSessionToken(req);
  if (!token) {
    setAdminCookie(res, "", 0);
    return res.json({ data: { authenticated: false } });
  }
  res.json({ data: { authenticated: true } });
});

app.post("/api/admin/projects", requireDatabase, requireAdmin, async (req, res, next) => {
  const { project, error } = readProjectInput(req.body);
  if (error) return res.status(400).json({ data: { error } });
  try {
    const saved = await Project.create({ ...project, slug: projectSlug(project.title) });
    res.status(201).json({ data: { ...saved.toObject(), thumbnailPublicId: undefined } });
  } catch (writeError) {
    handleProjectWriteError(writeError, res, next);
  }
});

app.put("/api/admin/projects/:slug", requireDatabase, requireAdmin, async (req, res, next) => {
  const { project, error } = readProjectInput(req.body);
  if (error) return res.status(400).json({ data: { error } });
  try {
    const current = await Project.findOne({ slug: req.params.slug }).select({ thumbnailPublicId: 1, thumbnail: 1 }).lean();
    if (!current) return res.status(404).json({ data: { error: "Project not found." } });
    const saved = await Project.findOneAndUpdate(
      { slug: req.params.slug },
      {
        ...project,
        slug: projectSlug(project.title),
        thumbnailPublicId: project.thumbnail === current.thumbnail
          ? current.thumbnailPublicId
          : project.thumbnailPublicId
      },
      { returnDocument: "after", runValidators: true, projection: { thumbnailPublicId: 0 } }
    ).lean();
    if (!saved) return res.status(404).json({ data: { error: "Project not found." } });
    if (current.thumbnailPublicId && current.thumbnail !== project.thumbnail) {
      await deleteReplacedCloudinaryAsset(current.thumbnailPublicId);
    }
    res.json({ data: saved });
  } catch (writeError) {
    handleProjectWriteError(writeError, res, next);
  }
});

app.delete("/api/admin/projects/:slug", requireDatabase, requireAdmin, async (req, res) => {
  const deleted = await Project.findOneAndDelete({ slug: req.params.slug });
  if (!deleted) return res.status(404).json({ data: { error: "Project not found." } });
  await deleteCloudinaryAsset(deleted.thumbnailPublicId);
  res.json({ data: { ok: true } });
});

app.get("/api/admin/profile", requireDatabase, requireAdmin, async (req, res) => {
  res.json({ data: await getPortfolioProfile() });
});

app.put("/api/admin/profile", requireDatabase, requireAdmin, async (req, res) => {
  const { profile, error } = readProfileInput(req.body);
  if (error) return res.status(400).json({ data: { error } });
  const current = await Profile.findById("portfolio").select({ photo: 1, photoPublicId: 1 }).lean();
  const saved = await Profile.findByIdAndUpdate(
    "portfolio",
    {
      ...profile,
      photoPublicId: profile.photo === current?.photo
        ? current?.photoPublicId || ""
        : profile.photoPublicId
    },
    { upsert: true, returnDocument: "after", runValidators: true, projection: { _id: 0, photoPublicId: 0 } }
  ).lean();
  await SocialLinks.findByIdAndUpdate("portfolio", { email: profile.email }, { upsert: true, runValidators: true });
  if (current?.photoPublicId && current.photo !== profile.photo) {
    await deleteReplacedCloudinaryAsset(current.photoPublicId);
  }
  res.json({ data: { ...saved, ...(await getPortfolioProfile()) } });
});

app.put("/api/admin/social-links", requireDatabase, requireAdmin, async (req, res) => {
  const { links, error } = readSocialLinksInput(req.body);
  if (error) return res.status(400).json({ data: { error } });
  const saved = await SocialLinks.findByIdAndUpdate("portfolio", links, {
    upsert: true, returnDocument: "after", runValidators: true, projection: { _id: 0 }
  }).lean();
  await Profile.findByIdAndUpdate("portfolio", { email: links.email }, { upsert: true, runValidators: true });
  res.json({ data: saved });
});

app.post("/api/admin/uploads/image", requireDatabase, requireAdmin, (req, res, next) => {
  if (!isCloudinaryConfigured()) {
    return res.status(503).json({ data: { error: "Configure Cloudinary credentials to enable persistent image uploads." } });
  }
  fileUpload.single("file")(req, res, error => {
    if (error) return next(error);
    if (!req.file || !isValidImage(req.file)) {
      return res.status(400).json({ data: { error: "Upload a valid JPEG, PNG, or WebP image (maximum 5 MB)." } });
    }
    uploadToCloudinary(req.file, { resource_type: "image" })
      .then(asset => res.status(201).json({ data: { url: asset.secure_url, publicId: asset.public_id } }))
      .catch(next);
  });
});

app.post(
  "/api/admin/cloudinary/diagnostics",
  requireDatabase,
  requireAdmin,
  rateLimit({ windowMs: 15 * 60_000, limit: 3 }),
  async (req, res, next) => {
    if (!isCloudinaryConfigured()) {
      return res.status(503).json({
        data: { error: "Cloudinary credentials are missing. Configure CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET in Render." }
      });
    }

    let diagnosticAsset;
    try {
      await cloudinary.api.ping();
      diagnosticAsset = await uploadToCloudinary(
        { buffer: cloudinaryDiagnosticBuffer },
        {
          resource_type: "image",
          folder: `${process.env.CLOUDINARY_FOLDER || "portfolio"}/diagnostics`,
          public_id: `upload-check-${randomUUID()}`,
          overwrite: false
        }
      );
    } catch (error) {
      return next(error instanceof CloudinaryStorageError
        ? error
        : new CloudinaryStorageError(error));
    } finally {
      if (diagnosticAsset?.public_id) {
        await deleteReplacedCloudinaryAsset(diagnosticAsset.public_id);
      }
    }

    res.json({ data: { ok: true, message: "Cloudinary authentication and image upload are working." } });
  }
);

app.post("/api/admin/resume", requireDatabase, requireAdmin, (req, res, next) => {
  if (!isCloudinaryConfigured()) {
    return res.status(503).json({ data: { error: "Configure Cloudinary credentials to enable persistent resume uploads." } });
  }
  fileUpload.single("file")(req, res, error => {
    if (error) return next(error);
    const file = req.file;
    if (!file || file.mimetype !== "application/pdf" ||
      path.extname(file.originalname).toLowerCase() !== ".pdf" || !hasPdfSignature(file.buffer)) {
      return res.status(400).json({ data: { error: "Upload a valid PDF resume (maximum 5 MB)." } });
    }
    uploadToCloudinary(file, {
      resource_type: "raw",
      format: "pdf",
      use_filename: false,
      public_id: `resume-${Date.now()}.pdf`
    }).then(async asset => {
      let persisted = false;
      try {
        const current = await Resume.findById("portfolio").lean();
        const saved = await Resume.findByIdAndUpdate("portfolio", {
          url: asset.secure_url,
          publicId: asset.public_id,
          fileName: path.basename(file.originalname).replaceAll("\\", "/").slice(-180),
          bytes: file.size,
          uploadedAt: new Date()
        }, { upsert: true, returnDocument: "after", runValidators: true, projection: { _id: 0 } }).lean();
        persisted = true;
        if (current?.publicId) await deleteReplacedCloudinaryAsset(current.publicId, "raw");
        const downloadUrl = cloudinary.url(saved.publicId, {
          cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
          secure: true,
          resource_type: "raw",
          flags: "attachment"
        });
        res.status(201).json({ data: {
          url: saved.url, downloadUrl, fileName: saved.fileName,
          bytes: saved.bytes, uploadedAt: saved.uploadedAt
        } });
      } catch (writeError) {
        if (!persisted) {
          try {
            await deleteCloudinaryAsset(asset.public_id, "raw");
          } catch (cleanupError) {
            console.error("Could not clean up an unreferenced resume upload.", cleanupError);
          }
        }
        next(writeError);
      }
    }).catch(next);
  });
});

app.delete("/api/admin/resume", requireDatabase, requireAdmin, async (req, res) => {
  if (!isCloudinaryConfigured()) {
    return res.status(503).json({ data: { error: "Configure Cloudinary credentials before deleting the stored resume." } });
  }
  const resume = await Resume.findById("portfolio");
  if (!resume) return res.status(404).json({ data: { error: "No resume is currently uploaded." } });
  await deleteCloudinaryAsset(resume.publicId, "raw");
  await Resume.deleteOne({ _id: "portfolio" });
  res.json({ data: { ok: true } });
});

app.get("/api/admin/skills", requireDatabase, requireAdmin, async (req, res) => {
  res.json({ data: await Skill.find().sort({ order: 1, _id: 1 }).lean() });
});

app.post("/api/admin/skills", requireDatabase, requireAdmin, async (req, res, next) => {
  const { skill, error } = readSkillInput(req.body);
  if (error) return res.status(400).json({ data: { error } });
  try {
    const saved = await Skill.create(skill);
    res.status(201).json({ data: saved });
  } catch (writeError) {
    if (writeError?.code === 11000) return res.status(409).json({ data: { error: "That skill category already exists." } });
    next(writeError);
  }
});

app.put("/api/admin/skills/:id", requireDatabase, requireAdmin, async (req, res, next) => {
  if (!isValidDocumentId(req.params.id)) return res.status(400).json({ data: { error: "Skill category ID is invalid." } });
  const { skill, error } = readSkillInput(req.body);
  if (error) return res.status(400).json({ data: { error } });
  try {
    const saved = await Skill.findByIdAndUpdate(req.params.id, skill, {
      returnDocument: "after", runValidators: true
    }).lean();
    if (!saved) return res.status(404).json({ data: { error: "Skill category not found." } });
    res.json({ data: saved });
  } catch (writeError) {
    if (writeError?.code === 11000) return res.status(409).json({ data: { error: "That skill category already exists." } });
    next(writeError);
  }
});

app.delete("/api/admin/skills/:id", requireDatabase, requireAdmin, async (req, res) => {
  if (!isValidDocumentId(req.params.id)) return res.status(400).json({ data: { error: "Skill category ID is invalid." } });
  const deleted = await Skill.findByIdAndDelete(req.params.id);
  if (!deleted) return res.status(404).json({ data: { error: "Skill category not found." } });
  res.json({ data: { ok: true } });
});

app.get("/api/admin/experience", requireDatabase, requireAdmin, async (req, res) => {
  res.json({ data: await Experience.find().sort({ order: 1 }).lean() });
});

app.post("/api/admin/experience", requireDatabase, requireAdmin, async (req, res, next) => {
  const { experience, error } = readExperienceInput(req.body);
  if (error) return res.status(400).json({ data: { error } });
  try {
    const saved = await Experience.create({
      ...experience,
      slug: projectSlug(`${experience.org}-${experience.title}`)
    });
    res.status(201).json({ data: saved });
  } catch (writeError) {
    if (writeError?.code === 11000) return res.status(409).json({ data: { error: "An experience entry with that organization and designation already exists." } });
    next(writeError);
  }
});

app.put("/api/admin/experience/:id", requireDatabase, requireAdmin, async (req, res, next) => {
  if (!isValidDocumentId(req.params.id)) return res.status(400).json({ data: { error: "Experience entry ID is invalid." } });
  const { experience, error } = readExperienceInput(req.body);
  if (error) return res.status(400).json({ data: { error } });
  try {
    const saved = await Experience.findByIdAndUpdate(req.params.id, {
      ...experience,
      slug: projectSlug(`${experience.org}-${experience.title}`)
    }, { returnDocument: "after", runValidators: true }).lean();
    if (!saved) return res.status(404).json({ data: { error: "Experience entry not found." } });
    res.json({ data: saved });
  } catch (writeError) {
    if (writeError?.code === 11000) return res.status(409).json({ data: { error: "An experience entry with that organization and designation already exists." } });
    next(writeError);
  }
});

app.delete("/api/admin/experience/:id", requireDatabase, requireAdmin, async (req, res) => {
  if (!isValidDocumentId(req.params.id)) return res.status(400).json({ data: { error: "Experience entry ID is invalid." } });
  const deleted = await Experience.findByIdAndDelete(req.params.id);
  if (!deleted) return res.status(404).json({ data: { error: "Experience entry not found." } });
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
  const profile = await getPortfolioProfile();
  const projects = await read(req, Project, "projects");
  const skills = await read(req, Skill, "skills", { _id: 1 });
  const experience = await read(req, Experience, "experience");
  const owner = profile.name || "The portfolio owner";
  const availability = profile.availability === false ? "not currently available" : "open to opportunities";
  let answer;
  if (/project|built|work/i.test(message)) {
    answer = `${owner}'s portfolio projects include ${projects.map(p => p.title).join(", ")}. ${projects[0]?.summary ?? ""}`;
  } else if (/skill|technolog|stack|know/i.test(message)) {
    answer = `${owner} works across ${skills.flatMap(s => s.items).join(", ")}.`;
  } else if (/experience|intern|education|study/i.test(message)) {
    answer = experience.length
      ? `Verified portfolio experience: ${experience.map(e => `${e.title} at ${e.org} (${e.period})`).join("; ")}. Education: ${profile.education || profile.batch}.`
      : `${owner} studied ${profile.education || profile.batch}.`;
  } else if (/contact|email|reach|hire|available|opportun/i.test(message)) {
    answer = profile.email
      ? `${owner} is ${availability}. You can reach out at ${profile.email}.`
      : `${owner} is ${availability}. Use the contact form to send a message.`;
  } else {
    answer = `${owner} is a ${profile.role}. ${profile.tagline} Preferred locations: ${profile.locations}.`;
  }
  res.json({ data: { answer } });
});

const contactRateLimit = rateLimit({
  windowMs: 15 * 60_000,
  limit: 5,
  handler: (req, res) => res.status(429).json({
    data: { error: "Too many messages were submitted. Please try again later." }
  })
});

const contactEmailConfig = () => {
  const { RESEND_API_KEY, SMTP_HOST, SMTP_PORT = "587", SMTP_SECURE = "false", SMTP_USER, SMTP_PASS,
    CONTACT_RECEIVER_EMAIL, CONTACT_SENDER_EMAIL } = process.env;
  const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailPattern.test(CONTACT_RECEIVER_EMAIL || "") ||
    !emailPattern.test(CONTACT_SENDER_EMAIL || "")) {
    throw new Error("Contact email sender and receiver addresses are not configured correctly.");
  }
  if (RESEND_API_KEY?.trim()) {
    return {
      provider: "resend",
      apiKey: RESEND_API_KEY.trim(),
      receiver: CONTACT_RECEIVER_EMAIL.trim(),
      sender: CONTACT_SENDER_EMAIL.trim()
    };
  }

  const port = Number(SMTP_PORT);
  const secure = SMTP_SECURE.trim().toLowerCase();
  if (!SMTP_HOST?.trim() || !Number.isInteger(port) || port < 1 || port > 65535 ||
    !["true", "false"].includes(secure) || !SMTP_USER || !SMTP_PASS) {
    throw new Error("Contact email delivery is not configured correctly.");
  }
  return {
    provider: "smtp",
    host: SMTP_HOST.trim(),
    port,
    secure: secure === "true",
    auth: { user: SMTP_USER, pass: SMTP_PASS },
    receiver: CONTACT_RECEIVER_EMAIL.trim(),
    sender: CONTACT_SENDER_EMAIL.trim()
  };
};

let contactTransporter;
const deliverContactEmail = async ({ name, email, body }) => {
  const config = contactEmailConfig();
  if (config.provider === "resend") {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        from: config.sender,
        to: [config.receiver],
        reply_to: email,
        subject: `Portfolio contact message from ${name}`,
        text: `Name: ${name}\nEmail: ${email}\n\nMessage:\n${body}`
      })
    });
    if (!response.ok) {
      const errorBody = await response.json().catch(() => ({}));
      throw Object.assign(
        new Error(errorBody.message || `Resend API returned HTTP ${response.status}.`),
        { code: response.status }
      );
    }
    return;
  }

  contactTransporter ||= nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.secure,
    auth: config.auth
  });
  return contactTransporter.sendMail({
    from: config.sender,
    to: config.receiver,
    replyTo: email,
    subject: `Portfolio contact message from ${name}`,
    text: `Name: ${name}\nEmail: ${email}\n\nMessage:\n${body}`
  });
};

const contactSuccess = res => res.status(201).json({
  data: { ok: true, message: "Your message has been sent successfully." }
});

app.post("/api/contact", contactRateLimit, async (req, res) => {
  if (!useDb) return res.status(503).json({ data: { error: "The contact form is unavailable right now." } });
  const input = req.body;
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return res.status(400).json({ data: { error: "Please enter your name, a valid email and a message." } });
  }
  const name = typeof input.name === "string" ? input.name.trim() : "";
  const email = typeof input.email === "string" ? input.email.trim() : "";
  const body = typeof input.body === "string" ? input.body.trim() : "";
  const providedIdempotencyKey = req.get("Idempotency-Key")?.trim();
  const idempotencyKey = providedIdempotencyKey || randomUUID();
  if (!name || name.length > 80 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    email.length > 254 || !body || body.length > 2000 ||
    (providedIdempotencyKey && !/^[A-Za-z0-9._:-]{16,128}$/.test(idempotencyKey))) {
    return res.status(400).json({ data: { error: "Enter a name (up to 80 characters), a valid email and a message (up to 2,000 characters)." } });
  }

  let message;
  try {
    message = await Message.findOne({ idempotencyKey });
    if (message && (message.name !== name || message.email !== email || message.body !== body)) {
      return res.status(409).json({ data: { error: "This submission key has already been used for a different message." } });
    }
    if (!message) {
      try {
        message = await Message.create({ name, email, body, idempotencyKey, emailStatus: "pending" });
      } catch (writeError) {
        if (writeError?.code !== 11000) throw writeError;
        message = await Message.findOne({ idempotencyKey });
        if (!message) throw writeError;
      }
    }
  } catch (e) {
    if (e.name === "ValidationError") {
      return res.status(400).json({ data: { error: "Please enter your name, a valid email and a message." } });
    }
    throw e;
  }

  if (message.emailStatus === "sent") return contactSuccess(res);
  const claimed = await Message.findOneAndUpdate(
    {
      _id: message._id,
      $or: [
        { emailStatus: { $in: ["pending", "failed"] } },
        { emailStatus: "sending", updatedAt: { $lt: new Date(Date.now() - 2 * 60_000) } }
      ]
    },
    { $set: { emailStatus: "sending" } },
    { returnDocument: "after" }
  );
  if (!claimed) {
    const latest = await Message.findById(message._id).lean();
    if (latest?.emailStatus === "sent") return contactSuccess(res);
    return res.status(409).json({
      data: { error: "Your message is saved and its email notification is still processing. Please try again shortly." }
    });
  }

  try {
    await deliverContactEmail({ name, email, body });
  } catch (deliveryError) {
    console.error("Contact email delivery failed.", providerErrorDetails(deliveryError));
    await Message.findByIdAndUpdate(message._id, { $set: { emailStatus: "failed" } });
    return res.status(502).json({
      data: { error: "Your message was saved, but we couldn't deliver its email notification. Please try again." }
    });
  }
  await Message.findByIdAndUpdate(message._id, { $set: { emailStatus: "sent" } });
  return contactSuccess(res);
});

app.use("/api", (req, res) => res.status(404).json({ data: { error: "Route not found" } }));

const dist = path.join(dir, "../dist");
app.use(express.static(dist));
app.use((req, res) => res.sendFile(path.join(dist, "index.html")));
app.use((err, req, res, next) => {
  if (err instanceof CloudinaryStorageError) {
    logCloudinaryError("file operation", err);
    const details = providerErrorDetails(err.cause || err);
    const providerMessage = details.message === "Unknown provider error"
      ? "No provider message was returned."
      : details.message;
    return res.status(502).json({
      data: {
        error: `Cloudinary upload failed${details.code ? ` (${details.code})` : ""}: ${providerMessage} Check the Cloudinary credentials in Render.`
      }
    });
  }
  console.error("API request failed.", {
    path: req.path,
    error: redactSecrets(err.message),
    name: err.name
  });
  if (err instanceof multer.MulterError) {
    const status = err.code === "LIMIT_FILE_SIZE" ? 413 : 400;
    return res.status(status).json({
      data: { error: status === 413 ? "The upload exceeds the 5 MB limit." : "The uploaded file could not be processed." }
    });
  }
  res.status(err.status || 500).json({ data: { error: "Server error" } });
});

const port = process.env.PORT || 5000;
if (!process.env.VERCEL) app.listen(port, () => console.log(`Server listening on port ${port}`));

export { app };
