import { Readability } from "@mozilla/readability";
import { JSDOM, VirtualConsole } from "jsdom";
import { HttpError } from "../errors.js";
import { MIN_TEXT_LENGTH } from "../schemas.js";

const TIMEOUT_MS = 10_000;
const MAX_BYTES = 2 * 1024 * 1024;
const USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36";

const PASTE_HINT = "Try pasting the text instead.";

// Read the body piece by piece so a huge page is dropped at the limit
// instead of being loaded into memory first
async function readBody(response) {
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body ?? []) {
    size += chunk.length;
    if (size > MAX_BYTES) {
      throw new HttpError(422, `That page is larger than 2 MB. ${PASTE_HINT}`);
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

async function download(url) {
  try {
    const response = await fetch(url, {
      headers: { "User-Agent": USER_AGENT, Accept: "text/html,application/xhtml+xml" },
      // Covers the whole download, not only the wait for the first byte
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });

    const contentType = response.headers.get("content-type") ?? "text/html";
    let problem;
    if (!response.ok) {
      problem = `That page answered with an error (HTTP ${response.status}).`;
    } else if (!/^\s*(text\/html|application\/xhtml\+xml)/i.test(contentType)) {
      problem = "That link is not a web page.";
    }
    if (problem) {
      await response.body?.cancel();
      throw new HttpError(422, `${problem} ${PASTE_HINT}`);
    }

    return { html: await readBody(response), contentType, finalUrl: response.url };
  } catch (err) {
    if (err instanceof HttpError) throw err;
    const reason =
      err.name === "TimeoutError"
        ? "That page took too long to load."
        : "Could not open that link.";
    throw new HttpError(422, `${reason} ${PASTE_HINT}`, { cause: err });
  }
}

// Returns the title and readable text of a downloaded page
function extractArticle({ html, contentType, finalUrl }) {
  // jsdom does not run the page's scripts by default. Passing the raw bytes and the
  // content type lets it pick the right character encoding. The empty VirtualConsole
  // keeps complaints about the page's CSS out of our log.
  const dom = new JSDOM(html, {
    url: finalUrl,
    contentType,
    virtualConsole: new VirtualConsole(),
  });

  try {
    const { document } = dom.window;
    // Read the title first: Readability changes the document while it works
    const pageTitle = document.title.trim();
    const article = new Readability(document).parse();
    return {
      title: article?.title?.trim() || pageTitle || new URL(finalUrl).hostname,
      text: (article?.textContent ?? "").replace(/\s+/g, " ").trim(),
    };
  } finally {
    dom.window.close();
  }
}

export async function fetchArticle(url) {
  if (!/^https?:$/.test(URL.parse(url)?.protocol ?? "")) {
    throw new HttpError(400, "url must be a valid http or https link");
  }

  const page = await download(url);

  let article;
  try {
    article = extractArticle(page);
  } catch (err) {
    // jsdom throws on some broken pages, for example one with a malformed Content-Type header
    throw new HttpError(422, `Could not read that page. ${PASTE_HINT}`, { cause: err });
  }

  if (article.text.length < MIN_TEXT_LENGTH) {
    throw new HttpError(422, `Could not find enough text on that page. ${PASTE_HINT}`);
  }
  return article;
}
