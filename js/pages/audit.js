/* Audit log (admin). */
App.ready((me) => {
  const { esc, icon } = App;
  const $ = (id) => document.getElementById(id);
  const state = { q: '', type: App.params().get('type') || '', user: '', page: 1 };
  const pageSize = Math.max(App.getPrefs(me.id).pageSize, 20);

  $('search-icon').outerHTML = icon('search');
  $('export-audit').innerHTML = `${icon('download')}Export CSV`;
  const names = [...new Set(App.db.auditLog().map((a) => a.userName))].sort();
  $('f-user').innerHTML = `<option value="">Everyone</option>${names.map((n) => `<option value="${esc(n)}">${esc(n)}</option>`).join('')}`;
  $('f-type').value = state.type;

  let tmr;
  $('q').addEventListener('input', () => { clearTimeout(tmr); tmr = setTimeout(() => { state.q = $('q').value.trim().toLowerCase(); state.page = 1; render(); }, 200); });
  $('f-type').addEventListener('change', () => { state.type = $('f-type').value; state.page = 1; render(); });
  $('f-user').addEventListener('change', () => { state.user = $('f-user').value; state.page = 1; render(); });

  const typeOf = (action) => {
    const head = action.split('.')[0];
    return head === 'report' ? 'task' : head;
  };

  function filtered() {
    return App.db.auditLog().filter((a) =>
      (!state.type || typeOf(a.action) === state.type)
      && (!state.user || a.userName === state.user)
      && (!state.q || `${a.action} ${a.details} ${a.userName}`.toLowerCase().includes(state.q)));
  }

  function render() {
    const list = filtered();
    const pg = App.paginate(list, state.page, pageSize);
    state.page = pg.page;
    $('audit-body').innerHTML = pg.items.map((a) => `
      <tr data-testid="audit-row">
        <td class="nowrap muted small" title="${App.fmtDateTime(a.at)}">${App.fmtDateTime(a.at)}</td>
        <td class="nowrap">${esc(a.userName)}</td>
        <td class="nowrap"><code data-testid="audit-action">${esc(a.action)}</code></td>
        <td>${esc(a.details)}</td>
      </tr>`).join('');
    $('audit-empty').hidden = list.length > 0;
    $('audit-empty').innerHTML = `${icon('list')}<h3>No events found</h3><p>Nothing matches these filters.</p>`;
    $('audit-body').closest('table').hidden = list.length === 0;
    App.renderPager($('pager'), pg, (n) => { state.page = n; render(); });
  }

  $('export-audit').addEventListener('click', () => {
    const rows = filtered();
    App.downloadCSV(`audit-log-${App.dayISO()}.csv`, [['Time', 'User', 'Event', 'Details'], ...rows.map((a) => [a.at, a.userName, a.action, a.details])]);
    App.toast(`Exported ${rows.length} events`);
  });

  $('clear-audit').addEventListener('click', async () => {
    const ok = await App.confirmDialog({ title: 'Clear the audit log?', message: 'All events will be deleted. This cannot be undone.', confirmText: 'Clear log', danger: true });
    if (!ok) return;
    App.db.clearAudit();
    App.audit('system.audit_cleared', 'Audit log cleared');
    App.toast('Audit log cleared');
    render();
  });

  render();
});
