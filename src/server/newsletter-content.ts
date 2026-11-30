import { JSDOM } from "jsdom";
import { sanitizeArticleHtmlWithToc } from "./reader/rendering.ts";

export function sanitizeNewsletterContent(input: { html?: string | null; text?: string | null }) {
  const fallback = { html: null, text: input.text?.replace(/\r\n/g, "\n").trim() ?? "" };
  if (!input.html) return fallback;

  const dom = new JSDOM(input.html);
  try {
    const { body } = dom.window.document;
    // Remove hidden preview text while the email's inline styles are still present.
    for (const element of body.querySelectorAll<HTMLElement>("[hidden], [style]")) {
      if (element.hasAttribute("hidden") || element.style?.display === "none" ||
          element.style?.visibility === "hidden" || /(?:^|;)\s*mso-hide\s*:\s*all\b/i.test(element.getAttribute("style") ?? "")) {
        element.remove();
      }
    }

    // Email images can act as tracking pixels.
    for (const image of body.querySelectorAll("img")) image.remove();

    // Substack wraps the authored post in a separate email template.
    const posts = body.querySelectorAll(".email-body-container .post.typography > .body.markup");
    const content = posts.length === 1 && posts[0].textContent?.trim() ? posts[0] : body;
    const { html } = sanitizeArticleHtmlWithToc(content.innerHTML, input.text, "newsletter");
    if (!html) return fallback;

    const plain = JSDOM.fragment(html);
    for (const block of plain.querySelectorAll("blockquote, br, div, h1, h2, h3, h4, h5, h6, li, p, pre, td, th")) {
      block.before("\n\n");
      block.after("\n\n");
    }
    const text = (plain.textContent ?? "").split(/\n[ \t\r]*\n/)
      .map(part => part.replace(/\s+/g, " ").trim()).filter(Boolean).join("\n\n");
    return { html, text };
  } finally {
    dom.window.close();
  }
}
