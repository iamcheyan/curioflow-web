import { JSDOM } from "jsdom";
import { ARTICLE_IMAGE_PREFIX, cacheArticleImages, readArticleImage } from "./article-images.ts";
import { SUBSTACK_MEDIA_ORIGIN } from "./newsletter-content.ts";
import { fetchBytesWithPolicy } from "./outbound-http.ts";

export async function cacheNewsletterImages(html: string, itemId: string, options: {
  directory?: string;
  previousHtml?: string | null;
  fetchImage?: typeof fetchBytesWithPolicy;
} = {}) {
  const prefix = `${ARTICLE_IMAGE_PREFIX}${itemId.slice(-2)}/${itemId}/`;
  const fetchImage = options.fetchImage ?? fetchBytesWithPolicy;
  const previousImages = new Map<string, string>();
  if (options.previousHtml) {
    for (const image of JSDOM.fragment(options.previousHtml).querySelectorAll("img[src][data-newsletter-src]")) {
      const src = image.getAttribute("src");
      const original = image.getAttribute("data-newsletter-src");
      if (src?.startsWith(prefix) && original) previousImages.set(original, src);
    }
  }

  const dom = new JSDOM(html);
  try {
    const { body } = dom.window.document;
    for (const image of body.querySelectorAll("img[src]")) {
      const original = image.getAttribute("src")!;
      const cached = previousImages.get(original);
      if (cached && await readArticleImage(cached.slice(ARTICLE_IMAGE_PREFIX.length).split("/"), options.directory).catch(() => null)) {
        image.setAttribute("src", cached);
        image.setAttribute("data-newsletter-src", original);
      }
    }
    const cached = await cacheArticleImages(body.innerHTML, SUBSTACK_MEDIA_ORIGIN, itemId, {
      directory: options.directory,
      fetchImage: (url, request) => fetchImage(url, {
        ...request,
        headers: { accept: "image/*" },
        redirectLimit: 0
      })
    });
    body.innerHTML = cached ?? "";
    for (const image of body.querySelectorAll("img")) {
      if (!image.getAttribute("src")?.startsWith(prefix)) {
        image.remove();
        continue;
      }
      const original = image.getAttribute("data-original-src");
      if (original) {
        image.setAttribute("data-newsletter-src", original);
        image.removeAttribute("data-original-src");
      }
    }
    return body.innerHTML.trim() || null;
  } finally {
    dom.window.close();
  }
}
