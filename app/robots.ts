import type { MetadataRoute } from "next";

/** Public pages can be indexed; the app itself holds nothing worth indexing. */
export default function robots(): MetadataRoute.Robots {
  return { rules: [{ userAgent: "*", allow: "/", disallow: ["/app/", "/api/", "/organisations/dashboard", "/status"] }] };
}
