import request from "supertest";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import app from "../src/app.js";
import { toStoredQuestion } from "../src/services/gemini.js";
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

// Questions in the flat format Gemini answers with
const makeQuestions = (count) =>
  Array.from({ length: count }, (_, i) => ({
    type: "mcq",
    question: `Question ${i + 1}?`,
    options: ["A", "B", "C", "D"],
    answerIndexes: [i % 4],
    explanation: "Because the text says so.",
  }));
const trueFalse = {
  type: "truefalse",
  question: "Boats float.",
  options: ["True", "False"],
  answerIndexes: [0],
  explanation: "They do.",
};
const multi = {
  type: "multi",
  question: "Which are even?",
  options: ["1", "2", "3", "4"],
  answerIndexes: [3, 1],
  explanation: "2 and 4 are even.",
};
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
  generateContent.mockResolvedValue(geminiReturns(makeQuestions(5)));

  const res = await post({ url, count: 5 });

  expect(res.status).toBe(200);
  expect(res.body).toEqual({
    title: "An article",
    sourceUrl: url,
    questions: makeQuestions(5).map(({ answerIndexes, ...question }) => ({
      ...question,
      answerIndex: answerIndexes[0],
    })),
  });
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
  ["an empty list of types", { url, types: [] }],
  ["an unknown type", { url, types: ["essay"] }],
  ["a repeated type", { url, types: ["mcq", "mcq"] }],
])("%s returns 400", async (_name, body) => {
  const res = await post(body);

  expect(res.status).toBe(400);
  expect(res.body).toEqual({ error: expect.any(String) });
  expect(generateContent).not.toHaveBeenCalled();
});

const sentSchema = () => {
  const { responseJsonSchema } = generateContent.mock.calls[0][0].config;
  return responseJsonSchema.properties.questions.items.properties;
};

test("asks Gemini for multiple choice only by default", async () => {
  generateContent.mockResolvedValue(geminiReturns(makeQuestions(5)));

  await post({ url, count: 5 });

  expect(sentSchema().type.enum).toEqual(["mcq"]);
  expect(generateContent.mock.calls[0][0].contents).not.toMatch(/truefalse|multi"/);
});

test("asks Gemini for an even mix of the chosen types and returns them in the stored format", async () => {
  const types = ["mcq", "truefalse", "multi"];
  generateContent.mockResolvedValue(
    geminiReturns([...makeQuestions(2), trueFalse, trueFalse, multi]),
  );

  const res = await post({ url, count: 5, types });

  expect(res.status).toBe(200);
  expect(res.body.questions.map((q) => q.answerIndex ?? q.answerIndexes)).toEqual([
    0, 1, 0, 0, [1, 3],
  ]);
  expect(sentSchema().type.enum).toEqual(types);
  const { contents } = generateContent.mock.calls[0][0];
  expect(contents).toContain('2 of type "mcq"');
  expect(contents).toContain('2 of type "truefalse"');
  expect(contents).toContain('1 of type "multi"');
});

test("a question of a type that was not asked for triggers the retry", async () => {
  generateContent
    .mockResolvedValueOnce(geminiReturns([...makeQuestions(4), multi]))
    .mockResolvedValueOnce(geminiReturns(makeQuestions(5)));

  const res = await post({ url, count: 5, types: ["mcq"] });

  expect(res.status).toBe(200);
  expect(generateContent).toHaveBeenCalledTimes(2);
});

test("converts Gemini's mcq format", () => {
  const { answerIndexes, ...rest } = makeQuestions(3)[2];

  expect(toStoredQuestion({ ...rest, answerIndexes })).toEqual({ ...rest, answerIndex: 2 });
});

test.each([
  ["True first", ["True", "False"], 1, 1],
  ["False first", ["False", "True"], 1, 0],
  ["lower case", ["true", "false"], 0, 0],
])("converts Gemini's truefalse format with %s", (_name, options, picked, answerIndex) => {
  const { answerIndexes, ...rest } = trueFalse;

  expect(toStoredQuestion({ ...rest, options, answerIndexes: [picked] })).toEqual({
    ...rest,
    options: ["True", "False"],
    answerIndex,
  });
});

test("converts Gemini's multi format and sorts the answers", () => {
  expect(toStoredQuestion(multi)).toEqual({ ...multi, answerIndexes: [1, 3] });
});

test.each([
  ["an mcq with two answers", { ...makeQuestions(1)[0], answerIndexes: [0, 1] }],
  ["an mcq with two options", { ...makeQuestions(1)[0], options: ["A", "B"] }],
  ["a truefalse with other options", { ...trueFalse, options: ["Yes", "No"] }],
  ["a truefalse with an answer out of range", { ...trueFalse, answerIndexes: [2] }],
  ["a multi with one answer", { ...multi, answerIndexes: [1] }],
  ["a multi with a repeated answer", { ...multi, answerIndexes: [1, 1] }],
])("refuses to convert %s", (_name, item) => {
  expect(() => toStoredQuestion(item)).toThrow();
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
