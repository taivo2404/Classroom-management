import { spawn, spawnSync } from "node:child_process";
import { parseEnv } from "node:util";
import { getCodespaceUrl } from "./codespace-url.mjs";

const status = spawnSync("npx", ["--yes", "supabase", "status", "-o", "env"], {
  encoding: "utf8",
});
if (status.status !== 0) {
  console.error("Không đọc được Supabase local. Hãy chạy `npx supabase start` và đợi dịch vụ khởi động.");
  process.exit(1);
}

const { API_URL: apiUrl, PUBLISHABLE_KEY: publishable, ANON_KEY: anon } = parseEnv(status.stdout);
const key = publishable || anon;
if (!apiUrl || !key || key.length < 20) {
  console.error("Supabase local chưa trả về API URL và khóa Publishable hoặc anon.");
  process.exit(1);
}

const port = process.env.PORT ?? "3000";
const siteUrl = getCodespaceUrl(port)?.origin ?? `http://localhost:${port}`;

const next = spawn(process.execPath, [
  "node_modules/next/dist/bin/next", "dev", "--hostname", "0.0.0.0", "--port", String(port),
], {
  stdio: "inherit",
  env: {
    ...process.env,
    NEXT_PUBLIC_SUPABASE_URL: apiUrl,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: key,
    NEXT_PUBLIC_SITE_URL: siteUrl,
  },
});
next.once("error", (error) => {
  console.error("Không khởi động được Next.js:", error.message);
  process.exitCode = 1;
});
next.once("exit", (code, signal) => {
  process.exitCode = code ?? (signal === "SIGINT" ? 130 : 1);
});
