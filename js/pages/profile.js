/* Profile: personal details, password change, effective permissions. */
App.ready((me) => {
  const { esc, icon, forms } = App;
  const $ = (id) => document.getElementById(id);

  function renderHead(u) {
    $('profile-head').innerHTML = `
      <div style="display:flex;align-items:center;gap:16px;flex-wrap:wrap">
        ${App.avatar(u, 'avatar-lg')}
        <div style="flex:1;min-width:200px">
          <h2 style="font-size:1.3rem" data-testid="profile-display-name">${esc(u.name)}</h2>
          <div class="muted" data-testid="profile-display-email">${esc(u.email)}</div>
          <div style="margin-top:6px">${App.roleBadge(u.role)}</div>
        </div>
        <dl class="kv" style="grid-template-columns:auto auto">
          <dt>Member since</dt><dd>${App.fmtDate(u.createdAt)}</dd>
          <dt>Last sign-in</dt><dd>${App.fmtDateTime(u.lastLogin)}</dd>
        </dl>
      </div>`;
  }
  renderHead(me);

  // Effective permissions
  const mine = App.permsFor(me.role);
  $('perm-count').textContent = `${mine.length} of ${App.PERMISSIONS.length}`;
  $('perm-list').innerHTML = App.PERMISSIONS.map((p) => {
    const yes = mine.includes(p.key);
    return `<li data-testid="perm-${p.key}" data-allowed="${yes}"><span class="${yes ? 'yes' : 'no'}">${icon(yes ? 'check' : 'x')}</span><span class="${yes ? '' : 'muted'}">${esc(p.label)}</span><span class="sr-only">${yes ? 'allowed' : 'not allowed'}</span></li>`;
  }).join('');

  // Personal details
  const pf = $('profile-form');
  $('p-name').value = me.name;
  $('p-email').value = me.email;
  pf.addEventListener('submit', (e) => {
    e.preventDefault();
    forms.clear(pf);
    const name = $('p-name').value.trim();
    const email = $('p-email').value.trim().toLowerCase();
    let ok = true;
    if (name.length < 2) ok = forms.setError($('p-name'), name ? 'Name must be at least 2 characters.' : 'Name is required.') && ok;
    if (!email) ok = forms.setError($('p-email'), 'Email is required.') && ok;
    else if (!App.validEmail(email)) ok = forms.setError($('p-email'), 'Enter a valid email address.') && ok;
    else {
      const other = App.db.userByEmail(email);
      if (other && other.id !== me.id) ok = forms.setError($('p-email'), 'Another account already uses this email.') && ok;
    }
    if (!ok) { forms.focusFirstError(pf); return; }
    const users = App.db.users();
    const u = users.find((x) => x.id === me.id);
    if (u.name === name && u.email === email) { App.toast('No changes to save', 'info'); return; }
    Object.assign(u, { name, email });
    App.db.saveUsers(users);
    App.audit('user.profile_update', 'Updated own profile', u);
    renderHead(u);
    document.querySelector('[data-testid="current-user-name"]').textContent = name;
    App.toast('Profile updated');
  });

  // Password
  const pw = $('password-form');
  $('pw-new').addEventListener('input', () => { $('strength').dataset.score = App.passwordStrength($('pw-new').value).score; });
  pw.addEventListener('submit', (e) => {
    e.preventDefault();
    forms.clear(pw);
    const u = App.db.user(me.id);
    const cur = $('pw-current').value;
    const next = $('pw-new').value;
    const conf = $('pw-confirm').value;
    let ok = true;
    if (!cur) ok = forms.setError($('pw-current'), 'Enter your current password.') && ok;
    else if (cur !== u.password) ok = forms.setError($('pw-current'), 'Current password is incorrect.') && ok;
    const issues = App.passwordIssues(next);
    if (!next) ok = forms.setError($('pw-new'), 'Enter a new password.') && ok;
    else if (issues.length) ok = forms.setError($('pw-new'), `Password needs ${issues.join(', ')}.`) && ok;
    else if (next === cur) ok = forms.setError($('pw-new'), 'New password must be different from the current one.') && ok;
    if (!conf) ok = forms.setError($('pw-confirm'), 'Confirm your new password.') && ok;
    else if (conf !== next) ok = forms.setError($('pw-confirm'), 'Passwords do not match.') && ok;
    if (!ok) { forms.focusFirstError(pw); return; }
    const users = App.db.users();
    users.find((x) => x.id === me.id).password = next;
    App.db.saveUsers(users);
    App.audit('user.password_change', 'Changed own password');
    pw.reset();
    $('strength').dataset.score = 0;
    App.toast('Password updated');
  });
});
