import { z } from "zod";

export const MIN_TEXT_LENGTH = 300;
export const QUESTION_TYPES = ["mcq", "truefalse", "multi"];

// The web form may send "" for the field the user left empty: treat it as missing
const blankToUndefined = (value) =>
  typeof value === "string" && value.trim() === "" ? undefined : value;

const allDifferent = (values) => new Set(values).size === values.length;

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
    types: z
      .array(z.enum(QUESTION_TYPES, `types can only contain ${QUESTION_TYPES.join(", ")}`))
      .min(1, "Choose at least one question type")
      .refine(allDifferent, "types must not repeat a type")
      .default(["mcq"]),
  })
  .refine((body) => body.url || body.text, "Provide a url or some text");

const requiredText = z.string().trim().min(1);
const fourOptions = z.array(requiredText).length(4);
const optionIndex = z.int().min(0).max(3);

// "type" decides which of the three shapes a question must have
export const questionSchema = z.discriminatedUnion("type", [
  z.object({
    // Quizzes saved before there were other types have no type: they are all mcq
    type: z.literal("mcq").default("mcq"),
    question: requiredText,
    options: fourOptions,
    answerIndex: optionIndex,
    explanation: requiredText,
  }),
  z.object({
    type: z.literal("truefalse"),
    question: requiredText,
    options: z.tuple([z.literal("True"), z.literal("False")]),
    answerIndex: z.int().min(0).max(1),
    explanation: requiredText,
  }),
  z.object({
    type: z.literal("multi"),
    question: requiredText,
    options: fourOptions,
    answerIndexes: z
      .array(optionIndex)
      .min(2)
      .max(3)
      .refine(allDifferent, "must not repeat an option"),
    explanation: requiredText,
  }),
]);

export const createQuizSchema = z.object({
  title: z.string().trim().min(1).max(300),
  // null is allowed because /api/generate returns null for pasted text
  sourceUrl: z.preprocess(
    blankToUndefined,
    z.url({ protocol: /^https?$/, error: "must be a valid http or https link" }).nullish(),
  ),
  questions: z.array(questionSchema).min(1).max(50),
});

// One answer per question: a number, or a list of numbers for a multi question.
// Whether each answer fits its question is checked once the quiz has been read.
export const submitSchema = z.object({
  answers: z.array(
    z.union(
      [optionIndex, z.array(optionIndex).min(1).refine(allDifferent)],
      "must be an option number from 0 to 3, or a list of different option numbers",
    ),
  ),
});
