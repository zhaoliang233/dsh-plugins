# Workspace running indicator

Shows the highest-priority session status at the end of a collapsed workspace row in the sidebar.

## States

- Warning dot: a session is waiting for you (approval, plan review, or a question).
- Spinner: a session is running.
- Success dot: a session finished and you have not opened it yet.

## Usage

- One indicator per workspace, ranked **waiting > running > done**; the ungrouped bucket behaves the same way.
- Hovering a row hides the indicator so the original host layout shows through.
- Turn the indicator off from the plugin page's **Settings** tab; the switch is stored in this browser (localStorage).

## Notes

- Archived sessions do not count, and an idle workspace shows nothing.
- Expanded workspaces stay native: DSH keeps drawing the statuses beside session titles.
