/* Task details: inline status change, edit, delete, comments, history. */
App.ready((me) => {
  const { esc, can, icon } = App;
  const id = App.params().get('id');
  const root = document.getElementById('task-root');
  document.getElementById('back-link').innerHTML = `${icon('back')}Back to tasks`;

  function render() {
    const t = App.db.task(id);
    if (!t) {
      document.title = 'Task not found · Checkpoint';
      root.innerHTML = `
        <section class="card"><div class="empty" data-testid="task-not-found">
          ${icon('search')}<h3>Task not found</h3>
          <p>${id ? `There is no task with ID <code>${esc(id)}</code>. It may have been deleted.` : 'No task ID was given.'}</p>
          <a href="tasks.html" class="btn">Go to tasks</a>
        </div></section>`;
      return;
    }
    document.title = `${t.id} ${t.title} · Checkpoint`;
    const editable = App.canEditTask(t);
    const a = App.db.user(t.assigneeId);
    const c = App.db.user(t.createdBy);

    root.innerHTML = `
      <div class="page-head">
        <div>
          <div class="task-id" data-testid="task-detail-id">${t.id}</div>
          <h2 data-testid="task-detail-title">${esc(t.title)}</h2>
          <p>${App.statusBadge(t.status)} ${App.priorityBadge(t.priority)} ${App.isOverdue(t) ? '<span class="badge prio-urgent" data-testid="overdue-badge">Overdue</span>' : ''}</p>
        </div>
        <div class="actions">
          ${editable ? `<button type="button" class="btn" id="edit-btn" data-testid="task-detail-edit">${icon('edit')}Edit</button>` : ''}
          ${can('tasks.delete') ? `<button type="button" class="btn btn-danger" id="delete-btn" data-testid="task-detail-delete">${icon('trash')}Delete</button>` : ''}
        </div>
      </div>
      ${editable ? '' : '<div class="alert alert-info" data-testid="task-readonly-note">' + icon('lock') + '<span>You can view this task but not change it.</span></div>'}
      <div class="grid grid-3">
        <div>
          <section class="card">
            <div class="card-head"><h2>Description</h2></div>
            <div class="card-body description" data-testid="task-detail-description">${t.description ? esc(t.description) : '<span class="muted">No description.</span>'}</div>
          </section>
          <section class="card" data-testid="comments">
            <div class="card-head"><h2>Comments <span class="muted" data-testid="comment-count">(${t.comments.length})</span></h2></div>
            <div class="card-body">
              <div id="comment-list">
                ${t.comments.length ? t.comments.map((cm) => {
                  const u = App.db.user(cm.by);
                  return `
                  <div class="comment" data-testid="comment-item">
                    ${App.avatar(u)}
                    <div class="comment-body">
                      <div><strong>${esc(u ? u.name : 'Deleted user')}</strong> <span class="muted small">${App.timeAgo(cm.at)}</span></div>
                      <p data-testid="comment-text">${esc(cm.text)}</p>
                    </div>
                    ${App.canDeleteComment(cm) ? `<button type="button" class="icon-btn danger" data-del-comment="${cm.id}" aria-label="Delete comment" title="Delete comment" data-testid="comment-delete">${icon('trash')}</button>` : ''}
                  </div>`;
                }).join('') : '<p class="muted" data-testid="comments-empty">No comments yet.</p>'}
              </div>
              ${can('comments.create') ? `
                <form id="comment-form" novalidate style="margin-top:16px" data-testid="comment-form">
                  <div class="field">
                    <label for="comment-text">Add a comment</label>
                    <textarea id="comment-text" maxlength="500" placeholder="Write a comment…" data-testid="comment-input"></textarea>
                    <p class="hint"><span id="comment-chars">0</span>/500 · Ctrl+Enter to post</p>
                  </div>
                  <button type="submit" class="btn btn-primary" data-testid="comment-submit">${icon('comment')}Post comment</button>
                </form>` : '<p class="muted small" style="margin-top:12px" data-testid="comments-no-permission">You do not have permission to comment.</p>'}
            </div>
          </section>
        </div>
        <div>
          <section class="card">
            <div class="card-head"><h2>Details</h2></div>
            <div class="card-body">
              <dl class="kv">
                <dt><label for="status-select">Status</label></dt>
                <dd>${editable
                  ? `<select id="status-select" data-testid="task-detail-status">${Object.entries(App.STATUSES).map(([k, v]) => `<option value="${k}" ${k === t.status ? 'selected' : ''}>${v}</option>`).join('')}</select>`
                  : App.statusBadge(t.status)}</dd>
                <dt>Priority</dt><dd>${App.priorityBadge(t.priority)}</dd>
                <dt>Assignee</dt><dd><span class="person" data-testid="task-detail-assignee">${App.avatar(a, 'avatar-sm')}${esc(a ? a.name : 'Unassigned')}</span></dd>
                <dt>Created by</dt><dd><span class="person">${App.avatar(c, 'avatar-sm')}${esc(c ? c.name : 'Deleted user')}</span></dd>
                <dt>Due date</dt><dd class="${App.isOverdue(t) ? 'overdue' : ''}" data-testid="task-detail-due">${App.fmtDate(t.dueDate)}</dd>
                <dt>Created</dt><dd>${App.fmtDateTime(t.createdAt)}</dd>
                <dt>Updated</dt><dd>${App.fmtDateTime(t.updatedAt)}</dd>
                <dt>Tags</dt><dd>${t.tags.length ? t.tags.map((g) => `<span class="tag">${esc(g)}</span>`).join('') : '<span class="muted">None</span>'}</dd>
              </dl>
            </div>
          </section>
          <section class="card" data-testid="task-history">
            <div class="card-head"><h2>History</h2></div>
            <div class="card-body">
              <ul class="timeline">
                ${t.history.slice().reverse().map((h) => `<li data-testid="history-item"><strong>${esc(App.userName(h.by))}</strong> ${esc(h.text)}<div class="muted small">${App.fmtDateTime(h.at)}</div></li>`).join('')}
              </ul>
            </div>
          </section>
        </div>
      </div>`;

    wire(t);
  }

  function wire(t) {
    const statusSel = document.getElementById('status-select');
    if (statusSel) statusSel.addEventListener('change', () => {
      try {
        App.tasks.update(t.id, { status: statusSel.value });
        App.toast(`Status changed to ${App.STATUSES[statusSel.value]}`);
        render();
      } catch (err) { App.toast(err.message, 'error'); render(); }
    });

    const editBtn = document.getElementById('edit-btn');
    if (editBtn) editBtn.addEventListener('click', async () => { if (await TaskForm.open(App.db.task(t.id))) render(); });

    const delBtn = document.getElementById('delete-btn');
    if (delBtn) delBtn.addEventListener('click', async () => {
      const ok = await App.confirmDialog({ title: `Delete ${t.id}?`, message: `"${t.title}" will be permanently deleted.`, confirmText: 'Delete task', danger: true });
      if (!ok) return;
      try {
        App.tasks.remove(t.id);
        App.flash(`${t.id} deleted`);
        location.href = 'tasks.html';
      } catch (err) { App.toast(err.message, 'error'); }
    });

    root.querySelectorAll('[data-del-comment]').forEach((b) => b.addEventListener('click', async () => {
      if (!(await App.confirmDialog({ title: 'Delete comment?', message: 'This comment will be removed for everyone.', confirmText: 'Delete', danger: true }))) return;
      try { App.tasks.removeComment(t.id, b.dataset.delComment); App.toast('Comment deleted'); render(); } catch (err) { App.toast(err.message, 'error'); }
    }));

    const form = document.getElementById('comment-form');
    if (form) {
      const ta = document.getElementById('comment-text');
      const chars = document.getElementById('comment-chars');
      ta.addEventListener('input', () => { chars.textContent = ta.value.length; });
      ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) form.requestSubmit(); });
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        App.forms.clear(form);
        const text = ta.value.trim();
        if (!text) { App.forms.setError(ta, 'Comment cannot be empty.'); ta.focus(); return; }
        try {
          App.tasks.addComment(t.id, text);
          App.toast('Comment posted');
          render();
          document.getElementById('comment-text').focus();
        } catch (err) { App.toast(err.message, 'error'); }
      });
    }
  }

  render();
});
