/* Roles & permissions matrix (admin only). */
App.ready(() => {
  const { esc, ROLES, PERMISSIONS } = App;
  const $ = (id) => document.getElementById(id);
  const roles = Object.keys(ROLES);
  let saved = App.db.rolePerms();
  let draft = JSON.parse(JSON.stringify(saved));

  const dirty = () => JSON.stringify(saved) !== JSON.stringify(draft);

  function renderCards() {
    const users = App.db.users();
    $('role-cards').innerHTML = roles.map((r) => `
      <div class="card role-card" data-testid="role-card-${r}">
        <div class="row-between" style="margin:0">${App.roleBadge(r)}<span class="muted small">${((n) => `${n} user${n === 1 ? '' : 's'}`)(users.filter((u) => u.role === r).length)} · ${App.permsFor(r).length}/${PERMISSIONS.length} permissions</span></div>
        <p>${esc(ROLES[r].description)}</p>
      </div>`).join('');
  }

  function renderMatrix() {
    $('matrix-head').innerHTML = `<tr><th>Permission</th>${roles.map((r) => `<th>${ROLES[r].label}</th>`).join('')}</tr>`;
    let group = '';
    $('matrix-body').innerHTML = PERMISSIONS.map((p) => {
      const head = p.group !== group ? `<tr class="group-row"><td colspan="${roles.length + 1}">${esc((group = p.group))}</td></tr>` : '';
      return `${head}
        <tr data-perm="${p.key}">
          <td>${esc(p.label)}<div><code>${p.key}</code></div></td>
          ${roles.map((r) => {
            const locked = r === 'admin';
            const on = locked || (draft[r] || []).includes(p.key);
            return `<td><input type="checkbox" data-role="${r}" data-perm="${p.key}" ${on ? 'checked' : ''} ${locked ? 'disabled title="Admins always have every permission"' : ''} aria-label="${ROLES[r].label}: ${esc(p.label)}" data-testid="perm-${r}-${p.key}"></td>`;
          }).join('')}
        </tr>`;
    }).join('');
    $('save-perms').disabled = !dirty();
  }

  $('matrix-body').addEventListener('change', (e) => {
    const cb = e.target;
    if (!cb.dataset.role) return;
    const set = new Set(draft[cb.dataset.role] || []);
    if (cb.checked) set.add(cb.dataset.perm); else set.delete(cb.dataset.perm);
    draft[cb.dataset.role] = PERMISSIONS.map((p) => p.key).filter((k) => set.has(k));
    $('save-perms').disabled = !dirty();
  });

  $('save-perms').addEventListener('click', () => {
    const changes = [];
    roles.filter((r) => r !== 'admin').forEach((r) => {
      const before = new Set(saved[r] || []);
      const after = new Set(draft[r] || []);
      const added = [...after].filter((k) => !before.has(k));
      const removed = [...before].filter((k) => !after.has(k));
      if (added.length) changes.push(`${ROLES[r].label} +${added.join(', +')}`);
      if (removed.length) changes.push(`${ROLES[r].label} -${removed.join(', -')}`);
    });
    App.db.saveRolePerms(draft);
    saved = App.db.rolePerms();
    draft = JSON.parse(JSON.stringify(saved));
    App.audit('role.update', `Permissions changed: ${changes.join('; ')}`);
    App.toast('Permissions saved. They apply on each user\'s next page load.');
    renderCards();
    renderMatrix();
  });

  $('reset-perms').addEventListener('click', async () => {
    const ok = await App.confirmDialog({ title: 'Reset all permissions?', message: 'Every role goes back to its default permissions.', confirmText: 'Reset', danger: true });
    if (!ok) return;
    App.db.saveRolePerms(App.DEFAULT_ROLE_PERMS);
    saved = App.db.rolePerms();
    draft = JSON.parse(JSON.stringify(saved));
    App.audit('role.reset', 'Permissions reset to defaults');
    App.toast('Permissions reset to defaults');
    renderCards();
    renderMatrix();
  });

  window.addEventListener('beforeunload', (e) => { if (dirty()) { e.preventDefault(); e.returnValue = ''; } });

  renderCards();
  renderMatrix();
});
