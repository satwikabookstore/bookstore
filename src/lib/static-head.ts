export const staticHead = (title: string, description: string) => () => ({
  meta: [
    { title: `${title} — Snacelace` },
    { name: "description", content: description },
    { property: "og:title", content: `${title} — Snacelace` },
    { property: "og:description", content: description },
  ],
});
