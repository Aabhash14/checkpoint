/* Settings: theme, density, table size, session timeout, notifications, demo reset. */
App.ready((me) => {
  const $ = (id) => document.getElementById(id);
  const form = $('settings-form');
  const prefs = App.getPrefs(me.id);
  const savedTheme = App.getTheme();

  form.querySelector(`[name="theme"][value="${savedTheme}"]`).checked = true;
  form.querySelector(`[name="density"][value="${prefs.density}"]`).checked = true;
  $('page-size').value = String(prefs.pageSize);
  $('session-timeout').value = String(prefs.sessionTimeout);
  $('notifications').checked = prefs.notifications;

  // Live preview
  form.querySelectorAll('[name="theme"]').forEach((r) => r.addEventListener('change', () => App.applyTheme(r.value)));
  form.querySelectorAll('[name="density"]').forEach((r) => r.addEventListener('change', () => { document.documentElement.dataset.density = r.value; }));

  let saved = false;
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const theme = form.querySelector('[name="theme"]:checked').value;
    const patch = {
      density: form.querySelector('[name="density"]:checked').value,
      pageSize: Number($('page-size').value),
      sessionTimeout: Number($('session-timeout').value),
      notifications: $('notifications').checked,
    };
    App.setTheme(theme);
    App.setPrefs(me.id, patch);
    App.audit('user.settings_update', `Settings saved: theme ${theme}, density ${patch.density}, ${patch.pageSize} rows, ${patch.sessionTimeout} min timeout, notifications ${patch.notifications ? 'on' : 'off'}`);
    saved = true;
    App.toast('Settings saved');
  });

  // Undo unsaved previews when leaving
  window.addEventListener('pagehide', () => { if (!saved) App.applyTheme(savedTheme); });

  $('clear-notifs').addEventListener('click', async () => {
    if (!(await App.confirmDialog({ title: 'Clear all notifications?', message: 'Your notification list will be emptied.', confirmText: 'Clear' }))) return;
    App.clearNotifs(me.id);
    App.toast('Notifications cleared');
    const c = document.getElementById('notif-count');
    if (c) c.hidden = true;
    const m = document.getElementById('notif-menu');
    if (m) m.innerHTML = '<div class="dropdown-head"><strong>Notifications</strong></div><p class="empty-sm" data-testid="notifications-empty">You are all caught up.</p>';
  });

  if (App.can('system.reset')) {
    $('danger-zone').hidden = false;
    $('reset-data').addEventListener('click', async () => {
      const ok = await App.confirmDialog({ title: 'Reset all demo data?', message: 'Every user, task, permission and log entry goes back to the original demo state. Everyone is signed out.', confirmText: 'Reset everything', danger: true });
      if (!ok) return;
      App.resetDemoData();
      App.flash('Demo data was reset. Sign in again.', 'info');
      location.href = 'index.html';
    });
  }
});
