import { z } from "zod";

export const MIN_TEXT_LENGTH = 300;

// The web form may send "" for the field the user left empty: treat it as missing
const blankToUndefined = (value) =>
  typeof value === "string" && value.trim() === "" ? undefined : value;

export const generateRequestSchema = z
  .object({
    url: z.preprocess(
      blankToUndefined,
      z
        .url({ protocol: /^https?$/, error: "url must be a valid http or https link" })
        .optional(),
    ),
    text: z.preprocess(
      blankToUndefined,
      z
        .string()
        .trim()
        .min(MIN_TEXT_LENGTH, `Pasted text must be at least ${MIN_TEXT_LENGTH} characters`)
        .optional(),
    ),
    count: z
      .int("count must be a whole number")
      .min(5, "count must be at least 5")
      .max(15, "count must be at most 15")
      .default(10),
  })
  .refine((body) => body.url || body.text, "Provide a url or some text");

export const questionSchema = z.object({
  question: z.string().trim().min(1),
  options: z.array(z.string().trim().min(1)).length(4),
  answerIndex: z.int().min(0).max(3),
  explanation: z.string().trim().min(1),
});

export const createQuizSchema = z.object({
  title: z.string().trim().min(1).max(300),
  // null is allowed because /api/generate returns null for pasted text
  sourceUrl: z.preprocess(
    blankToUndefined,
    z.url({ protocol: /^https?$/, error: "must be a valid http or https link" }).nullish(),
  ),
  questions: z.array(questionSchema).min(1).max(50),
});

export const submitSchema = z.object({
  answers: z.array(z.int().min(0).max(3)),
});
