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

  // Replace the lecturer registration handler so no student course field is read or saved.
  window.addLecturer = async function () {
    if (!window.cur || window.cur.role !== 'admin') return alert('Only the Main Admin can register lecturers.');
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