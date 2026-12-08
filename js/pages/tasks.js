/* Tasks list: search, filters, sort, pagination, bulk actions, CSV export. URL keeps the state. */
App.ready((me) => {
  const { esc, can, icon, STATUSES, PRIORITIES } = App;
  const $ = (id) => document.getElementById(id);
  const PRIO_RANK = { low: 0, medium: 1, high: 2, urgent: 3 };
  const STATUS_RANK = { todo: 0, in_progress: 1, review: 2, done: 3 };
  const canBulkEdit = can('tasks.edit.any') || can('tasks.edit.own');
  const canBulk = canBulkEdit || can('tasks.delete');

  const p = App.params();
  const state = {
    q: p.get('q') || '',
    status: p.get('status') || '',
    priority: p.get('priority') || '',
    assignee: p.get('assignee') || '',
    due: p.get('due') || '',
    sort: p.get('sort') || 'id',
    dir: p.get('dir') === 'asc' ? 'asc' : 'desc',
    page: parseInt(p.get('page'), 10) || 1,
  };
  const selected = new Set();
  let pageSize = App.getPrefs(me.id).pageSize;

  // ----- toolbar setup
  $('search-icon').outerHTML = icon('search');
  $('f-status').innerHTML = `<option value="">Any status</option><option value="open">Open (not done)</option>${Object.entries(STATUSES).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}`;
  $('f-priority').innerHTML = `<option value="">Any priority</option>${Object.entries(PRIORITIES).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}`;
  $('f-assignee').innerHTML = `<option value="">Anyone</option><option value="me">Assigned to me</option><option value="none">Unassigned</option>${App.db.users().map((u) => `<option value="${u.id}">${esc(u.name)}</option>`).join('')}`;
  $('q').value = state.q;
  ['status', 'priority', 'assignee', 'due'].forEach((k) => {
    const sel = $(`f-${k}`);
    sel.value = state[k];
    if (sel.value !== state[k]) state[k] = ''; // ignore unknown values from the URL
    sel.addEventListener('change', () => { state[k] = sel.value; state.page = 1; render(); });
  });
  let t;
  $('q').addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { state.q = $('q').value.trim(); state.page = 1; render(); }, 200); });
  $('clear-filters').addEventListener('click', () => {
    Object.assign(state, { q: '', status: '', priority: '', assignee: '', due: '', page: 1 });
    $('q').value = '';
    ['status', 'priority', 'assignee', 'due'].forEach((k) => { $(`f-${k}`).value = ''; });
    render();
  });

  if (can('tasks.create')) {
    const btn = $('new-task-btn');
    btn.innerHTML = `${icon('plus')}New task`;
    btn.hidden = false;
    btn.addEventListener('click', openCreate);
  }
  if (can('tasks.export')) {
    const btn = $('export-btn');
    btn.innerHTML = `${icon('download')}Export CSV`;
    btn.hidden = false;
    btn.addEventListener('click', () => {
      const rows = filtered();
      App.downloadCSV(`tasks-${App.dayISO()}.csv`, [
        ['ID', 'Title', 'Status', 'Priority', 'Assignee', 'Due date', 'Tags', 'Created', 'Updated'],
        ...rows.map((x) => [x.id, x.title, STATUSES[x.status], PRIORITIES[x.priority], App.userName(x.assigneeId), x.dueDate, x.tags.join(' '), x.createdAt, x.updatedAt]),
      ]);
      App.audit('task.export', `Exported ${rows.length} tasks to CSV`);
      App.toast(`Exported ${rows.length} tasks`);
    });
  }

  // ----- bulk actions
  if (canBulk) {
    $('th-check').innerHTML = '<input type="checkbox" id="check-all" aria-label="Select all tasks on this page" data-testid="select-all">';
    $('bulk-status').innerHTML = `<option value="">Change status to…</option>${Object.entries(STATUSES).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}`;
    if (!canBulkEdit) { $('bulk-status').hidden = true; $('bulk-apply').hidden = true; }
    if (!can('tasks.delete')) $('bulk-delete').hidden = true;
    $('bulk-clear').addEventListener('click', () => { selected.clear(); render(); });
    $('bulk-apply').addEventListener('click', () => {
      const status = $('bulk-status').value;
      if (!status) { App.toast('Choose a status first', 'warning'); return; }
      let updated = 0;
      let skipped = 0;
      selected.forEach((id) => {
        const task = App.db.task(id);
        if (!App.canEditTask(task)) { skipped += 1; return; }
        try { if (App.tasks.update(id, { status }).changed) updated += 1; } catch { skipped += 1; }
      });
      selected.clear();
      App.toast(`Updated ${updated} task${updated === 1 ? '' : 's'}${skipped ? ` (${skipped} skipped: no permission)` : ''}`, skipped ? 'warning' : 'success');
      render();
    });
    $('bulk-delete').addEventListener('click', async () => {
      const n = selected.size;
      const ok = await App.confirmDialog({ title: `Delete ${n} task${n === 1 ? '' : 's'}?`, message: 'This cannot be undone.', confirmText: 'Delete', danger: true });
      if (!ok) return;
      try {
        const removed = App.tasks.remove([...selected]);
        selected.clear();
        App.toast(`Deleted ${removed} task${removed === 1 ? '' : 's'}`);
        render();
      } catch (err) { App.toast(err.message, 'error'); }
    });
  } else {
    $('th-check').remove();
  }

  App.sortableHeaders($('tasks-table'), state, () => { state.page = 1; render(); });

  // ----- data
  function filtered() {
    const q = state.q.toLowerCase();
    const today = App.dayISO();
    const week = App.dayISO(7);
    const list = App.db.tasks().filter((x) => {
      if (q && !(`${x.id} ${x.title} ${x.tags.join(' ')}`.toLowerCase().includes(q))) return false;
      if (state.status === 'open' ? x.status === 'done' : state.status && x.status !== state.status) return false;
      if (state.priority && x.priority !== state.priority) return false;
      if (state.assignee === 'me' && x.assigneeId !== me.id) return false;
      if (state.assignee === 'none' && x.assigneeId) return false;
      if (state.assignee && !['me', 'none'].includes(state.assignee) && x.assigneeId !== state.assignee) return false;
      if (state.due === 'overdue' && !App.isOverdue(x)) return false;
      if (state.due === 'week' && !(x.dueDate && x.dueDate >= today && x.dueDate <= week && x.status !== 'done')) return false;
      if (state.due === 'none' && x.dueDate) return false;
      return true;
    });
    const key = {
      id: (x) => parseInt(x.id.slice(2), 10),
      title: (x) => x.title.toLowerCase(),
      status: (x) => STATUS_RANK[x.status],
      priority: (x) => PRIO_RANK[x.priority],
      assignee: (x) => App.userName(x.assigneeId).toLowerCase(),
      dueDate: (x) => x.dueDate || '9999-99-99',
    }[state.sort] || ((x) => x.id);
    const dir = state.dir === 'asc' ? 1 : -1;
    return list.sort((a, b) => (key(a) > key(b) ? dir : key(a) < key(b) ? -dir : 0));
  }

  function syncUrl() {
    const q = new URLSearchParams();
    if (state.q) q.set('q', state.q);
    ['status', 'priority', 'assignee', 'due'].forEach((k) => { if (state[k]) q.set(k, state[k]); });
    if (state.sort !== 'id' || state.dir !== 'desc') { q.set('sort', state.sort); q.set('dir', state.dir); }
    if (state.page > 1) q.set('page', state.page);
    const s = q.toString();
    history.replaceState(null, '', s ? `?${s}` : location.pathname);
  }

  function render() {
    const all = filtered();
    const pg = App.paginate(all, state.page, pageSize);
    state.page = pg.page;
    syncUrl();

    const users = new Map(App.db.users().map((u) => [u.id, u]));
    $('tasks-body').innerHTML = pg.items.map((x) => {
      const a = users.get(x.assigneeId);
      const editable = App.canEditTask(x);
      return `
        <tr data-id="${x.id}" class="${selected.has(x.id) ? 'selected' : ''}" data-testid="task-row">
          ${canBulk ? `<td class="col-check"><input type="checkbox" class="row-check" value="${x.id}" ${selected.has(x.id) ? 'checked' : ''} aria-label="Select ${x.id}" data-testid="select-task"></td>` : ''}
          <td class="task-id nowrap" data-testid="task-id">${x.id}</td>
          <td>
            <a class="task-title" href="task.html?id=${x.id}" data-testid="task-title">${esc(x.title)}</a>
            <div>${x.tags.map((g) => `<span class="tag">${esc(g)}</span>`).join('')}</div>
          </td>
          <td>${App.statusBadge(x.status)}</td>
          <td>${App.priorityBadge(x.priority)}</td>
          <td class="nowrap"><span class="person">${App.avatar(a, 'avatar-sm')}<span data-testid="task-assignee">${esc(a ? a.name : 'Unassigned')}</span></span></td>
          <td class="nowrap ${App.isOverdue(x) ? 'overdue' : ''}" data-testid="task-due">${App.fmtDate(x.dueDate)}${App.isOverdue(x) ? ' <span class="sr-only">(overdue)</span>' : ''}</td>
          <td class="col-actions">
            <a class="icon-btn" href="task.html?id=${x.id}" aria-label="View ${x.id}" title="View" data-testid="task-view">${icon('eye')}</a>
            ${editable ? `<button type="button" class="icon-btn" data-edit="${x.id}" aria-label="Edit ${x.id}" title="Edit" data-testid="task-edit">${icon('edit')}</button>` : ''}
            ${can('tasks.delete') ? `<button type="button" class="icon-btn danger" data-delete="${x.id}" aria-label="Delete ${x.id}" title="Delete" data-testid="task-delete">${icon('trash')}</button>` : ''}
          </td>
        </tr>`;
    }).join('');

    const filtersOn = state.q || state.status || state.priority || state.assignee || state.due;
    $('tasks-empty').hidden = all.length > 0;
    $('tasks-empty').innerHTML = filtersOn
      ? `${icon('search')}<h3>No tasks match your filters</h3><p>Try a different search or <button type="button" class="link-btn" id="empty-clear">clear all filters</button>.</p>`
      : `${icon('tasks')}<h3>No tasks yet</h3><p>${can('tasks.create') ? 'Create the first one to get started.' : 'Tasks will show up here once they are created.'}</p>`;
    const ec = $('empty-clear');
    if (ec) ec.addEventListener('click', () => $('clear-filters').click());
    $('tasks-table').hidden = all.length === 0;

    App.renderPager($('pager'), pg, (n) => { state.page = n; render(); window.scrollTo({ top: 0, behavior: 'smooth' }); });
    const sizeSel = document.createElement('label');
    sizeSel.className = 'muted small';
    sizeSel.innerHTML = `Rows <select data-testid="page-size">${[5, 10, 20, 50].map((n) => `<option ${n === pageSize ? 'selected' : ''}>${n}</option>`).join('')}</select>`;
    sizeSel.querySelector('select').addEventListener('change', (e) => {
      pageSize = Number(e.target.value);
      App.setPrefs(me.id, { pageSize });
      state.page = 1;
      render();
    });
    $('pager').prepend(sizeSel);

    // bulk bar
    if (canBulk) {
      [...selected].forEach((id) => { if (!App.db.task(id)) selected.delete(id); });
      $('bulkbar').hidden = selected.size === 0;
      $('bulk-count').textContent = `${selected.size} selected`;
      const all2 = $('check-all');
      const ids = pg.items.map((x) => x.id);
      all2.checked = ids.length > 0 && ids.every((id) => selected.has(id));
      all2.indeterminate = !all2.checked && ids.some((id) => selected.has(id));
    }
  }

  // ----- row events (delegated)
  $('tasks-body').addEventListener('change', (e) => {
    if (!e.target.classList.contains('row-check')) return;
    if (e.target.checked) selected.add(e.target.value); else selected.delete(e.target.value);
    render();
  });
  document.addEventListener('change', (e) => {
    if (e.target.id !== 'check-all') return;
    const ids = App.paginate(filtered(), state.page, pageSize).items.map((x) => x.id);
    ids.forEach((id) => (e.target.checked ? selected.add(id) : selected.delete(id)));
    render();
  });
  $('tasks-body').addEventListener('click', async (e) => {
    const edit = e.target.closest('[data-edit]');
    const del = e.target.closest('[data-delete]');
    if (edit) {
      if (await TaskForm.open(App.db.task(edit.dataset.edit))) render();
    } else if (del) {
      const task = App.db.task(del.dataset.delete);
      const ok = await App.confirmDialog({ title: `Delete ${task.id}?`, message: `"${task.title}" will be permanently deleted.`, confirmText: 'Delete task', danger: true });
      if (!ok) return;
      try {
        App.tasks.remove(task.id);
        selected.delete(task.id);
        App.toast(`${task.id} deleted`);
        render();
      } catch (err) { App.toast(err.message, 'error'); }
    }
  });

  async function openCreate() {
    if (await TaskForm.open()) { state.page = 1; render(); }
  }

  render();
  if (p.get('new') === '1' && can('tasks.create')) openCreate();
});
