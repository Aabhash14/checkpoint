/* Dashboard: role-aware summary. */
App.ready((me) => {
  const { esc, can, icon } = App;
  const tasks = App.db.tasks();
  const open = tasks.filter((t) => t.status !== 'done');
  const mine = open.filter((t) => t.assigneeId === me.id);
  const overdue = open.filter(App.isOverdue);
  const done = tasks.filter((t) => t.status === 'done');

  const h = new Date().getHours();
  const part = h < 12 ? 'morning' : h < 18 ? 'afternoon' : 'evening';
  document.getElementById('greeting').textContent = `Good ${part}, ${me.name.split(' ')[0]}`;
  document.getElementById('role-line').innerHTML = `You are signed in as ${App.roleBadge(me.role)} <span class="muted">${esc(App.ROLES[me.role].description)}</span>`;

  const actions = [];
  if (can('tasks.create')) actions.push(`<a href="tasks.html?new=1" class="btn btn-primary" data-testid="quick-new-task">${icon('plus')}New task</a>`);
  if (can('reports.view')) actions.push(`<a href="reports.html" class="btn" data-testid="quick-reports">${icon('chart')}Reports</a>`);
  if (can('users.manage')) actions.push(`<a href="users.html?new=1" class="btn" data-testid="quick-new-user">${icon('users')}Add user</a>`);
  document.getElementById('quick-actions').innerHTML = actions.join('');

  const stat = (label, value, href, hint, testid, cls = '') =>
    `<a class="stat ${cls}" href="${href}" data-testid="stat-${testid}"><div class="stat-label">${label}</div><div class="stat-value">${value}</div><div class="stat-hint">${hint}</div></a>`;
  const cards = [
    stat('Open tasks', open.length, 'tasks.html?status=open', `${tasks.length} tasks in total`, 'open'),
    stat('Assigned to me', mine.length, 'tasks.html?assignee=me&status=open', 'Open tasks on your plate', 'mine'),
    stat('Overdue', overdue.length, 'tasks.html?due=overdue', 'Past their due date', 'overdue', overdue.length ? 'danger' : ''),
    stat('Completed', done.length, 'tasks.html?status=done', `${tasks.length ? Math.round((done.length / tasks.length) * 100) : 0}% of all tasks`, 'done'),
  ];
  if (can('users.view')) {
    const users = App.db.users();
    cards.push(stat('Active users', users.filter((u) => u.status === 'active').length, 'users.html?status=active', `${users.length} accounts in total`, 'users'));
  }
  document.getElementById('stats').innerHTML = cards.join('');

  const myList = document.getElementById('my-tasks');
  const sorted = mine.slice().sort((a, b) => (a.dueDate || '9999').localeCompare(b.dueDate || '9999')).slice(0, 6);
  myList.innerHTML = sorted.length
    ? sorted.map((t) => `
      <li data-testid="my-task-item">
        <span class="task-id">${t.id}</span>
        <a class="grow truncate task-title" href="task.html?id=${t.id}">${esc(t.title)}</a>
        ${App.priorityBadge(t.priority)}
        <span class="small nowrap ${App.isOverdue(t) ? 'overdue' : 'muted'}">${App.fmtDate(t.dueDate)}</span>
      </li>`).join('')
    : `<li class="muted" data-testid="my-tasks-empty">Nothing assigned to you right now.</li>`;

  const counts = Object.keys(App.STATUSES).map((k) => [k, tasks.filter((t) => t.status === k).length]);
  const max = Math.max(1, ...counts.map((c) => c[1]));
  const bars = document.getElementById('status-bars');
  bars.innerHTML = counts.map(([k, n]) => `
    <a class="bar-row" href="tasks.html?status=${k}" style="color:inherit" data-testid="status-bar-${k}">
      <span>${App.STATUSES[k]}</span>
      <span class="bar-track"><span class="bar-fill" data-w="${(n / max) * 100}"></span></span>
      <span class="num">${n}</span>
    </a>`).join('');
  requestAnimationFrame(() => bars.querySelectorAll('.bar-fill').forEach((b) => { b.style.width = `${b.dataset.w}%`; }));

  const recent = tasks.slice().sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 6);
  document.getElementById('recent').innerHTML = recent.map((t) => {
    const last = t.history[t.history.length - 1];
    const who = App.db.user(last.by);
    return `
      <li data-testid="recent-item">
        ${App.avatar(who, 'avatar-sm')}
        <div class="grow">
          <div class="truncate"><strong>${esc(who ? who.name : 'Someone')}</strong> ${esc(last.text)} on <a href="task.html?id=${t.id}">${t.id}</a></div>
          <div class="muted small">${esc(t.title)}</div>
        </div>
        ${App.statusBadge(t.status)}
        <span class="muted small nowrap">${App.timeAgo(t.updatedAt)}</span>
      </li>`;
  }).join('');
});
