import request from "supertest";
import { beforeEach, expect, test, vi } from "vitest";
import app from "../src/app.js";
import { createQuiz, getQuiz, listQuizzes } from "../src/services/store.js";

vi.mock("../src/services/store.js", () => ({
  createQuiz: vi.fn(),
  getQuiz: vi.fn(),
  listQuizzes: vi.fn(),
}));

// Saved before question types existed, so these have no type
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

const mixedQuestions = [
  { type: "mcq", ...questions[0] },
  {
    type: "truefalse",
    question: "5 is even.",
    options: ["True", "False"],
    answerIndex: 1,
    explanation: "It is odd.",
  },
  {
    type: "multi",
    question: "Which are even?",
    options: ["1", "2", "3", "4"],
    answerIndexes: [1, 3],
    explanation: "2 and 4 are.",
  },
];
const [, trueFalse, multi] = mixedQuestions;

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
  expect(createQuiz).toHaveBeenCalledWith({
    title: "Maths",
    sourceUrl: null,
    questions: questions.map((question) => ({ type: "mcq", ...question })),
  });
});

test("creating a quiz with all three types saves them unchanged", async () => {
  createQuiz.mockResolvedValue("new-id");

  const res = await create({ title: "Maths", questions: mixedQuestions });

  expect(res.status).toBe(201);
  expect(createQuiz.mock.calls[0][0].questions).toEqual(mixedQuestions);
});

test.each([
  ["no body", undefined],
  ["a blank title", { title: " ", questions }],
  ["no questions", { title: "Maths", questions: [] }],
  ["three options", { title: "Maths", questions: [{ ...questions[0], options: ["a", "b", "c"] }] }],
  ["an answerIndex of 4", { title: "Maths", questions: [{ ...questions[0], answerIndex: 4 }] }],
  ["an unknown type", { title: "Maths", questions: [{ ...questions[0], type: "essay" }] }],
  ["truefalse options swapped", { title: "Maths", questions: [{ ...trueFalse, options: ["False", "True"] }] }],
  ["a truefalse answerIndex of 2", { title: "Maths", questions: [{ ...trueFalse, answerIndex: 2 }] }],
  ["one multi answer", { title: "Maths", questions: [{ ...multi, answerIndexes: [1] }] }],
  ["four multi answers", { title: "Maths", questions: [{ ...multi, answerIndexes: [0, 1, 2, 3] }] }],
  ["a repeated multi answer", { title: "Maths", questions: [{ ...multi, answerIndexes: [1, 1] }] }],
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

test("fetching a quiz without types reports them as mcq and hides the answers and explanations", async () => {
  const res = await request(app).get("/api/quizzes/quiz-1");

  expect(res.status).toBe(200);
  expect(res.body).toEqual({
    ...quiz,
    questions: questions.map(({ question, options }) => ({ type: "mcq", question, options })),
  });
  expect(res.text).not.toMatch(/answerIndex|explanation/);
});

test("fetching a quiz hides the answers of every type", async () => {
  getQuiz.mockResolvedValue({ ...quiz, questions: mixedQuestions });

  const res = await request(app).get("/api/quizzes/quiz-1");

  expect(res.body.questions.map((q) => q.type)).toEqual(["mcq", "truefalse", "multi"]);
  expect(res.text).not.toMatch(/answerIndex|explanation/);
});

test("an old quiz without types still grades: one right and one wrong answer scores 1 out of 2", async () => {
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

test("grades all three types and returns the right answers", async () => {
  getQuiz.mockResolvedValue({ ...quiz, questions: mixedQuestions });

  const right = await submit({ answers: [1, 1, [1, 3]] });
  const wrong = await submit({ answers: [0, 0, [0, 2]] });

  const rightAnswers = [
    { answerIndex: 1, explanation: "It is 4." },
    { answerIndex: 1, explanation: "It is odd." },
    { answerIndexes: [1, 3], explanation: "2 and 4 are." },
  ];
  expect(right.body).toEqual({
    score: 3,
    total: 3,
    results: rightAnswers.map((answer) => ({ correct: true, ...answer })),
  });
  expect(wrong.body).toEqual({
    score: 0,
    total: 3,
    results: rightAnswers.map((answer) => ({ correct: false, ...answer })),
  });
});

test.each([
  ["the exact set", [1, 3], true],
  ["the exact set in another order", [3, 1], true],
  ["one answer missing", [1], false],
  ["one answer too many", [1, 2, 3], false],
  ["one of two answers wrong", [1, 2], false],
])("a multi question with %s", async (_name, answer, correct) => {
  getQuiz.mockResolvedValue({ ...quiz, questions: [multi] });

  const res = await submit({ answers: [answer] });

  expect(res.status).toBe(200);
  expect(res.body.results[0].correct).toBe(correct);
});

test.each([
  ["a list for an mcq", [[1], 1, [1, 3]]],
  ["a list for a truefalse", [1, [1], [1, 3]]],
  ["a number for a multi", [1, 1, 1]],
  ["a truefalse answer of 2", [1, 2, [1, 3]]],
  ["an empty multi answer", [1, 1, []]],
  ["a repeated multi answer", [1, 1, [1, 1]]],
])("submitting %s returns 400", async (_name, answers) => {
  getQuiz.mockResolvedValue({ ...quiz, questions: mixedQuestions });

  const res = await submit({ answers });

  expect(res.status).toBe(400);
  expect(res.body).toEqual({ error: expect.any(String) });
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
