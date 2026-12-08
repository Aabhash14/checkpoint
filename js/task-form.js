/* Shared create / edit task dialog (used by tasks.html and task.html). */
window.TaskForm = {
  /** Opens the dialog. Resolves with the saved task, or null if cancelled. */
  open(task = null) {
    const { esc, STATUSES, PRIORITIES, forms } = App;
    const isNew = !task;
    const t = task || { title: '', description: '', status: 'todo', priority: 'medium', assigneeId: App.currentUser().id, dueDate: '', tags: [] };
    const users = App.db.users().filter((u) => u.status === 'active' || u.id === t.assigneeId);
    const opts = (map, val) => Object.entries(map).map(([k, v]) => `<option value="${k}" ${k === val ? 'selected' : ''}>${v}</option>`).join('');

    const body = `
      <div class="field">
        <label for="tf-title">Title</label>
        <input id="tf-title" maxlength="120" value="${esc(t.title)}" data-testid="task-form-title">
      </div>
      <div class="field">
        <label for="tf-desc">Description <span class="muted">(optional)</span></label>
        <textarea id="tf-desc" maxlength="1000" data-testid="task-form-description">${esc(t.description)}</textarea>
      </div>
      <div class="field-row">
        <div class="field">
          <label for="tf-status">Status</label>
          <select id="tf-status" data-testid="task-form-status">${opts(STATUSES, t.status)}</select>
        </div>
        <div class="field">
          <label for="tf-priority">Priority</label>
          <select id="tf-priority" data-testid="task-form-priority">${opts(PRIORITIES, t.priority)}</select>
        </div>
      </div>
      <div class="field-row">
        <div class="field">
          <label for="tf-assignee">Assignee</label>
          <select id="tf-assignee" data-testid="task-form-assignee">
            <option value="">Unassigned</option>
            ${users.map((u) => `<option value="${u.id}" ${u.id === t.assigneeId ? 'selected' : ''}>${esc(u.name)}</option>`).join('')}
          </select>
        </div>
        <div class="field">
          <label for="tf-due">Due date <span class="muted">(optional)</span></label>
          <input id="tf-due" type="date" value="${esc(t.dueDate)}" data-testid="task-form-due">
        </div>
      </div>
      <div class="field">
        <label for="tf-tags">Tags <span class="muted">(comma separated, up to 5)</span></label>
        <input id="tf-tags" value="${esc((t.tags || []).join(', '))}" placeholder="frontend, bug" data-testid="task-form-tags">
      </div>`;

    return new Promise((resolve) => {
      let saved = null;
      const d = App.formDialog({
        title: isNew ? 'New task' : `Edit ${t.id}`,
        submitText: isNew ? 'Create task' : 'Save changes',
        testid: 'task-dialog',
        body,
        onSubmit: (form) => {
          forms.clear(form);
          const $ = (id) => form.querySelector(id);
          const title = $('#tf-title').value.trim();
          const description = $('#tf-desc').value.trim();
          const dueDate = $('#tf-due').value;
          const tags = [...new Set($('#tf-tags').value.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean))];
          let ok = true;
          if (!title) ok = forms.setError($('#tf-title'), 'Title is required.') && ok;
          else if (title.length < 3) ok = forms.setError($('#tf-title'), 'Title must be at least 3 characters.') && ok;
          if (dueDate && !/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) ok = forms.setError($('#tf-due'), 'Enter a valid date.') && ok;
          else if (dueDate && dueDate < App.dayISO() && dueDate !== t.dueDate) ok = forms.setError($('#tf-due'), 'Due date cannot be in the past.') && ok;
          if (tags.length > 5) ok = forms.setError($('#tf-tags'), 'Use at most 5 tags.') && ok;
          else if (tags.some((g) => g.length > 20)) ok = forms.setError($('#tf-tags'), 'Each tag must be 20 characters or fewer.') && ok;
          if (!ok) { forms.focusFirstError(form); return false; }

          const data = { title, description, status: $('#tf-status').value, priority: $('#tf-priority').value, assigneeId: $('#tf-assignee').value || null, dueDate, tags };
          try {
            if (isNew) {
              saved = App.tasks.create(data);
              App.toast(`${saved.id} created`);
            } else {
              const res = App.tasks.update(t.id, data);
              saved = res.task;
              App.toast(res.changed ? `${saved.id} updated` : 'No changes to save', res.changed ? 'success' : 'info');
            }
            return true;
          } catch (err) {
            App.toast(err.message, 'error');
            return false;
          }
        },
      });
      d.addEventListener('close', () => resolve(saved));
    });
  },
};
