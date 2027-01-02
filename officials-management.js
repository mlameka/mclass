/* MCLASS Officials Management
 * Main Admin manages accounts and role assignments only.
 * Operational duties remain with explicitly assigned officials.
 * Requires supabase/officials_management_setup.sql to be applied first.
 */
(function () {
  'use strict';

  const $ = id => document.getElementById(id);
  const esc = value => String(value == null ? '' : value).replace(/[&<>"']/g, c => ({
    '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
  }[c]));

  function isMainAdmin() {
    if (!cur) return false;
    const assigned = Array.isArray(cur.assigned_roles) ? cur.assigned_roles : [];
    return assigned.length ? assigned.indexOf('admin') >= 0 : String(cur.role || '').trim().toLowerCase() === 'admin';
  }

  function statusMessage(message, error) {
    const el = $('mclassOfficialsStatus');
    if (el) {
      el.textContent = message || '';
      el.style.color = error ? '#b91c1c' : '#166534';
    }
  }

  function panel() {
    let host = $('t-students');
    if (!host || $('mclassOfficialsManagement')) return;
    const card = document.createElement('section');
    card.id = 'mclassOfficialsManagement';
    card.style.cssText = 'background:#eff6ff;border:2px solid #2563eb;padding:14px;border-radius:12px;margin:14px 0';
    card.innerHTML = `
      <h3 style="margin-bottom:6px">🏛️ Officials Management</h3>
      <p style="font-size:12px;color:#334155;margin-bottom:12px">
        Manage official accounts, role assignments and institutional placement.
        Assigning a role does not give Main Admin that official's operational duties.
      </p>
      <div style="background:#fff;border:1px solid #bfdbfe;padding:12px;border-radius:10px;margin-bottom:12px">
        <h4>Register a new official</h4>
        <p style="font-size:12px;color:#475569">Creates one login account and assigns the selected official role. VC and Chancellor remain in their dedicated controlled account process.</p>
        <input id="mclassNewOfficialName" placeholder="Full name" style="width:100%;padding:9px;margin:5px 0">
        <input id="mclassNewOfficialReg" placeholder="Staff ID / Registration number" style="width:100%;padding:9px;margin:5px 0">
        <input id="mclassNewOfficialEmail" type="email" placeholder="Official email" style="width:100%;padding:9px;margin:5px 0">
        <input id="mclassNewOfficialPassword" type="password" placeholder="Temporary password (minimum 4 characters)" style="width:100%;padding:9px;margin:5px 0">
        <label for="mclassNewOfficialRole">Official position</label>
        <select id="mclassNewOfficialRole" style="width:100%;padding:9px;margin:5px 0"></select>
        <label for="mclassNewOfficialFaculty">Faculty</label>
        <select id="mclassNewOfficialFaculty" style="width:100%;padding:9px;margin:5px 0"><option value="">Institution-wide / not assigned</option></select>
        <label for="mclassNewOfficialDepartment">Department</label>
        <select id="mclassNewOfficialDepartment" style="width:100%;padding:9px;margin:5px 0"><option value="">Not assigned</option></select>
        <button type="button" class="btn btn-green" id="mclassCreateOfficial">Create official account</button>
      </div>
      <div style="background:#fff;border:1px solid #bfdbfe;padding:12px;border-radius:10px;margin-bottom:12px">
        <h4>Assign another role to an existing account</h4>
        <label for="mclassOfficialUser">Official account</label>
        <select id="mclassOfficialUser" style="width:100%;padding:10px;margin:5px 0 9px"></select>
        <label for="mclassOfficialRole">Role to assign</label>
        <select id="mclassOfficialRole" style="width:100%;padding:10px;margin:5px 0 9px"></select>
        <label for="mclassOfficialFaculty">Faculty (optional)</label>
        <select id="mclassOfficialFaculty" style="width:100%;padding:10px;margin:5px 0 9px"><option value="">Institution-wide / not assigned</option></select>
        <label for="mclassOfficialDepartment">Department (required for HOD)</label>
        <select id="mclassOfficialDepartment" style="width:100%;padding:10px;margin:5px 0 9px"><option value="">Not assigned</option></select>
        <label style="display:flex;gap:8px;align-items:center;margin:8px 0"><input id="mclassOfficialPrimary" type="checkbox"> Set as this person's primary role</label>
        <button type="button" class="btn btn-blue" id="mclassAssignRole">Assign role</button>
      </div>
      <div style="background:#fff;border:1px solid #bfdbfe;padding:12px;border-radius:10px;margin-bottom:12px">
        <h4>Institutional structure</h4>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin:8px 0">
          <input id="mclassFacultyName" placeholder="New faculty name" style="flex:1;min-width:180px;padding:9px">
          <input id="mclassFacultyCode" placeholder="Faculty code (optional)" style="width:150px;padding:9px">
          <button type="button" class="btn btn-green" id="mclassAddFaculty">Add faculty</button>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin:8px 0">
          <select id="mclassDepartmentFaculty" style="flex:1;min-width:180px;padding:9px"></select>
          <input id="mclassDepartmentName" placeholder="New department name" style="flex:1;min-width:180px;padding:9px">
          <input id="mclassDepartmentCode" placeholder="Department code" style="width:140px;padding:9px">
          <button type="button" class="btn btn-green" id="mclassAddDepartment">Add department</button>
        </div>
      </div>
      <div style="background:#fff;border:1px solid #bfdbfe;padding:12px;border-radius:10px;margin-bottom:12px">
        <h4>Official login access</h4>
        <p style="font-size:12px;color:#475569">Suspend or restore an official's login without deleting their account, role assignments or institutional history.</p>
        <select id="mclassAccountLifecycleUser" style="width:100%;padding:9px;margin:6px 0"></select>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button type="button" class="btn btn-yellow" id="mclassSuspendOfficial">Suspend login</button>
          <button type="button" class="btn btn-green" id="mclassRestoreOfficial">Restore login</button>
        </div>
      </div>
      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
        <h4 style="margin-right:auto">Current assignments and history</h4>
        <button type="button" class="btn btn-blue" id="mclassRefreshOfficials">Refresh</button>
      </div>
      <p id="mclassOfficialsStatus" role="status" style="font-size:12px;margin:8px 0"></p>
      <div id="mclassOfficialsAssignments" style="overflow-x:auto"></div>
      <h4 style="margin:16px 0 6px">Student request workflow coverage</h4>
      <p style="font-size:12px;color:#475569">Shows whether the officials needed for request approvals have active assignments. A missing assignment can prevent a student request from being submitted.</p>
      <div id="mclassWorkflowCoverage" style="overflow-x:auto"></div>
      <h4 style="margin:16px 0 6px">Role lifecycle history</h4>
      <p style="font-size:12px;color:#475569">A permanent event log of role creation, deactivation, retirement and reactivation.</p>
      <div id="mclassOfficialsHistory" style="overflow-x:auto"></div>
    `;
    host.insertBefore(card, host.firstChild);
    Array.from(host.children).forEach(child => { if (child !== card) { child.style.display = 'none'; child.setAttribute('aria-hidden', 'true'); } });
    $('mclassCreateOfficial').addEventListener('click', createOfficial);
    $('mclassSuspendOfficial').addEventListener('click', () => changeOfficialLogin('deactivate'));
    $('mclassRestoreOfficial').addEventListener('click', () => changeOfficialLogin('reactivate'));
    $('mclassNewOfficialRole').addEventListener('change', applyNewOfficialScopeRules);
    $('mclassNewOfficialFaculty').addEventListener('change', function(){ refreshNewOfficialDepartments(); applyNewOfficialScopeRules(); });
    $('mclassAssignRole').addEventListener('click', assignRole);
    $('mclassAddFaculty').addEventListener('click', addFaculty);
    $('mclassAddDepartment').addEventListener('click', addDepartment);
    $('mclassRefreshOfficials').addEventListener('click', loadOfficialsManagement);
    $('mclassOfficialFaculty').addEventListener('change', function(){ refreshDepartmentChoices(); applyRoleScopeRules(); });
    $('mclassOfficialRole').addEventListener('change', applyRoleScopeRules);
    loadOfficialsManagement();
  }

  async function loadOfficialsManagement() {
    if (!isMainAdmin()) return;
    if (!$('mclassOfficialsAssignments')) return;
    statusMessage('Loading officials and assignments…');
    try {
      const [usersRes, rolesRes, facultyRes, deptRes, assignmentsRes, historyRes] = await Promise.all([
        sup.from('users').select('id,reg_no,name,role,course_group').order('name'),
        sup.from('mclass_roles').select('role_key,display_name,role_category').eq('is_active', true).order('display_name'),
        sup.from('mclass_faculties').select('id,name').eq('is_active', true).order('name'),
        sup.from('mclass_departments').select('id,name,faculty_id').eq('is_active', true).order('name'),
        sup.from('user_role_assignments').select('id,user_id,role_key,faculty_id,department_id,is_primary,status,assigned_at,ended_at')
          .order('assigned_at', { ascending: false }),
        sup.from('user_role_assignment_history').select('id,user_id,role_key,event_type,previous_status,new_status,faculty_id,department_id,changed_at')
          .order('changed_at', { ascending: false }).limit(300)
      ]);
      for (const result of [usersRes, rolesRes, facultyRes, deptRes, assignmentsRes, historyRes]) if (result.error) throw result.error;
      const users = usersRes.data || [], roles = rolesRes.data || [], faculties = facultyRes.data || [];
      const departments = deptRes.data || [], assignments = assignmentsRes.data || [], history = historyRes.data || [];
      window.mclassOfficialsCache = { users, roles, faculties, departments, assignments };
      $('mclassOfficialUser').innerHTML = '<option value="">Choose an existing account</option>' +
        users.filter(u => !['student','vc','chancellor'].includes(String(u.role||'').toLowerCase())).map(u => '<option value="' + esc(u.id) + '">' +
          esc(u.name || u.reg_no) + ' · ' + esc(u.reg_no) + ' (' + esc(u.role || 'no legacy role') + ')</option>').join('');
      $('mclassAccountLifecycleUser').innerHTML = '<option value="">Choose an official account</option>' +
        users.filter(u => !['student','admin','vc','chancellor'].includes(String(u.role||'').toLowerCase())).map(u =>
          '<option value="' + esc(u.id) + '">' + esc(u.name || u.reg_no) + ' · ' + esc(u.reg_no) + '</option>').join('');
      $('mclassOfficialRole').innerHTML = '<option value="">Choose a role</option>' +
        roles.filter(r => !['student','admin','vc','chancellor'].includes(r.role_key)).map(r =>
          '<option value="' + esc(r.role_key) + '">' + esc(r.display_name) + '</option>').join('');
      $('mclassNewOfficialRole').innerHTML = '<option value="">Choose an official position</option>' +
        roles.filter(r => !['student','admin','vc','chancellor'].includes(r.role_key)).map(r =>
          '<option value="' + esc(r.role_key) + '">' + esc(r.display_name) + '</option>').join('');
      $('mclassOfficialFaculty').innerHTML = '<option value="">Institution-wide / not assigned</option>' +
        faculties.map(f => '<option value="' + esc(f.id) + '">' + esc(f.name) + '</option>').join('');
      $('mclassDepartmentFaculty').innerHTML = '<option value="">Choose faculty</option>' +
        faculties.map(f => '<option value="' + esc(f.id) + '">' + esc(f.name) + '</option>').join('');
      $('mclassNewOfficialFaculty').innerHTML = '<option value="">Institution-wide / not assigned</option>' +
        faculties.map(f => '<option value="' + esc(f.id) + '">' + esc(f.name) + '</option>').join('');
      refreshNewOfficialDepartments();
      applyNewOfficialScopeRules();
      refreshDepartmentChoices();
      applyRoleScopeRules();
      $('mclassOfficialsAssignments').innerHTML = assignments.length ? '<table style="width:100%;border-collapse:collapse"><thead><tr>' +
        '<th>Official</th><th>Role</th><th>Faculty / Department</th><th>Status</th><th>Action</th></tr></thead><tbody>' +
        assignments.map(a => {
          const u = users.find(x => x.id === a.user_id) || {};
          const r = roles.find(x => x.role_key === a.role_key) || { display_name: a.role_key };
          const f = faculties.find(x => x.id === a.faculty_id);
          const d = departments.find(x => x.id === a.department_id);
          const scope = [f && f.name, d && d.name].filter(Boolean).join(' / ') || 'Institution-wide';
          const action = a.status === 'active'
            ? '<button class="btn btn-red" data-end-role="' + esc(a.id) + '" data-end-status="retired">Retire role</button> ' +
              '<button class="btn btn-yellow" data-end-role="' + esc(a.id) + '" data-end-status="inactive">Deactivate</button>'
            : '<button class="btn btn-green" data-reactivate-role="' + esc(a.id) + '">Reactivate</button>';
          return '<tr><td>' + esc(u.name || u.reg_no || 'Unknown') + '<br><small>' + esc(u.reg_no || '') + '</small></td>' +
            '<td>' + esc(r.display_name) + (a.is_primary ? ' ★' : '') + '</td><td>' + esc(scope) + '</td>' +
            '<td>' + esc(a.status) + '</td><td>' + action + '</td></tr>';
        }).join('') + '</tbody></table>' : '<p>No role assignments found.</p>';
      renderWorkflowCoverage(faculties, users, assignments);
      $('mclassOfficialsAssignments').querySelectorAll('[data-end-role]').forEach(btn =>
        btn.addEventListener('click', () => endAssignment(btn.dataset.endRole, btn.dataset.endStatus)));
      $('mclassOfficialsAssignments').querySelectorAll('[data-reactivate-role]').forEach(btn =>
        btn.addEventListener('click', () => reactivateAssignment(btn.dataset.reactivateRole)));
      $('mclassOfficialsHistory').innerHTML = history.length
        ? '<table style="width:100%;border-collapse:collapse"><thead><tr><th>Date</th><th>Official</th><th>Role</th><th>Event</th><th>Status change</th><th>Scope</th></tr></thead><tbody>' +
          history.map(h => {
            const u = users.find(x => x.id === h.user_id) || {};
            const r = roles.find(x => x.role_key === h.role_key) || { display_name: h.role_key };
            const f = faculties.find(x => x.id === h.faculty_id);
            const d = departments.find(x => x.id === h.department_id);
            const scope = [f && f.name, d && d.name].filter(Boolean).join(' / ') || 'Institution-wide';
            return '<tr><td>' + esc(new Date(h.changed_at).toLocaleString()) + '</td><td>' +
              esc(u.name || u.reg_no || 'Unknown') + '</td><td>' + esc(r.display_name) +
              '</td><td>' + esc(h.event_type) + '</td><td>' +
              esc((h.previous_status || '—') + ' → ' + h.new_status) + '</td><td>' + esc(scope) + '</td></tr>';
          }).join('') + '</tbody></table>'
        : '<p>No lifecycle events recorded yet.</p>';
      statusMessage('Loaded ' + users.filter(u => u.role !== 'student').length + ' official accounts, ' + assignments.length + ' role records and ' + history.length + ' history events.');
    } catch (error) {
      statusMessage('Could not load Officials Management. Apply the officials-management SQL migration first. ' + (error.message || error), true);
    }
  }

  function renderWorkflowCoverage(faculties, users, assignments) {
    const host = $('mclassWorkflowCoverage');
    if (!host) return;
    const active = assignments.filter(a => a.status === 'active');
    const person = assignment => {
      const u = users.find(x => x.id === assignment.user_id) || {};
      return esc(u.name || u.reg_no || 'Account unavailable');
    };
    const cell = (role, facultyId) => {
      const matches = active.filter(a => a.role_key === role && a.faculty_id === facultyId);
      if (!matches.length) return '<span style="color:#b91c1c;font-weight:700">NOT ASSIGNED</span>';
      return '<span style="color:#166534;font-weight:700">ASSIGNED</span><br><small>' + matches.map(person).join(', ') + '</small>';
    };
    const departmentRows = [];
    faculties.forEach(f => {
      const deps = (window.mclassOfficialsCache.departments || []).filter(d => d.faculty_id === f.id);
      if (!deps.length) departmentRows.push('<tr><td>' + esc(f.name) + '</td><td>—</td><td><span style="color:#b91c1c;font-weight:700">NO DEPARTMENTS</span></td></tr>');
      deps.forEach(d => {
        const matches = active.filter(a => a.role_key === 'hod' && a.faculty_id === f.id && a.department_id === d.id);
        const status = !matches.length ? '<span style="color:#b91c1c;font-weight:700">NOT ASSIGNED</span>' :
          matches.length > 1 ? '<span style="color:#b45309;font-weight:700">MULTIPLE ACTIVE HODs</span><br><small>' + matches.map(person).join(', ') + '</small>' :
          '<span style="color:#166534;font-weight:700">ASSIGNED</span><br><small>' + person(matches[0]) + '</small>';
        departmentRows.push('<tr><td>' + esc(f.name) + '</td><td>' + esc(d.name) + '</td><td>' + status + '</td></tr>');
      });
    });
    const centralCell = role => {
      const matches = active.filter(a => a.role_key === role && !a.faculty_id && !a.department_id);
      return matches.length ? '<span style="color:#166534;font-weight:700">ASSIGNED</span><br><small>' +
        matches.map(person).join(', ') + '</small>' :
        '<span style="color:#b91c1c;font-weight:700">NOT ASSIGNED</span>';
    };
    const rows = faculties.map(f => '<tr><td>' + esc(f.name) + '</td>' +
      '<td>' + cell('dean', f.id) + '</td>' +
      '<td>' + cell('faculty_registrar', f.id) + '</td></tr>').join('');
    const admissions = active.filter(a => a.role_key === 'admissions_officer');
    host.innerHTML = '<div style="padding:10px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;margin-bottom:10px"><b>Central approval offices</b><table><thead><tr><th>Admissions Officer</th><th>Librarian</th><th>Academic Registrar</th></tr></thead><tbody><tr><td>' +
      (admissions.length ? '<span style="color:#166534;font-weight:700">ASSIGNED</span><br><small>' + admissions.map(person).join(', ') + '</small>' : '<span style="color:#b91c1c;font-weight:700">NOT ASSIGNED</span>') +
      '</td><td>' + centralCell('librarian') + '</td><td>' + centralCell('academic_registrar') +
      '</td></tr></tbody></table></div>' +
      '<div style="padding:10px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;margin-bottom:10px"><b>Institution-wide oversight offices</b><table><thead><tr><th>DVC Academic Affairs</th><th>DVC Finance Administration</th><th>Vice Chancellor</th><th>Chancellor</th></tr></thead><tbody><tr>' +
      '<td>' + centralCell('dvc_academic') + '</td><td>' + centralCell('dvc_finance_admin') +
      '</td><td>' + centralCell('vc') + '</td><td>' + centralCell('chancellor') +
      '</td></tr></tbody></table><small>Assignment status only; this panel does not grant operational permissions or change approval routing.</small></div>' +
      '<div style="padding:10px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;margin-bottom:10px"><b>Central administration and advisory offices</b><table><thead><tr><th>University Secretary</th><th>Human Resources Director</th><th>Procurement Officer</th><th>Legal Counsel</th></tr></thead><tbody><tr>' +
      '<td>' + centralCell('university_secretary') + '</td><td>' + centralCell('hr_director') +
      '</td><td>' + centralCell('procurement_officer') + '</td><td>' + centralCell('legal_counsel') +
      '</td></tr></tbody></table><small>Assignment status only; operational access remains governed by each role's separately defined permissions.</small></div>' +
      (faculties.length ? '<table><thead><tr><th>Faculty</th><th>Dean</th><th>Faculty Registrar</th></tr></thead><tbody>' + rows + '</tbody></table>' +
        '<h4>Department-level HOD coverage</h4><table><thead><tr><th>Faculty</th><th>Department</th><th>Head of Department</th></tr></thead><tbody>' + departmentRows.join('') + '</tbody></table>' :
        '<p>No active faculties are registered yet. Add faculties before assigning faculty-based officials.</p>') +
      '<p style="font-size:11px;color:#92400e;margin-top:8px">Each department must have exactly one active HOD assignment before requests for its programmes can be submitted. Dean and Faculty Registrar assignments remain faculty-scoped.</p>';
  }

  async function changeOfficialLogin(action) {
    if (!isMainAdmin()) return alert('Only Main Admin can manage official login access.');
    const id = $('mclassAccountLifecycleUser').value;
    if (!id) return alert('Choose an official account first.');
    const verb = action === 'deactivate' ? 'suspend' : 'restore';
    if (!confirm('Are you sure you want to ' + verb + ' this official login? Their account and institutional history will be preserved.')) return;
    try {
      const result = await callFn('admin-users', { action, id });
      if (!result || !result.ok) throw new Error(result && result.message || 'Request failed');
      statusMessage(result.message || 'Official login updated.');
      alert(result.message || 'Official login updated.');
    } catch (error) {
      statusMessage('Could not update official login: ' + (error.message || error), true);
      alert('Could not update official login: ' + (error.message || error));
    }
  }

  function refreshNewOfficialDepartments() {
    const cache = window.mclassOfficialsCache || { departments: [] };
    const facultyId = $('mclassNewOfficialFaculty') && $('mclassNewOfficialFaculty').value;
    const choices = (cache.departments || []).filter(d => d.faculty_id === facultyId);
    if ($('mclassNewOfficialDepartment')) $('mclassNewOfficialDepartment').innerHTML =
      '<option value="">Not assigned</option>' + choices.map(d =>
        '<option value="' + esc(d.id) + '">' + esc(d.name) + '</option>').join('');
  }

  function applyNewOfficialScopeRules() {
    const roleKey = $('mclassNewOfficialRole') && $('mclassNewOfficialRole').value;
    const faculty = $('mclassNewOfficialFaculty'), department = $('mclassNewOfficialDepartment');
    if (!faculty || !department) return;
    const institutionWide = ['academic_registrar','admissions_officer','librarian','bursar','dvc_academic','dvc_finance_admin','vc','chancellor','university_secretary','hr_director','procurement_officer','legal_counsel'].includes(roleKey);
    const facultyOnly = ['dean','faculty_registrar'].includes(roleKey);
    const isHod = roleKey === 'hod';
    faculty.disabled = institutionWide;
    department.disabled = institutionWide || facultyOnly || !faculty.value;
    faculty.required = facultyOnly || isHod;
    department.required = isHod;
    if (institutionWide) { faculty.value = ''; department.value = ''; }
    if (facultyOnly || !isHod) department.value = '';
    refreshNewOfficialDepartments();
  }

  async function createOfficial() {
    if (!isMainAdmin()) return alert('Only Main Admin can register officials.');
    const name = $('mclassNewOfficialName').value.trim();
    const reg = $('mclassNewOfficialReg').value.trim();
    const email = $('mclassNewOfficialEmail').value.trim();
    const password = $('mclassNewOfficialPassword').value;
    const role = $('mclassNewOfficialRole').value;
    const facultyId = $('mclassNewOfficialFaculty').value || null;
    const departmentId = $('mclassNewOfficialDepartment').value || null;
    if (!name || !reg || !email || !password || !role) return alert('Complete the official name, Staff ID, email, password and position.');
    if (password.length < 4) return alert('The temporary password must contain at least 4 characters.');
    if (departmentId && !facultyId) return alert('Choose a faculty before choosing a department.');
    if (['dean','faculty_registrar'].includes(role) && (!facultyId || departmentId)) return alert('This position must be assigned to one faculty only.');
    if (role === 'hod' && (!facultyId || !departmentId)) return alert('A Head of Department must be assigned to a specific faculty and department.');
    if (['academic_registrar','admissions_officer','librarian','bursar','dvc_academic','dvc_finance_admin','vc','chancellor','university_secretary','hr_director','procurement_officer','legal_counsel'].includes(role) && (facultyId || departmentId)) return alert('This position is institution-wide and must not have a faculty or department.');
    const btn = $('mclassCreateOfficial');
    btn.disabled = true;
    statusMessage('Creating official account…');
    try {
      const result = await callFn('admin-users', {
        action: 'create',
        user: { reg_no: reg, name, email, password, role, course_group: 'Staff',
          faculty_id: facultyId, department_id: departmentId }
      });
      if (!result || !result.ok) throw new Error(result && result.message || 'Account creation failed');
      $('mclassNewOfficialName').value = '';
      $('mclassNewOfficialReg').value = '';
      $('mclassNewOfficialEmail').value = '';
      $('mclassNewOfficialPassword').value = '';
      $('mclassNewOfficialRole').value = '';
      $('mclassNewOfficialFaculty').value = '';
      refreshNewOfficialDepartments();
      statusMessage(result.message || 'Official account created.');
      await loadOfficialsManagement();
      alert('Official account created successfully. The staff login ID is ' + reg + '.');
    } catch (error) {
      statusMessage('Could not create official account: ' + (error.message || error), true);
      alert('Could not create official account: ' + (error.message || error));
    } finally {
      btn.disabled = false;
    }
  }

  function applyRoleScopeRules() {
    const roleKey = $('mclassOfficialRole') && $('mclassOfficialRole').value;
    const faculty = $('mclassOfficialFaculty'), department = $('mclassOfficialDepartment');
    if (!faculty || !department) return;
    const institutionWide = ['academic_registrar','admissions_officer','librarian','bursar','dvc_academic','dvc_finance_admin','vc','chancellor','university_secretary','hr_director','procurement_officer','legal_counsel'].includes(roleKey);
    const facultyOnly = ['dean','faculty_registrar'].includes(roleKey);
    const isHod = roleKey === 'hod';
    faculty.disabled = institutionWide;
    department.disabled = institutionWide || facultyOnly || !isHod && !faculty.value;
    faculty.required = facultyOnly || isHod;
    department.required = isHod;
    if (institutionWide) { faculty.value = ''; department.value = ''; }
    if (facultyOnly || !isHod) department.value = '';
    refreshDepartmentChoices();
  }

  function refreshDepartmentChoices() {
    const cache = window.mclassOfficialsCache || { departments: [] };
    const facultyId = $('mclassOfficialFaculty') && $('mclassOfficialFaculty').value;
    const choices = (cache.departments || []).filter(d => d.faculty_id === facultyId);
    if ($('mclassOfficialDepartment')) $('mclassOfficialDepartment').innerHTML =
      '<option value="">Not assigned</option>' + choices.map(d =>
        '<option value="' + esc(d.id) + '">' + esc(d.name) + '</option>').join('');
  }

  async function assignRole() {
    if (!isMainAdmin()) return alert('Only Main Admin can manage official role assignments.');
    const userId = $('mclassOfficialUser').value, roleKey = $('mclassOfficialRole').value;
    if (!userId || !roleKey) return alert('Choose an existing official account and a role.');
    const cache = window.mclassOfficialsCache || { assignments: [] };
    const user = cache.users.find(u => u.id === userId);
    if (!user || user.role === 'student') return alert('Choose an official account, not a student account.');
    const facultyId = $('mclassOfficialFaculty').value || null;
    const departmentId = $('mclassOfficialDepartment').value || null;
    if (departmentId && !facultyId) return alert('Choose the faculty before assigning a department.');
    if (['dean','faculty_registrar'].includes(roleKey) && (!facultyId || departmentId)) return alert('This role must be assigned to one faculty only.');
    if (roleKey === 'hod' && (!facultyId || !departmentId)) return alert('A Head of Department must be assigned to a specific faculty and department.');
    if (['academic_registrar','admissions_officer','librarian','bursar','dvc_academic','dvc_finance_admin','vc','chancellor','university_secretary','hr_director','procurement_officer','legal_counsel'].includes(roleKey) && (facultyId || departmentId)) return alert('This role is institution-wide and must not have a faculty or department.');
    const activePrimary = cache.assignments.some(a => a.user_id === userId && a.status === 'active' && a.is_primary);
    const makePrimary = $('mclassOfficialPrimary').checked || !activePrimary;
    statusMessage('Saving role assignment…');
    const result = await sup.rpc('mclass_assign_official_role', {
      p_user_id: userId,
      p_role_key: roleKey,
      p_faculty_id: facultyId,
      p_department_id: departmentId,
      p_is_primary: makePrimary
    });
    if (result.error) return statusMessage(result.error.message, true);
    $('mclassOfficialPrimary').checked = false;
    statusMessage('Role assigned. The official now has this explicitly assigned role.');
    await loadOfficialsManagement();
  }

  async function addFaculty() {
    if (!isMainAdmin()) return;
    const name = $('mclassFacultyName').value.trim(), code = $('mclassFacultyCode').value.trim() || null;
    if (!name) return alert('Enter a faculty name.');
    const result = await sup.from('mclass_faculties').insert([{ name, code }]);
    if (result.error) return statusMessage(result.error.message, true);
    $('mclassFacultyName').value = ''; $('mclassFacultyCode').value = '';
    await loadOfficialsManagement();
  }

  async function addDepartment() {
    if (!isMainAdmin()) return;
    const faculty_id = $('mclassDepartmentFaculty').value;
    const name = $('mclassDepartmentName').value.trim(), code = $('mclassDepartmentCode').value.trim() || null;
    if (!faculty_id || !name) return alert('Choose a faculty and enter the department name.');
    const result = await sup.from('mclass_departments').insert([{ faculty_id, name, code }]);
    if (result.error) return statusMessage(result.error.message, true);
    $('mclassDepartmentName').value = ''; $('mclassDepartmentCode').value = '';
    await loadOfficialsManagement();
  }

  async function endAssignment(id, status) {
    if (!isMainAdmin()) return;
    const label = status === 'retired' ? 'retire' : 'deactivate';
    if (!confirm('Are you sure you want to ' + label + ' this role assignment? Its history will be preserved.')) return;
    const result = await sup.rpc('mclass_end_official_role', {
      p_assignment_id: id,
      p_status: status
    });
    if (result.error) return statusMessage(result.error.message, true);
    await loadOfficialsManagement();
  }

  async function reactivateAssignment(id) {
    if (!isMainAdmin()) return;
    if (!confirm('Reactivate this role assignment?')) return;
    const result = await sup.rpc('mclass_reactivate_official_role', {
      p_assignment_id: id
    });
    if (result.error) return statusMessage(result.error.message, true);
    await loadOfficialsManagement();
  }

  window.loadOfficialsManagement = loadOfficialsManagement;
  window.buildOfficialsManagement = panel;
  const previousInit = window.init;
  if (typeof previousInit === 'function') {
    window.init = async function () {
      const result = await previousInit.apply(this, arguments);
      if (isMainAdmin()) panel();
      return result;
    };
  } else {
    document.addEventListener('DOMContentLoaded', panel);
  }
})();