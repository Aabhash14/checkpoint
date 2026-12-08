# Checkpoint business rules

This is the source of truth for how Checkpoint should behave. Each rule has an ID (for example `AUTH-07`) so test cases and bug reports can point to it. Text in quotes is the exact message shown to the user.

If the app does something different from this document, that is a bug in the app or in this document. Report it either way.

**Contents**

1. [Glossary](#1-glossary)
2. [Roles and permissions](#2-roles-and-permissions)
3. [Sign-in and sessions](#3-sign-in-and-sessions)
4. [Registration](#4-registration)
5. [Forgot password](#5-forgot-password)
6. [Tasks](#6-tasks)
7. [Task list](#7-task-list)
8. [Comments](#8-comments)
9. [Users](#9-users)
10. [Roles & permissions page](#10-roles--permissions-page)
11. [Reports](#11-reports)
12. [Audit log](#12-audit-log)
13. [Profile](#13-profile)
14. [Settings](#14-settings)
15. [Notifications](#15-notifications)
16. [Demo data](#16-demo-data)
17. [Audit event catalogue](#17-audit-event-catalogue)
18. [Known limitations](#18-known-limitations)

---

## 1. Glossary

| Term | Meaning |
|---|---|
| **Open task** | A task whose status is not `Done`. |
| **Overdue task** | An open task with a due date before today (in the browser's local time). A task due today is not overdue. |
| **Own task** | A task the user created **or** is assigned to. |
| **Active admin** | A user with role Admin and status Active. |
| **Signed-in user** | A user with a valid, unexpired session whose account exists and is Active. |
| **Today** | The current date in the browser's local timezone. |

Task values:

| Status (key → label) | Priority (key → label) |
|---|---|
| `todo` → To do | `low` → Low |
| `in_progress` → In progress | `medium` → Medium |
| `review` → In review | `high` → High |
| `done` → Done | `urgent` → Urgent |

---

## 2. Roles and permissions

### 2.1 Roles

| Role | Purpose |
|---|---|
| Admin | Full access, including users, roles, audit log and system settings. |
| Manager | Manages every task, sees reports and the user list. |
| Member | Creates tasks and edits the ones they created or are assigned to. |
| Viewer | Read-only access to the dashboard and tasks. |

### 2.2 Default permissions

| Permission | Admin | Manager | Member | Viewer |
|---|:-:|:-:|:-:|:-:|
| `dashboard.view` View dashboard | ✓ | ✓ | ✓ | ✓ |
| `tasks.view` View tasks | ✓ | ✓ | ✓ | ✓ |
| `tasks.create` Create tasks | ✓ | ✓ | ✓ | |
| `tasks.edit.own` Edit own tasks | ✓ | ✓ | ✓ | |
| `tasks.edit.any` Edit any task | ✓ | ✓ | | |
| `tasks.delete` Delete tasks | ✓ | ✓ | | |
| `tasks.export` Export tasks to CSV | ✓ | ✓ | | |
| `comments.create` Comment on tasks | ✓ | ✓ | ✓ | |
| `reports.view` View reports | ✓ | ✓ | | |
| `users.view` View users | ✓ | ✓ | | |
| `users.manage` Create, edit, delete users | ✓ | | | |
| `roles.manage` Manage roles and permissions | ✓ | | | |
| `audit.view` View audit log | ✓ | | | |
| `system.reset` Reset demo data | ✓ | | | |

### 2.3 Rules

| ID | Rule |
|---|---|
| RBAC-01 | Admins always have every permission. This cannot be changed. |
| RBAC-02 | Permissions for Manager, Member and Viewer can be changed by anyone with `roles.manage` (see §10). |
| RBAC-03 | A user's permissions are read fresh on every page load. Changes to roles or permissions apply on the affected user's next page load, not instantly. |
| RBAC-04 | Each page requires one permission (see table below). A signed-out user is sent to `index.html?next=<page and query>`. A signed-in user without the permission is sent to `403.html?from=<page>&perm=<permission>`, and an `access.denied` event is logged. |
| RBAC-05 | Buttons, menu links, table columns and form fields for actions the user may not perform are **not shown** (not just disabled). |
| RBAC-06 | Every write action (create, edit, delete, comment) checks permission again before saving. If the check fails, the action is refused with "You do not have permission to do that." (or the edit-specific message in TASK-09), and `access.denied` is logged. |
| RBAC-07 | The sidebar shows only the pages the user can open. Profile and Settings are always shown. |
| RBAC-08 | The 403 page names the page and the missing permission, shows the user's role, and hides "Go to dashboard" if the user lacks `dashboard.view`. |

Page access:

| Page | Required |
|---|---|
| `index.html`, `register.html`, `forgot-password.html` | Signed out. Signed-in users are redirected (AUTH-14). |
| `dashboard.html` | `dashboard.view` |
| `tasks.html`, `task.html` | `tasks.view` |
| `reports.html` | `reports.view` |
| `users.html` | `users.view` |
| `roles.html` | `roles.manage` |
| `audit.html` | `audit.view` |
| `profile.html`, `settings.html`, `403.html` | Any signed-in user |
| `404.html` | Anyone |

---

## 3. Sign-in and sessions

### 3.1 Sign-in form

| ID | Rule |
|---|---|
| AUTH-01 | Email is required: "Email is required." |
| AUTH-02 | Email must look like `name@domain.tld`: "Enter a valid email address." |
| AUTH-03 | Password is required: "Password is required." |
| AUTH-04 | Email is matched case-insensitively, ignoring leading and trailing spaces. Password is case-sensitive. |
| AUTH-05 | The sign-in request takes about 350 ms. During it the button shows a spinner and is disabled. |
| AUTH-06 | A wrong email **or** wrong password gives the same message, so attackers can't tell which accounts exist: "Invalid email or password. N attempts left." (singular "1 attempt left"). The password field is cleared and focused. |
| AUTH-07 | Failed attempts are counted **per email address**, including emails with no account. |
| AUTH-08 | The 5th failed attempt locks that email for **60 seconds**: "Too many failed attempts. Try again in 60 seconds." |
| AUTH-09 | While locked, every attempt for that email is refused, **even with the correct password**: "Too many failed attempts. Try again in N seconds." |
| AUTH-10 | When the lock ends, the counter starts again from 0. A successful sign-in also resets it. |
| AUTH-11 | A disabled account with the **correct** password gets "This account has been disabled. Contact your administrator." With a wrong password it gets the normal AUTH-06 message. |
| AUTH-12 | After a successful sign-in the user goes to the `next` page if it is allowed (AUTH-13), otherwise to `dashboard.html`. A toast says "Welcome back, {first name}!". |
| AUTH-13 | `next` is allowed only if it is a local page name such as `tasks.html` or `tasks.html?status=done`. External URLs, paths with `/`, and the pages `index`, `register`, `forgot-password` and `404` are ignored. This prevents redirects to other sites. |
| AUTH-14 | A signed-in user who opens the sign-in, register or forgot-password page is redirected to the allowed `next` page, or to the dashboard. |
| AUTH-15 | If the sign-in page was reached through a redirect and there is no other message, it shows "Please sign in to continue." |
| AUTH-16 | Successful sign-in updates the user's "Last sign-in" time. |
| AUTH-17 | The "Use" buttons in the demo accounts table only fill the form. They do not submit it. |

### 3.2 Sessions

| ID | Rule |
|---|---|
| SESS-01 | One session per browser (all tabs share it). Signing in as another user replaces the session. Other open tabs reload as the new user. |
| SESS-02 | **Remember me on:** the session lasts **30 days** and never times out from inactivity. |
| SESS-03 | **Remember me off:** the session ends after the user's inactivity timeout (default **30 minutes**, see SET-04). |
| SESS-04 | Clicks, key presses, mouse movement, scrolling and touch count as activity and extend the session. Activity is recorded at most once every 5 seconds. |
| SESS-05 | Open pages check the session every 10 seconds. An expired session sends the user to sign-in with "Your session expired. Please sign in again." and logs `auth.session_expired`. |
| SESS-06 | If the signed-in user's account is disabled or deleted, the next check signs them out with "Your account has been disabled." or "Your account no longer exists." |
| SESS-07 | Signing out in one tab sends every other open tab to sign-in with "You were signed out in another tab." |
| SESS-08 | Sign out (user menu → Sign out) logs `auth.logout` and shows "You have been signed out." on the sign-in page. |

---

## 4. Registration

| ID | Rule |
|---|---|
| REG-01 | Name is required ("Name is required.") and at least 2 characters after trimming ("Name must be at least 2 characters."). Maximum 60 characters. |
| REG-02 | Email is required and must be valid (AUTH-01, AUTH-02). |
| REG-03 | Email must not already be used by another account, compared case-insensitively: "An account with this email already exists." |
| REG-04 | The password must meet every rule in PW-01, otherwise "Password needs {missing rules}." |
| REG-05 | Confirm password is required ("Please confirm your password.") and must match ("Passwords do not match."). |
| REG-06 | The terms checkbox must be ticked: "You must accept the terms to continue." |
| REG-07 | All errors are shown together, and the first invalid field is focused. |
| REG-08 | New accounts get role **Viewer** and status **Active**. The email is saved in lowercase. |
| REG-09 | After registering, the user is **not** signed in. They go to `index.html?email=<email>` with the email pre-filled and the message "Account created. You can sign in now." |
| REG-10 | Every active admin gets the notification "New user registered: {name}". |

### Password rules (used everywhere)

| ID | Rule |
|---|---|
| PW-01 | A password needs at least 8 characters, an uppercase letter, a lowercase letter, a number and a special character (anything except a letter or digit). |
| PW-02 | The strength meter shows Weak, Fair, Good or Strong. It is a hint only. The rules in PW-01 decide whether a password is accepted. |

---

## 5. Forgot password

| ID | Rule |
|---|---|
| FP-01 | Email is required and must be valid. |
| FP-02 | The same message is shown whether or not the account exists: "If an account exists for {email}, a reset link is on its way." |
| FP-03 | No email is actually sent, and no password is changed. The request is logged as `auth.password_reset_requested`. |

---

## 6. Tasks

### 6.1 Fields

| Field | Rules |
|---|---|
| ID | Set automatically: `T-` followed by (highest existing number + 1), starting at `T-1001`. Never reused while a higher ID exists. Read-only. |
| Title | Required ("Title is required."), 3 to 120 characters after trimming ("Title must be at least 3 characters."). |
| Description | Optional, up to 1000 characters. |
| Status | Required. Defaults to **To do**. |
| Priority | Required. Defaults to **Medium**. |
| Assignee | Optional. Defaults to **the current user** when creating. The list shows active users, plus the current assignee even if they are disabled. |
| Due date | Optional. Must be a valid date. Cannot be in the past ("Due date cannot be in the past."), except that an existing past due date can be kept unchanged when editing. |
| Tags | Optional, comma-separated. Spaces are trimmed, tags are lowercased, duplicates removed. At most 5 tags ("Use at most 5 tags."), each at most 20 characters ("Each tag must be 20 characters or fewer."). |
| Created by, Created, Updated | Set automatically. |

### 6.2 Rules

| ID | Rule |
|---|---|
| TASK-01 | Creating a task requires `tasks.create`. On success: "{ID} created". |
| TASK-02 | `tasks.html?new=1` opens the create dialog straight away if the user has `tasks.create`. Otherwise the parameter is ignored. |
| TASK-03 | A user may edit a task if they have `tasks.edit.any`, **or** if they have `tasks.edit.own` and created the task or are assigned to it. |
| TASK-04 | Users who may not edit a task see no Edit button and no status dropdown, plus the note "You can view this task but not change it." |
| TASK-05 | Saving an edit with no actual changes saves nothing, adds no history and logs nothing. It shows "No changes to save". |
| TASK-06 | Each changed field adds a history line, for example "changed status from To do to Done" or "changed assignee from Unassigned to Sam Lee". A description change adds "updated the description". The Updated time is refreshed. |
| TASK-07 | On the task details page, the status can be changed directly from the dropdown. Toast: "Status changed to {Status}". |
| TASK-08 | Deleting requires `tasks.delete` and a confirmation. Deletion is permanent. Deleting from the details page returns to the task list with "{ID} deleted". |
| TASK-09 | An edit without permission is refused with "You do not have permission to edit this task." and logged as `access.denied`. |
| TASK-10 | A missing or unknown `?id=` on `task.html` shows "Task not found" with a link back to the task list. |
| TASK-11 | If a task's assignee is deleted, the task becomes Unassigned (see USER-14). If its creator is deleted, the creator shows as "Deleted user". |

### 6.3 Who gets notified

| ID | When | Who | Message |
|---|---|---|---|
| TASK-N1 | A task is created with an assignee | The assignee, unless they created it | "{actor} assigned you {ID}: {title}" |
| TASK-N2 | The assignee is changed | The new assignee, unless it's the person making the change | "{actor} assigned you {ID}: {title}" |
| TASK-N3 | The status is changed and the assignee did not change | The assignee, unless it's the person making the change | "{actor} moved {ID} to {Status}" |

---

## 7. Task list

| ID | Rule |
|---|---|
| LIST-01 | Search matches the task ID, title and tags. It ignores upper/lower case and runs 200 ms after the user stops typing. Pressing `/` focuses the search box. |
| LIST-02 | Status filter: any, **Open** (not Done), or one specific status. |
| LIST-03 | Assignee filter: anyone, **Assigned to me**, **Unassigned**, or one specific user. |
| LIST-04 | Due filter: any, **Overdue** (§1), **Due in 7 days** (open, due between today and today + 7, inclusive), or **No due date**. |
| LIST-05 | All filters combine (AND). **Clear** resets search and filters but keeps the sort order. |
| LIST-06 | Default sort is ID, newest first. Clicking a column header sorts ascending; clicking it again sorts descending. Priority sorts Low → Urgent, status sorts To do → Done, and tasks without a due date sort last when ascending. |
| LIST-07 | Changing search, a filter or the sort returns to page 1. |
| LIST-08 | Rows per page: 5, 10, 20 or 50 (default 10). Changing it here also saves it as the user's preference (SET-03). |
| LIST-09 | Search, filters, sort and page are kept in the URL (`q`, `status`, `priority`, `assignee`, `due`, `sort`, `dir`, `page`), so reloading or sharing the link restores the same view. Unknown values are ignored, and a page number past the end shows the last page. |
| LIST-10 | Overdue due dates are shown in red. |
| LIST-11 | Row checkboxes are shown only to users with `tasks.edit.any`, `tasks.edit.own` or `tasks.delete`. "Select all" selects only the rows on the current page. |
| LIST-12 | Bulk status change skips tasks the user may not edit: "Updated N tasks (M skipped: no permission)". Tasks already in the chosen status don't count as updated. Choosing no status gives "Choose a status first". |
| LIST-13 | Bulk delete requires `tasks.delete` and a confirmation ("Delete N tasks?"). |
| LIST-14 | Export CSV requires `tasks.export`. It exports **every row matching the current filters** (all pages, not just the visible one) as `tasks-YYYY-MM-DD.csv`. |
| LIST-15 | No tasks at all shows "No tasks yet". Tasks that exist but don't match the filters show "No tasks match your filters" with a link to clear them. |

### CSV rules (all exports)

| ID | Rule |
|---|---|
| CSV-01 | Files are UTF-8 with a byte-order mark (BOM) so Excel opens them correctly. |
| CSV-02 | A value starting with `=`, `+`, `-`, `@`, tab or carriage return gets a leading `'`, so spreadsheets don't run it as a formula. |
| CSV-03 | Values containing commas, quotes or line breaks are wrapped in quotes. |

---

## 8. Comments

| ID | Rule |
|---|---|
| CMT-01 | Commenting requires `comments.create`. Users without it see "You do not have permission to comment." |
| CMT-02 | A comment cannot be empty after trimming ("Comment cannot be empty."). Maximum 500 characters, with a live character counter. |
| CMT-03 | Ctrl+Enter (Cmd+Enter on Mac) posts the comment. |
| CMT-04 | The task's assignee and creator are notified "{actor} commented on {ID}", except the person commenting. Each person gets at most one notification per comment. |
| CMT-05 | A comment can be deleted by its author, or by any user with the **Admin role**. This depends on the role, not on a permission. Deleting requires a confirmation. |

---

## 9. Users

| ID | Rule |
|---|---|
| USER-01 | `users.view` shows the list. Without `users.manage` the list is read-only, with the note "You can view users but only admins can add, edit or remove them." and no Actions column. |
| USER-02 | Search matches name and email (case-insensitive). Filters: role, status. Default sort: name A→Z. |
| USER-03 | Anyone with `users.view` can export the filtered list as `users-YYYY-MM-DD.csv`. Passwords are never exported. |
| USER-04 | **Add user** (`users.manage`): name at least 2 characters, valid email not used by anyone else ("Another user already has this email."), role, status, and a temporary password that meets PW-01. `users.html?new=1` opens this form. |
| USER-05 | **Edit user**: name, email, role and status. Email must stay unique. |
| USER-06 | A user cannot change their **own** role or status. Those fields are disabled, with the note "You cannot change your own role." |
| USER-07 | There must always be at least one **active admin**. Demoting, disabling or deleting the last one is refused: "There must be at least one active admin." (or "You cannot delete the last active admin." when deleting). |
| USER-08 | Changing a user's role notifies that user: "Your role was changed to {Role} by {actor}". It is logged as `user.role_change`. Other edits are logged as `user.update`. |
| USER-09 | Saving an edit with no changes saves nothing and shows "No changes to save". |
| USER-10 | **Reset password** asks for confirmation, then sets the password to `Temp@` plus 4 digits and shows it once in a dialog. The old password stops working immediately. |
| USER-11 | **Disable or enable**: asks for confirmation. A user can't disable themselves (button disabled). A disabled user is signed out within 10 seconds, or on their next page load (SESS-06), and can't sign in (AUTH-11). |
| USER-12 | **Delete**: asks for confirmation and is permanent. A user can't delete themselves (button disabled). |
| USER-13 | The delete confirmation says how many tasks are assigned to the user. |
| USER-14 | After deletion, all tasks assigned to that user become **Unassigned**. |

---

## 10. Roles & permissions page

| ID | Rule |
|---|---|
| ROLE-01 | Shows one card per role with its user count and number of permissions, plus a grid of permission checkboxes for each role. |
| ROLE-02 | The Admin column is always fully ticked and cannot be changed (RBAC-01). |
| ROLE-03 | **Save changes** is enabled only when something has changed. Saving logs `role.update` with what was added and removed, for example `Viewer +reports.view`. |
| ROLE-04 | Leaving the page with unsaved changes triggers the browser's "Leave site?" warning. |
| ROLE-05 | **Reset to defaults** asks for confirmation, restores the table in §2.2 and logs `role.reset`. |
| ROLE-06 | Changes apply on each affected user's next page load (RBAC-03). |
| ROLE-07 | No permission depends on another. For example, a role can have `tasks.delete` without `tasks.view`, but it still can't open the task list. Removing `dashboard.view` means that role lands on the 403 page after signing in. Both are allowed on purpose. |

---

## 11. Reports

| ID | Rule |
|---|---|
| REP-01 | Requires `reports.view`. |
| REP-02 | The period (last 7, 30 or 90 days, or all time, the default) filters tasks by **creation date**. It is kept in the URL as `?range=`. |
| REP-03 | KPIs: **Tasks** (count in period), **Completion rate** = rounded (Done ÷ Tasks × 100)%, and 0% when there are no tasks, **Overdue** (open and overdue), **Urgent and open**. |
| REP-04 | "Tasks by status" counts every task in the period. "Open tasks by priority" counts only open tasks. |
| REP-05 | Workload table: one row per user with at least one assigned task in the period, plus an "Unassigned" row if any. Columns: total, open, done, overdue, completion %. Sorted by open tasks, most first. |
| REP-06 | Export CSV downloads the workload table as `workload-report-YYYY-MM-DD.csv` and logs `report.export`. |

---

## 12. Audit log

| ID | Rule |
|---|---|
| AUD-01 | Requires `audit.view`. Newest events first. |
| AUD-02 | Only the newest **1000** events are kept. Older ones are dropped. |
| AUD-03 | Each event records the time, the user (or "System" when nobody is signed in, such as failed sign-ins), the event code (§17) and details. |
| AUD-04 | Filters: event type (Sign-in & sessions = `auth.*`, Tasks = `task.*` and `report.*`, Users = `user.*`, Roles = `role.*`, Access denied = `access.*`, System = `system.*`), user, and text search over code, details and user. |
| AUD-05 | Rows per page is the user's preference, with a minimum of 20. |
| AUD-06 | **Clear log** asks for confirmation, deletes every event, then logs one `system.audit_cleared` event. |
| AUD-07 | Export CSV downloads the filtered events as `audit-log-YYYY-MM-DD.csv`. Exporting is not itself logged. |
| AUD-08 | Passwords and session tokens never appear in the log. |

---

## 13. Profile

| ID | Rule |
|---|---|
| PROF-01 | Any signed-in user can edit their own name (at least 2 characters) and email (valid, and not used by another account: "Another account already uses this email."). |
| PROF-02 | Saving updates the name in the top bar right away. Saving with no changes shows "No changes to save". |
| PROF-03 | Changing the password requires the current password ("Current password is incorrect."), a new password meeting PW-01, a new password different from the current one ("New password must be different from the current one."), and a matching confirmation. |
| PROF-04 | Changing the password does not sign the user out. |
| PROF-05 | "What you can do" lists all 14 permissions, marking each as allowed or not for the user's role. |
| PROF-06 | Users cannot change their own role on this page. |

---

## 14. Settings

| ID | Rule |
|---|---|
| SET-01 | **Theme** (Light, Dark, System) is saved **per browser**, not per user. Default: System, which follows the device setting. |
| SET-02 | **Density** (Comfortable or Compact), rows per page, inactivity timeout and notifications are saved **per user**. |
| SET-03 | Rows per page: 5, 10, 20 or 50. Default 10. |
| SET-04 | Inactivity timeout: 1, 5, 15, 30 or 60 minutes. Default 30. It has no effect when signed in with Remember me (SESS-02). A new value applies the next time the session is extended or the user signs in. |
| SET-05 | Notifications: on by default. When off, the user receives no new notifications. Ones they already have stay. |
| SET-06 | Theme and density change on screen right away as a preview. They are saved only on **Save settings**. Leaving without saving undoes the theme preview. |
| SET-07 | **Clear my notifications** asks for confirmation, then deletes all of the user's notifications. |
| SET-08 | The **Danger zone** is shown only to users with `system.reset`. **Reset demo data** asks for confirmation, wipes everything back to the demo data in §16, and signs everyone out with "Demo data was reset. Sign in again." |

---

## 15. Notifications

| ID | Rule |
|---|---|
| NOT-01 | The bell shows the number of unread notifications. It is hidden at 0 and shows "9+" above 9. |
| NOT-02 | The menu lists the 12 newest notifications. Unread ones have a dot. |
| NOT-03 | Clicking a notification marks it read and opens its link. |
| NOT-04 | **Mark all as read** appears only when something is unread. |
| NOT-05 | Notifications are created for: task assignment (TASK-N1, TASK-N2), status changes (TASK-N3), comments (CMT-04), role changes (USER-08) and new registrations (REG-10). Never for the user's own actions. |
| NOT-06 | Only the newest 300 notifications are kept, across all users. |
| NOT-07 | The bell updates in other open tabs without a reload. |

---

## 16. Demo data

The first visit (or **Reset demo data**) creates:

- **8 users.** The 5 in the README table, plus Sam Lee and Priya Shah (members) and Tom Berg (viewer, has never signed in).
- **36 tasks**, `T-1001` to `T-1036`. Their statuses and priorities are the same every time. Due dates are set relative to the day the data was created (from 15 days ago to 29 days ahead), so some tasks are always overdue.
- **3 comments**, on `T-1001` and `T-1003`.
- **4 notifications**: 2 unread for Mia Member, 1 unread for Alice Admin, 1 already read for Mark Manager.
- **3 audit events.**
- The default permissions from §2.2.

---

## 17. Audit event catalogue

| Code | Logged when |
|---|---|
| `auth.login` | Sign-in succeeds. The details say whether Remember me was used. |
| `auth.login_failed` | Wrong email or password. |
| `auth.locked` | An email is locked after 5 failures. |
| `auth.login_blocked` | A disabled account tries to sign in with the correct password. |
| `auth.logout` | The user signs out. |
| `auth.session_expired` | A session ends because of inactivity. |
| `auth.password_reset_requested` | The forgot-password form is submitted. |
| `user.register` | Someone creates an account. |
| `user.create` | An admin adds a user. |
| `user.update` | An admin edits a user's name, email or status. |
| `user.role_change` | An admin changes a user's role. |
| `user.disable` / `user.enable` | An admin disables or enables a user. |
| `user.delete` | An admin deletes a user. |
| `user.password_reset` | An admin resets a user's password. |
| `user.profile_update` | A user edits their own profile. |
| `user.password_change` | A user changes their own password. |
| `user.settings_update` | A user saves settings. |
| `user.export` | The user list is exported. |
| `task.create` / `task.update` / `task.delete` | A task is created, changed or deleted. |
| `task.comment` / `task.comment_delete` | A comment is added or deleted. |
| `task.export` | Tasks are exported. |
| `report.export` | The workload report is exported. |
| `role.update` / `role.reset` | Permissions are saved or reset to defaults. |
| `access.denied` | A page or action is blocked by RBAC. |
| `system.seed` | Demo data is created. |
| `system.audit_cleared` | The audit log is cleared. |

---

## 18. Known limitations

These are intentional, because the app has no backend:

1. **Not real security.** All data, including passwords, is stored as plain text in the browser's `localStorage`. Anyone can read or change it with DevTools, and that also bypasses RBAC. Use dummy data only.
2. **Data is per browser.** Two browsers or devices never see each other's changes. Tabs in the same browser share data.
3. **No emails are sent.** Forgot password and notifications exist only inside the app.
4. **Permission changes are not instant.** They apply on the next page load (RBAC-03). A disabled user may stay on a page for up to 10 seconds (USER-11).
5. **Inputs are validated but not deeply sanitized.** All user text is escaped before display, so typing HTML or script tags shows them as text and doesn't run them.
