export function getCodespaceUrl(port = process.env.PORT ?? "3000") {
  const { CODESPACE_NAME: name, GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN: domain } = process.env;
  if (!name || !/^[a-z0-9-]+$/.test(name) || !/^\d{1,5}$/.test(port)) return undefined;
  const forwardingDomain = domain || "app.github.dev";
  if (!/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(forwardingDomain)) return undefined;
  return new URL(`https://${name}-${port}.${forwardingDomain}`);
}
