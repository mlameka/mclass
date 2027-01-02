import { createClient } from 'npm:@supabase/supabase-js@2'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const reply = (value: unknown, status = 200) =>
  new Response(JSON.stringify(value), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

const regEmail = (reg: string) =>
  reg.trim().toLowerCase().replace(/[^a-z0-9]+/g, '.').replace(/^\.|\.$/g, '') + '@mclass.example.com'

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return reply({ ok: false, message: 'Method not allowed' }, 405)

  const url = Deno.env.get('SUPABASE_URL')
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!url || !serviceKey) return reply({ ok: false, message: 'Server configuration is incomplete' }, 500)

  const db = createClient(url, serviceKey, { auth: { persistSession: false } })
  try {
    const jwt = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '')
    if (!jwt) return reply({ ok: false, message: 'Please sign in again' }, 401)
    const { data: authData, error: authError } = await db.auth.getUser(jwt)
    if (authError || !authData.user) return reply({ ok: false, message: 'Please sign in again' }, 401)

    const { data: registrar } = await db.from('users').select('id')
      .eq('auth_id', authData.user.id).maybeSingle()
    if (!registrar) return reply({ ok: false, message: 'Academic Registrar access required' }, 403)
    const { data: role } = await db.from('user_role_assignments').select('id')
      .eq('user_id', registrar.id).eq('role_key', 'academic_registrar').eq('status', 'active').maybeSingle()
    if (!role) return reply({ ok: false, message: 'Academic Registrar access required' }, 403)

    const body = await req.json()
    const queueId = String(body.queue_id || '')
    if (!queueId) return reply({ ok: false, message: 'Registration queue reference is required' }, 400)

    const { data: queue, error: queueError } = await db.from('admissions_student_conversion_queue')
      .select('id,application_id,registration_payment_id,status,programme,assigned_reg_no,course_group')
      .eq('id', queueId).maybeSingle()
    if (queueError || !queue) return reply({ ok: false, message: 'Registration queue item not found' }, 404)
    if (queue.status !== 'ready_for_account' || !queue.assigned_reg_no)
      return reply({ ok: false, message: 'Faculty and Academic Registrar checks must be completed first' }, 409)

    const regNo = String(queue.assigned_reg_no).trim()
    const { data: payment } = await db.from('admissions_fee_payments').select('id,status,fee_type')
      .eq('id', queue.registration_payment_id).maybeSingle()
    if (!payment || payment.status !== 'verified' || payment.fee_type !== 'registration')
      return reply({ ok: false, message: 'Verified registration payment is required' }, 409)

    const { data: app, error: appError } = await db.from('admissions_applications')
      .select('id,applicant_auth_id,full_name,email,phone,application_no')
      .eq('id', queue.application_id).maybeSingle()
    if (appError || !app || !app.applicant_auth_id)
      return reply({ ok: false, message: 'Applicant identity could not be verified' }, 409)

    const { data: existingAuth } = await db.from('users').select('id,role')
      .eq('auth_id', app.applicant_auth_id).maybeSingle()
    if (existingAuth) return reply({ ok: false, message: 'This applicant already has a university profile. Manual review is required; no duplicate student account was created.' }, 409)

    const { data: duplicateReg } = await db.from('users').select('id')
      .ilike('reg_no', regNo).maybeSingle()
    if (duplicateReg) return reply({ ok: false, message: 'The assigned student number is already in use' }, 409)

    const { data: applicantAuth, error: applicantAuthError } = await db.auth.admin.getUserById(app.applicant_auth_id)
    if (applicantAuthError || !applicantAuth.user)
      return reply({ ok: false, message: 'Applicant login identity could not be found' }, 409)

    const oldAuthEmail = applicantAuth.user.email || null
    const newAuthEmail = regEmail(regNo)
    const { error: emailError } = await db.auth.admin.updateUserById(app.applicant_auth_id, {
      email: newAuthEmail,
      email_confirm: true,
    })
    if (emailError) return reply({ ok: false, message: 'Could not convert the applicant login to the assigned student ID: ' + emailError.message }, 409)

    const { data: student, error: studentError } = await db.from('users').insert({
      reg_no: regNo,
      reg_no_lower: regNo.toLowerCase(),
      name: app.full_name,
      course: queue.programme,
      course_group: queue.course_group,
      role: 'student',
      email: app.email,
      phone: app.phone,
      contact: app.phone,
      university:'PEARLBRIDGE UNIVERSITY',
      auth_id: app.applicant_auth_id,
      password: 'MIGRATED',
      tuition_pct: 0,
      tuition_amount: 0,
      amount_paid: 0,
      prev_balance: 0,
      prev_unpaid_pct: 0,
      fees_unlocked: false,
      year_of_study: 1,
      semester: 1,
    }).select('id').single()

    if (studentError || !student) {
      if (oldAuthEmail) await db.auth.admin.updateUserById(app.applicant_auth_id, { email: oldAuthEmail, email_confirm: true })
      return reply({ ok: false, message: 'Student profile creation failed; applicant login email was restored. ' + (studentError?.message || '') }, 500)
    }

    const { data: studentRole, error: studentRoleError } = await db.from('user_role_assignments').insert({
      user_id: student.id, role_key: 'student', is_primary: true, status: 'active', assigned_by: registrar.id
    }).select('id').single()
    if (studentRoleError || !studentRole) {
      await db.from('users').delete().eq('id', student.id)
      if (oldAuthEmail) await db.auth.admin.updateUserById(app.applicant_auth_id, { email: oldAuthEmail, email_confirm: true })
      return reply({ ok: false, message: 'Student role assignment failed; no student profile was retained. ' + (studentRoleError?.message || '') }, 500)
    }
    const { error: historyError } = await db.from('user_role_assignment_history').insert({
      assignment_id: studentRole.id, user_id: student.id, role_key: 'student',
      event_type: 'assigned', previous_status: null, new_status: 'active', changed_by: registrar.id
    })
    if (historyError) {
      await db.from('user_role_assignments').delete().eq('id', studentRole.id)
      await db.from('users').delete().eq('id', student.id)
      if (oldAuthEmail) await db.auth.admin.updateUserById(app.applicant_auth_id, { email: oldAuthEmail, email_confirm: true })
      return reply({ ok: false, message: 'Student role history failed; no student profile was retained. ' + historyError.message }, 500)
    }

    const { error: queueUpdateError } = await db.from('admissions_student_conversion_queue')
      .update({ status: 'completed', verified_by: authData.user.id, verified_at: new Date().toISOString() })
      .eq('id', queue.id).eq('status', 'ready_for_account')
    if (queueUpdateError) {
      await db.from('user_role_assignment_history').delete().eq('assignment_id', studentRole.id)
      await db.from('user_role_assignments').delete().eq('id', studentRole.id)
      await db.from('users').delete().eq('id', student.id)
      if (oldAuthEmail) await db.auth.admin.updateUserById(app.applicant_auth_id, { email: oldAuthEmail, email_confirm: true })
      return reply({ ok: false, message: 'Registration completion could not be recorded; no student profile was retained. ' + queueUpdateError.message }, 500)
    }

    const { error: appUpdateError } = await db.from('admissions_applications')
      .update({ status: 'registered', updated_at: new Date().toISOString() }).eq('id', app.id)
    if (appUpdateError) {
      await db.from('admissions_student_conversion_queue').update({ status: 'ready_for_account' }).eq('id', queue.id)
      await db.from('user_role_assignment_history').delete().eq('assignment_id', studentRole.id)
      await db.from('user_role_assignments').delete().eq('id', studentRole.id)
      await db.from('users').delete().eq('id', student.id)
      if (oldAuthEmail) await db.auth.admin.updateUserById(app.applicant_auth_id, { email: oldAuthEmail, email_confirm: true })
      return reply({ ok: false, message: 'Application status could not be updated; registration changes were rolled back. ' + appUpdateError.message }, 500)
    }
    await db.from('admissions_notifications').insert({
      recipient_auth_id: app.applicant_auth_id,
      application_id: app.id,
      title: 'University registration completed',
      message: 'Your student registration is complete. Your student ID is ' + regNo + '. Sign in to MCLASS using this student ID and your existing password.',
    })

    return reply({ ok: true, student_id: student.id, reg_no: regNo, message: 'Student registration completed and applicant account converted.' })
  } catch (error) {
    return reply({ ok: false, message: String(error) }, 500)
  }
})
