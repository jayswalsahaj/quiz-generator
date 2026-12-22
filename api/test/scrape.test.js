import { afterEach, expect, test, vi } from "vitest";
import { fetchArticle } from "../src/services/scrape.js";

const url = "https://example.com/article";
const page = `<title>Boredom</title><article><p>${"A long sentence, with words. ".repeat(20)}</p></article>`;

// Fakes the network only: the page is really parsed
const pageReturns = (html, contentType) =>
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => {
      const response = new Response(html, { headers: { "content-type": contentType } });
      Object.defineProperty(response, "url", { value: url });
      return response;
    }),
  );

afterEach(() => {
  vi.unstubAllGlobals();
});

test("returns the title and text of a normal page", async () => {
  pageReturns(page, "text/html; charset=utf-8");

  const article = await fetchArticle(url);

  expect(article.title).toBe("Boredom");
  expect(article.text).toMatch(/^A long sentence/);
});

test.each([
  ["with too little text", "<p>Hi</p>", "text/html"],
  ["with a malformed Content-Type", page, "text/html, text/html"],
])("a page %s gives a 422 that suggests pasting", async (_name, html, contentType) => {
  pageReturns(html, contentType);

  await expect(fetchArticle(url)).rejects.toMatchObject({
    status: 422,
    message: expect.stringContaining("pasting the text"),
  });
});
