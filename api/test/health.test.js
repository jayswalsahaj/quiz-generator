import request from "supertest";
import { expect, test } from "vitest";
import app from "../src/app.js";

test("GET /api/health returns 200 and { ok: true }", async () => {
  const res = await request(app).get("/api/health");

  expect(res.status).toBe(200);
  expect(res.body).toEqual({ ok: true });
});
