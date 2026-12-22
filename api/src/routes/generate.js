import { Router } from "express";
import { HttpError } from "../errors.js";
import { generateRequestSchema } from "../schemas.js";
import { generateQuestions } from "../services/gemini.js";
import { fetchArticle } from "../services/scrape.js";

const TITLE_LENGTH = 60;

const router = Router();

// POST /api/generate: returns draft questions, saves nothing
router.post("/", async (req, res) => {
  const body = generateRequestSchema.safeParse(req.body ?? {});
  if (!body.success) throw new HttpError(400, body.error.issues[0].message);

  const { url, text, count, types } = body.data;
  // Pasted text wins if both are sent: it is what the user falls back to when a link fails
  const article = text
    ? { title: text.slice(0, TITLE_LENGTH).trim(), text }
    : await fetchArticle(url);

  const questions = await generateQuestions({ ...article, count, types });
  res.json({ title: article.title, sourceUrl: url ?? null, questions });
});

export default router;
