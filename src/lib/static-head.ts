export const staticHead = (title: string, description: string) => () => ({
  meta: [
    { title: `${title} — Satwika Book Store` },
    { name: "description", content: description },
    { property: "og:title", content: `${title} — Satwika Book Store` },
    { property: "og:description", content: description },
  ],
});
