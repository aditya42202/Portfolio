import mongoose from "mongoose";
const { Schema, model } = mongoose;
const opts = { versionKey: false };

export const Project = model("Project", new Schema({
  slug: { type: String, unique: true, required: true }, order: Number, title: { type: String, required: true },
  summary: { type: String, required: true }, description: { type: String, default: "" },
  stack: [String], live: String, code: String }, opts));

export const Skill = model("Skill", new Schema({ group: { type: String, unique: true }, items: [String] }, opts));

export const Experience = model("Experience", new Schema({
  slug: { type: String, unique: true }, order: Number, title: String, org: String, period: String }, opts));

export const Message = model("Message", new Schema({
  name: { type: String, required: true, maxlength: 80 },
  email: { type: String, required: true, maxlength: 120, match: /^[^\s@]+@[^\s@]+\.[^\s@]+$/ },
  body: { type: String, required: true, maxlength: 2000 }
}, { ...opts, timestamps: true }));

export const SeedState = model("SeedState", new Schema({ _id: String }, opts));

export const AdminSession = model("AdminSession", new Schema({
  _id: String,
  expiresAt: { type: Date, required: true, expires: 0 }
}, opts));
