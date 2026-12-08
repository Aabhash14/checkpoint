/* 403 page. */
App.ready((me) => {
  const p = App.params();
  const from = p.get('from');
  const perm = p.get('perm');
  const msg = document.getElementById('forbidden-msg');
  msg.innerHTML = `${from ? `<code>${App.esc(from)}</code> needs ` : 'This page needs '}${perm ? `the <code>${App.esc(perm)}</code> permission` : 'a permission you do not have'}. Your role is ${App.roleBadge(me.role)}. Ask an admin if you need access.`;
  if (!App.can('dashboard.view')) document.querySelector('[data-testid="forbidden-home"]').remove();
});
