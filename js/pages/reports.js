/* Reports: KPIs, two single-series bar charts and a workload table. */
App.ready(() => {
  const { esc, icon, STATUSES, PRIORITIES } = App;
  const $ = (id) => document.getElementById(id);
  const range = $('range');
  const p = App.params();
  if (['7', '30', '90', 'all'].includes(p.get('range'))) range.value = p.get('range');
  $('export-report').innerHTML = `${icon('download')}Export CSV`;

  function inRange() {
    const tasks = App.db.tasks();
    if (range.value === 'all') return tasks;
    const since = Date.now() - Number(range.value) * 864e5;
    return tasks.filter((t) => new Date(t.createdAt).getTime() >= since);
  }

  function workload(tasks) {
    const people = App.db.users().filter((u) => tasks.some((t) => t.assigneeId === u.id));
    const rows = people.map((u) => {
      const mine = tasks.filter((t) => t.assigneeId === u.id);
      const done = mine.filter((t) => t.status === 'done').length;
      return { user: u, total: mine.length, open: mine.length - done, done, overdue: mine.filter(App.isOverdue).length, rate: mine.length ? Math.round((done / mine.length) * 100) : 0 };
    });
    const un = tasks.filter((t) => !t.assigneeId);
    if (un.length) rows.push({ user: null, total: un.length, open: un.filter((t) => t.status !== 'done').length, done: un.filter((t) => t.status === 'done').length, overdue: un.filter(App.isOverdue).length, rate: Math.round((un.filter((t) => t.status === 'done').length / un.length) * 100) });
    return rows.sort((a, b) => b.open - a.open);
  }

  function bars(el, entries, noun) {
    const max = Math.max(1, ...entries.map((e) => e[2]));
    el.innerHTML = entries.map(([key, label, n]) => `
      <div class="bar-row" title="${esc(label)}: ${n} ${noun}" data-testid="bar-${key}">
        <span>${esc(label)}</span>
        <span class="bar-track"><span class="bar-fill" data-w="${(n / max) * 100}"></span></span>
        <span class="num" data-testid="bar-value-${key}">${n}</span>
      </div>`).join('');
    requestAnimationFrame(() => el.querySelectorAll('.bar-fill').forEach((b) => { b.style.width = `${b.dataset.w}%`; }));
  }

  function render() {
    const q = new URLSearchParams(location.search);
    if (range.value === 'all') q.delete('range'); else q.set('range', range.value);
    history.replaceState(null, '', q.toString() ? `?${q}` : location.pathname);

    const tasks = inRange();
    const done = tasks.filter((t) => t.status === 'done').length;
    const open = tasks.filter((t) => t.status !== 'done');
    const overdue = open.filter(App.isOverdue).length;
    const urgent = open.filter((t) => t.priority === 'urgent').length;
    const kpi = (label, value, hint, id, cls = '') => `<div class="stat ${cls}" data-testid="kpi-${id}"><div class="stat-label">${label}</div><div class="stat-value">${value}</div><div class="stat-hint">${hint}</div></div>`;
    $('kpis').innerHTML = [
      kpi('Tasks', tasks.length, 'Created in this period', 'total'),
      kpi('Completion rate', `${tasks.length ? Math.round((done / tasks.length) * 100) : 0}%`, `${done} of ${tasks.length} done`, 'completion'),
      kpi('Overdue', overdue, 'Open and past due', 'overdue', overdue ? 'danger' : ''),
      kpi('Urgent and open', urgent, 'Needs attention first', 'urgent'),
    ].join('');

    bars($('chart-status'), Object.entries(STATUSES).map(([k, v]) => [k, v, tasks.filter((t) => t.status === k).length]), 'tasks');
    bars($('chart-priority'), Object.entries(PRIORITIES).reverse().map(([k, v]) => [k, v, open.filter((t) => t.priority === k).length]), 'open tasks');

    const rows = workload(tasks);
    $('workload').innerHTML = rows.length ? rows.map((r) => `
      <tr data-testid="workload-row">
        <td><span class="person">${App.avatar(r.user, 'avatar-sm')}${esc(r.user ? r.user.name : 'Unassigned')}</span></td>
        <td>${r.total}</td><td>${r.open}</td><td>${r.done}</td>
        <td class="${r.overdue ? 'overdue' : ''}">${r.overdue}</td>
        <td><div style="display:flex;align-items:center;gap:10px"><div class="progress" style="flex:1" title="${r.rate}% complete"><span style="width:${r.rate}%"></span></div><span class="small" style="width:38px;text-align:right">${r.rate}%</span></div></td>
      </tr>`).join('') : '<tr><td colspan="6" class="muted">No tasks in this period.</td></tr>';
  }

  range.addEventListener('change', render);
  $('export-report').addEventListener('click', () => {
    const rows = workload(inRange());
    App.downloadCSV(`workload-report-${App.dayISO()}.csv`, [['Person', 'Total', 'Open', 'Done', 'Overdue', 'Completion %'], ...rows.map((r) => [r.user ? r.user.name : 'Unassigned', r.total, r.open, r.done, r.overdue, r.rate])]);
    App.audit('report.export', `Exported workload report (${range.options[range.selectedIndex].text})`);
    App.toast('Report exported');
  });
  render();
});
