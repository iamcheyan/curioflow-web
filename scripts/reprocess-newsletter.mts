import { prisma } from "@/server/db";
import { buildNewsletterDocumentContent, NEWSLETTER_ITEM_TYPE } from "@/server/ingest/newsletter";
import { newsletterInboundConfiguration } from "@/server/newsletter-inbound-config";
import { cacheNewsletterImages } from "@/server/newsletter-images";
import { readRawNewsletterEmail } from "@/server/newsletter-raw-email";

async function reprocessNewsletter(itemId: string, apply: boolean) {
  const item = await prisma.item.findUniqueOrThrow({
    where: { id: itemId, type: NEWSLETTER_ITEM_TYPE, deletedAt: null },
    select: {
      title: true,
      document: { select: { id: true, articleHtml: true, contentHash: true, parserVersion: true, text: true } },
      inboundEmails: { where: { status: "processed" }, select: { rawStorageKey: true } }
    }
  });
  const previous = item.document;
  if (!previous || item.inboundEmails.length !== 1) throw new Error("Expected one processed email and its document");

  const { region, bucket } = newsletterInboundConfiguration();
  const rawStorageKey = item.inboundEmails[0].rawStorageKey;
  if (!region || !bucket || !rawStorageKey?.startsWith(`${bucket}/`)) {
    throw new Error("Original newsletter is not available in the configured bucket");
  }
  const message = await readRawNewsletterEmail({ region, bucket, key: rawStorageKey.slice(bucket.length + 1) });
  const { document, chunks, htmlWithImages } = buildNewsletterDocumentContent(message, item.title);
  if (document.text === item.title && !htmlWithImages) throw new Error("The parsed newsletter has no body text");

  const candidateImages = htmlWithImages?.match(/<img\b/g)?.length ?? 0;
  if (htmlWithImages && apply) {
    document.articleHtml = await cacheNewsletterImages(htmlWithImages, itemId, { previousHtml: previous.articleHtml });
  }

  const changed = previous.parserVersion !== document.parserVersion ||
    previous.contentHash !== document.contentHash || (apply || !candidateImages
      ? previous.articleHtml !== document.articleHtml
      : (previous.articleHtml?.match(/<img\b/g)?.length ?? 0) !== candidateImages);
  if (changed && apply) {
    await prisma.$transaction(async tx => {
      const update = await tx.document.updateMany({
        where: {
          id: previous.id,
          parserVersion: previous.parserVersion,
          contentHash: previous.contentHash,
          articleHtml: previous.articleHtml,
          items: { some: { id: itemId, deletedAt: null } }
        },
        data: document
      });
      if (update.count !== 1) throw new Error("Newsletter changed during processing; rerun the command");

      await tx.documentChunk.deleteMany({ where: { documentId: previous.id } });
      await tx.documentChunk.createMany({
        data: chunks.map(chunk => ({ ...chunk, documentId: previous.id }))
      });
    });
  }
  return {
    itemId,
    outcome: changed ? (apply ? "updated" : "preview") : "unchanged",
    parserVersion: document.parserVersion,
    previousTextLength: previous.text.length,
    textLength: document.text.length,
    chunkCount: chunks.length,
    candidateImages,
    cachedImages: (apply ? document.articleHtml : previous.articleHtml)?.match(/<img\b/g)?.length ?? 0
  };
}

const [itemId, mode, ...extra] = process.argv.slice(2);
try {
  if (!itemId || itemId.startsWith("-") || (mode && mode !== "--apply") || extra.length) {
    throw new Error("Usage: node --import ./scripts/register-test-loader.mjs scripts/reprocess-newsletter.mts <item-id> [--apply]");
  }
  console.log(JSON.stringify(await reprocessNewsletter(itemId, mode === "--apply")));
} finally {
  await prisma.$disconnect();
}
