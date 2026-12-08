# Checkpoint: a frontend-only test app for QA agents

Checkpoint is a small team task manager built as a **static, multi-page website**: plain HTML, CSS and JavaScript, no framework, no build step, no backend. It exists to give QA tools and agents something realistic to test after it is deployed: sign-in, role-based access control (RBAC), forms, tables, dialogs and more.

> **Not real security.** All data (users, passwords, sessions) lives in the browser's `localStorage`. Anyone can open DevTools and change it. Use it only for testing. Never put real credentials or customer data into it.

## Run it

Any static file server works. From this folder:

```bash
python -m http.server 8080
# or
npx serve .
```

Open http://localhost:8080. Opening `index.html` straight from disk (`file://`) also works.

## Deploy it

Upload the folder as-is to any static host (Netlify, Vercel, Cloudflare Pages, GitHub Pages, S3, Nginx). There is nothing to build. `404.html` is picked up automatically by Netlify, Cloudflare Pages and GitHub Pages. All links are relative, so the app also works from a sub-path such as `https://user.github.io/checkpoint/`.

Total size is about 180 KB (about 45 KB gzipped), with no external requests.

## Demo accounts

| Role | Email | Password | Notes |
|---|---|---|---|
| Admin | admin@demo.test | Admin@123 | Everything |
| Manager | manager@demo.test | Manager@123 | All tasks, reports, read-only users |
| Member | member@demo.test | Member@123 | Own and assigned tasks |
| Viewer | viewer@demo.test | Viewer@123 | Read-only |
| Member (disabled) | disabled@demo.test | Disabled@123 | Cannot sign in |

Other seeded users: `sam@demo.test` / `Sam@1234`, `priya@demo.test` / `Priya@123` (members), and `tom@demo.test` / `Tom@12345` (viewer). New sign-ups get the **Viewer** role.

To start over, sign in as admin, open **Settings**, then **Reset demo data**. You can also run `localStorage.clear()` in the console.

## Pages

| Page | File | Who can open it (default) |
|---|---|---|
| Sign in | `index.html` | Signed-out users |
| Create account | `register.html` | Signed-out users |
| Forgot password (mock) | `forgot-password.html` | Signed-out users |
| Dashboard | `dashboard.html` | `dashboard.view` (everyone) |
| Tasks list | `tasks.html` | `tasks.view` (everyone) |
| Task details | `task.html?id=T-1001` | `tasks.view` (everyone) |
| Reports | `reports.html` | `reports.view` (admin, manager) |
| Users | `users.html` | `users.view` (admin, manager read-only) |
| Roles & permissions | `roles.html` | `roles.manage` (admin) |
| Audit log | `audit.html` | `audit.view` (admin) |
| Profile | `profile.html` | Any signed-in user |
| Settings | `settings.html` | Any signed-in user |
| Access denied | `403.html` | Any signed-in user |
| Not found | `404.html` | Anyone |

## Default permission matrix

Admins always have every permission. Admins can change the other roles on **Roles & permissions**, and changes apply on the user's next page load.

| Permission | Admin | Manager | Member | Viewer |
|---|:-:|:-:|:-:|:-:|
| `dashboard.view` | ✓ | ✓ | ✓ | ✓ |
| `tasks.view` | ✓ | ✓ | ✓ | ✓ |
| `tasks.create` | ✓ | ✓ | ✓ | |
| `tasks.edit.own` (created by or assigned to you) | ✓ | ✓ | ✓ | |
| `tasks.edit.any` | ✓ | ✓ | | |
| `tasks.delete` | ✓ | ✓ | | |
| `tasks.export` | ✓ | ✓ | | |
| `comments.create` | ✓ | ✓ | ✓ | |
| `reports.view` | ✓ | ✓ | | |
| `users.view` | ✓ | ✓ | | |
| `users.manage` | ✓ | | | |
| `roles.manage` | ✓ | | | |
| `audit.view` | ✓ | | | |
| `system.reset` | ✓ | | | |

RBAC is enforced in three places:
1. **Page guard.** Each page declares the permission it needs. Signed-out users go to `index.html?next=<page>`. Signed-in users without the permission go to `403.html`, and the attempt is logged.
2. **UI.** Buttons, menu items and table columns the user may not use are not rendered.
3. **Actions.** Create, update, delete and comment check permissions again before writing. Blocked attempts are logged as `access.denied`.

## Features

- **Auth:** field validation, show/hide password, "Remember me" (30 days) or idle sign-out (1–60 minutes, set in Settings), lockout for 60 seconds after 5 failed attempts, disabled accounts, redirect back to the requested page after sign-in (only internal pages are allowed in `next=`), sign-out in other tabs is detected.
- **Register:** password strength meter, password rules, duplicate email check, terms checkbox.
- **Forgot password:** always shows the same message whether or not the account exists, so accounts cannot be discovered this way.
- **Dashboard:** role-aware stats, quick actions, my open tasks, status breakdown, recent activity.
- **Tasks:** search (press `/` to focus it), filters (status, priority, assignee, due date), column sort, pagination with adjustable page size, filters and sort saved in the URL (deep-linkable), bulk status change and bulk delete, CSV export, create/edit dialog with validation (`?new=1` opens it).
- **Task details:** inline status change, edit, delete, comments (Ctrl+Enter to post; you can delete your own, admins can delete any), change history.
- **Users:** search, role and status filters, sort, add, edit, change role, disable/enable, reset password (shows a temporary password), delete (their tasks become unassigned). You cannot change your own role, disable or delete yourself, or remove the last active admin.
- **Roles & permissions:** editable matrix, save, reset to defaults, warning about unsaved changes.
- **Reports:** KPIs, bar charts, workload table, period filter, CSV export.
- **Audit log:** every sign-in, change and denied action, with filters, search, CSV export and a clear button.
- **Profile:** edit name and email, change password (checks the current password), list of your effective permissions.
- **Settings:** light/dark/system theme, comfortable/compact density, rows per page, session timeout, notification toggle, admin-only data reset.
- **Notifications:** bell with unread count. You are notified when someone assigns a task to you, comments on it, changes its status, or changes your role. Includes "mark all as read".
- **UX:** toasts, confirmation dialogs, empty states, responsive layout with a mobile slide-out menu, keyboard and screen-reader friendly markup, reduced-motion support.

## Writing tests

Interactive elements have stable `data-testid` attributes, for example:

- Sign in: `login-email`, `login-password`, `login-remember`, `login-submit`, `login-alert` (has `data-code` = `invalid` / `locked` / `disabled`), `demo-use-admin`
- Shell: `sidebar-nav`, `nav-tasks`, `page-title`, `current-user-name`, `current-user-role`, `user-menu-button`, `logout-button`, `notifications-button`, `notifications-count`
- Tasks: `tasks-search`, `filter-status`, `filter-priority`, `filter-assignee`, `filter-due`, `tasks-new`, `tasks-export`, `task-row`, `task-id`, `task-edit`, `task-delete`, `select-task`, `select-all`, `bulk-status`, `bulk-apply`, `bulk-delete`, `sort-priority`, `pagination-next`
- Dialogs: `task-dialog`, `user-dialog`, `confirm-dialog`, `dialog-submit`, `dialog-cancel`, `confirm-ok`, `confirm-cancel`
- Form errors: `<input's data-testid>-error`, for example `task-form-title-error` or `register-email-error`
- Toasts: `toast` (has `data-type` = `success` / `error` / `warning` / `info`)
- Pages: `page-dashboard`, `page-tasks`, `page-forbidden`, and so on, on each `<main>`

### Suggested scenarios

1. Opening `tasks.html` while signed out redirects to sign-in. After signing in you land back on `tasks.html`.
2. A wrong password shows "N attempts left". The 5th failure locks the account for 60 seconds.
3. `disabled@demo.test` with the correct password is refused.
4. A viewer sees no New / Edit / Delete buttons, cannot comment, and gets 403 on `reports.html`, `users.html`, `roles.html` and `audit.html`.
5. A member can edit tasks they created or are assigned to, but not other tasks, and cannot delete.
6. A manager sees Users read-only and can bulk-update and delete tasks.
7. An admin grants `reports.view` to Viewer. The viewer now sees Reports in the menu and can open it.
8. An admin disables a user. That user is signed out on their next page load.
9. The assignee of a new task gets a notification.
10. Filters and sort survive a page reload because they are stored in the URL.
11. Every change appears in the audit log.
12. Settings → theme and density are applied and persist after a reload.

## Project layout

```
index.html, register.html, forgot-password.html   sign-in pages
dashboard.html … settings.html, 403.html, 404.html  app pages
css/style.css            all styles (light and dark themes)
js/core.js               storage, demo data, auth, RBAC, layout, UI helpers
js/task-form.js          shared create/edit task dialog
js/pages/*.js            one script per page
```
