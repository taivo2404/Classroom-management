export function parseCodespaceUrl(value) {
  if (typeof value !== "string" || !/^https:\/\/[a-z0-9-]+-\d{1,5}\.app\.github\.dev\/?$/.test(value)) return undefined;
  return new URL(value);
}

export function getCodespaceUrl(port = process.env.PORT ?? "3000") {
  const explicit = parseCodespaceUrl(process.env.CLASSHUB_CODESPACE_URL);
  if (explicit) return explicit;
  const { CODESPACE_NAME: name, GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN: domain } = process.env;
  if (!name || !/^[a-z0-9-]+$/.test(name) || !/^\d{1,5}$/.test(port)) return undefined;
  const forwardingDomain = domain || "app.github.dev";
  if (!/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(forwardingDomain)) return undefined;
  return new URL(`https://${name}-${port}.${forwardingDomain}`);
}
