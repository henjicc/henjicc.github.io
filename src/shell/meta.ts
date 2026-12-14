import { site } from "~/content/site";

export const SITE_ORIGIN = "https://www.henjihenji.com";

export function personSchema() {
  return {
    "@type": "Person",
    "@id": `${SITE_ORIGIN}/#person`,
    name: site.name,
    url: `${SITE_ORIGIN}/`,
    description: site.tagline,
    sameAs: site.social.map((item) => item.href),
  };
}

/** 路由模块的 meta：页面标题统一是“<页面> · 痕继痕迹”，首页带副标题，同时补齐 canonical、OG 与 JSON-LD。 */
export function pageMeta({
  title,
  description,
  path,
  noindex,
  jsonLd,
}: {
  title?: string;
  description?: string;
  path?: string;
  noindex?: boolean;
  jsonLd?: Record<string, unknown>;
}) {
  const fullTitle = title ? `${title} · ${site.name}` : `${site.name} - ${site.tagline}`;
  const desc = description ?? site.tagline;
  const url = path ? `${SITE_ORIGIN}${path}` : undefined;
  return [
    { title: fullTitle },
    { name: "description", content: desc },
    ...(noindex ? [{ name: "robots", content: "noindex" }] : []),
    ...(url
      ? [
          { tagName: "link", rel: "canonical", href: url },
          { property: "og:url", content: url },
        ]
      : []),
    { property: "og:type", content: "website" },
    { property: "og:locale", content: "zh_CN" },
    { property: "og:site_name", content: site.name },
    { property: "og:title", content: fullTitle },
    { property: "og:description", content: desc },
    { name: "twitter:card", content: "summary" },
    ...(jsonLd ? [{ "script:ld+json": jsonLd }] : []),
  ];
}
