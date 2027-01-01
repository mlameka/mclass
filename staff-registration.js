// MCLASS role-specific registration fields
// Course and tuition are student-only fields. Lecturer group assignment is retained
// because it determines the student groups a lecturer serves.
(function () {
  const courseField = document.getElementById('lc');
  if (courseField) courseField.remove();

  const groupField = document.getElementById('lgroups');
  if (groupField) {
    groupField.placeholder = 'Assigned teaching groups';
    const note = document.createElement('p');
    note.textContent = 'Assign the student groups this lecturer teaches. Course and tuition details are collected only for students.';
    note.style.cssText = 'font-size:11px;color:#475569;margin:4px 0 8px';
    groupField.insertAdjacentElement('beforebegin', note);
  }

  const bursarHeading = document.querySelector('#t-students h4');
  const bursarFields = ['bn', 'br2', 'bp', 'be'];
  bursarFields.forEach(id => {
    const field = document.getElementById(id);
    if (field) {
      if (id === 'br2') field.placeholder = 'Staff ID';
      if (id === 'bp') field.placeholder = 'Password';
    }
  });

  const staffPanel = document.getElementById('t-students');
  const bursarName = document.getElementById('bn');

  // Internal Auditor is a staff role, separate from student and lecturer registration.
  if (staffPanel && bursarName && !document.getElementById('internalAuditorRegistration')) {
    const card = document.createElement('div');
    card.id = 'internalAuditorRegistration';
    card.style.cssText = 'background:#fff7ed;padding:12px;border-radius:12px;border:2px solid #f97316;margin-bottom:12px';
    card.innerHTML = '<h4>🛡️ Register Internal Auditor</h4>' +
      '<input id="ian" placeholder="Full Name" style="width:100%;padding:9px;margin:4px 0;border-radius:6px;border:1px solid #cbd5e1">' +
      '<input id="iar" placeholder="Staff ID" style="width:100%;padding:9px;margin:4px 0;border-radius:6px;border:1px solid #cbd5e1">' +
      '<input id="iap" type="password" placeholder="Password" style="width:100%;padding:9px;margin:4px 0;border-radius:6px;border:1px solid #cbd5e1">' +
      '<input id="iae" type="email" placeholder="Official Email" style="width:100%;padding:9px;margin:4px 0;border-radius:6px;border:1px solid #cbd5e1">' +
      '<button class="btn btn-green" id="iaBtn" style="width:100%;padding:11px" type="button">Register Internal Auditor</button>' +
      '<p id="iaStatus" style="font-size:11px;font-weight:700;margin-top:6px"></p>';
    bursarName.closest('div').insertAdjacentElement('beforebegin', card);
    document.getElementById('iaBtn').addEventListener('click', function () { window.addInternalAuditor(); });
  }

  window.addInternalAuditor = async function () {
    if (!cur || !mclassHasRole('admin')) return alert('Only an assigned Main Admin can register an Internal Auditor.');
    const n = document.getElementById('ian').value.trim();
    const r = document.getElementById('iar').value.trim();
    const p = document.getElementById('iap').value;
    const e = document.getElementById('iae').value.trim();
    const status = document.getElementById('iaStatus');
    const btn = document.getElementById('iaBtn');
    if (!n || !r || !p || !e) return alert('Fill in the Internal Auditor name, Staff ID, password and official email.');
    btn.disabled = true;
    status.textContent = 'Registering Internal Auditor...';
    try {
      const rs = await callFn('admin-users', {
        action: 'create',
        user: { reg_no: r, name: n, password: p, email: e, course_group: 'Staff', role: 'internal_auditor' }
      });
      if (!rs.ok) {
        status.textContent = 'Registration failed: ' + (rs.message || 'The server rejected this staff role.');
        alert(status.textContent);
        return;
      }
      const params = {
        to_email: e, to_name: n, reg_no: r, password: p, groups: 'Staff',
        role: 'INTERNAL AUDITOR', name: n, email: e,
        subject: 'MCLASS INTERNAL AUDITOR - ' + r
      };
      await sendEmailJS(TEMPLATE_REG, params, status);
      status.textContent = 'Internal Auditor ' + r + ' registered successfully.';
      alert(status.textContent);
      loadAll(); loadHome();
    } catch (error) {
      status.textContent = 'Registration failed: ' + (error.message || error);
      alert(status.textContent);
    } finally {
      btn.disabled = false;
    }
  };

  // Replace the lecturer registration handler so no student course field is read or saved.
  window.addLecturer = async function () {
    if (!cur || !mclassHasRole('admin')) return alert('Only an assigned Main Admin can register lecturers.');
    const n = document.getElementById('ln').value.trim();
    const r = document.getElementById('lr2').value.trim();
    const g = document.getElementById('lgroups').value.trim();
    const p = document.getElementById('lp2').value;
    const e = document.getElementById('le').value.trim();
    if (!n || !r || !p || !e || !g) return alert('Fill in the lecturer name, Staff ID, assigned teaching groups, password and email.');
    const btn = document.getElementById('lecBtn');
    btn.disabled = true;
    try {
      const rs = await callFn('admin-users', {
        action: 'create',
        user: { reg_no: r, name: n, course_group: g, password: p, email: e, role: 'lecturer' }
      });
      if (!rs.ok) {
        alert('Register failed: ' + rs.message);
        return;
      }
      const params = {
        to_email: e, to_name: n, reg_no: r, password: p, groups: g,
        role: 'LECTURER', name: n, email: e, subject: 'MCLASS LECTURER - ' + r
      };
      await sendEmailJS(TEMPLATE_REG, params, document.getElementById('lecStatus'));
      alert('Lecturer ' + r + ' registered successfully.');
      loadAll(); loadGroups(); loadHome();
    } catch (error) {
      alert('Lecturer registration failed: ' + (error.message || error));
    } finally {
      btn.disabled = false;
    }
  };
})();