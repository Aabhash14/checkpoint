/*!
 * Checkpoint core: storage, demo data, auth, RBAC, layout and UI helpers.
 *
 * Frontend-only demo. Every "server" call is simulated with localStorage.
 * This is NOT real security. It exists so QA tools have a realistic app to test.
 *
 * Each page loads this file in <head> with a guard:
 *   data-guard="guest"      -> only for signed-out users (login, register)
 *   data-guard="auth"       -> any signed-in user
 *   data-guard="<perm.key>" -> signed-in user whose role has that permission
 */
(() => {
  'use strict';

  const GUARD = (document.currentScript && document.currentScript.dataset.guard) || '';

  const K = {
    users: 'tf_users',
    tasks: 'tf_tasks',
    rolePerms: 'tf_role_permissions',
    audit: 'tf_audit',
    notifs: 'tf_notifications',
    prefs: 'tf_prefs',
    session: 'tf_session',
    attempts: 'tf_login_attempts',
    seed: 'tf_seed_version',
    theme: 'tf_theme',
    flash: 'tf_flash',
  };
  const SEED_VERSION = 1;
  const MAX_ATTEMPTS = 5;
  const LOCK_MS = 60 * 1000;
  const REMEMBER_MS = 30 * 864e5;

  /* ------------------------------------------------------------------ storage */
  const store = {
    get(key, fallback) {
      try {
        const v = localStorage.getItem(key);
        return v === null ? fallback : JSON.parse(v);
      } catch {
        return fallback;
      }
    },
    set(key, value) { localStorage.setItem(key, JSON.stringify(value)); },
    remove(key) { localStorage.removeItem(key); },
  };

  /* ---------------------------------------------------------------- constants */
  const ROLES = {
    admin: { label: 'Admin', description: 'Full access, including users, roles, audit log and system settings.' },
    manager: { label: 'Manager', description: 'Manages every task, sees reports and the user list.' },
    member: { label: 'Member', description: 'Creates tasks and edits the ones they created or are assigned to.' },
    viewer: { label: 'Viewer', description: 'Read-only access to the dashboard and tasks.' },
  };

  const PERMISSIONS = [
    { key: 'dashboard.view', label: 'View dashboard', group: 'General' },
    { key: 'tasks.view', label: 'View tasks', group: 'Tasks' },
    { key: 'tasks.create', label: 'Create tasks', group: 'Tasks' },
    { key: 'tasks.edit.own', label: 'Edit own or assigned tasks', group: 'Tasks' },
    { key: 'tasks.edit.any', label: 'Edit any task', group: 'Tasks' },
    { key: 'tasks.delete', label: 'Delete tasks', group: 'Tasks' },
    { key: 'tasks.export', label: 'Export tasks to CSV', group: 'Tasks' },
    { key: 'comments.create', label: 'Comment on tasks', group: 'Tasks' },
    { key: 'reports.view', label: 'View reports', group: 'Reports' },
    { key: 'users.view', label: 'View users', group: 'Administration' },
    { key: 'users.manage', label: 'Create, edit and delete users', group: 'Administration' },
    { key: 'roles.manage', label: 'Manage roles and permissions', group: 'Administration' },
    { key: 'audit.view', label: 'View audit log', group: 'Administration' },
    { key: 'system.reset', label: 'Reset demo data', group: 'Administration' },
  ];
  const ALL_PERMS = PERMISSIONS.map((p) => p.key);

  const DEFAULT_ROLE_PERMS = {
    admin: ALL_PERMS.slice(),
    manager: ['dashboard.view', 'tasks.view', 'tasks.create', 'tasks.edit.own', 'tasks.edit.any', 'tasks.delete', 'tasks.export', 'comments.create', 'reports.view', 'users.view'],
    member: ['dashboard.view', 'tasks.view', 'tasks.create', 'tasks.edit.own', 'comments.create'],
    viewer: ['dashboard.view', 'tasks.view'],
  };

  const STATUSES = { todo: 'To do', in_progress: 'In progress', review: 'In review', done: 'Done' };
  const PRIORITIES = { low: 'Low', medium: 'Medium', high: 'High', urgent: 'Urgent' };

  /* -------------------------------------------------------------------- utils */
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const uid = (p = '') => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const nowISO = () => new Date().toISOString();
  const dayISO = (offsetDays = 0) => {
    const d = new Date();
    d.setDate(d.getDate() + offsetDays);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };
  const fmtDate = (iso) => {
    if (!iso) return '—';
    const d = new Date(iso.length === 10 ? `${iso}T12:00:00` : iso);
    return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
  };
  const fmtDateTime = (iso) => (iso ? new Date(iso).toLocaleString(undefined, { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—');
  const timeAgo = (iso) => {
    if (!iso) return 'never';
    const s = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
    if (s < 45) return 'just now';
    const units = [[60, 'minute'], [3600, 'hour'], [86400, 'day'], [604800, 'week'], [2629800, 'month'], [31557600, 'year']];
    let label = 'minute';
    let div = 60;
    for (const [secs, name] of units) if (s >= secs) { div = secs; label = name; }
    const n = Math.max(1, Math.floor(s / div));
    return `${n} ${label}${n === 1 ? '' : 's'} ago`;
  };
  const isOverdue = (t) => t.status !== 'done' && !!t.dueDate && t.dueDate < dayISO();
  const params = () => new URLSearchParams(location.search);
  const initials = (name) => String(name || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
  const validEmail = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(e).trim());
  const passwordIssues = (pw) => {
    const issues = [];
    if (pw.length < 8) issues.push('at least 8 characters');
    if (!/[A-Z]/.test(pw)) issues.push('an uppercase letter');
    if (!/[a-z]/.test(pw)) issues.push('a lowercase letter');
    if (!/\d/.test(pw)) issues.push('a number');
    if (!/[^A-Za-z0-9]/.test(pw)) issues.push('a special character');
    return issues;
  };
  const passwordStrength = (pw) => {
    if (!pw) return { score: 0, label: '' };
    const score = Math.min(4, Math.max(1, 5 - passwordIssues(pw).length - (pw.length < 6 ? 1 : 0) + (pw.length >= 12 ? 1 : 0)));
    return { score, label: ['', 'Weak', 'Fair', 'Good', 'Strong'][score] };
  };
  const currentPage = () => location.pathname.split('/').pop() || 'index.html';
  const safeNext = (n) => (n && /^[a-z0-9-]+\.html(\?[a-z0-9=&%._+-]*)?$/i.test(n) && !/^(index|register|forgot-password|404)\.html/i.test(n) ? n : null);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  /* ---------------------------------------------------------------- demo data */
  function seed() {
    const now = Date.now();
    const daysAgo = (d, h = 0) => new Date(now - d * 864e5 - h * 36e5).toISOString();

    const users = [
      { id: 'u1', name: 'Alice Admin', email: 'admin@demo.test', password: 'Admin@123', role: 'admin', status: 'active', hue: 230, createdAt: daysAgo(180), lastLogin: daysAgo(1, 3) },
      { id: 'u2', name: 'Mark Manager', email: 'manager@demo.test', password: 'Manager@123', role: 'manager', status: 'active', hue: 160, createdAt: daysAgo(150), lastLogin: daysAgo(2, 5) },
      { id: 'u3', name: 'Mia Member', email: 'member@demo.test', password: 'Member@123', role: 'member', status: 'active', hue: 20, createdAt: daysAgo(120), lastLogin: daysAgo(0, 6) },
      { id: 'u4', name: 'Victor Viewer', email: 'viewer@demo.test', password: 'Viewer@123', role: 'viewer', status: 'active', hue: 280, createdAt: daysAgo(90), lastLogin: daysAgo(6) },
      { id: 'u5', name: 'Dana Disabled', email: 'disabled@demo.test', password: 'Disabled@123', role: 'member', status: 'disabled', hue: 0, createdAt: daysAgo(80), lastLogin: daysAgo(40) },
      { id: 'u6', name: 'Sam Lee', email: 'sam@demo.test', password: 'Sam@1234', role: 'member', status: 'active', hue: 190, createdAt: daysAgo(60), lastLogin: daysAgo(3) },
      { id: 'u7', name: 'Priya Shah', email: 'priya@demo.test', password: 'Priya@123', role: 'member', status: 'active', hue: 330, createdAt: daysAgo(45), lastLogin: daysAgo(1) },
      { id: 'u8', name: 'Tom Berg', email: 'tom@demo.test', password: 'Tom@12345', role: 'viewer', status: 'active', hue: 100, createdAt: daysAgo(20), lastLogin: null },
    ];

    const titles = [
      'Set up CI pipeline', 'Design login page', 'Write API documentation', 'Fix navbar overflow on mobile',
      'Add password reset flow', 'Migrate users table', 'Review pull request 42', 'Create onboarding checklist',
      'Update privacy policy page', 'Optimize image loading', 'Add dark mode toggle', 'Write unit tests for auth',
      'Plan Q1 roadmap', 'Customer feedback survey', 'Fix date picker timezone bug', 'Refactor settings module',
      'Prepare sprint demo', 'Audit accessibility issues', 'Add CSV export to reports', 'Set up error monitoring',
      'Clean up unused CSS', 'Translate app to Spanish', 'Improve search performance', 'Design email templates',
      'Investigate slow dashboard', 'Add role management UI', 'Update dependencies', 'Write release notes v2.3',
      'Configure nightly backups', 'Fix broken links in footer', 'Add pagination to tables', 'Create style guide',
      'Security review of login', 'Set up staging environment', 'Interview frontend candidates', 'Archive old projects',
    ];
    const tagPool = ['frontend', 'backend', 'bug', 'docs', 'design', 'devops', 'security', 'research'];
    const statusKeys = Object.keys(STATUSES);
    const prioKeys = Object.keys(PRIORITIES);
    const assignees = ['u3', 'u2', 'u6', 'u7', 'u1', null];
    const creators = ['u1', 'u2', 'u3', 'u6', 'u7'];
    let s = 42;
    const rand = () => (s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296;
    const pick = (arr) => arr[Math.floor(rand() * arr.length)];

    const tasks = titles.map((title, i) => {
      const createdAt = daysAgo(Math.floor(rand() * 60) + 2, Math.floor(rand() * 20));
      const createdBy = creators[(i * 3) % creators.length];
      const tags = [pick(tagPool)];
      if (rand() > 0.6) tags.push(pick(tagPool.filter((t) => t !== tags[0])));
      return {
        id: `T-${1001 + i}`,
        title,
        description: `Details for "${title}".\n\nAcceptance criteria:\n- Works on desktop and mobile\n- Covered by tests\n- Reviewed by a teammate`,
        status: pick(statusKeys),
        priority: pick(prioKeys),
        assigneeId: assignees[i % assignees.length],
        createdBy,
        dueDate: dayISO(Math.floor(rand() * 45) - 15),
        tags,
        createdAt,
        updatedAt: createdAt,
        comments: [],
        history: [{ at: createdAt, by: createdBy, text: 'created this task' }],
      };
    });
    tasks[0].comments.push({ id: 'c1', by: 'u2', at: daysAgo(1, 2), text: 'Can we get this done before the sprint demo?' });
    tasks[0].comments.push({ id: 'c2', by: 'u3', at: daysAgo(0, 20), text: 'Yes, I am on it. PR coming tomorrow.' });
    tasks[2].comments.push({ id: 'c3', by: 'u1', at: daysAgo(2), text: 'Please include the auth endpoints too.' });

    const audit = [
      { id: 'a3', at: daysAgo(1, 3), userId: 'u1', userName: 'Alice Admin', action: 'auth.login', details: 'Signed in' },
      { id: 'a2', at: daysAgo(2, 1), userId: 'u2', userName: 'Mark Manager', action: 'task.update', details: 'Updated T-1001: changed priority from Medium to High' },
      { id: 'a1', at: daysAgo(3), userId: null, userName: 'System', action: 'system.seed', details: 'Demo data created' },
    ];

    const notifs = [
      { id: 'n1', userId: 'u3', message: 'Mark Manager assigned you T-1001: Set up CI pipeline', link: 'task.html?id=T-1001', read: false, createdAt: daysAgo(1, 4) },
      { id: 'n2', userId: 'u3', message: 'Mark Manager commented on T-1001', link: 'task.html?id=T-1001', read: false, createdAt: daysAgo(1, 2) },
      { id: 'n3', userId: 'u1', message: 'Welcome to Checkpoint. Review roles and permissions to get started.', link: 'roles.html', read: false, createdAt: daysAgo(3) },
      { id: 'n4', userId: 'u2', message: 'Weekly report is ready', link: 'reports.html', read: true, createdAt: daysAgo(4) },
    ];

    store.set(K.users, users);
    store.set(K.tasks, tasks);
    store.set(K.rolePerms, DEFAULT_ROLE_PERMS);
    store.set(K.audit, audit);
    store.set(K.notifs, notifs);
    store.set(K.prefs, {});
    store.remove(K.attempts);
    store.set(K.seed, SEED_VERSION);
  }

  function resetDemoData() {
    Object.values(K).forEach((k) => store.remove(k));
    sessionStorage.removeItem(K.flash);
    seed();
  }

  if (store.get(K.seed) !== SEED_VERSION) seed();

  /* ----------------------------------------------------------------------- db */
  const db = {
    users: () => store.get(K.users, []),
    saveUsers: (u) => store.set(K.users, u),
    user: (id) => db.users().find((u) => u.id === id) || null,
    userByEmail: (email) => db.users().find((u) => u.email.toLowerCase() === String(email).trim().toLowerCase()) || null,
    tasks: () => store.get(K.tasks, []),
    saveTasks: (t) => store.set(K.tasks, t),
    task: (id) => db.tasks().find((t) => t.id === id) || null,
    rolePerms: () => {
      const rp = store.get(K.rolePerms, DEFAULT_ROLE_PERMS);
      rp.admin = ALL_PERMS.slice(); // admin can never be locked out
      return rp;
    },
    saveRolePerms: (rp) => store.set(K.rolePerms, { ...rp, admin: ALL_PERMS.slice() }),
    auditLog: () => store.get(K.audit, []),
    clearAudit: () => store.set(K.audit, []),
    nextTaskId: (tasks = db.tasks()) => `T-${Math.max(1000, ...tasks.map((t) => parseInt(t.id.slice(2), 10) || 0)) + 1}`,
    nextUserId: (users = db.users()) => `u${Math.max(0, ...users.map((u) => parseInt(u.id.slice(1), 10) || 0)) + 1}`,
  };
  const userName = (id) => (id ? (db.user(id) || { name: 'Deleted user' }).name : 'Unassigned');

  /* ------------------------------------------------------------- audit/notify */
  function audit(action, details, actor) {
    const u = actor === undefined ? currentUser() : actor;
    const log = db.auditLog();
    log.unshift({ id: uid('a'), at: nowISO(), userId: u ? u.id : null, userName: u ? u.name : 'System', action, details });
    store.set(K.audit, log.slice(0, 1000));
  }

  function notify(userId, message, link = '') {
    if (!userId || !getPrefs(userId).notifications) return;
    const list = store.get(K.notifs, []);
    list.unshift({ id: uid('n'), userId, message, link, read: false, createdAt: nowISO() });
    store.set(K.notifs, list.slice(0, 300));
  }
  const notifsFor = (userId) => store.get(K.notifs, []).filter((n) => n.userId === userId);
  function markNotifs(userId, id) {
    const list = store.get(K.notifs, []);
    list.forEach((n) => { if (n.userId === userId && (!id || n.id === id)) n.read = true; });
    store.set(K.notifs, list);
  }
  function clearNotifs(userId) {
    store.set(K.notifs, store.get(K.notifs, []).filter((n) => n.userId !== userId));
  }

  /* -------------------------------------------------------------------- prefs */
  const DEFAULT_PREFS = { density: 'comfortable', pageSize: 10, notifications: true, sessionTimeout: 30 };
  const getPrefs = (userId) => ({ ...DEFAULT_PREFS, ...((store.get(K.prefs, {}))[userId] || {}) });
  function setPrefs(userId, patch) {
    const all = store.get(K.prefs, {});
    all[userId] = { ...getPrefs(userId), ...patch };
    store.set(K.prefs, all);
  }

  function getTheme() { return store.get(K.theme, 'system'); }
  function applyTheme(theme = getTheme()) {
    const dark = theme === 'dark' || (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  }
  function setTheme(theme) { store.set(K.theme, theme); applyTheme(theme); }

  /* ------------------------------------------------------------------ flash */
  function flash(message, type = 'success') { sessionStorage.setItem(K.flash, JSON.stringify({ message, type })); }
  function takeFlash() {
    const raw = sessionStorage.getItem(K.flash);
    sessionStorage.removeItem(K.flash);
    try { return raw ? JSON.parse(raw) : null; } catch { return null; }
  }

  /* ----------------------------------------------------------------- session */
  const readSession = () => store.get(K.session, null);
  const writeSession = (s) => store.set(K.session, s);
  const clearSession = () => store.remove(K.session);
  const idleMs = (userId) => getPrefs(userId).sessionTimeout * 60 * 1000;

  function getSession() {
    const s = readSession();
    if (!s) return null;
    if (Date.now() > s.expiresAt) {
      clearSession();
      audit('auth.session_expired', 'Session expired after inactivity', db.user(s.userId));
      flash('Your session expired. Please sign in again.', 'warning');
      return null;
    }
    return s;
  }
  function touchSession() {
    const s = readSession();
    if (!s || s.remember || Date.now() > s.expiresAt) return;
    s.expiresAt = Date.now() + idleMs(s.userId);
    writeSession(s);
  }

  function currentUser() {
    const s = getSession();
    if (!s) return null;
    const u = db.user(s.userId);
    if (!u || u.status !== 'active') {
      clearSession();
      flash(u ? 'Your account has been disabled.' : 'Your account no longer exists.', 'error');
      return null;
    }
    return u;
  }

  /* -------------------------------------------------------------------- auth */
  async function login(email, password, remember) {
    await sleep(350); // pretend this is a network call
    const key = String(email || '').trim().toLowerCase();
    const attempts = store.get(K.attempts, {});
    const a = attempts[key] || { count: 0, lockedUntil: 0 };
    if (a.lockedUntil > Date.now()) {
      return { ok: false, code: 'locked', error: `Too many failed attempts. Try again in ${Math.ceil((a.lockedUntil - Date.now()) / 1000)} seconds.` };
    }
    if (a.lockedUntil) { a.count = 0; a.lockedUntil = 0; }

    const user = db.userByEmail(key);
    if (!user || user.password !== password) {
      a.count += 1;
      audit('auth.login_failed', `Failed sign-in for ${key}`, null);
      if (a.count >= MAX_ATTEMPTS) {
        a.lockedUntil = Date.now() + LOCK_MS;
        attempts[key] = a;
        store.set(K.attempts, attempts);
        audit('auth.locked', `Sign-in locked for ${key} after ${MAX_ATTEMPTS} failed attempts`, null);
        return { ok: false, code: 'locked', error: `Too many failed attempts. Try again in ${LOCK_MS / 1000} seconds.` };
      }
      attempts[key] = a;
      store.set(K.attempts, attempts);
      const left = MAX_ATTEMPTS - a.count;
      return { ok: false, code: 'invalid', error: `Invalid email or password. ${left} attempt${left === 1 ? '' : 's'} left.` };
    }
    if (user.status !== 'active') {
      audit('auth.login_blocked', `Disabled account tried to sign in: ${key}`, null);
      return { ok: false, code: 'disabled', error: 'This account has been disabled. Contact your administrator.' };
    }

    delete attempts[key];
    store.set(K.attempts, attempts);
    const now = Date.now();
    writeSession({ userId: user.id, token: uid('s'), createdAt: now, remember: !!remember, expiresAt: now + (remember ? REMEMBER_MS : idleMs(user.id)) });
    const users = db.users();
    const u = users.find((x) => x.id === user.id);
    u.lastLogin = nowISO();
    db.saveUsers(users);
    audit('auth.login', remember ? 'Signed in (remember me)' : 'Signed in', u);
    return { ok: true, user: u };
  }

  function logout(message = 'You have been signed out.', type = 'success') {
    const u = currentUser();
    if (u) audit('auth.logout', 'Signed out', u);
    clearSession();
    flash(message, type);
    location.href = 'index.html';
  }

  async function register({ name, email, password }) {
    await sleep(350);
    if (db.userByEmail(email)) return { ok: false, field: 'email', error: 'An account with this email already exists.' };
    const users = db.users();
    const user = {
      id: db.nextUserId(users), name: name.trim(), email: email.trim().toLowerCase(), password,
      role: 'viewer', status: 'active', hue: Math.floor(Math.random() * 360), createdAt: nowISO(), lastLogin: null,
    };
    users.push(user);
    db.saveUsers(users);
    audit('user.register', `${user.name} <${user.email}> registered as Viewer`, user);
    users.filter((u) => u.role === 'admin' && u.status === 'active').forEach((admin) => notify(admin.id, `New user registered: ${user.name}`, 'users.html'));
    return { ok: true, user };
  }

  /* -------------------------------------------------------------------- RBAC */
  const permsFor = (role) => (role === 'admin' ? ALL_PERMS.slice() : db.rolePerms()[role] || []);
  const can = (perm, user = currentUser()) => !!user && permsFor(user.role).includes(perm);
  const canEditTask = (t, u = currentUser()) =>
    !!u && !!t && (can('tasks.edit.any', u) || (can('tasks.edit.own', u) && (t.createdBy === u.id || t.assigneeId === u.id)));
  const canDeleteComment = (c, u = currentUser()) => !!u && (c.by === u.id || u.role === 'admin');
  function assertCan(perm) {
    if (!can(perm)) {
      audit('access.denied', `Action blocked: missing "${perm}"`);
      throw new Error('You do not have permission to do that.');
    }
  }
  function requireUser() {
    const u = currentUser();
    if (!u) throw new Error('You are not signed in.');
    return u;
  }

  /* ------------------------------------------------------------- tasks api */
  const FIELD_NAMES = { title: 'title', description: 'description', status: 'status', priority: 'priority', assigneeId: 'assignee', dueDate: 'due date', tags: 'tags' };
  const FIELD_FMT = {
    title: (v) => `"${v}"`,
    status: (v) => STATUSES[v],
    priority: (v) => PRIORITIES[v],
    assigneeId: (v) => userName(v),
    dueDate: (v) => (v ? fmtDate(v) : 'none'),
    tags: (v) => (v && v.length ? v.join(', ') : 'none'),
  };

  const tasksApi = {
    create(data) {
      const me = requireUser();
      assertCan('tasks.create');
      const tasks = db.tasks();
      const now = nowISO();
      const t = {
        id: db.nextTaskId(tasks), title: data.title, description: data.description || '',
        status: data.status || 'todo', priority: data.priority || 'medium', assigneeId: data.assigneeId || null,
        dueDate: data.dueDate || '', tags: data.tags || [], createdBy: me.id, createdAt: now, updatedAt: now,
        comments: [], history: [{ at: now, by: me.id, text: 'created this task' }],
      };
      tasks.unshift(t);
      db.saveTasks(tasks);
      audit('task.create', `Created ${t.id} "${t.title}"`);
      if (t.assigneeId && t.assigneeId !== me.id) notify(t.assigneeId, `${me.name} assigned you ${t.id}: ${t.title}`, `task.html?id=${t.id}`);
      return t;
    },

    update(id, changes) {
      const me = requireUser();
      const tasks = db.tasks();
      const t = tasks.find((x) => x.id === id);
      if (!t) throw new Error('Task not found.');
      if (!canEditTask(t, me)) {
        audit('access.denied', `Edit blocked on ${id}`);
        throw new Error('You do not have permission to edit this task.');
      }
      const notes = [];
      let assigneeChanged = false;
      let statusChanged = false;
      for (const [k, v] of Object.entries(changes)) {
        if (!(k in FIELD_NAMES) || JSON.stringify(t[k] ?? null) === JSON.stringify(v ?? null)) continue;
        notes.push(k === 'description' ? 'updated the description' : `changed ${FIELD_NAMES[k]} from ${FIELD_FMT[k](t[k])} to ${FIELD_FMT[k](v)}`);
        if (k === 'assigneeId') assigneeChanged = true;
        if (k === 'status') statusChanged = true;
        t[k] = v;
      }
      if (!notes.length) return { task: t, changed: false };
      const now = nowISO();
      t.updatedAt = now;
      notes.forEach((text) => t.history.push({ at: now, by: me.id, text }));
      db.saveTasks(tasks);
      audit('task.update', `Updated ${t.id}: ${notes.join('; ')}`);
      if (assigneeChanged && t.assigneeId && t.assigneeId !== me.id) notify(t.assigneeId, `${me.name} assigned you ${t.id}: ${t.title}`, `task.html?id=${t.id}`);
      else if (t.assigneeId && t.assigneeId !== me.id && statusChanged) notify(t.assigneeId, `${me.name} moved ${t.id} to ${STATUSES[t.status]}`, `task.html?id=${t.id}`);
      return { task: t, changed: true };
    },

    remove(ids) {
      requireUser();
      assertCan('tasks.delete');
      const set = new Set([].concat(ids));
      const tasks = db.tasks();
      const removed = tasks.filter((t) => set.has(t.id));
      db.saveTasks(tasks.filter((t) => !set.has(t.id)));
      if (removed.length) audit('task.delete', `Deleted ${removed.map((t) => t.id).join(', ')}`);
      return removed.length;
    },

    addComment(id, text) {
      const me = requireUser();
      assertCan('comments.create');
      const tasks = db.tasks();
      const t = tasks.find((x) => x.id === id);
      if (!t) throw new Error('Task not found.');
      const c = { id: uid('c'), by: me.id, at: nowISO(), text };
      t.comments.push(c);
      db.saveTasks(tasks);
      audit('task.comment', `Commented on ${t.id}`);
      new Set([t.assigneeId, t.createdBy]).forEach((uidTo) => { if (uidTo && uidTo !== me.id) notify(uidTo, `${me.name} commented on ${t.id}`, `task.html?id=${t.id}`); });
      return c;
    },

    removeComment(id, commentId) {
      const me = requireUser();
      const tasks = db.tasks();
      const t = tasks.find((x) => x.id === id);
      const c = t && t.comments.find((x) => x.id === commentId);
      if (!c) throw new Error('Comment not found.');
      if (!canDeleteComment(c, me)) throw new Error('You can only delete your own comments.');
      t.comments = t.comments.filter((x) => x.id !== commentId);
      db.saveTasks(tasks);
      audit('task.comment_delete', `Deleted a comment on ${t.id}`);
    },
  };

  /* -------------------------------------------------------------------- icons */
  const ICONS = {
    home: '<path d="M3 10.5 12 3l9 7.5V21h-6v-6H9v6H3z"/>',
    tasks: '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="m8 12 3 3 5-6"/>',
    chart: '<path d="M3 21h18M6 17v-5M11 17V7M16 17v-8M21 17v-3"/>',
    users: '<circle cx="9" cy="8" r="4"/><path d="M2 21a7 7 0 0 1 14 0M16 4a4 4 0 0 1 0 8M22 21a7 7 0 0 0-4-6.3"/>',
    shield: '<path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z"/>',
    list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
    settings: '<path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="18" r="2"/>',
    bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.9 1.9 0 0 0 3.4 0"/>',
    logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
    menu: '<path d="M3 6h18M3 12h18M3 18h18"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    download: '<path d="M12 3v12m0 0 5-5m-5 5-5-5M4 21h16"/>',
    edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/>',
    trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
    eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    x: '<path d="M18 6 6 18M6 6l12 12"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    check: '<path d="m5 12 5 5L20 7"/>',
    key: '<circle cx="8" cy="15" r="4"/><path d="m11 12 9-9M17 6l3 3"/>',
    alert: '<path d="M12 9v4M12 17h.01M10.3 3.9 2.4 18a2 2 0 0 0 1.7 3h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/>',
    back: '<path d="M19 12H5M12 19l-7-7 7-7"/>',
    lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
    comment: '<path d="M21 12a8 8 0 0 1-11.6 7.1L3 21l1.9-6.4A8 8 0 1 1 21 12z"/>',
  };
  const icon = (name, cls = 'icon') =>
    `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ''}</svg>`;

  /* ------------------------------------------------------------- UI helpers */
  const statusBadge = (s) => `<span class="badge status-${s}" data-testid="status-badge" data-value="${s}">${STATUSES[s] || s}</span>`;
  const priorityBadge = (p) => `<span class="badge prio-${p}" data-testid="priority-badge" data-value="${p}">${PRIORITIES[p] || p}</span>`;
  const roleBadge = (r) => `<span class="role-badge role-${r}" data-testid="role-badge" data-value="${r}">${ROLES[r] ? ROLES[r].label : r}</span>`;
  const avatar = (u, size = '') => (u
    ? `<span class="avatar ${size}" style="--hue:${u.hue ?? 220}" title="${esc(u.name)}" aria-hidden="true">${esc(initials(u.name))}</span>`
    : `<span class="avatar avatar-empty ${size}" aria-hidden="true">?</span>`);

  function toast(message, type = 'success', ms = 3500) {
    let box = document.getElementById('toasts');
    if (!box) {
      box = document.createElement('div');
      box.id = 'toasts';
      box.className = 'toasts';
      box.setAttribute('aria-live', 'polite');
      box.dataset.testid = 'toasts';
      document.body.appendChild(box);
    }
    const el = document.createElement('div');
    el.className = `toast toast-${type}`;
    el.setAttribute('role', type === 'error' ? 'alert' : 'status');
    el.dataset.testid = 'toast';
    el.dataset.type = type;
    el.innerHTML = `<span class="toast-msg">${esc(message)}</span><button type="button" class="toast-close" aria-label="Dismiss notification">${icon('x')}</button>`;
    const dismiss = () => { el.classList.add('leaving'); setTimeout(() => el.remove(), 200); };
    el.querySelector('button').addEventListener('click', dismiss);
    box.appendChild(el);
    setTimeout(dismiss, ms);
  }

  function confirmDialog({ title = 'Are you sure?', message = '', confirmText = 'Confirm', danger = false } = {}) {
    return new Promise((resolve) => {
      const d = document.createElement('dialog');
      d.className = 'dialog dialog-sm';
      d.dataset.testid = 'confirm-dialog';
      d.innerHTML = `
        <form method="dialog">
          <div class="dialog-head"><h2 data-testid="confirm-title">${esc(title)}</h2></div>
          <div class="dialog-body"><p data-testid="confirm-message">${esc(message)}</p></div>
          <div class="dialog-actions">
            <button class="btn" value="cancel" data-testid="confirm-cancel">Cancel</button>
            <button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" value="ok" data-testid="confirm-ok">${esc(confirmText)}</button>
          </div>
        </form>`;
      document.body.appendChild(d);
      d.addEventListener('close', () => { resolve(d.returnValue === 'ok'); d.remove(); });
      d.showModal();
      d.querySelector('[value="cancel"]').focus();
    });
  }

  /** Opens a <dialog> with the given form HTML. onSubmit(form) returns true to close. */
  function formDialog({ title, body, submitText = 'Save', testid = 'form-dialog', onSubmit, size = '' }) {
    const d = document.createElement('dialog');
    d.className = `dialog ${size}`;
    d.dataset.testid = testid;
    d.innerHTML = `
      <form novalidate>
        <div class="dialog-head">
          <h2>${esc(title)}</h2>
          <button type="button" class="icon-btn" data-close aria-label="Close" data-testid="dialog-close">${icon('x')}</button>
        </div>
        <div class="dialog-body">${body}</div>
        <div class="dialog-actions">
          <button type="button" class="btn" data-close data-testid="dialog-cancel">Cancel</button>
          <button type="submit" class="btn btn-primary" data-testid="dialog-submit">${esc(submitText)}</button>
        </div>
      </form>`;
    document.body.appendChild(d);
    const form = d.querySelector('form');
    d.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => d.close()));
    d.addEventListener('close', () => d.remove());
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = form.querySelector('[type="submit"]');
      btn.disabled = true;
      try {
        if (await onSubmit(form, d)) d.close();
      } finally {
        btn.disabled = false;
      }
    });
    d.showModal();
    const first = form.querySelector('input:not([type=hidden]), select, textarea');
    if (first) first.focus();
    return d;
  }

  const forms = {
    setError(input, msg) {
      const field = input.closest('.field') || input.parentElement;
      let el = field.querySelector('.field-error');
      if (!el) {
        el = document.createElement('p');
        el.className = 'field-error';
        el.id = `${input.id || input.name}-error`;
        el.dataset.testid = `${input.dataset.testid || input.id || input.name}-error`;
        field.appendChild(el);
        input.setAttribute('aria-describedby', el.id);
      }
      el.textContent = msg || '';
      el.hidden = !msg;
      input.setAttribute('aria-invalid', msg ? 'true' : 'false');
      return !msg;
    },
    clear(form) {
      form.querySelectorAll('.field-error').forEach((el) => { el.textContent = ''; el.hidden = true; });
      form.querySelectorAll('[aria-invalid]').forEach((el) => el.setAttribute('aria-invalid', 'false'));
    },
    focusFirstError(form) {
      const el = form.querySelector('[aria-invalid="true"]');
      if (el) el.focus();
    },
  };

  function paginate(items, page, size) {
    const pages = Math.max(1, Math.ceil(items.length / size));
    const p = Math.min(Math.max(1, page || 1), pages);
    const start = (p - 1) * size;
    return { page: p, pages, size, total: items.length, from: items.length ? start + 1 : 0, to: Math.min(start + size, items.length), items: items.slice(start, start + size) };
  }
  function renderPager(el, pg, onGo) {
    el.innerHTML = `
      <span class="muted" data-testid="pagination-summary">Showing ${pg.from}–${pg.to} of ${pg.total}</span>
      <div class="pager-btns">
        <button type="button" class="btn btn-sm" data-go="${pg.page - 1}" ${pg.page <= 1 ? 'disabled' : ''} data-testid="pagination-prev">Previous</button>
        <span class="pager-page" data-testid="pagination-page">Page ${pg.page} of ${pg.pages}</span>
        <button type="button" class="btn btn-sm" data-go="${pg.page + 1}" ${pg.page >= pg.pages ? 'disabled' : ''} data-testid="pagination-next">Next</button>
      </div>`;
    el.querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', () => onGo(Number(b.dataset.go))));
  }

  /** Makes <th data-sort="key"> headers clickable. state = { sort, dir } */
  function sortableHeaders(table, state, onChange) {
    const ths = table.querySelectorAll('th[data-sort]');
    const paint = () => ths.forEach((th) => {
      const active = th.dataset.sort === state.sort;
      th.setAttribute('aria-sort', active ? (state.dir === 'asc' ? 'ascending' : 'descending') : 'none');
    });
    ths.forEach((th) => {
      const label = th.textContent;
      th.innerHTML = `<button type="button" class="th-btn" data-testid="sort-${th.dataset.sort}">${esc(label)}<span class="sort-ind" aria-hidden="true"></span></button>`;
      th.querySelector('button').addEventListener('click', () => {
        if (state.sort === th.dataset.sort) state.dir = state.dir === 'asc' ? 'desc' : 'asc';
        else { state.sort = th.dataset.sort; state.dir = 'asc'; }
        paint();
        onChange();
      });
    });
    paint();
  }

  function downloadCSV(filename, rows) {
    const cell = (v) => {
      let s = String(v ?? '');
      if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; // guard against spreadsheet formula injection
      return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const csv = rows.map((r) => r.map(cell).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob([`﻿${csv}`], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  /* ------------------------------------------------------------------- shell */
  const NAV = [
    { href: 'dashboard.html', label: 'Dashboard', icon: 'home', perm: 'dashboard.view' },
    { href: 'tasks.html', label: 'Tasks', icon: 'tasks', perm: 'tasks.view', also: ['task.html'] },
    { href: 'reports.html', label: 'Reports', icon: 'chart', perm: 'reports.view' },
    { href: 'users.html', label: 'Users', icon: 'users', perm: 'users.view' },
    { href: 'roles.html', label: 'Roles & permissions', icon: 'shield', perm: 'roles.manage' },
    { href: 'audit.html', label: 'Audit log', icon: 'list', perm: 'audit.view' },
  ];
  const ACCOUNT_NAV = [
    { href: 'profile.html', label: 'Profile', icon: 'user' },
    { href: 'settings.html', label: 'Settings', icon: 'settings' },
  ];

  function renderShell(u) {
    const sb = document.getElementById('sidebar');
    const tb = document.getElementById('topbar');
    if (!sb || !tb) return;
    const page = currentPage();
    const link = (n) => {
      const active = n.href === page || (n.also || []).includes(page);
      return `<a href="${n.href}" class="nav-link${active ? ' active' : ''}" ${active ? 'aria-current="page"' : ''} data-testid="nav-${n.href.replace('.html', '')}">${icon(n.icon)}<span>${esc(n.label)}</span></a>`;
    };

    sb.innerHTML = `
      <a class="brand" href="dashboard.html" data-testid="brand-link"><span class="brand-mark" aria-hidden="true">CP</span><span>Checkpoint</span></a>
      <nav class="nav" aria-label="Main navigation" data-testid="sidebar-nav">
        ${NAV.filter((n) => can(n.perm, u)).map(link).join('')}
        <div class="nav-label">Account</div>
        ${ACCOUNT_NAV.map(link).join('')}
      </nav>
      <div class="sidebar-foot">
        <span class="muted">Signed in as</span>
        ${roleBadge(u.role)}
      </div>`;

    tb.innerHTML = `
      <button type="button" class="icon-btn menu-btn" id="menu-btn" aria-label="Open menu" aria-controls="sidebar" aria-expanded="false" data-testid="menu-toggle">${icon('menu')}</button>
      <h1 class="page-title" data-testid="page-title">${esc(document.body.dataset.title || '')}</h1>
      <div class="topbar-actions">
        <div class="dropdown">
          <button type="button" class="icon-btn" id="notif-btn" aria-haspopup="true" aria-expanded="false" aria-label="Notifications" data-testid="notifications-button">
            ${icon('bell')}<span class="dot-count" id="notif-count" data-testid="notifications-count" hidden></span>
          </button>
          <div class="dropdown-menu notif-menu" id="notif-menu" data-testid="notifications-menu" hidden></div>
        </div>
        <div class="dropdown">
          <button type="button" class="user-btn" id="user-btn" aria-haspopup="true" aria-expanded="false" data-testid="user-menu-button">
            ${avatar(u)}
            <span class="user-meta">
              <span class="user-name" data-testid="current-user-name">${esc(u.name)}</span>
              <span class="user-role" data-testid="current-user-role">${ROLES[u.role].label}</span>
            </span>
          </button>
          <div class="dropdown-menu" id="user-menu" data-testid="user-menu" hidden>
            <div class="dropdown-head"><div><strong>${esc(u.name)}</strong><div class="muted small">${esc(u.email)}</div></div></div>
            <a href="profile.html" class="menu-item" data-testid="user-menu-profile">${icon('user')}Profile</a>
            <a href="settings.html" class="menu-item" data-testid="user-menu-settings">${icon('settings')}Settings</a>
            <button type="button" class="menu-item danger" id="logout-btn" data-testid="logout-button">${icon('logout')}Sign out</button>
          </div>
        </div>
      </div>`;

    if (!document.querySelector('.backdrop')) {
      const bd = document.createElement('div');
      bd.className = 'backdrop';
      bd.addEventListener('click', () => toggleNav(false));
      document.body.appendChild(bd);
    }
    const menuBtn = document.getElementById('menu-btn');
    const toggleNav = (open) => {
      document.body.classList.toggle('nav-open', open);
      menuBtn.setAttribute('aria-expanded', String(open));
    };
    menuBtn.addEventListener('click', () => toggleNav(!document.body.classList.contains('nav-open')));

    wireDropdown(document.getElementById('notif-btn'), document.getElementById('notif-menu'));
    wireDropdown(document.getElementById('user-btn'), document.getElementById('user-menu'));
    document.getElementById('logout-btn').addEventListener('click', () => logout());
    renderNotifs(u);
  }

  function closeDropdowns() {
    document.querySelectorAll('.dropdown-menu').forEach((m) => { m.hidden = true; });
    document.querySelectorAll('[aria-haspopup="true"]').forEach((b) => b.setAttribute('aria-expanded', 'false'));
  }
  function wireDropdown(btn, menu) {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const opening = menu.hidden;
      closeDropdowns();
      if (opening) { menu.hidden = false; btn.setAttribute('aria-expanded', 'true'); }
    });
    menu.addEventListener('click', (e) => e.stopPropagation());
  }
  document.addEventListener('click', closeDropdowns);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { closeDropdowns(); document.body.classList.remove('nav-open'); }
    const t = e.target;
    const typing = t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
    if (e.key === '/' && !typing) {
      const search = document.querySelector('[data-search]');
      if (search) { e.preventDefault(); search.focus(); }
    }
  });

  function renderNotifs(u) {
    const btnCount = document.getElementById('notif-count');
    const menu = document.getElementById('notif-menu');
    if (!menu) return;
    const all = notifsFor(u.id);
    const unread = all.filter((n) => !n.read).length;
    btnCount.textContent = unread > 9 ? '9+' : String(unread);
    btnCount.hidden = unread === 0;
    const list = all.slice(0, 12);
    menu.innerHTML = `
      <div class="dropdown-head">
        <strong>Notifications</strong>
        ${unread ? '<button type="button" class="link-btn" id="notif-read-all" data-testid="notifications-mark-all-read">Mark all as read</button>' : ''}
      </div>
      <div class="notif-list">
        ${list.length ? list.map((n) => `
          <a class="notif${n.read ? '' : ' unread'}" href="${esc(n.link || '#')}" data-id="${esc(n.id)}" data-testid="notification-item">
            <span>${esc(n.message)}</span><time class="muted small">${timeAgo(n.createdAt)}</time>
          </a>`).join('') : '<p class="empty-sm" data-testid="notifications-empty">You are all caught up.</p>'}
      </div>`;
    const readAll = document.getElementById('notif-read-all');
    if (readAll) readAll.addEventListener('click', () => { markNotifs(u.id); renderNotifs(u); toast('All notifications marked as read'); });
    menu.querySelectorAll('.notif').forEach((a) => a.addEventListener('click', () => markNotifs(u.id, a.dataset.id)));
  }

  function startSessionWatch(u) {
    let last = 0;
    const touch = () => {
      const now = Date.now();
      if (now - last > 5000) { last = now; touchSession(); }
    };
    ['click', 'keydown', 'pointermove', 'scroll', 'touchstart'].forEach((ev) => window.addEventListener(ev, touch, { passive: true }));
    setInterval(() => { if (!currentUser()) location.href = 'index.html'; }, 10000);
    window.addEventListener('storage', (e) => {
      if (e.key === K.session) {
        const s = readSession();
        if (!s) { flash('You were signed out in another tab.', 'info'); location.href = 'index.html'; } else if (s.userId !== u.id) location.reload();
      } else if (e.key === K.notifs) {
        renderNotifs(u);
      }
    });
  }

  /* ------------------------------------------------------------------- guard */
  applyTheme();
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => applyTheme());

  let blocked = false;
  const me = GUARD ? currentUser() : null;
  if (GUARD === 'guest') {
    if (me) {
      blocked = true;
      location.replace(safeNext(params().get('next')) || 'dashboard.html');
    }
  } else if (GUARD) {
    if (!me) {
      blocked = true;
      location.replace(`index.html?next=${encodeURIComponent(currentPage() + location.search)}`);
    } else if (GUARD !== 'auth' && !can(GUARD, me)) {
      blocked = true;
      audit('access.denied', `Blocked from ${currentPage()} (needs "${GUARD}")`, me);
      location.replace(`403.html?from=${encodeURIComponent(currentPage())}&perm=${encodeURIComponent(GUARD)}`);
    }
  }
  if (blocked) document.documentElement.classList.add('is-redirecting');
  if (me && !blocked) document.documentElement.dataset.density = getPrefs(me.id).density;

  const readyFns = [];
  document.addEventListener('DOMContentLoaded', () => {
    if (blocked) return;
    const u = GUARD && GUARD !== 'guest' ? currentUser() : null;
    if (u) {
      renderShell(u);
      startSessionWatch(u);
      const f = takeFlash();
      if (f) toast(f.message, f.type);
    }
    readyFns.forEach((fn) => {
      try { fn(u); } catch (err) { console.error(err); toast(err.message || 'Something went wrong', 'error'); }
    });
    document.body.classList.add('is-ready');
  });

  /* ------------------------------------------------------------------ public */
  window.App = {
    ready: (fn) => { if (!blocked) readyFns.push(fn); },
    K, store, db, ROLES, PERMISSIONS, ALL_PERMS, DEFAULT_ROLE_PERMS, STATUSES, PRIORITIES,
    esc, uid, nowISO, dayISO, fmtDate, fmtDateTime, timeAgo, isOverdue, params, initials, validEmail,
    passwordIssues, passwordStrength, safeNext, sleep, userName,
    audit, notify, getPrefs, setPrefs, getTheme, setTheme, applyTheme, flash, takeFlash,
    currentUser, login, logout, register, permsFor, can, canEditTask, canDeleteComment, assertCan, requireUser,
    tasks: tasksApi, resetDemoData, clearNotifs,
    icon, statusBadge, priorityBadge, roleBadge, avatar, toast, confirmDialog, formDialog, forms,
    paginate, renderPager, sortableHeaders, downloadCSV,
  };
})();
