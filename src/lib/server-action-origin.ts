export function codespaceActionOrigin(
  { method, headers }: Pick<Request, "method" | "headers">,
  codespaceUrl: URL | undefined,
) {
  if (!codespaceUrl || method !== "POST" || headers.get("origin") !== "null" ||
      headers.get("sec-fetch-site") !== "same-origin") return undefined;

  // Chính sách no-referrer có thể đặt Origin thành null khi gửi biểu mẫu cùng nguồn.
  const isServerAction = headers.has("next-action") ||
    headers.get("content-type")?.startsWith("multipart/form-data;");
  return isServerAction ? codespaceUrl.origin : undefined;
}
