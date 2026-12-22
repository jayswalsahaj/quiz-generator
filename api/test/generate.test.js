import request from "supertest";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import app from "../src/app.js";
import { fetchArticle } from "../src/services/scrape.js";

// Replace the two parts that need the network. gemini.js itself stays real,
// so its validation and retry are tested; only Google's SDK is faked.
const generateContent = vi.hoisted(() => vi.fn());
vi.mock("@google/genai", () => ({
  GoogleGenAI: class {
    models = { generateContent };
  },
}));
vi.mock("../src/services/scrape.js", () => ({ fetchArticle: vi.fn() }));

const url = "https://example.com/article";
const longText = "Supply chains move goods from makers to buyers. ".repeat(10);

const makeQuestions = (count) =>
  Array.from({ length: count }, (_, i) => ({
    question: `Question ${i + 1}?`,
    options: ["A", "B", "C", "D"],
    answerIndex: i % 4,
    explanation: "Because the text says so.",
  }));
const geminiReturns = (questions) => ({ text: JSON.stringify({ questions }) });

const post = (body) => request(app).post("/api/generate").send(body);

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("GEMINI_API_KEY", "test-key");
  vi.stubEnv("GEMINI_MODEL", "test-model");
  vi.spyOn(console, "warn").mockImplementation(() => {});
  fetchArticle.mockResolvedValue({ title: "An article", text: longText });
});

afterEach(() => {
  vi.unstubAllEnvs();
});

test("a valid url returns 200 with questions", async () => {
  const questions = makeQuestions(5);
  generateContent.mockResolvedValue(geminiReturns(questions));

  const res = await post({ url, count: 5 });

  expect(res.status).toBe(200);
  expect(res.body).toEqual({ title: "An article", sourceUrl: url, questions });
  expect(fetchArticle).toHaveBeenCalledWith(url);
  expect(generateContent.mock.calls[0][0].model).toBe("test-model");
});

test("pasted text returns 200, 10 questions by default, titled by its first 60 characters", async () => {
  generateContent.mockResolvedValue(geminiReturns(makeQuestions(10)));

  const res = await post({ text: longText });

  expect(res.status).toBe(200);
  expect(res.body.title).toBe(longText.slice(0, 60).trim());
  expect(res.body.questions).toHaveLength(10);
  expect(fetchArticle).not.toHaveBeenCalled();
});

test.each([
  ["neither url nor text", {}],
  ["blank url and text", { url: "", text: " " }],
  ["a url that is not http or https", { url: "file:///etc/passwd" }],
  ["pasted text under 300 characters", { text: "Too short" }],
  ["a count above 15", { url, count: 16 }],
])("%s returns 400", async (_name, body) => {
  const res = await post(body);

  expect(res.status).toBe(400);
  expect(res.body).toEqual({ error: expect.any(String) });
  expect(generateContent).not.toHaveBeenCalled();
});

test("bad Gemini output once is retried", async () => {
  generateContent
    .mockResolvedValueOnce({ text: "not json" })
    .mockResolvedValueOnce(geminiReturns(makeQuestions(5)));

  const res = await post({ url, count: 5 });

  expect(res.status).toBe(200);
  expect(generateContent).toHaveBeenCalledTimes(2);
});

test("bad Gemini output twice returns 502", async () => {
  const threeOptions = makeQuestions(5).map((q) => ({ ...q, options: ["A", "B", "C"] }));
  generateContent
    .mockResolvedValueOnce({ text: "not json" })
    .mockResolvedValueOnce(geminiReturns(threeOptions));

  const res = await post({ url, count: 5 });

  expect(res.status).toBe(502);
  expect(res.body).toEqual({ error: expect.any(String) });
  expect(generateContent).toHaveBeenCalledTimes(2);
});

test("a failed Gemini request returns 502 and keeps the API key out of the log and the answer", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  generateContent.mockRejectedValue(
    Object.assign(new Error("Consumer 'api_key:test-key' has been suspended"), { status: 403 }),
  );

  const res = await post({ url, count: 5 });

  expect(res.status).toBe(502);
  expect(log).toHaveBeenCalled();
  expect(log.mock.calls.flat().join(" ")).not.toContain("test-key");
  expect(res.text).not.toContain("test-key");
});

test("broken JSON returns 400 without repeating what was sent", async () => {
  const res = await request(app)
    .post("/api/generate")
    .set("Content-Type", "application/json")
    .send('{"text": my-private-text');

  expect(res.status).toBe(400);
  expect(res.body).toEqual({ error: "The request body is not valid JSON" });
});

test("a body over 1 MB returns 413 with a clear message", async () => {
  const res = await post({ text: "x".repeat(1_100_000) });

  expect(res.status).toBe(413);
  expect(res.body.error).toMatch(/less than 1 MB/);
});

test("a Gemini rate limit returns 429", async () => {
  generateContent.mockRejectedValue(Object.assign(new Error("quota"), { status: 429 }));

  const res = await post({ url, count: 5 });

  expect(res.status).toBe(429);
  expect(res.body.error).toBe("Gemini free-tier limit reached, wait a minute and try again");
  expect(generateContent).toHaveBeenCalledTimes(1);
});
