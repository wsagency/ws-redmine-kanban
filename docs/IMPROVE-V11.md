# V11 Sprint — Dark Theme + Card/Modal Improvements

## 1. Dark Theme Fix (Critical)
Current dark theme has poor contrast — text barely readable on cards and modal.

### Cards (dark mode)
- Card background: use `#2d333b` or similar dark card color (NOT same as board bg)
- Card text: white/light grey (#e6edf3)
- Tracker badges: ensure readable contrast on dark backgrounds
- Priority text: keep colors visible
- Issue key (#number): light grey
- Subtask indicator icon: light color
- Avatar border: visible on dark bg
- Spent time, due date text: light

### Modal/Sidebar (dark mode)
- Background: dark (#22272e)
- Section titles: light (#e6edf3)
- Field labels: medium grey (#8b949e)
- Field values/text: white
- Input fields: dark bg (#2d333b), light border (#444c56), white text
- Select dropdowns: dark bg, white text
- Links: blue (#539bf5) — clearly clickable
- Activity section: readable text, subtle borders
- Watcher badges: visible on dark bg

### Detection
Use Redmine's body class or media query:
```css
/* Redmine adds theme class to body, or use prefers-color-scheme */
@media (prefers-color-scheme: dark) { ... }
/* Or check for Redmine dark theme class */
body.theme-dark .kanban-... { ... }
```

## 2. Subtask Indicator + Issue Number in One Row
Currently the subtask "L_" icon and "#368" are on separate lines.

### Fix
Put them in a single row:
```
↳ #368
```
Or:
```
L_ #368    (icon + number, same line, compact)
```

Use flexbox with `align-items: center` and `gap: 4px`.

## 3. Parent Issue Indicator on Subtask Cards
When a card is a subtask, show its parent info on the card.

### Card Display
Add a small line at top of subtask cards:
```
↳ Parent: #123 Fix authentication flow
```
- Small font (11px), grey text
- Truncated parent title (max ~30 chars with ellipsis)
- Parent ID is a link (opens parent issue in new tab)

### Configuration
- Add checkbox in Board Settings → Card Fields: "Show parent task"
- Default: enabled
- Stored in board.settings JSON

### Backend
- `issue_to_json` needs to include `parent_id` and `parent_subject`
- Query: `issue.parent&.id`, `issue.parent&.subject`
- Note: use `Issue.find_by(id: issue.parent_id)` if `.parent` doesn't work

## 4. Parent Task Link in Issue Modal
Next to the "Parent task" field (Issue ID input), add a link icon that opens the parent issue.

### Implementation
- If parent_id has a value, show a 🔗 or ↗ icon link next to the input
- Link opens: `/issues/{parent_id}` in new tab (`target="_blank"`)
- If parent_id is empty, no link shown
- Update link dynamically when parent_id input changes

### HTML
```html
<span class="kanban-sidebar-field-value">
  <input type="text" data-field="parent_issue_id" value="123" placeholder="Issue ID">
  <a href="/issues/123" target="_blank" class="kanban-sidebar-field-link" title="Open parent issue">↗</a>
</span>
```

## 5. URL Custom Fields — Add Clickable Link
Custom fields of type URL (like "JIRA URL") should have a clickable link icon next to the input.

### Implementation
- Detect custom fields with `field_format: 'link'` or `field_format: 'url'`
- Render input + link icon:
```html
<input type="url" value="https://jira.example.com/browse/PROJ-123">
<a href="https://jira.example.com/browse/PROJ-123" target="_blank" class="kanban-sidebar-field-link">↗</a>
```
- Link updates when input value changes
- If empty, hide link icon

### Backend
- `field_format` is already returned in custom_field_values JSON
- Check for `field_format == 'link'` (Redmine's URL field type)

## CRITICAL COMPAT RULES
- All rules from CLAUDE.md apply
- Work in a feature branch: `git checkout -b feature/v11-improvements`
- Test dark mode by switching Redmine theme
