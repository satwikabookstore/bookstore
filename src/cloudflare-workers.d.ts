declare module "cloudflare:workers" {
  export const env: {
    [key: string]: string | undefined;
  };
}
