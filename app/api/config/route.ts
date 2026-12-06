import { aiConfigured } from "@/lib/ai/client";

/** Public, non-secret runtime facts for the UI: which services are set up. Never a key or a value. */
export async function GET() {
  return Response.json({
    env: process.env.VERCEL_ENV ?? (process.env.NODE_ENV === "production" ? "production" : "development"),
    aiConfigured: aiConfigured(),
    backups: !!process.env.DATABASE_URL && !!process.env.AWS_ENDPOINT_URL_S3,
  });
}
