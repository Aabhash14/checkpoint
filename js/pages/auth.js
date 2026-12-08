/* Sign in, register and forgot-password pages. */
App.ready(() => {
  const { forms, icon, esc } = App;

  // Show / hide password buttons
  document.querySelectorAll('[data-toggle-password]').forEach((btn) => {
    const input = document.getElementById(btn.dataset.togglePassword);
    const paint = () => {
      const shown = input.type === 'text';
      btn.innerHTML = icon(shown ? 'lock' : 'eye');
      btn.setAttribute('aria-label', shown ? 'Hide password' : 'Show password');
      btn.setAttribute('aria-pressed', String(shown));
    };
    btn.addEventListener('click', () => { input.type = input.type === 'password' ? 'text' : 'password'; paint(); input.focus(); });
    paint();
  });

  const showAlert = (el, message, type = 'error') => {
    el.className = `alert alert-${type}`;
    el.dataset.type = type;
    el.innerHTML = `${icon(type === 'success' ? 'check' : 'alert')}<span>${esc(message)}</span>`;
    el.hidden = false;
  };
  const setLoading = (btn, on) => { btn.disabled = on; btn.classList.toggle('is-loading', on); };

  /* ------------------------------------------------------------- sign in */
  const loginForm = document.getElementById('login-form');
  if (loginForm) {
    const email = document.getElementById('email');
    const password = document.getElementById('password');
    const remember = document.getElementById('remember');
    const alertEl = document.getElementById('login-alert');
    const submit = document.getElementById('login-submit');
    const p = App.params();

    if (p.get('email')) email.value = p.get('email');
    const f = App.takeFlash();
    if (f) showAlert(alertEl, f.message, f.type);
    else if (p.get('next')) showAlert(alertEl, 'Please sign in to continue.', 'info');
    (email.value ? password : email).focus();

    const demo = App.db.users().filter((u) => ['admin@demo.test', 'manager@demo.test', 'member@demo.test', 'viewer@demo.test', 'disabled@demo.test'].includes(u.email));
    const demoPw = { 'admin@demo.test': 'Admin@123', 'manager@demo.test': 'Manager@123', 'member@demo.test': 'Member@123', 'viewer@demo.test': 'Viewer@123', 'disabled@demo.test': 'Disabled@123' };
    document.getElementById('demo-rows').innerHTML = demo.map((u) => `
      <tr>
        <td>${App.roleBadge(u.role)}${u.status !== 'active' ? ' <span class="muted small">(disabled)</span>' : ''}</td>
        <td>${esc(u.email)}</td>
        <td><code>${esc(demoPw[u.email])}</code></td>
        <td class="col-actions"><button type="button" class="btn btn-sm" data-email="${esc(u.email)}" data-pw="${esc(demoPw[u.email])}" data-testid="demo-use-${u.email.split('@')[0]}">Use</button></td>
      </tr>`).join('');
    document.querySelectorAll('[data-email]').forEach((b) => b.addEventListener('click', () => {
      email.value = b.dataset.email;
      password.value = b.dataset.pw;
      forms.clear(loginForm);
      submit.focus();
    }));

    loginForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      forms.clear(loginForm);
      alertEl.hidden = true;
      let ok = true;
      if (!email.value.trim()) ok = forms.setError(email, 'Email is required.') && ok;
      else if (!App.validEmail(email.value)) ok = forms.setError(email, 'Enter a valid email address.') && ok;
      if (!password.value) ok = forms.setError(password, 'Password is required.') && ok;
      if (!ok) { forms.focusFirstError(loginForm); return; }

      setLoading(submit, true);
      const res = await App.login(email.value, password.value, remember.checked);
      if (!res.ok) {
        setLoading(submit, false);
        showAlert(alertEl, res.error, 'error');
        alertEl.dataset.code = res.code;
        password.value = '';
        password.focus();
        return;
      }
      App.flash(`Welcome back, ${res.user.name.split(' ')[0]}!`);
      location.href = App.safeNext(p.get('next')) || 'dashboard.html';
    });
  }

  /* ------------------------------------------------------------ register */
  const regForm = document.getElementById('register-form');
  if (regForm) {
    const name = document.getElementById('name');
    const email = document.getElementById('email');
    const password = document.getElementById('password');
    const confirm = document.getElementById('confirm');
    const terms = document.getElementById('terms');
    const submit = document.getElementById('register-submit');
    const alertEl = document.getElementById('register-alert');
    const meter = document.getElementById('strength');
    const meterLabel = document.getElementById('strength-label');
    name.focus();

    password.addEventListener('input', () => {
      const s = App.passwordStrength(password.value);
      meter.dataset.score = s.score;
      meterLabel.textContent = s.label ? `Strength: ${s.label}` : '8+ characters with upper and lower case, a number and a symbol.';
    });

    regForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      forms.clear(regForm);
      alertEl.hidden = true;
      let ok = true;
      const n = name.value.trim();
      if (!n) ok = forms.setError(name, 'Name is required.') && ok;
      else if (n.length < 2) ok = forms.setError(name, 'Name must be at least 2 characters.') && ok;
      if (!email.value.trim()) ok = forms.setError(email, 'Email is required.') && ok;
      else if (!App.validEmail(email.value)) ok = forms.setError(email, 'Enter a valid email address.') && ok;
      const issues = App.passwordIssues(password.value);
      if (!password.value) ok = forms.setError(password, 'Password is required.') && ok;
      else if (issues.length) ok = forms.setError(password, `Password needs ${issues.join(', ')}.`) && ok;
      if (!confirm.value) ok = forms.setError(confirm, 'Please confirm your password.') && ok;
      else if (confirm.value !== password.value) ok = forms.setError(confirm, 'Passwords do not match.') && ok;
      if (!terms.checked) ok = forms.setError(terms, 'You must accept the terms to continue.') && ok;
      if (!ok) { forms.focusFirstError(regForm); return; }

      setLoading(submit, true);
      const res = await App.register({ name: n, email: email.value, password: password.value });
      setLoading(submit, false);
      if (!res.ok) {
        if (res.field === 'email') { forms.setError(email, res.error); email.focus(); } else showAlert(alertEl, res.error);
        return;
      }
      App.flash('Account created. You can sign in now.', 'success');
      location.href = `index.html?email=${encodeURIComponent(res.user.email)}`;
    });
  }

  /* ------------------------------------------------------ forgot password */
  const forgotForm = document.getElementById('forgot-form');
  if (forgotForm) {
    const email = document.getElementById('email');
    const submit = document.getElementById('forgot-submit');
    const done = document.getElementById('forgot-success');
    email.focus();
    forgotForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      forms.clear(forgotForm);
      if (!email.value.trim()) { forms.setError(email, 'Email is required.'); email.focus(); return; }
      if (!App.validEmail(email.value)) { forms.setError(email, 'Enter a valid email address.'); email.focus(); return; }
      setLoading(submit, true);
      await App.sleep(500);
      setLoading(submit, false);
      // Same message whether or not the account exists (no account enumeration).
      done.innerHTML = `${icon('check')}<span>If an account exists for <strong>${esc(email.value.trim())}</strong>, a reset link is on its way. (Demo app: no email is actually sent.)</span>`;
      done.hidden = false;
      App.audit('auth.password_reset_requested', `Password reset requested for ${email.value.trim().toLowerCase()}`, null);
      forgotForm.reset();
    });
  }
});
