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
  if (req.method !== "POST") return reply({ ok: false, message: "Method not allowed" }, 405);
  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!supabaseUrl || !serviceRoleKey) return reply({ ok: false, message: "Server configuration is incomplete" }, 500);
    const admin = createClient(supabaseUrl, serviceRoleKey);
    const jwt = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    if (!jwt) return reply({ ok: false, message: "Not signed in" }, 401);
    const { data: u, error: authError } = await admin.auth.getUser(jwt);
    if (authError || !u?.user) return reply({ ok: false, message: "Not signed in" }, 401);
    const { data: me, error: meError } = await admin.from("users").select("*").eq("auth_id", u.user.id).maybeSingle();
    if (meError) return reply({ ok: false, message: "Could not verify your MCLASS account. Access was blocked. " + meError.message }, 500);
    if (!me) return reply({ ok: false, message: "User not found" }, 403);
    const { data: myAssignments, error: assignmentLookupError } = await admin.from("user_role_assignments")
      .select("role_key,status").eq("user_id", me.id);
    if (assignmentLookupError) return reply({ ok: false, message: "Could not verify your official role" }, 500);
    const hasAssignments = (myAssignments || []).length > 0;
    const activeRoles = hasAssignments
      ? (myAssignments || []).filter((a: { status: string }) => a.status === "active").map((a: { role_key: string }) => a.role_key)
      : [String(me.role || "")];
    const isMainAdmin = activeRoles.includes("admin");
    const isProgrammeAdmin = activeRoles.includes("padmin");
    const b = await req.json().catch(() => ({}));

    if (b.action === "create_padmin") {
      if (!isMainAdmin) return reply({ ok: false, message: "Only an assigned Main Admin can register a programme admin" }, 403);
      const reg = String(b.reg_no || "").trim(), name = String(b.name || "").trim(), grp = String(b.course_group || "").trim();
      if (!reg || !name || !grp || String(b.password || "").length < 4) return reply({ ok: false, message: "Name, staff ID, programme group and a password of at least 4 characters are required." }, 400);
      const { data: dup, error: duplicateLookupError } = await admin.from("users")
        .select("id").eq("reg_no_lower", reg.toLowerCase()).limit(1);
      if (duplicateLookupError) return reply({ ok: false, message: "Could not verify whether this staff ID is already registered. Account creation was blocked. " + duplicateLookupError.message }, 500);
      if (dup && dup.length) return reply({ ok: false, message: "That staff ID is already registered" }, 409);
      const created = await admin.auth.admin.createUser({ email: regEmail(reg), password: authPw(b.password), email_confirm: true });
      if (created.error || !created.data?.user) return reply({ ok: false, message: created.error?.message || "Supabase login account could not be created." }, 500);
      const row: Record<string, unknown> = {
        auth_id: created.data.user!.id, reg_no: reg, reg_no_lower: reg.toLowerCase(), name, role: "padmin",
        course_group: grp, email: b.email || null, university: me.university || "Gulu",
      };
      let ins = await admin.from("users").insert([row]);
      if (ins.error && /password/i.test(ins.error.message)) ins = await admin.from("users").insert([{ ...row, password: "" }]);
      if (ins.error) { await admin.auth.admin.deleteUser(created.data.user!.id); return reply({ ok: false, message: ins.error.message }); }
      const { data: padminRow, error: padminLookupError } = await admin.from("users")
        .select("id").eq("auth_id", created.data.user!.id).single();
      if (padminLookupError || !padminRow?.id) {
        await admin.from("users").delete().eq("auth_id", created.data.user!.id);
        await admin.auth.admin.deleteUser(created.data.user!.id);
        return reply({ ok: false, message: "Programme Admin user record could not be verified; account creation was rolled back." }, 500);
      }
      const { data: roleAssignment, error: roleError } = await admin.from("user_role_assignments").insert([{
        user_id: padminRow.id, role_key: "padmin", faculty_id: null, department_id: null,
        is_primary: true, status: "active"
      }]).select("id").single();
      if (roleError || !roleAssignment?.id) {
        await admin.from("users").delete().eq("id", padminRow.id);
        await admin.auth.admin.deleteUser(created.data.user!.id);
        return reply({ ok: false, message: "Programme Admin role assignment failed. The incomplete account was rolled back. " + (roleError?.message || "") }, 409);
      }
      const { error: historyError } = await admin.from("user_role_assignment_history").insert([{
        assignment_id: roleAssignment.id, user_id: padminRow.id, role_key: "padmin",
        event_type: "assigned", previous_status: null, new_status: "active",
        faculty_id: null, department_id: null
      }]);
      if (historyError) {
        await admin.from("user_role_assignments").delete().eq("id", roleAssignment.id);
        await admin.from("users").delete().eq("id", padminRow.id);
        await admin.auth.admin.deleteUser(created.data.user!.id);
        return reply({ ok: false, message: "Programme Admin role history failed. The incomplete account was rolled back. " + historyError.message }, 500);
      }
      return reply({ ok: true });
    }

    if (b.action === "reset_student_password") {
      if (!isProgrammeAdmin) return reply({ ok: false, message: "Only an assigned Programme Admin can change a student's password" }, 403);
      const reg = String(b.reg_no || "").trim();
      if (!reg) return reply({ ok: false, message: "Enter the student's registration number." }, 400);
      if (String(b.new_password || "").length < 4) return reply({ ok: false, message: "Password must contain at least 4 characters." }, 400);
      if (!me.course_group) return reply({ ok: false, message: "Your Programme Admin account has no assigned group. Password reset is blocked." }, 403);
      const { data: st, error: studentLookupError } = await admin.from("users").select("id,auth_id,course_group")
        .eq("reg_no_lower", reg.toLowerCase()).eq("role", "student").limit(2);
      if (studentLookupError) return reply({ ok: false, message: "Could not verify the student account. Password reset was blocked. " + studentLookupError.message }, 500);
      if ((st || []).length > 1) return reply({ ok: false, message: "More than one student account matches this registration number. Password reset was blocked until the duplicate records are resolved." }, 409);
      const s = st && st[0];
      if (!s) return reply({ ok: false, message: "Student not found" }, 404);
      if (!s.course_group || s.course_group !== me.course_group)
        return reply({ ok: false, message: "This student is not assigned to your programme group. Password reset was blocked." }, 403);
      if (!s.auth_id) return reply({ ok: false, message: "This student has no linked login account." }, 409);
      const upd = await admin.auth.admin.updateUserById(s.auth_id, { password: authPw(b.new_password) });
      if (upd.error) return reply({ ok: false, message: upd.error.message });
      return reply({ ok: true });
    }
    return reply({ ok: false, message: "Unknown action" });
  } catch (e) {
    return reply({ ok: false, message: String((e as Error)?.message || e) }, 500);
  }
});
