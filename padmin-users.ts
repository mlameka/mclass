// Supabase Edge Function: padmin-users
// 1) create_padmin: the main admin registers a programme admin for a group
// 2) reset_student_password: a programme admin sets a new password for a student of the same group
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const AUTH_DOMAIN = "@mclass.example.com"; // must match AUTH_DOMAIN in index.html
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const regEmail = (r: string) => String(r).trim().toLowerCase().replace(/[^a-z0-9]+/g, ".").replace(/^\.|\.$/g, "") + AUTH_DOMAIN;
const authPw = (p: string) => (String(p).length >= 6 ? String(p) : String(p) + "::mclass");
const reply = (obj: unknown, status = 200) =>
  new Response(JSON.stringify(obj), { status, headers: { ...CORS, "Content-Type": "application/json" } });

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const jwt = (req.headers.get("Authorization") || "").replace("Bearer ", "");
    const { data: u } = await admin.auth.getUser(jwt);
    if (!u?.user) return reply({ ok: false, message: "Not signed in" }, 401);
    const { data: me } = await admin.from("users").select("*").eq("auth_id", u.user.id).single();
    if (!me) return reply({ ok: false, message: "User not found" }, 403);
    const b = await req.json().catch(() => ({}));

    if (b.action === "create_padmin") {
      if (me.role !== "admin") return reply({ ok: false, message: "Only the main admin can register a programme admin" }, 403);
      const reg = String(b.reg_no || "").trim(), name = String(b.name || "").trim(), grp = String(b.course_group || "").trim();
      if (!reg || !name || !grp || String(b.password || "").length < 4) return reply({ ok: false, message: "Missing details" });
      const { data: dup } = await admin.from("users").select("id").eq("reg_no_lower", reg.toLowerCase()).limit(1);
      if (dup && dup.length) return reply({ ok: false, message: "That staff ID is already registered" });
      const created = await admin.auth.admin.createUser({ email: regEmail(reg), password: authPw(b.password), email_confirm: true });
      if (created.error) return reply({ ok: false, message: created.error.message });
      const row: Record<string, unknown> = {
        auth_id: created.data.user!.id, reg_no: reg, reg_no_lower: reg.toLowerCase(), name, role: "padmin",
        course_group: grp, email: b.email || null, university: me.university || "Gulu",
      };
      let ins = await admin.from("users").insert([row]);
      if (ins.error && /password/i.test(ins.error.message)) ins = await admin.from("users").insert([{ ...row, password: "" }]);
      if (ins.error) { await admin.auth.admin.deleteUser(created.data.user!.id); return reply({ ok: false, message: ins.error.message }); }
      return reply({ ok: true });
    }

    if (b.action === "reset_student_password") {
      if (me.role !== "padmin") return reply({ ok: false, message: "Only a programme admin can change a student's password" }, 403);
      const reg = String(b.reg_no || "").trim();
      if (String(b.new_password || "").length < 4) return reply({ ok: false, message: "Password is too short" });
      const { data: st } = await admin.from("users").select("*").eq("reg_no_lower", reg.toLowerCase()).eq("role", "student").limit(1);
      const s = st && st[0];
      if (!s) return reply({ ok: false, message: "Student not found" });
      if ((s.course_group || "") !== "" && s.course_group !== me.course_group) return reply({ ok: false, message: "This student belongs to another group" });
      const upd = await admin.auth.admin.updateUserById(s.auth_id, { password: authPw(b.new_password) });
      if (upd.error) return reply({ ok: false, message: upd.error.message });
      return reply({ ok: true });
    }
    return reply({ ok: false, message: "Unknown action" });
  } catch (e) {
    return reply({ ok: false, message: String((e as Error)?.message || e) }, 500);
  }
});
