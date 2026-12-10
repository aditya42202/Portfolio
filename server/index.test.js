// Runtime validation coverage for Vercel API routing and database-free behavior.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";

let server;
let baseUrl;

beforeAll(async () => {
  vi.stubEnv("VERCEL", "1");
  vi.stubEnv("MONGODB_URI", "");
  vi.stubEnv("ADMIN_PASSWORD", "");
  const { app } = await import("./index.js");
  server = createServer(app);
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

afterAll(async () => {
  if (server) await new Promise((resolve, reject) =>
    server.close(error => error ? reject(error) : resolve())
  );
  vi.unstubAllEnvs();
});

async function request(apiPath, options = {}) {
  return fetch(new URL(`/api/${apiPath}`, baseUrl), options);
}

describe("Express API", () => {
  it("proxies API routes to Render before applying the SPA fallback", async () => {
    const config = JSON.parse(await readFile(new URL("../vercel.json", import.meta.url), "utf8"));
    expect(config.buildCommand).toBe("npm run build");
    expect(config.outputDirectory).toBe("dist");
    expect(config.rewrites.slice(0, 2)).toEqual([
      { source: "/api", destination: "https://portfolio-n9cg.onrender.com/api" },
      {
        source: "/api/:path*",
        destination: "https://portfolio-n9cg.onrender.com/api/:path*"
      }
    ]);
    expect(config.rewrites.at(-1)).toEqual({ source: "/:path*", destination: "/index.html" });
  });

  it.each(["profile", "projects", "skills", "experience", "social-links", "resume"])(
    "routes GET /api/%s and responds with JSON",
    async apiPath => {
      const response = await request(apiPath);
      const payload = await response.json();

      expect(response.status).toBe(200);
      expect(response.headers.get("content-type")).toContain("application/json");
      expect(payload).toHaveProperty("data");
      if (["profile", "social-links"].includes(apiPath)) {
        expect(payload.data).toBeTypeOf("object");
      } else if (apiPath === "resume") {
        expect(payload.data === null || payload.data.url).toBeTruthy();
      } else {
        expect(Array.isArray(payload.data)).toBe(true);
      }
      expect(response.headers.get("cache-control")).toBe("no-store");
    }
  );

  it("routes POST /api/match and POST /api/chat", async () => {
    const matchResponse = await request("match", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jd: "Build React applications with MongoDB and Node.js." })
    });
    const matchPayload = await matchResponse.json();
    expect(matchResponse.status).toBe(200);
    expect(Array.isArray(matchPayload.data.matched)).toBe(true);
    expect(Array.isArray(matchPayload.data.notListed)).toBe(true);

    const chatResponse = await request("chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: "What projects has he built?" })
    });
    const chatPayload = await chatResponse.json();
    expect(chatResponse.status).toBe(200);
    expect(chatPayload.data.answer).toContain("IntervioX");
  });

  it("does not route unknown API paths to the SPA", async () => {
    const response = await request("not-a-route");
    const payload = await response.json();

    expect(response.status).toBe(404);
    expect(payload.data.error).toBe("Route not found");
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it("reports database configuration requirements for database-backed operations", async () => {
    const operations = [
      ["admin/session", { method: "GET" }],
      ["admin/projects", { method: "GET" }],
      ["admin/login", { method: "POST", body: { password: "example-password-long-enough" } }],
      ["admin/projects", { method: "POST", body: { title: "Test", summary: "Test project" } }],
      ["admin/projects/test", { method: "PUT", body: { title: "Test", summary: "Test project" } }],
      ["admin/projects/test", { method: "DELETE" }],
      ["admin/profile", { method: "GET" }],
      ["admin/profile", { method: "PUT", body: { name: "Test", role: "Developer" } }],
      ["admin/social-links", { method: "PUT", body: {} }],
      ["admin/uploads/image", { method: "POST" }],
      ["admin/resume", { method: "POST" }],
      ["admin/resume", { method: "DELETE" }],
      ["admin/skills", { method: "GET" }],
      ["admin/skills", { method: "POST", body: {} }],
      ["admin/skills/example", { method: "PUT", body: {} }],
      ["admin/skills/example", { method: "DELETE" }],
      ["admin/experience", { method: "GET" }],
      ["admin/experience", { method: "POST", body: {} }],
      ["admin/experience/example", { method: "PUT", body: {} }],
      ["admin/experience/example", { method: "DELETE" }],
      ["admin/logout", { method: "POST" }],
      ["contact", { method: "POST", body: { name: "Test", email: "test@example.com", body: "Hello" } }]
    ];

    for (const [apiPath, operation] of operations) {
      const { body, ...options } = operation;
      if (body) {
        options.headers = { "Content-Type": "application/json" };
        options.body = JSON.stringify(body);
      }
      const response = await request(apiPath, options);
      expect(response.status, `${options.method} /api/${apiPath}`).toBe(503);
      expect(response.headers.get("cache-control")).toBe("no-store");
    }
  });
});
