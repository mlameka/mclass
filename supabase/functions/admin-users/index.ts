// MCLASS account administration.
// Deploy with Verify JWT OFF; this function verifies the caller's JWT itself.
// Main Admin manages accounts and assignments, never operational duties.
import { createClient } from 'npm:@supabase/supabase-js@2'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const reply = (o: unknown, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

const regEmail = (r: string) =>
  r.trim().toLowerCase().replace(/[^a-z0-9]+/g, '.').replace(/^\.|\.$/g, '') + '@mclass.example.com'
const authPw = (p: string) => p.length >= 6 ? p : p + '::mclass'

const officialRoles = [
  'lecturer', 'bursar', 'internal_auditor', 'padmin',
  'dvc_academic', 'dvc_finance_admin', 'academic_registrar',
  'dean', 'hod', 'admissions_officer', 'faculty_registrar',
  'university_secretary', 'hr_director', 'procurement_officer',
  'legal_counsel', 'librarian',
]
const legacyRoles = ['lecturer', 'bursar', 'internal_auditor']

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return reply({ ok: false, message: 'Method not allowed' }, 405)

  try {
    const url = Deno.env.get('SUPABASE_URL')
    const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
    if (!url || !key) return reply({ ok: false, message: 'Server configuration is incomplete' }, 500)
    const db = createClient(url, key, { auth: { persistSession: false } })

    const jwt = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '')
    if (!jwt) return reply({ ok: false, message: 'Please log in again' }, 401)
    const { data: au, error: ae } = await db.auth.getUser(jwt)
    if (ae || !au?.user) return reply({ ok: false, message: 'Please log in again' }, 401)

    const { data: me, error: meError } = await db.from('users').select('id,role')
      .eq('auth_id', au.user.id).maybeSingle()
    if (meError || !me) return reply({ ok: false, message: 'Admin only' }, 403)
    const { data: anyAssignment, error: assignmentLookupError } = await db.from('user_role_assignments')
      .select('id').eq('user_id', me.id).limit(1).maybeSingle()
    if (assignmentLookupError) return reply({ ok: false, message: assignmentLookupError.message }, 500)
    let isMainAdmin = false
    if (anyAssignment) {
      const { data: activeAdmin, error: activeAdminError } = await db.from('user_role_assignments')
        .select('id').eq('user_id', me.id).eq('role_key', 'admin').eq('status', 'active').maybeSingle()
      if (activeAdminError) return reply({ ok: false, message: activeAdminError.message }, 500)
      isMainAdmin = !!activeAdmin
    } else {
      isMainAdmin = me.role === 'admin'
    }
    if (!isMainAdmin) return reply({ ok: false, message: 'Admin only' }, 403)

    const b = await req.json()

    // Create a user and, when the officials migration is installed, record the
    // official's initial role assignment. VC and Chancellor use senior-officials.
    if (b.action === 'create') {
      const u = b.user || {}
      const reg = String(u.reg_no || '').trim()
      const name = String(u.name || '').trim()
      const pw = String(u.password || '')
      const role = String(u.role || '').trim().toLowerCase()
      if (role === 'student') return reply({ ok: false, message: 'Student accounts can only be created through the approved Admissions and Registrar workflow. Main Admin cannot register students.' }, 403)
      if (!reg || !pw || !name) return reply({ ok: false, message: 'Name, Reg/Staff ID and password are required' }, 400)
      if (!(legacyRoles.includes(role) || officialRoles.includes(role))) return reply({ ok: false, message: 'Unsupported role' }, 400)
      if (['vc','chancellor','admin'].includes(role)) return reply({ ok: false, message: 'Use the dedicated controlled account process for this office' }, 400)
      if (pw.length < 4) return reply({ ok: false, message: 'Password must contain at least 4 characters' }, 400)

      const facultyId = u.faculty_id ? String(u.faculty_id) : null
      const departmentId = u.department_id ? String(u.department_id) : null
      if (departmentId && !facultyId) return reply({ ok: false, message: 'A department requires a faculty' }, 400)
      if (['dean','faculty_registrar'].includes(role) && (!facultyId || departmentId))
        return reply({ ok: false, message: 'This role must be assigned to one faculty only' }, 400)
      if (role === 'hod' && (!facultyId || !departmentId))
        return reply({ ok: false, message: 'A Head of Department must be assigned to a specific faculty and department' }, 400)
      if (['academic_registrar','admissions_officer','librarian','bursar','dvc_academic','dvc_finance_admin','vc','chancellor','university_secretary','hr_director','procurement_officer','legal_counsel'].includes(role) && (facultyId || departmentId))
        return reply({ ok: false, message: 'This role is institution-wide and must not have faculty or department scope' }, 400)

      if (departmentId) {
        const { data: department, error: departmentError } = await db.from('mclass_departments')
          .select('id').eq('id', departmentId).eq('faculty_id', facultyId).eq('is_active', true).maybeSingle()
        if (departmentError) return reply({ ok: false, message: 'Could not validate the selected department: ' + departmentError.message }, 500)
        if (!department) return reply({ ok: false, message: 'The selected department does not belong to the selected active faculty' }, 400)
      }

      const esc = reg.replace(/[\\%_]/g, '\\$&')
      const { data: dup, error: de } = await db.from('users').select('id').ilike('reg_no', esc).limit(1)
      if (de) return reply({ ok: false, message: de.message }, 400)
      if (dup?.length) return reply({ ok: false, message: 'That Reg/Staff ID already exists' }, 409)

      const { data: cr, error: ce } = await db.auth.admin.createUser({
        email: regEmail(reg), password: authPw(pw), email_confirm: true,
      })
      if (ce || !cr?.user) return reply({ ok: false, message: ce?.message || 'Could not create login account' }, 400)

      const { data: inserted, error: ie } = await db.from('users').insert([{
        reg_no: reg, name, role,
        course: role === 'student' ? (u.course ?? null) : null,
        course_group: u.course_group ?? (role === 'student' ? null : 'Staff'),
        email: u.email ?? null, contact: u.contact ?? null, university: 'Gulu',
        tuition_pct: role === 'student' ? 0 : 100,
        tuition_amount: role === 'student' ? Math.max(0, Number(u.tuition_amount) || 0) : 0,
        amount_paid: 0, auth_id: cr.user.id, password: 'MIGRATED',
      }]).select('id').single()
      if (ie || !inserted) {
        await db.auth.admin.deleteUser(cr.user.id)
        return reply({ ok: false, message: ie?.message || 'Could not create MCLASS user record' }, 400)
      }

      if (role !== 'student') {
        const assignment = await db.from('user_role_assignments').insert([{
          user_id: inserted.id, role_key: role, faculty_id: facultyId,
          department_id: departmentId, is_primary: true, status: 'active', assigned_by: me.id,
        }]).select('id').single()
        // Existing legacy registration can continue before the additive migration
        // is applied. New institutional roles require the migration to be present.
        if (assignment.error) {
          const assignmentTableMissing = assignment.error.code === '42P01' ||
            assignment.error.code === 'PGRST205' ||
            /user_role_assignments.*(does not exist|not found)|relation .* does not exist/i.test(assignment.error.message || '')
          if (!legacyRoles.includes(role) || !assignmentTableMissing) {
            await db.from('users').delete().eq('id', inserted.id)
            await db.auth.admin.deleteUser(cr.user.id)
            return reply({
              ok: false,
              message: (assignmentTableMissing
                ? 'Apply the Officials Management database migration before registering this role. '
                : 'The role assignment could not be saved. Account creation was rolled back. ') + assignment.error.message,
            }, assignmentTableMissing ? 409 : 500)
          }
          // Only a genuinely missing assignment table is tolerated for legacy
          // roles during migration rollout. Other database errors fail closed.
        } else {
          const history = await db.from('user_role_assignment_history').insert([{
            assignment_id: assignment.data.id, user_id: inserted.id, role_key: role,
            event_type: 'assigned', previous_status: null, new_status: 'active',
            faculty_id: facultyId, department_id: role === 'hod' ? null : departmentId, changed_by: me.id,
          }])
          if (history.error) {
            await db.from('user_role_assignments').delete().eq('id', assignment.data.id)
            await db.from('users').delete().eq('id', inserted.id)
            await db.auth.admin.deleteUser(cr.user.id)
            return reply({ ok: false, message: 'Role assignment history could not be saved. Account creation was rolled back. ' + history.error.message }, 500)
          }
        }
      }
      return reply({ ok: true, user_id: inserted.id, message: role === 'internal_auditor' ? 'Internal Auditor registered successfully' : 'User registered successfully' })
    }

    // Reset password remains Main-Admin-only.
    if (b.action === 'reset_password') {
      const pw = String(b.password || '')
      if (!b.id || !pw) return reply({ ok: false, message: 'Missing details' }, 400)
      if (pw.length < 4) return reply({ ok: false, message: 'Password must contain at least 4 characters' }, 400)
      const { data: t, error: te } = await db.from('users').select('id,auth_id,role').eq('id', b.id).maybeSingle()
      if (te) return reply({ ok: false, message: 'Could not verify the target account. Password reset was blocked. ' + te.message }, 500)
      if (!t) return reply({ ok: false, message: 'User not found' }, 404)
      if (['vc','chancellor'].includes(String(t.role || '').toLowerCase())) return reply({ ok: false, message: 'Built-in Chancellor and Vice Chancellor accounts are outside Main Admin account management.' }, 403)
      if (!t.auth_id) {
        return reply({ ok: false, message: 'This account has no linked Supabase login. Password reset was blocked; no password was stored in the users table.' }, 409)
      }
      const { error: passwordError } = await db.auth.admin.updateUserById(t.auth_id, { password: authPw(pw) })
      if (passwordError) return reply({ ok: false, message: passwordError.message }, 400)
      return reply({ ok: true, message: 'Password reset successfully' })
    }

    // Deactivate/reactivate official login without deleting the user or history.
    if (b.action === 'deactivate' || b.action === 'reactivate') {
      if (!b.id) return reply({ ok: false, message: 'Missing account ID' }, 400)
      const { data: target, error } = await db.from('users').select('id,auth_id,role').eq('id', b.id).maybeSingle()
      if (error) return reply({ ok: false, message: 'Could not verify the target account. Account status change was blocked. ' + error.message }, 500)
      if (!target) return reply({ ok: false, message: 'User not found' }, 404)
      if (['vc','chancellor'].includes(String(target.role || '').toLowerCase())) return reply({ ok: false, message: 'Built-in Chancellor and Vice Chancellor accounts are outside Main Admin account management.' }, 403)
      const { data: targetAnyAssignment, error: targetAssignmentLookupError } = await db.from('user_role_assignments')
        .select('id').eq('user_id', target.id).limit(1).maybeSingle()
      if (targetAssignmentLookupError) return reply({ ok: false, message: targetAssignmentLookupError.message }, 500)
      let targetIsMainAdmin = false
      if (targetAnyAssignment) {
        const { data: targetActiveAdmin, error: targetAdminError } = await db.from('user_role_assignments')
          .select('id').eq('user_id', target.id).eq('role_key', 'admin').eq('status', 'active').maybeSingle()
        if (targetAdminError) return reply({ ok: false, message: targetAdminError.message }, 500)
        targetIsMainAdmin = !!targetActiveAdmin
      } else {
        targetIsMainAdmin = target.role === 'admin'
      }
      if (targetIsMainAdmin) return reply({ ok: false, message: 'The Main Admin account cannot be deactivated here' }, 403)
      if (!target.auth_id) return reply({ ok: false, message: 'This account has no linked Supabase login' }, 409)

      const ban = b.action === 'deactivate'
      const { error: authError } = await db.auth.admin.updateUserById(target.auth_id, {
        ban_duration: ban ? '876000h' : 'none',
      })
      if (authError) return reply({ ok: false, message: authError.message }, 400)

      // Keep role-assignment rows and their original dates untouched. Access is
      // suspended at the Auth layer; reactivation restores the same assignments.
      return reply({ ok: true, message: ban ? 'Official login deactivated; role history preserved.' : 'Official login reactivated; prior inactive role assignments restored.' })
    }

    // Permanent deletion is retained for students only. Official records are
    // protected because institutional records may reference them.
    if (b.action === 'delete') {
      if (!b.id) return reply({ ok: false, message: 'Missing details' }, 400)
      const { data: t, error: te } = await db.from('users').select('id,auth_id,role').eq('id', b.id).maybeSingle()
      if (te) return reply({ ok: false, message: 'Could not verify the target account. Deletion was blocked. ' + te.message }, 500)
      if (!t) return reply({ ok: false, message: 'User not found' }, 404)
      const { data: assignedRoles, error: assignedRolesError } = await db.from('user_role_assignments')
        .select('id').eq('user_id', t.id).limit(1)
      if (assignedRolesError) return reply({ ok: false, message: 'Could not verify this account\'s role assignments. Deletion was blocked. ' + assignedRolesError.message }, 500)
      if (t.role !== 'student' || (assignedRoles && assignedRoles.length > 0))
        return reply({ ok: false, message: 'Official, staff and role-assigned records cannot be deleted. Deactivate or retire the official and preserve their history.' }, 403)
      if (t.auth_id) {
        const { error: authError } = await db.auth.admin.deleteUser(t.auth_id)
        if (authError) return reply({ ok: false, message: authError.message }, 400)
      }
      const { error } = await db.from('users').delete().eq('id', t.id)
      if (error) return reply({ ok: false, message: error.message }, 400)
      return reply({ ok: true, message: 'Student deleted successfully' })
    }

    return reply({ ok: false, message: 'Unknown action' }, 400)
  } catch (e) {
    return reply({ ok: false, message: String(e) }, 500)
  }
})
