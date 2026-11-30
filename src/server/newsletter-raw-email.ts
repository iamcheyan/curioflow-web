import { GetObjectCommand, S3Client } from "@aws-sdk/client-s3";
import PostalMime from "postal-mime";

const MAX_NEWSLETTER_BYTES = 25 * 1024 * 1024;

export async function readRawNewsletterEmail(input: { region: string; bucket: string; key: string }) {
  const client = new S3Client({ region: input.region });
  try {
    const object = await client.send(new GetObjectCommand({ Bucket: input.bucket, Key: input.key }), {
      abortSignal: AbortSignal.timeout(60_000)
    });
    if (!object.Body) throw new Error("Inbound newsletter object has no body");
    if ((object.ContentLength ?? 0) > MAX_NEWSLETTER_BYTES) throw new Error("Newsletter exceeds 25 MB");
    const raw = await object.Body.transformToByteArray();
    if (raw.length > MAX_NEWSLETTER_BYTES) throw new Error("Newsletter exceeds 25 MB");
    return await PostalMime.parse(raw);
  } finally {
    client.destroy();
  }
}
