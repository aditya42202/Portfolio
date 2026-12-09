import "dotenv/config";
import mongoose from "mongoose";
import { pathToFileURL } from "node:url";
import { projects, skills, experience } from "./data.js";
import { Project, Skill, Experience, SeedState } from "./models.js";

// The explicit seed command replaces these collections; normal startup seeds only empty collections.
export async function seed() {
  for (const [Model, docs] of [[Project, projects], [Skill, skills], [Experience, experience]]) {
    await Model.deleteMany({});
    await Model.insertMany(docs);
  }
}

export async function seedIfEmpty() {
  const marker = "default-data";
  if (await SeedState.exists({ _id: marker })) return;
  for (const [Model, docs] of [[Project, projects], [Skill, skills], [Experience, experience]]) {
    if (await Model.estimatedDocumentCount() === 0) await Model.insertMany(docs);
  }
  await SeedState.create({ _id: marker });
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!process.env.MONGODB_URI) throw new Error("MONGODB_URI set karo");
  await mongoose.connect(process.env.MONGODB_URI);
  await seed();
  console.log("Seed done");
  await mongoose.disconnect();
}
