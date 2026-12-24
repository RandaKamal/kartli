import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  const baseUrl = process.env.NEXTAUTH_URL || "https://kartli.app";

  return {
    rules: [
      {
        userAgent: "*",
        allow: [
          "/",
          "/login",
          "/register",
          "/invite/",
          "/whats-new",
          "/legal/imprint",
          "/legal/privacy",
        ],
        disallow: [
          "/kitchen/",
          "/dashboard/",
          "/api/",
          "/profile/",
        ],
      },
    ],
    sitemap: `${baseUrl}/sitemap.xml`,
  };
}
