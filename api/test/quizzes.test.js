import request from "supertest";
import { beforeEach, expect, test, vi } from "vitest";
import app from "../src/app.js";
import { createQuiz, getQuiz, listQuizzes } from "../src/services/store.js";

vi.mock("../src/services/store.js", () => ({
  createQuiz: vi.fn(),
  getQuiz: vi.fn(),
  listQuizzes: vi.fn(),
}));

const questions = [
  { question: "2 + 2?", options: ["3", "4", "5", "6"], answerIndex: 1, explanation: "It is 4." },
  { question: "3 x 3?", options: ["9", "6", "3", "1"], answerIndex: 0, explanation: "It is 9." },
];
const quiz = {
  id: "quiz-1",
  title: "Maths",
  sourceUrl: null,
  questions,
  createdAt: "2026-01-01T00:00:00.000Z",
};

const create = (body) => request(app).post("/api/quizzes").send(body);
const submit = (body) => request(app).post("/api/quizzes/quiz-1/submit").send(body);

beforeEach(() => {
  vi.resetAllMocks();
  getQuiz.mockImplementation(async (id) => (id === quiz.id ? quiz : null));
});

test("creating a quiz saves it and returns its id", async () => {
  createQuiz.mockResolvedValue("new-id");

  const res = await create({ title: "Maths", sourceUrl: null, questions });

  expect(res.status).toBe(201);
  expect(res.body).toEqual({ id: "new-id" });
  expect(createQuiz).toHaveBeenCalledWith({ title: "Maths", sourceUrl: null, questions });
});

test.each([
  ["no body", undefined],
  ["a blank title", { title: " ", questions }],
  ["no questions", { title: "Maths", questions: [] }],
  ["three options", { title: "Maths", questions: [{ ...questions[0], options: ["a", "b", "c"] }] }],
  ["an answerIndex of 4", { title: "Maths", questions: [{ ...questions[0], answerIndex: 4 }] }],
  ["a sourceUrl that is not http", { title: "Maths", sourceUrl: "javascript:alert(1)", questions }],
])("creating with %s returns 400", async (_name, body) => {
  const res = await create(body);

  expect(res.status).toBe(400);
  expect(res.body).toEqual({ error: expect.any(String) });
  expect(createQuiz).not.toHaveBeenCalled();
});

test("listing returns the quizzes from the store", async () => {
  const list = [{ id: "quiz-1", title: "Maths", questionCount: 2, createdAt: quiz.createdAt }];
  listQuizzes.mockResolvedValue(list);

  const res = await request(app).get("/api/quizzes");

  expect(res.status).toBe(200);
  expect(res.body).toEqual(list);
});

test("fetching a quiz hides the answers and explanations", async () => {
  const res = await request(app).get("/api/quizzes/quiz-1");

  expect(res.status).toBe(200);
  expect(res.body).toEqual({
    ...quiz,
    questions: questions.map(({ question, options }) => ({ question, options })),
  });
  expect(res.text).not.toMatch(/answerIndex|explanation/);
});

test("submitting one right and one wrong answer scores 1 out of 2", async () => {
  const res = await submit({ answers: [1, 3] });

  expect(res.status).toBe(200);
  expect(res.body).toEqual({
    score: 1,
    total: 2,
    results: [
      { correct: true, answerIndex: 1, explanation: "It is 4." },
      { correct: false, answerIndex: 0, explanation: "It is 9." },
    ],
  });
});

test.each([
  ["no answers", {}],
  ["too few answers", { answers: [1] }],
  ["too many answers", { answers: [1, 0, 2] }],
  ["an answer that is not a number", { answers: [1, "0"] }],
  ["an answer out of range", { answers: [1, 4] }],
])("submitting %s returns 400", async (_name, body) => {
  const res = await submit(body);

  expect(res.status).toBe(400);
  expect(res.body).toEqual({ error: expect.any(String) });
});

test("an unknown id returns 404 for both fetch and submit", async () => {
  const fetched = await request(app).get("/api/quizzes/nope");
  const submitted = await request(app).post("/api/quizzes/nope/submit").send({ answers: [1, 0] });

  for (const res of [fetched, submitted]) {
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: "Quiz not found" });
  }
});
