import express from "express";
import generateRouter from "./routes/generate.js";
import quizzesRouter from "./routes/quizzes.js";

const app = express();

app.use(express.json({ limit: "1mb" }));

app.get("/api/health", (req, res) => {
  res.json({ ok: true });
});

app.use("/api/generate", generateRouter);
app.use("/api/quizzes", quizzesRouter);

// Any /api request that no route above has answered
app.use("/api", (req, res) => {
  res.status(404).json({ error: "Not found" });
});

// Clearer wording for the errors express.json() throws. Its own message for broken JSON
// also quotes part of what the user sent.
const BODY_ERRORS = {
  "entity.parse.failed": "The request body is not valid JSON",
  "entity.too.large": "That is too much text, please send less than 1 MB",
};

// Error handler: must stay last and keep all four arguments,
// because that is how Express recognises error-handling middleware
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);

  const status = err.status >= 400 && err.status < 600 ? err.status : 500;
  if (status >= 500) console.error(err);

  // Keep the details of unexpected errors in the server log only
  res.status(status).json({
    error: status === 500 ? "Internal server error" : (BODY_ERRORS[err.type] ?? err.message),
  });
});

export default app;
