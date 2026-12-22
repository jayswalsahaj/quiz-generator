import { Router } from "express";
import { HttpError } from "../errors.js";
import { createQuizSchema, submitSchema } from "../schemas.js";
import { createQuiz, getQuiz, listQuizzes } from "../services/store.js";

const router = Router();

function parseBody(schema, body) {
  const result = schema.safeParse(body ?? {});
  if (result.success) return result.data;

  // Say which field is wrong, for example "questions.0.options: ..."
  const { path, message } = result.error.issues[0];
  throw new HttpError(400, path.length ? `${path.join(".")}: ${message}` : message);
}

async function findQuiz(id) {
  const quiz = await getQuiz(id);
  if (!quiz) throw new HttpError(404, "Quiz not found");
  return quiz;
}

// Marks one answer. The result names the right answer the same way the question stores it.
function gradeAnswer(question, answer, i) {
  const { type = "mcq", options, answerIndex, answerIndexes, explanation } = question;
  const isMulti = type === "multi";
  const picked = isMulti ? answer : [answer];

  if (Array.isArray(answer) !== isMulti || picked.some((index) => index >= options.length)) {
    const expected = isMulti ? "a list of option numbers" : "one option number";
    throw new HttpError(400, `answers.${i}: must be ${expected} from 0 to ${options.length - 1}`);
  }

  if (isMulti) {
    // Neither list repeats a number, so same length + all included = the same set
    const correct =
      picked.length === answerIndexes.length &&
      picked.every((index) => answerIndexes.includes(index));
    return { correct, answerIndexes, explanation };
  }
  return { correct: answer === answerIndex, answerIndex, explanation };
}

router.post("/", async (req, res) => {
  const id = await createQuiz(parseBody(createQuizSchema, req.body));
  res.status(201).json({ id });
});

router.get("/", async (req, res) => {
  res.json(await listQuizzes());
});

// Sends only the question and its options, so the browser never receives the answers
router.get("/:id", async (req, res) => {
  const quiz = await findQuiz(req.params.id);
  res.json({
    ...quiz,
    questions: quiz.questions.map(({ type = "mcq", question, options }) => ({
      type,
      question,
      options,
    })),
  });
});

router.post("/:id/submit", async (req, res) => {
  const { answers } = parseBody(submitSchema, req.body);
  const { questions } = await findQuiz(req.params.id);

  if (answers.length !== questions.length) {
    throw new HttpError(
      400,
      `answers must have one entry per question: expected ${questions.length}, got ${answers.length}`,
    );
  }

  const results = questions.map((question, i) => gradeAnswer(question, answers[i], i));
  const score = results.filter((result) => result.correct).length;
  res.json({ score, total: questions.length, results });
});

export default router;
