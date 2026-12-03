"""Thử luồng đăng ký, xác nhận, tạo workspace, đăng nhập bằng HTTP thuần (biểu mẫu không cần JS)
trên bản build thật của Next.js, với Supabase giả. Kiểm đường ống: cookie, chuyển hướng, Server Action."""
import re, sys, json, html, os
from html.parser import HTMLParser
import requests

BASE = os.environ.get("CLASSHUB_SMOKE_BASE_URL", "http://localhost:3111")
MOCK = "http://127.0.0.1:" + os.environ.get("CLASSHUB_SMOKE_PORT", "54399")
fails = 0

def check(cond, name, extra=""):
    global fails
    print(("PASS " if cond else "FAIL ") + name + ((" | " + extra) if (extra and not cond) else ""))
    if not cond: fails += 1

class FormParser(HTMLParser):
    def __init__(self):
        super().__init__(); self.forms = []; self.cur = None
    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == "form": self.cur = {"hidden": {}, "names": [], "action": a.get("action", "")}; self.forms.append(self.cur)
        elif tag in ("input", "select", "textarea") and self.cur is not None and a.get("name"):
            if a.get("type") == "hidden": self.cur["hidden"][a["name"]] = a.get("value", "")
            else: self.cur["names"].append(a["name"])
    def handle_endtag(self, tag):
        if tag == "form": self.cur = None

def get_form(s, path, needs=None):
    r = s.get(BASE + path, allow_redirects=False); r.raise_for_status()
    p = FormParser(); p.feed(r.text)
    for f in p.forms:
        if needs is None and not f["names"] and any(k.startswith("$ACTION") for k in f["hidden"]): return f
        if needs and needs in f["names"]: return f
    raise RuntimeError(f"không thấy form ({needs}) ở {path}")

def submit(s, path, form, values):
    data = {**form["hidden"], **values}
    action = form.get("action") or {"/signup": "/auth/forms/signup", "/login": "/auth/forms/login"}.get(path)
    if action and action.startswith(("/auth/forms/", "/forms/")):
        return s.post(BASE + action, data=data, headers={"Origin": BASE}, allow_redirects=False)
    files = {k: (None, v) for k, v in data.items()}
    return s.post(BASE + path, files=files, allow_redirects=False)

def loc(r): return r.headers.get("location", "")

def signup(s, role, name, email, pw="matkhau123", ack=True, extra=None):
    f = get_form(s, "/signup", "accountType")
    vals = {"fullName": name, "email": email, "password": pw}
    if role: vals["accountType"] = role
    if ack: vals["roleLockedAck"] = "on"
    return submit(s, "/signup", f, {**vals, **(extra or {})})

def confirm(s, email):
    mail = requests.get(MOCK + "/_mock/mail").json()
    link = [m for m in mail if m["email"] == email][-1]["link"]
    return s.get(BASE + link, allow_redirects=False)

# ---------- 1. Đăng ký giáo viên ----------
t = requests.Session()
r = signup(t, "teacher", "Nguyễn Thị Lan", "lan@example.com")
check(r.status_code == 303 and "/check-email" in loc(r), "đăng ký giáo viên -> /check-email", f"{r.status_code} {loc(r)}")
sent = requests.get(MOCK + "/_mock/signups").json()[-1]
check(sent["data"] == {"full_name": "Nguyễn Thị Lan", "account_type": "teacher"}, "metadata gửi lên Auth đúng", json.dumps(sent["data"]))
check(sent["email"] == "lan@example.com", "email được chuẩn hóa")

# ---------- 2. Chưa xác nhận thì không đăng nhập được ----------
f = get_form(requests.Session(), "/login", "email")
r = submit(requests.Session(), "/login", f, {"email": "lan@example.com", "password": "matkhau123"})
check("chưa xác nhận email" in r.text.lower() or "Bạn chưa xác nhận email" in r.text, "chưa xác nhận email -> báo lỗi", r.text[:200] if r.status_code != 200 else "")

# ---------- 3. Xác nhận email -> có phiên ----------
r = confirm(t, "lan@example.com")
check(r.status_code == 307 and loc(r).endswith("/"), "callback đổi code lấy phiên rồi về /", f"{r.status_code} {loc(r)}")
check(any(c.name.startswith("sb-") for c in t.cookies), "cookie phiên Supabase được đặt", str([c.name for c in t.cookies]))

# ---------- 4. Điều hướng theo vai trò ----------
r = t.get(BASE + "/")
check("url=/onboarding" in r.text, "giáo viên chưa có workspace -> /onboarding", r.text[-300:])
r = t.get(BASE + "/onboarding")
check(r.status_code == 200 and "Tạo workspace" in r.text and "Nguyễn Thị Lan" in r.text, "trang onboarding hiển thị tên")
r = t.get(BASE + "/teacher")
check("url=/onboarding" in r.text, "/teacher khi chưa có workspace -> /onboarding")

# ---------- 5. Tạo workspace ----------
f = get_form(t, "/onboarding", "slug")
payload = {"name": "Toán cô Lan", "slug": "toan-co-lan"}
r = requests.post(BASE + f["action"], data=payload, headers={"Origin": BASE}, allow_redirects=False)
check(r.status_code == 303 and loc(r) == "/login?next=%2Fonboarding", "chưa đăng nhập không tạo được workspace")
r = t.post(BASE + f["action"], data=payload, headers={"Origin": "https://example.com", "Sec-Fetch-Site": "cross-site"})
check(r.status_code == 403, "biểu mẫu workspace từ trang khác bị từ chối")
r = submit(t, "/onboarding", f, {"name": "Toán cô Lan", "slug": "Co Dau Cach"})
check(r.status_code == 422 and "chữ thường không dấu" in r.text, "slug sai định dạng bị Zod chặn ở server")
r = submit(t, "/onboarding", f, {"name": "Toán cô Lan", "slug": "admin"})
check("hệ thống giữ lại" in r.text, "slug dành riêng bị chặn")
r = submit(t, "/onboarding", f, payload)
check(r.status_code == 303 and loc(r).endswith("/teacher"), "tạo workspace -> /teacher", f"{r.status_code} {loc(r)}")
r = submit(t, "/onboarding", f, {"name": "Workspace thứ hai", "slug": "workspace-thu-hai"})
check(r.status_code == 303 and loc(r) == "/teacher", "gửi lại biểu mẫu dẫn về workspace đã tạo")
r = t.get(BASE + "/teacher")
check(r.status_code == 200 and "Toán cô Lan" in r.text and "toan-co-lan" in r.text, "dashboard giáo viên hiện workspace")
r = t.get(BASE + "/onboarding")
check("url=/teacher" in r.text, "đã có workspace thì /onboarding đưa về /teacher")

# ---------- 6. Giáo viên thứ hai trùng slug ----------
t2 = requests.Session()
signup(t2, "teacher", "Trần Văn Bình", "binh@example.com"); confirm(t2, "binh@example.com")
f = get_form(t2, "/onboarding", "slug")
r = submit(t2, "/onboarding", f, {"name": "Lý thầy Bình", "slug": "toan-co-lan"})
check(r.status_code == 422 and "đã có người dùng" in r.text, "trùng slug -> thông báo thân thiện ở ô địa chỉ")
r = submit(t2, "/onboarding", f, {"name": "Lý thầy Bình", "slug": "ly-thay-binh"})
check(r.status_code == 303 and loc(r).endswith("/teacher"), "slug khác thì tạo được")

# ---------- 7. Học sinh ----------
s = requests.Session()
r = signup(s, "student", "Võ Minh Anh", "anh@example.com"); confirm(s, "anh@example.com")
r = s.get(BASE + "/student")
check(r.status_code == 200 and "Võ Minh Anh" in r.text, "học sinh vào /student")
r = s.get(BASE + "/teacher")
check("url=/student" in r.text, "học sinh vào /teacher bị đưa về /student")
r = s.get(BASE + "/onboarding")
check("url=/student" in r.text, "học sinh không vào được /onboarding")
r = submit(s, "/onboarding", f, {"name": "Lớp học thử", "slug": "lop-hoc-thu"})
check(r.status_code == 303 and loc(r) == "/student", "học sinh không tạo được workspace qua biểu mẫu")

# ---------- 8. Vai trò bị làm giả ở form ----------
x = requests.Session()
r = signup(x, "admin", "Kẻ gian", "gian@example.com")
check(r.status_code == 422 and "Hãy chọn vai trò" in r.text, "accountType=admin bị từ chối ở server")
r = signup(x, "teacher", "Kẻ gian", "gian@example.com", ack=False)
check(r.status_code == 422 and "không thể đổi" in r.text, "thiếu xác nhận vai trò bị từ chối")
r = signup(x, "teacher", "Kẻ gian", "gian@example.com", pw="chicochu")
check(r.status_code == 422 and "chữ số" in r.text, "mật khẩu thiếu chữ số bị từ chối")
before = len(requests.get(MOCK + "/_mock/signups").json())
signup(x, "student", "Kẻ gian", "khong-hop-le")
check(len(requests.get(MOCK + "/_mock/signups").json()) == before, "dữ liệu sai không bao giờ tới máy chủ Auth")

# ---------- 9. Đăng xuất và đăng nhập lại ----------
f = get_form(t, "/teacher")
r = submit(t, "/teacher", f, {})
check(r.status_code == 303 and loc(r).endswith("/login"), "đăng xuất -> /login", f"{r.status_code} {loc(r)}")
r = t.get(BASE + "/teacher", allow_redirects=False)
check(r.status_code == 307 and "/login" in loc(r), "sau đăng xuất /teacher bị chặn", f"{r.status_code} {loc(r)}")
f = get_form(t, "/login", "email")
r = submit(t, "/login", f, {"email": "lan@example.com", "password": "sai-mat-khau-1"})
check(r.status_code == 422 and "Email hoặc mật khẩu không đúng" in r.text, "sai mật khẩu -> thông báo chung")
r = submit(t, "/login", f, {"email": "khong-ton-tai@example.com", "password": "matkhau123"})
check(r.status_code == 422 and "Email hoặc mật khẩu không đúng" in r.text, "email không tồn tại -> cùng thông báo (chống dò email)")
r = submit(t, "/login", {"hidden": {**f["hidden"]}, "names": []}, {"email": "lan@example.com", "password": "matkhau123", "next": "//evil.example"})
check(r.status_code == 303 and loc(r) == "/", "next độc hại bị thay bằng /", f"{r.status_code} {loc(r)}")
r = t.get(BASE + "/teacher")
check(r.status_code == 200 and "Toán cô Lan" in r.text, "đăng nhập lại thấy workspace")
r = t.get(BASE + "/login")
check("url=/teacher" in r.text, "đã đăng nhập mà vào /login thì đưa về /teacher")

print(f"\n{'TẤT CẢ ĐẠT' if fails == 0 else str(fails) + ' KIỂM TRA THẤT BẠI'}")
sys.exit(1 if fails else 0)
