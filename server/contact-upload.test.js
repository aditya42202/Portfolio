import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createServer } from "node:http";
import mongoose from "mongoose";
import { v2 as cloudinary } from "cloudinary";
import { AdminSession, Message } from "./models.js";

const mailMocks = vi.hoisted(() => ({
  createTransport: vi.fn(),
  sendMail: vi.fn()
}));

vi.mock("nodemailer", () => ({
  default: { createTransport: mailMocks.createTransport }
}));
vi.mock("./seed.js", () => ({ seedIfEmpty: vi.fn() }));

let server;
let baseUrl;
let savedMessage;
let requestNumber = 0;

beforeAll(async () => {
  vi.stubEnv("VERCEL", "1");
  vi.stubEnv("MONGODB_URI", "mongodb://127.0.0.1:27017/portfolio-test");
  vi.stubEnv("CLOUDINARY_CLOUD_NAME", "test-cloud");
  vi.stubEnv("CLOUDINARY_API_KEY", "test-api-key");
  vi.stubEnv("CLOUDINARY_API_SECRET", "test-api-secret");
  vi.stubEnv("SMTP_HOST", "smtp.example.com");
  vi.stubEnv("SMTP_PORT", "587");
  vi.stubEnv("SMTP_SECURE", "false");
  vi.stubEnv("SMTP_USER", "smtp-user");
  vi.stubEnv("SMTP_PASS", "smtp-password");
  vi.stubEnv("RESEND_API_KEY", "");
  vi.stubEnv("CONTACT_RECEIVER_EMAIL", "owner@example.com");
  vi.stubEnv("CONTACT_SENDER_EMAIL", "portfolio@example.com");
  vi.spyOn(mongoose, "connect").mockResolvedValue(mongoose);

  const { app } = await import("./index.js");
  server = createServer(app);
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

afterAll(async () => {
  if (server) await new Promise((resolve, reject) =>
    server.close(error => error ? reject(error) : resolve())
  );
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("RESEND_API_KEY", "");
  savedMessage = null;
  mailMocks.createTransport.mockReturnValue({ sendMail: mailMocks.sendMail });
  mailMocks.sendMail.mockResolvedValue({ messageId: "test-message" });
  vi.spyOn(Message, "findOne").mockImplementation(async () => savedMessage);
  vi.spyOn(Message, "create").mockImplementation(async input => {
    savedMessage = { ...input, _id: "saved-message" };
    return savedMessage;
  });
  vi.spyOn(Message, "findOneAndUpdate").mockImplementation(async (filter, update) => {
    if (!savedMessage || !["pending", "failed"].includes(savedMessage.emailStatus)) return null;
    savedMessage = { ...savedMessage, ...update.$set };
    return savedMessage;
  });
  vi.spyOn(Message, "findByIdAndUpdate").mockImplementation(async (_id, update) => {
    if (!savedMessage) return null;
    savedMessage = { ...savedMessage, ...update.$set };
    return savedMessage;
  });
});

const contactPayload = {
  name: "Ada Lovelace",
  email: "ada@example.com",
  body: "I would like to discuss a portfolio project."
};

async function postContact(payload = contactPayload, key = "test-submission-key-0001") {
  return fetch(`${baseUrl}/api/contact`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Idempotency-Key": key,
      "X-Forwarded-For": `192.0.2.${++requestNumber}`
    },
    body: JSON.stringify(payload)
  });
}

describe("contact email delivery", () => {
  it("sends contact notifications through Resend over HTTPS when configured", async () => {
    vi.stubEnv("RESEND_API_KEY", "test-resend-api-key");
    const originalFetch = globalThis.fetch;
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation((url, options) => {
      if (url === "https://api.resend.com/emails") {
        return Promise.resolve(new Response(JSON.stringify({ id: "email-id" }), { status: 200 }));
      }
      return originalFetch(url, options);
    });

    try {
      const response = await postContact();

      expect(response.status).toBe(201);
      expect(fetchSpy).toHaveBeenCalledWith("https://api.resend.com/emails", expect.objectContaining({
        method: "POST",
        headers: {
          Authorization: "Bearer test-resend-api-key",
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          from: "portfolio@example.com",
          to: ["owner@example.com"],
          reply_to: "ada@example.com",
          subject: `Portfolio contact message from ${contactPayload.name}`,
          text: `Name: ${contactPayload.name}\nEmail: ${contactPayload.email}\n\nMessage:\n${contactPayload.body}`
        })
      }));
      expect(mailMocks.createTransport).not.toHaveBeenCalled();
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it("reports Resend API errors and keeps the message available for retry", async () => {
    vi.stubEnv("RESEND_API_KEY", "test-resend-api-key");
    const originalFetch = globalThis.fetch;
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation((url, options) => {
      if (url === "https://api.resend.com/emails") {
        return Promise.resolve(new Response(JSON.stringify({ message: "Invalid sender" }), { status: 403 }));
      }
      return originalFetch(url, options);
    });

    try {
      const response = await postContact();

      expect(response.status).toBe(502);
      expect(savedMessage.emailStatus).toBe("failed");
      expect(JSON.stringify(await response.json())).not.toContain("test-resend-api-key");
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it("saves the message, sends a notification with replyTo, and returns the success contract", async () => {
    const response = await postContact();

    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({
      data: { ok: true, message: "Your message has been sent successfully." }
    });
    expect(Message.create).toHaveBeenCalledWith(expect.objectContaining(contactPayload));
    expect(savedMessage.emailStatus).toBe("sent");
    expect(mailMocks.createTransport).toHaveBeenCalledWith({
      host: "smtp.example.com",
      port: 587,
      secure: false,
      auth: { user: "smtp-user", pass: "smtp-password" }
    });
    expect(mailMocks.sendMail).toHaveBeenCalledWith(expect.objectContaining({
      from: "portfolio@example.com",
      to: "owner@example.com",
      replyTo: "ada@example.com",
      text: expect.stringContaining(contactPayload.body)
    }));
  });

  it("keeps the saved message and reports email delivery failure without a success response", async () => {
    mailMocks.sendMail.mockRejectedValueOnce(Object.assign(new Error("SMTP unavailable"), { code: "ECONNECTION" }));

    const response = await postContact();

    expect(response.status).toBe(502);
    expect((await response.json()).data.error).toContain("message was saved");
    expect(savedMessage.emailStatus).toBe("failed");
  });

  it("rejects malformed fields before saving or sending", async () => {
    const response = await postContact({ ...contactPayload, email: "not-an-email" });

    expect(response.status).toBe(400);
    expect(Message.create).not.toHaveBeenCalled();
    expect(mailMocks.sendMail).not.toHaveBeenCalled();
  });

  it("does not resend an already delivered idempotent submission", async () => {
    savedMessage = { ...contactPayload, _id: "saved-message", emailStatus: "sent" };

    const response = await postContact();

    expect(response.status).toBe(201);
    expect(mailMocks.sendMail).not.toHaveBeenCalled();
    expect(Message.create).not.toHaveBeenCalled();
  });
});

describe("Cloudinary image uploads", () => {
  beforeEach(() => {
    vi.spyOn(AdminSession, "findOne").mockReturnValue({ lean: async () => ({ _id: "session" }) });
    vi.spyOn(cloudinary.uploader, "upload_stream").mockImplementation((_options, callback) => {
      queueMicrotask(() => callback(null, {
        secure_url: "https://res.cloudinary.com/test-cloud/image/upload/example.webp",
        public_id: "portfolio/example"
      }));
      return { end: vi.fn() };
    });
  });

  it.each([
    ["JPEG", "image/jpeg", "profile.jpg", [0xff, 0xd8, 0xff, 0x00]],
    ["PNG", "image/png", "project.png", [137, 80, 78, 71, 13, 10, 26, 10]],
    ["WebP", "image/webp", "project.webp", [82, 73, 70, 70, 0, 0, 0, 0, 87, 69, 66, 80]]
  ])("accepts %s and returns a secure HTTPS URL", async (_format, mimeType, fileName, bytes) => {
    const form = new FormData();
    form.append("file", new Blob([Uint8Array.from(bytes)], { type: mimeType }), fileName);
    const response = await fetch(`${baseUrl}/api/admin/uploads/image`, {
      method: "POST",
      headers: { Cookie: "admin_session=test-session-token" },
      body: form
    });

    expect(response.status).toBe(201);
    expect((await response.json()).data.url).toMatch(/^https:\/\//);
    expect(cloudinary.uploader.upload_stream).toHaveBeenCalled();
    expect(cloudinary.uploader.upload_stream.mock.calls[0][0]).not.toHaveProperty("allowed_formats");
  });

  it("rejects a file with an invalid image signature", async () => {
    const form = new FormData();
    form.append("file", new Blob(["not an image"], { type: "image/png" }), "invalid.png");
    const response = await fetch(`${baseUrl}/api/admin/uploads/image`, {
      method: "POST",
      headers: { Cookie: "admin_session=test-session-token" },
      body: form
    });

    expect(response.status).toBe(400);
    expect(cloudinary.uploader.upload_stream).not.toHaveBeenCalled();
  });

  it("logs Cloudinary provider details without exposing credentials", async () => {
    const logError = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(cloudinary.uploader, "upload_stream").mockImplementation((_options, callback) => {
      queueMicrotask(() => callback(Object.assign(
        new Error(`Not authorized for ${process.env.CLOUDINARY_API_SECRET}`),
        { http_code: 403 }
      )));
      return { end: vi.fn() };
    });
    const form = new FormData();
    form.append("file", new Blob([Uint8Array.from([0xff, 0xd8, 0xff])], { type: "image/jpeg" }), "image.jpg");
    const response = await fetch(`${baseUrl}/api/admin/uploads/image`, {
      method: "POST",
      headers: { Cookie: "admin_session=test-session-token" },
      body: form
    });

    expect(response.status).toBe(502);
    const responseBody = await response.json();
    expect(JSON.stringify(responseBody)).not.toContain(process.env.CLOUDINARY_API_SECRET);
    expect(logError).toHaveBeenCalledWith("Cloudinary file operation failed.", {
      code: 403,
      message: "Not authorized for [REDACTED]"
    });
    expect(responseBody.data.error).toContain("Cloudinary upload failed (403): Not authorized for [REDACTED]");
  });

  it("verifies upload permission using a temporary image and removes the diagnostic asset", async () => {
    vi.spyOn(cloudinary.api, "ping").mockResolvedValue({ status: "ok" });
    vi.spyOn(cloudinary.uploader, "destroy").mockResolvedValue({ result: "ok" });
    const response = await fetch(`${baseUrl}/api/admin/cloudinary/diagnostics`, {
      method: "POST",
      headers: { Cookie: "admin_session=test-session-token" }
    });

    expect(response.status).toBe(200);
    expect((await response.json()).data.ok).toBe(true);
    expect(cloudinary.api.ping).toHaveBeenCalled();
    expect(cloudinary.uploader.upload_stream.mock.calls[0][0]).toMatchObject({
      resource_type: "image",
      folder: "portfolio/diagnostics",
      overwrite: false
    });
    expect(cloudinary.uploader.destroy).toHaveBeenCalledWith(
      "portfolio/example",
      { resource_type: "image" }
    );
  });

  it("reports authenticated Cloudinary provider errors for failed diagnostics", async () => {
    vi.spyOn(cloudinary.api, "ping").mockRejectedValue(
      Object.assign(new Error("Invalid API key"), { http_code: 401 })
    );
    const response = await fetch(`${baseUrl}/api/admin/cloudinary/diagnostics`, {
      method: "POST",
      headers: { Cookie: "admin_session=test-session-token" }
    });

    expect(response.status).toBe(502);
    expect((await response.json()).data.error).toContain("Cloudinary upload failed (401): Invalid API key");
    expect(cloudinary.uploader.upload_stream).not.toHaveBeenCalled();
  });
});
