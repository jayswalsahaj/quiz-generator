import app from "./app.js";

const port = process.env.PORT || 4000;

app.listen(port, (err) => {
  // Express 5 passes startup errors (such as a busy port) to this callback
  if (err) throw err;
  console.log(`API listening on http://localhost:${port}`);
});
