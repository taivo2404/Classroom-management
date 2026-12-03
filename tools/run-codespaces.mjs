import { spawn, spawnSync } from "node:child_process";
import { parseEnv } from "node:util";
import { getCodespaceUrl, parseCodespaceUrl } from "./codespace-url.mjs";

const [forwardedUrl] = process.argv.slice(2);
const explicitUrl = parseCodespaceUrl(forwardedUrl);
if (forwardedUrl && !explicitUrl) {
  console.error("Dùng URL HTTPS của cổng Codespaces, ví dụ https://ten-codespace-3000.app.github.dev.");
  process.exit(1);
}

const status = spawnSync("npx", ["--yes", "supabase", "status", "-o", "env"], {
  encoding: "utf8",
});
if (status.status !== 0) {
  console.error("Không đọc được Supabase local. Hãy chạy `npx supabase start` và đợi dịch vụ khởi động.");
  process.exit(1);
}

const { API_URL: apiUrl, PUBLISHABLE_KEY: publishable, ANON_KEY: anon, MAILPIT_URL, INBUCKET_URL } = parseEnv(status.stdout);
const key = publishable || anon;
if (!apiUrl || !key || key.length < 20) {
  console.error("Supabase local chưa trả về API URL và khóa Publishable hoặc anon.");
  process.exit(1);
}

const port = process.env.PORT ?? "3000";
const codespaceUrl = explicitUrl ?? getCodespaceUrl(port);
const siteUrl = codespaceUrl?.origin ?? `http://localhost:${port}`;
const mailbox = new URL(MAILPIT_URL || INBUCKET_URL || "http://127.0.0.1:54324");
const mailboxUrl = codespaceUrl ? siteUrl.replace(/-\d+(?=\.)/, `-${mailbox.port || "54324"}`) : mailbox.origin;
if (codespaceUrl) console.log("Địa chỉ Codespaces dùng để gửi biểu mẫu:", codespaceUrl.origin);

const next = spawn(process.execPath, [
  "node_modules/next/dist/bin/next", "dev", "--hostname", "0.0.0.0", "--port", String(port),
], {
  stdio: "inherit",
  env: {
    ...process.env,
    NEXT_PUBLIC_SUPABASE_URL: apiUrl,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: key,
    NEXT_PUBLIC_SITE_URL: siteUrl,
    CLASSHUB_MAILPIT_URL: mailboxUrl,
    ...(explicitUrl && { CLASSHUB_CODESPACE_URL: explicitUrl.origin }),
  },
});
next.once("error", (error) => {
  console.error("Không khởi động được Next.js:", error.message);
  process.exitCode = 1;
});
next.once("exit", (code, signal) => {
  process.exitCode = code ?? (signal === "SIGINT" ? 130 : 1);
});
