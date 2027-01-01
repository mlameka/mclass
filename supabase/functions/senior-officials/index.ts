// MCLASS senior-official account management.
// Main-Admin-only creation/replacement for the Vice Chancellor and Chancellor.
// Replacing the VC archives and bans the previous Auth identity instead of
// deleting it, preserving any finance/audit foreign-key history.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const DOMAIN = "@mclass.example.com";
const loginEmail = (regNo: string) =>
  String(regNo).trim().toLowerCase().replace(/[^a-z0-9]+/g, ".").replace(/^\.|\.$/g, "") + DOMAIN;

const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Headers": "authorization, content-type, apikey, x-client-info, x-supabase-api-version",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
    },
  });

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return reply({ ok: true });
  if (req.method !== "POST") return reply({ ok: false, message: "POST required" }, 405);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceKey) return reply({ ok: false, message: "Server configuration is incomplete" }, 500);

  const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });

  try {
    const authHeader = req.headers.get("Authorization") || "";
    if (!authHeader.startsWith("Bearer ")) return reply({ ok: false, message: "Sign in as Main Admin first" }, 401);
    const token = authHeader.slice(7);
    const { data: authData, error: authError } = await admin.auth.getUser(token);
    if (authError || !authData.user) return reply({ ok: false, message: "Your session could not be verified" }, 401);

    const { data: account, error: accountLookupError } = await admin
      .from("users").select("id,role").eq("auth_id", authData.user.id).maybeSingle();
    if (accountLookupError) return reply({ ok: false, message: accountLookupError.message }, 500);
    if (!account) return reply({ ok: false, message: "Only the Main Admin can manage these accounts" }, 403);

    // Prefer the explicit multi-role assignment. Use the legacy users.role
    // fallback only for accounts that have never had role-assignment records;
    // a deactivated/retired Main Admin must not retain this privileged access.
    const { data: anyAssignment, error: assignmentLookupError } = await admin
      .from("user_role_assignments").select("id").eq("user_id", account.id).limit(1).maybeSingle();
    if (assignmentLookupError) return reply({ ok: false, message: assignmentLookupError.message }, 500);

    let isMainAdmin = false;
    if (anyAssignment) {
      const { data: activeAdmin, error: activeAdminError } = await admin
        .from("user_role_assignments").select("id")
        .eq("user_id", account.id).eq("role_key", "admin").eq("status", "active").maybeSingle();
      if (activeAdminError) return reply({ ok: false, message: activeAdminError.message }, 500);
      isMainAdmin = Boolean(activeAdmin);
    } else {
      isMainAdmin = account.role === "admin";
    }
    if (!isMainAdmin) return reply({ ok: false, message: "Only the Main Admin can manage these accounts" }, 403);

    const body = await req.json();
    const role = String(body.role || "").trim().toLowerCase();
    const action = String(body.action || "").trim().toLowerCase();
    const name = String(body.name || "").trim();
    const password = String(body.password || "");
    if (!["vc", "chancellor"].includes(role)) return reply({ ok: false, message: "Choose Vice Chancellor or Chancellor" }, 400);
    if ((role === "vc" && action !== "replace") || (role === "chancellor" && action !== "create")) {
      return reply({ ok: false, message: "Unsupported action for this office" }, 400);
    }
    if (!name) return reply({ ok: false, message: "Enter the official's full name" }, 400);
    if (password.length < 8) return reply({ ok: false, message: "Password must contain at least 8 characters" }, 400);

    const regNo = role === "vc" ? "VC" : "CHANCELLOR";
    const email = loginEmail(regNo);

    if (role === "chancellor") {
      const { data: existing, error: existingError } = await admin
        .from("users").select("id").eq("reg_no_lower", "chancellor").maybeSingle();
      if (existingError) return reply({ ok: false, message: existingError.message }, 500);
      if (existing) return reply({ ok: false, message: "A Chancellor account already exists. No duplicate was created." }, 409);

      const created = await admin.auth.admin.createUser({ email, password, email_confirm: true });
      if (created.error || !created.data.user) return reply({ ok: false, message: created.error?.message || "Auth account creation failed" }, 400);

      const inserted = await admin.from("users").insert([{
        id: crypto.randomUUID(),
        auth_id: created.data.user.id,
        reg_no: regNo,
        reg_no_lower: "chancellor",
        name,
        role: "chancellor",
        course_group: null,
        university: "Gulu",
      }]).select("id").single();
      if (inserted.error) {
        await admin.auth.admin.deleteUser(created.data.user.id);
        return reply({ ok: false, message: inserted.error.message }, 400);
      }

      const chancellorUserId = inserted.data?.id;
      if (!chancellorUserId) {
        await admin.from("users").delete().eq("auth_id", created.data.user.id);
        await admin.auth.admin.deleteUser(created.data.user.id);
        return reply({ ok: false, message: "Chancellor user record could not be confirmed; account creation was rolled back." }, 500);
      }

      const assignment = await admin.from("user_role_assignments").insert([{
        user_id: chancellorUserId,
        role_key: "chancellor",
        faculty_id: null,
        department_id: null,
        is_primary: true,
        status: "active",
      }]).select("id").single();
      if (assignment.error || !assignment.data?.id) {
        await admin.from("users").delete().eq("id", chancellorUserId);
        await admin.auth.admin.deleteUser(created.data.user.id);
        return reply({ ok: false, message: "Chancellor role assignment failed; the new account was rolled back. " + (assignment.error?.message || "") }, 500);
      }

      const history = await admin.from("user_role_assignment_history").insert([{
        assignment_id: assignment.data.id,
        user_id: chancellorUserId,
        role_key: "chancellor",
        event_type: "assigned",
        previous_status: null,
        new_status: "active",
      }]);
      if (history.error) {
        await admin.from("user_role_assignments").delete().eq("id", assignment.data.id);
        await admin.from("users").delete().eq("id", chancellorUserId);
        await admin.auth.admin.deleteUser(created.data.user.id);
        return reply({ ok: false, message: "Chancellor role history could not be saved; the new account was rolled back. " + history.error.message }, 500);
      }

      return reply({ ok: true, login_id: regNo, message: "Chancellor account created, linked to Supabase Auth, and assigned the Chancellor role." });
    }

    const { data: existingVc, error: vcLookupError } = await admin
      .from("users").select("id,auth_id,name").eq("reg_no_lower", "vc").maybeSingle();
    if (vcLookupError) return reply({ ok: false, message: vcLookupError.message }, 500);
    if (!existingVc?.auth_id) return reply({ ok: false, message: "The existing VC record or its Auth link was not found; no account was changed." }, 404);

    const oldId = existingVc.auth_id;
    const { data: oldAuthData, error: oldAuthError } = await admin.auth.admin.getUserById(oldId);
    if (oldAuthError || !oldAuthData.user?.email) return reply({ ok: false, message: "The existing VC Auth account could not be read; no account was changed." }, 409);
    const oldEmail = oldAuthData.user.email;
    const archivedEmail = "retired-vc-" + oldId + DOMAIN;

    // Move the old identity off the canonical VC login and ban it. Keep its
    // Auth row so any existing finance/audit references remain valid.
    const archived = await admin.auth.admin.updateUserById(oldId, {
      email: archivedEmail,
      email_confirm: true,
      ban_duration: "876000h",
    });
    if (archived.error) return reply({ ok: false, message: "Could not safely archive the old VC login: " + archived.error.message }, 400);

    const created = await admin.auth.admin.createUser({ email, password, email_confirm: true });
    if (created.error || !created.data.user) {
      await admin.auth.admin.updateUserById(oldId, { email: oldEmail, email_confirm: true, ban_duration: "none" });
      return reply({ ok: false, message: "New VC login was not created. The previous VC login has been restored. " + (created.error?.message || ""), }, 400);
    }

    const updated = await admin.from("users").update({
      auth_id: created.data.user.id,
      name,
      role: "vc",
      reg_no: "VC",
      reg_no_lower: "vc",
    }).eq("id", existingVc.id);
    if (updated.error) {
      await admin.auth.admin.deleteUser(created.data.user.id);
      await admin.auth.admin.updateUserById(oldId, { email: oldEmail, email_confirm: true, ban_duration: "none" });
      return reply({ ok: false, message: "Could not link the replacement VC account. The previous VC login has been restored. " + updated.error.message }, 400);
    }

    // The MCLASS user row is preserved during replacement, so an existing
    // active VC assignment remains attached. If this account predates the
    // multi-role foundation, create the missing explicit assignment now.
    const activeVcRole = await admin.from("user_role_assignments")
      .select("id").eq("user_id", existingVc.id)
      .eq("role_key", "vc").eq("status", "active").maybeSingle();
    if (activeVcRole.error) {
      await admin.from("users").update({ auth_id: oldId, name: existingVc.name ?? name }).eq("id", existingVc.id);
      await admin.auth.admin.deleteUser(created.data.user.id);
      await admin.auth.admin.updateUserById(oldId, { email: oldEmail, email_confirm: true, ban_duration: "none" });
      return reply({ ok: false, message: "Could not verify the VC role assignment. The previous VC login has been restored. " + activeVcRole.error.message }, 500);
    }

    if (!activeVcRole.data) {
      // Do not violate the one-active-primary-role constraint or demote an
      // explicitly assigned role merely because the legacy VC assignment is
      // missing. Make VC primary only when this account has no active primary.
      const primaryRole = await admin.from("user_role_assignments")
        .select("id").eq("user_id", existingVc.id)
        .eq("status", "active").eq("is_primary", true).maybeSingle();
      if (primaryRole.error) {
        await admin.from("users").update({ auth_id: oldId, name: existingVc.name ?? name }).eq("id", existingVc.id);
        await admin.auth.admin.deleteUser(created.data.user.id);
        await admin.auth.admin.updateUserById(oldId, { email: oldEmail, email_confirm: true, ban_duration: "none" });
        return reply({ ok: false, message: "Could not verify the existing primary role. The previous VC login has been restored. " + primaryRole.error.message }, 500);
      }

      const assignment = await admin.from("user_role_assignments").insert([{
        user_id: existingVc.id,
        role_key: "vc",
        faculty_id: null,
        department_id: null,
        is_primary: !primaryRole.data,
        status: "active",
      }]).select("id").single();
      if (assignment.error || !assignment.data?.id) {
        await admin.from("users").update({ auth_id: oldId, name: existingVc.name ?? name }).eq("id", existingVc.id);
        await admin.auth.admin.deleteUser(created.data.user.id);
        await admin.auth.admin.updateUserById(oldId, { email: oldEmail, email_confirm: true, ban_duration: "none" });
        return reply({ ok: false, message: "Could not create the VC role assignment. The previous VC login has been restored. " + (assignment.error?.message || "") }, 500);
      }

      const history = await admin.from("user_role_assignment_history").insert([{
        assignment_id: assignment.data.id,
        user_id: existingVc.id,
        role_key: "vc",
        event_type: "assigned",
        previous_status: null,
        new_status: "active",
      }]);
      if (history.error) {
        await admin.from("user_role_assignments").delete().eq("id", assignment.data.id);
        await admin.from("users").update({ auth_id: oldId, name: existingVc.name ?? name }).eq("id", existingVc.id);
        await admin.auth.admin.deleteUser(created.data.user.id);
        await admin.auth.admin.updateUserById(oldId, { email: oldEmail, email_confirm: true, ban_duration: "none" });
        return reply({ ok: false, message: "Could not save the VC role history. The previous VC login has been restored. " + history.error.message }, 500);
      }
    }

    return reply({
      ok: true,
      login_id: regNo,
      message: "Vice Chancellor login replaced. The previous Auth identity is archived and blocked; the existing MCLASS user record and linked institutional history were preserved.",
    });
  } catch (error) {
    return reply({ ok: false, message: String((error as Error)?.message || error) }, 500);
  }
});
