import { site } from "~/content/site";
import { videoFile } from "~/content/video-data";
import { AboutPage } from "~/pages/AboutPage";
import { pageMeta, personSchema, SITE_ORIGIN } from "~/shell/meta";
import type { Route } from "./+types/about";

export const meta = () =>
  pageMeta({
    title: "关于",
    description: `关于 ${site.name}：${site.tagline}`,
    path: "/about/",
    jsonLd: {
      "@context": "https://schema.org",
      "@type": "ProfilePage",
      name: `关于 · ${site.name}`,
      url: `${SITE_ORIGIN}/about/`,
      inLanguage: "zh-CN",
      mainEntity: personSchema(),
    },
  });

export function loader() {
  return { profile: videoFile.profile };
}

export default function About({ loaderData }: Route.ComponentProps) {
  return <AboutPage profile={loaderData.profile} />;
}
