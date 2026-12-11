import mongoose from "mongoose";
const { Schema, model } = mongoose;
const opts = { versionKey: false };

export const Project = model("Project", new Schema({
  slug: { type: String, unique: true, required: true },
  order: { type: Number, default: 0, min: 0 },
  title: { type: String, required: true, trim: true, maxlength: 120 },
  summary: { type: String, required: true, trim: true, maxlength: 500 },
  description: { type: String, default: "", maxlength: 5000 },
  stack: [{ type: String, trim: true, maxlength: 40 }],
  live: { type: String, default: "" },
  code: { type: String, default: "" },
  thumbnail: { type: String, default: "" },
  thumbnailPublicId: { type: String, default: "" }
}, opts));

export const Profile = model("Profile", new Schema({
  _id: { type: String, default: "portfolio" },
  name: { type: String, required: true, trim: true, maxlength: 100 },
  role: { type: String, required: true, trim: true, maxlength: 120 },
  tagline: { type: String, default: "", maxlength: 500 },
  about: { type: String, default: "", maxlength: 5000 },
  photo: { type: String, default: "" },
  photoPublicId: { type: String, default: "" },
  education: { type: String, default: "", maxlength: 200 },
  batch: { type: String, default: "", maxlength: 100 },
  locations: { type: String, default: "", maxlength: 300 },
  email: { type: String, default: "", maxlength: 254 },
  availability: { type: Boolean, default: true }
}, opts));

export const SocialLinks = model("SocialLinks", new Schema({
  _id: { type: String, default: "portfolio" },
  github: { type: String, default: "" },
  linkedin: { type: String, default: "" },
  leetcode: { type: String, default: "" },
  website: { type: String, default: "" },
  email: { type: String, default: "" }
}, opts));

export const Resume = model("Resume", new Schema({
  _id: { type: String, default: "portfolio" },
  url: { type: String, required: true },
  publicId: { type: String, required: true },
  fileName: { type: String, required: true, maxlength: 180 },
  bytes: { type: Number, required: true, min: 1 },
  uploadedAt: { type: Date, default: Date.now }
}, opts));

export const Skill = model("Skill", new Schema({
  group: { type: String, unique: true, required: true, trim: true, maxlength: 80 },
  items: [{ type: String, trim: true, maxlength: 60 }],
  order: { type: Number, default: 0, min: 0 }
}, opts));

export const Experience = model("Experience", new Schema({
  slug: { type: String, unique: true },
  order: { type: Number, default: 0, min: 0 },
  title: { type: String, required: true, trim: true, maxlength: 120 },
  org: { type: String, required: true, trim: true, maxlength: 120 },
  period: { type: String, required: true, trim: true, maxlength: 120 },
  description: { type: String, default: "", maxlength: 3000 }
}, opts));

export const Message = model("Message", new Schema({
  name: { type: String, required: true, maxlength: 80 },
  email: { type: String, required: true, maxlength: 254, match: /^[^\s@]+@[^\s@]+\.[^\s@]+$/ },
  body: { type: String, required: true, maxlength: 2000 },
  idempotencyKey: { type: String, select: false },
  emailStatus: { type: String, enum: ["pending", "sending", "sent", "failed"], default: "pending" }
}, { ...opts, timestamps: true }));

Message.schema.index({ idempotencyKey: 1 }, { unique: true, sparse: true });

export const SeedState = model("SeedState", new Schema({ _id: String }, opts));

export const AdminSession = model("AdminSession", new Schema({
  _id: String,
  expiresAt: { type: Date, required: true, expires: 0 }
}, opts));
