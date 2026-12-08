/* Users: list for users.view, full management for users.manage. */
App.ready((me) => {
  const { esc, icon, can, ROLES, forms } = App;
  const $ = (id) => document.getElementById(id);
  const canManage = can('users.manage');
  const p = App.params();
  const state = { q: p.get('q') || '', role: p.get('role') || '', status: p.get('status') || '', sort: 'name', dir: 'asc', page: 1 };
  const pageSize = App.getPrefs(me.id).pageSize;

  $('search-icon').outerHTML = icon('search');
  $('f-role').innerHTML = `<option value="">Any role</option>${Object.entries(ROLES).map(([k, r]) => `<option value="${k}">${r.label}</option>`).join('')}`;
  $('q').value = state.q;
  $('f-role').value = state.role;
  $('f-state').value = state.status;
  let tmr;
  $('q').addEventListener('input', () => { clearTimeout(tmr); tmr = setTimeout(() => { state.q = $('q').value.trim(); state.page = 1; render(); }, 200); });
  $('f-role').addEventListener('change', () => { state.role = $('f-role').value; state.page = 1; render(); });
  $('f-state').addEventListener('change', () => { state.status = $('f-state').value; state.page = 1; render(); });

  $('export-users').innerHTML = `${icon('download')}Export CSV`;
  $('export-users').addEventListener('click', () => {
    const rows = filtered();
    App.downloadCSV(`users-${App.dayISO()}.csv`, [['ID', 'Name', 'Email', 'Role', 'Status', 'Last sign-in', 'Joined'], ...rows.map((u) => [u.id, u.name, u.email, ROLES[u.role].label, u.status, u.lastLogin || '', u.createdAt])]);
    App.audit('user.export', `Exported ${rows.length} users to CSV`);
    App.toast(`Exported ${rows.length} users`);
  });

  if (canManage) {
    $('new-user-btn').innerHTML = `${icon('plus')}Add user`;
    $('new-user-btn').hidden = false;
    $('new-user-btn').addEventListener('click', () => openForm());
  } else {
    $('th-actions').remove();
    $('users-sub').textContent = 'Everyone with access to Checkpoint. You have read-only access.';
    $('readonly-note').innerHTML = `<div class="alert alert-info" data-testid="users-readonly-note">${icon('lock')}<span>You can view users but only admins can add, edit or remove them.</span></div>`;
  }

  App.sortableHeaders($('users-table'), state, () => render());

  const activeAdmins = () => App.db.users().filter((u) => u.role === 'admin' && u.status === 'active');

  function filtered() {
    const q = state.q.toLowerCase();
    const key = { name: (u) => u.name.toLowerCase(), role: (u) => Object.keys(ROLES).indexOf(u.role), status: (u) => u.status, lastLogin: (u) => u.lastLogin || '', createdAt: (u) => u.createdAt }[state.sort];
    const dir = state.dir === 'asc' ? 1 : -1;
    return App.db.users()
      .filter((u) => (!q || `${u.name} ${u.email}`.toLowerCase().includes(q)) && (!state.role || u.role === state.role) && (!state.status || u.status === state.status))
      .sort((a, b) => (key(a) > key(b) ? dir : key(a) < key(b) ? -dir : 0));
  }

  function render() {
    const list = filtered();
    const pg = App.paginate(list, state.page, pageSize);
    state.page = pg.page;
    $('users-body').innerHTML = pg.items.map((u) => {
      const self = u.id === me.id;
      return `
      <tr data-id="${u.id}" data-testid="user-row">
        <td>
          <span class="person">${App.avatar(u)}<span>
            <strong data-testid="user-name">${esc(u.name)}</strong>${self ? ' <span class="muted small">(you)</span>' : ''}
            <div class="muted small" data-testid="user-email">${esc(u.email)}</div>
          </span></span>
        </td>
        <td>${App.roleBadge(u.role)}</td>
        <td><span class="state-${u.status}" data-testid="user-status">${u.status === 'active' ? 'Active' : 'Disabled'}</span></td>
        <td class="nowrap muted" title="${App.fmtDateTime(u.lastLogin)}">${u.lastLogin ? App.timeAgo(u.lastLogin) : 'Never'}</td>
        <td class="nowrap muted">${App.fmtDate(u.createdAt)}</td>
        ${canManage ? `
        <td class="col-actions">
          <button type="button" class="icon-btn" data-act="edit" aria-label="Edit ${esc(u.name)}" title="Edit" data-testid="user-edit">${icon('edit')}</button>
          <button type="button" class="icon-btn" data-act="reset" aria-label="Reset password for ${esc(u.name)}" title="Reset password" data-testid="user-reset-password">${icon('key')}</button>
          <button type="button" class="icon-btn" data-act="toggle" ${self ? 'disabled title="You cannot disable yourself"' : `title="${u.status === 'active' ? 'Disable' : 'Enable'}"`} aria-label="${u.status === 'active' ? 'Disable' : 'Enable'} ${esc(u.name)}" data-testid="user-toggle-status">${icon(u.status === 'active' ? 'lock' : 'check')}</button>
          <button type="button" class="icon-btn danger" data-act="delete" ${self ? 'disabled title="You cannot delete yourself"' : 'title="Delete"'} aria-label="Delete ${esc(u.name)}" data-testid="user-delete">${icon('trash')}</button>
        </td>` : ''}
      </tr>`;
    }).join('');
    $('users-empty').hidden = list.length > 0;
    $('users-empty').innerHTML = `${icon('users')}<h3>No users found</h3><p>Try a different search or filter.</p>`;
    $('users-table').hidden = list.length === 0;
    App.renderPager($('pager'), pg, (n) => { state.page = n; render(); });
  }

  $('users-body').addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-act]');
    if (!btn || btn.disabled) return;
    const u = App.db.user(btn.closest('tr').dataset.id);
    if (!u) return;
    try {
      App.assertCan('users.manage');
      if (btn.dataset.act === 'edit') openForm(u);
      if (btn.dataset.act === 'reset') await resetPassword(u);
      if (btn.dataset.act === 'toggle') await toggleStatus(u);
      if (btn.dataset.act === 'delete') await removeUser(u);
    } catch (err) { App.toast(err.message, 'error'); }
  });

  function saveUser(id, patch) {
    const users = App.db.users();
    const u = users.find((x) => x.id === id);
    Object.assign(u, patch);
    App.db.saveUsers(users);
    return u;
  }

  function openForm(user = null) {
    const isNew = !user;
    const u = user || { name: '', email: '', role: 'member', status: 'active' };
    const self = !isNew && u.id === me.id;
    App.formDialog({
      title: isNew ? 'Add user' : `Edit ${u.name}`,
      submitText: isNew ? 'Add user' : 'Save changes',
      testid: 'user-dialog',
      body: `
        <div class="field"><label for="uf-name">Full name</label><input id="uf-name" maxlength="60" value="${esc(u.name)}" data-testid="user-form-name"></div>
        <div class="field"><label for="uf-email">Email</label><input id="uf-email" type="email" value="${esc(u.email)}" data-testid="user-form-email"></div>
        <div class="field-row">
          <div class="field">
            <label for="uf-role">Role</label>
            <select id="uf-role" ${self ? 'disabled' : ''} data-testid="user-form-role">${Object.entries(ROLES).map(([k, r]) => `<option value="${k}" ${k === u.role ? 'selected' : ''}>${r.label}</option>`).join('')}</select>
            ${self ? '<p class="hint">You cannot change your own role.</p>' : ''}
          </div>
          <div class="field">
            <label for="uf-status">Status</label>
            <select id="uf-status" ${self ? 'disabled' : ''} data-testid="user-form-status"><option value="active" ${u.status === 'active' ? 'selected' : ''}>Active</option><option value="disabled" ${u.status === 'disabled' ? 'selected' : ''}>Disabled</option></select>
          </div>
        </div>
        <p class="hint" id="uf-role-desc" style="margin-top:-6px">${esc(ROLES[u.role].description)}</p>
        ${isNew ? `<div class="field" style="margin-top:16px"><label for="uf-password">Temporary password</label><input id="uf-password" type="text" autocomplete="off" data-testid="user-form-password"><p class="hint">Share it with the user. They can change it on their profile page.</p></div>` : ''}`,
      onSubmit: (form) => {
        forms.clear(form);
        const f = (id) => form.querySelector(id);
        const name = f('#uf-name').value.trim();
        const email = f('#uf-email').value.trim().toLowerCase();
        const role = f('#uf-role').value;
        const status = f('#uf-status').value;
        let ok = true;
        if (name.length < 2) ok = forms.setError(f('#uf-name'), name ? 'Name must be at least 2 characters.' : 'Name is required.') && ok;
        if (!email) ok = forms.setError(f('#uf-email'), 'Email is required.') && ok;
        else if (!App.validEmail(email)) ok = forms.setError(f('#uf-email'), 'Enter a valid email address.') && ok;
        else {
          const other = App.db.userByEmail(email);
          if (other && other.id !== u.id) ok = forms.setError(f('#uf-email'), 'Another user already has this email.') && ok;
        }
        if (isNew) {
          const pw = f('#uf-password').value;
          const issues = App.passwordIssues(pw);
          if (!pw) ok = forms.setError(f('#uf-password'), 'Password is required.') && ok;
          else if (issues.length) ok = forms.setError(f('#uf-password'), `Password needs ${issues.join(', ')}.`) && ok;
        }
        if (!isNew && u.role === 'admin' && u.status === 'active' && (role !== 'admin' || status !== 'active') && activeAdmins().length <= 1) {
          App.toast('There must be at least one active admin.', 'error');
          ok = false;
        }
        if (!ok) { forms.focusFirstError(form); return false; }

        if (isNew) {
          const users = App.db.users();
          const nu = { id: App.db.nextUserId(users), name, email, password: f('#uf-password').value, role, status, hue: Math.floor(Math.random() * 360), createdAt: App.nowISO(), lastLogin: null };
          users.push(nu);
          App.db.saveUsers(users);
          App.audit('user.create', `Created ${name} <${email}> as ${ROLES[role].label}`);
          App.toast(`${name} added`);
        } else {
          const changes = [];
          if (u.name !== name) changes.push(`name to "${name}"`);
          if (u.email !== email) changes.push(`email to ${email}`);
          if (!self && u.role !== role) changes.push(`role from ${ROLES[u.role].label} to ${ROLES[role].label}`);
          if (!self && u.status !== status) changes.push(`status to ${status}`);
          if (!changes.length) { App.toast('No changes to save', 'info'); return true; }
          saveUser(u.id, self ? { name, email } : { name, email, role, status });
          App.audit(changes.some((c) => c.startsWith('role')) ? 'user.role_change' : 'user.update', `Updated ${u.name}: ${changes.join(', ')}`);
          if (!self && u.role !== role) App.notify(u.id, `Your role was changed to ${ROLES[role].label} by ${me.name}`, 'profile.html');
          App.toast(`${name} updated`);
          if (self) { renderShellName(name); }
        }
        render();
        return true;
      },
    });
    const roleSel = document.getElementById('uf-role');
    roleSel.addEventListener('change', () => { document.getElementById('uf-role-desc').textContent = ROLES[roleSel.value].description; });
  }

  function renderShellName(name) {
    const el = document.querySelector('[data-testid="current-user-name"]');
    if (el) el.textContent = name;
  }

  async function resetPassword(u) {
    if (!(await App.confirmDialog({ title: `Reset password for ${u.name}?`, message: 'Their current password will stop working right away.', confirmText: 'Reset password' }))) return;
    const temp = `Temp@${Math.floor(1000 + Math.random() * 9000)}`;
    saveUser(u.id, { password: temp });
    App.audit('user.password_reset', `Reset password for ${u.name}`);
    App.formDialog({
      title: 'Password reset',
      submitText: 'Done',
      testid: 'temp-password-dialog',
      body: `<p>Share this temporary password with <strong>${esc(u.name)}</strong>:</p><p style="margin-top:12px"><code style="font-size:1.1rem" data-testid="temp-password">${temp}</code></p>`,
      onSubmit: () => true,
    });
  }

  async function toggleStatus(u) {
    const disabling = u.status === 'active';
    if (disabling && u.role === 'admin' && activeAdmins().length <= 1) { App.toast('There must be at least one active admin.', 'error'); return; }
    const ok = await App.confirmDialog({
      title: `${disabling ? 'Disable' : 'Enable'} ${u.name}?`,
      message: disabling ? 'They will be signed out and cannot sign in until enabled again.' : 'They will be able to sign in again.',
      confirmText: disabling ? 'Disable user' : 'Enable user',
      danger: disabling,
    });
    if (!ok) return;
    saveUser(u.id, { status: disabling ? 'disabled' : 'active' });
    App.audit(disabling ? 'user.disable' : 'user.enable', `${disabling ? 'Disabled' : 'Enabled'} ${u.name}`);
    App.toast(`${u.name} ${disabling ? 'disabled' : 'enabled'}`);
    render();
  }

  async function removeUser(u) {
    if (u.role === 'admin' && u.status === 'active' && activeAdmins().length <= 1) { App.toast('You cannot delete the last active admin.', 'error'); return; }
    const owned = App.db.tasks().filter((x) => x.assigneeId === u.id).length;
    const ok = await App.confirmDialog({
      title: `Delete ${u.name}?`,
      message: `This permanently removes the account.${owned ? ` ${owned} assigned task${owned === 1 ? '' : 's'} will become unassigned.` : ''}`,
      confirmText: 'Delete user',
      danger: true,
    });
    if (!ok) return;
    App.db.saveUsers(App.db.users().filter((x) => x.id !== u.id));
    App.db.saveTasks(App.db.tasks().map((x) => (x.assigneeId === u.id ? { ...x, assigneeId: null } : x)));
    App.audit('user.delete', `Deleted ${u.name} <${u.email}>`);
    App.toast(`${u.name} deleted`);
    render();
  }

  render();
  if (p.get('new') === '1' && canManage) openForm();
});
