// Máy chủ giả Supabase Auth + PostgREST (trong bộ nhớ) CHỈ để thử đường ống của Next.js.
// Nó mô phỏng hành vi tôi biết của GoTrue/PostgREST, KHÔNG thay thế việc chạy thử với Supabase thật.
import http from "node:http";
import crypto from "node:crypto";

const PORT = Number(process.env.CLASSHUB_SMOKE_PORT ?? 54399);
const SECRET = "mock-secret";
const b64 = (o) => Buffer.from(typeof o === "string" ? o : JSON.stringify(o)).toString("base64url");
function sign(payload) {
  const h = b64({ alg: "HS256", typ: "JWT" }), p = b64(payload);
  const s = crypto.createHmac("sha256", SECRET).update(`${h}.${p}`).digest("base64url");
  return `${h}.${p}.${s}`;
}
function verify(token) {
  try {
    const [h, p, s] = token.split(".");
    const ok = crypto.createHmac("sha256", SECRET).update(`${h}.${p}`).digest("base64url") === s;
    const payload = JSON.parse(Buffer.from(p, "base64url").toString());
    return ok && payload.exp > Date.now() / 1000 ? payload : null;
  } catch { return null; }
}

const users = new Map();      // email -> {id,email,password,meta,confirmed}
const profiles = new Map();   // id -> {id,full_name,account_type}
const workspaces = [];        // {id,owner_user_id,name,slug}
const codes = new Map();      // code -> email
const mail = [];              // {email, link}
const signups = [];           // payload nhận được, để driver kiểm tra

const send = (res, status, body, headers = {}) => {
  res.writeHead(status, { "content-type": "application/json", ...headers });
  res.end(body === undefined ? "" : JSON.stringify(body));
};
const readBody = (req) => new Promise((r) => { let d = ""; req.on("data", (c) => (d += c)); req.on("end", () => r(d ? JSON.parse(d) : {})); });
const userJson = (u) => ({ id: u.id, aud: "authenticated", role: "authenticated", email: u.email,
  email_confirmed_at: u.confirmed ? new Date().toISOString() : null, identities: [{ id: u.id }],
  user_metadata: u.meta, app_metadata: {}, created_at: new Date().toISOString() });
const session = (u) => {
  const now = Math.floor(Date.now() / 1000);
  const access = sign({ sub: u.id, email: u.email, role: "authenticated", aud: "authenticated", exp: now + 3600, iat: now });
  return { access_token: access, token_type: "bearer", expires_in: 3600, expires_at: now + 3600,
           refresh_token: crypto.randomUUID(), user: userJson(u) };
};
const authUser = (req) => {
  const t = (req.headers.authorization || "").replace(/^Bearer /, "");
  const p = verify(t);
  return p ? [...users.values()].find((u) => u.id === p.sub) : null;
};

http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  const path = url.pathname;
  try {
    if (path === "/_mock/mail") return send(res, 200, mail);
    if (path === "/_mock/signups") return send(res, 200, signups);

    if (path === "/auth/v1/signup" && req.method === "POST") {
      const b = await readBody(req);
      signups.push(b);
      if (!users.has(b.email)) {
        const u = { id: crypto.randomUUID(), email: b.email, password: b.password, meta: b.data ?? {}, confirmed: false };
        users.set(b.email, u);
        // Trigger app.handle_new_user (migration 4): chỉ đúng chữ "teacher" mới là giáo viên
        profiles.set(u.id, { id: u.id, full_name: u.meta.full_name ?? null,
          account_type: u.meta.account_type === "teacher" ? "teacher" : "student" });
        const code = crypto.randomUUID();
        codes.set(code, b.email);
        mail.push({ email: b.email, link: `/auth/callback?code=${code}` });
        return send(res, 200, userJson(u));
      }
      return send(res, 200, { ...userJson(users.get(b.email)), identities: [] }); // che email đã tồn tại
    }
    if (path === "/auth/v1/token" && req.method === "POST") {
      const b = await readBody(req);
      const grant = url.searchParams.get("grant_type");
      if (grant === "pkce") {
        const email = codes.get(b.auth_code);
        if (!email) return send(res, 400, { code: 400, error_code: "bad_code_verifier", msg: "invalid code" });
        const u = users.get(email); u.confirmed = true; codes.delete(b.auth_code);
        return send(res, 200, session(u));
      }
      if (grant === "password") {
        const u = users.get(b.email);
        if (!u || u.password !== b.password) return send(res, 400, { code: 400, error_code: "invalid_credentials", msg: "Invalid login credentials" });
        if (!u.confirmed) return send(res, 400, { code: 400, error_code: "email_not_confirmed", msg: "Email not confirmed" });
        return send(res, 200, session(u));
      }
      return send(res, 400, { error_code: "unsupported" });
    }
    if (path === "/auth/v1/user") {
      const u = authUser(req);
      return u ? send(res, 200, userJson(u)) : send(res, 401, { code: 401, error_code: "bad_jwt", msg: "invalid JWT" });
    }
    if (path === "/auth/v1/logout") { await readBody(req); return send(res, 204); }

    // ---- PostgREST (mô phỏng RLS: chỉ thấy dòng của mình) ----
    if (path.startsWith("/rest/v1/")) {
      const u = authUser(req);
      if (!u) return send(res, 401, { code: "PGRST301", message: "JWT invalid" });
      const table = path.split("/").pop();
      const eq = (k) => (url.searchParams.get(k) || "").replace(/^eq\./, "");
      if (req.method === "GET" && table === "users") return send(res, 200, profiles.has(eq("id")) && eq("id") === u.id ? [profiles.get(u.id)] : []);
      if (req.method === "GET" && table === "workspaces") return send(res, 200, workspaces.filter((w) => w.owner_user_id === u.id && w.owner_user_id === eq("owner_user_id")));
      if (["GET", "HEAD"].includes(req.method) && ["classes", "courses", "orders", "join_requests",
        "class_sessions", "course_access_grants"].includes(table)) {
        return send(res, 200, [], { "Content-Range": "*/0" });
      }
      if (req.method === "POST" && table === "workspaces") {
        const b = await readBody(req);
        if (b.owner_user_id !== u.id) return send(res, 403, { code: "42501", message: "new row violates row-level security policy" });
        if (profiles.get(u.id)?.account_type !== "teacher") return send(res, 400, { code: "P0001", message: "OWNER_MUST_BE_TEACHER" });
        if (workspaces.some((w) => w.owner_user_id === u.id)) return send(res, 409, { code: "23505", message: 'duplicate key value violates unique constraint "workspaces_owner_user_id_key"' });
        if (workspaces.some((w) => w.slug === b.slug)) return send(res, 409, { code: "23505", message: 'duplicate key value violates unique constraint "workspaces_slug_key"', details: `Key (slug)=(${b.slug}) already exists.` });
        const w = { id: crypto.randomUUID(), owner_user_id: u.id, name: b.name, slug: b.slug };
        workspaces.push(w);
        return send(res, 201, { id: w.id, name: w.name, slug: w.slug });
      }
    }
    send(res, 404, { message: `không có route ${req.method} ${path}` });
  } catch (e) { send(res, 500, { message: String(e) }); }
}).listen(PORT, "127.0.0.1", () => console.log("mock supabase :" + PORT));
