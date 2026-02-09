# Improvement Sprint — V2 UX Enhancements

## 1. Card Readability
- Task title should be **full width** (not truncated or sharing row with metadata)
- Title on its own line, larger/bolder font
- Metadata (assignee, tracker, etc.) below title in compact rows
- Card should breathe — proper spacing between elements

## 2. Priority on Cards
- Show priority indicator on each card
- Use Jira-style priority icons/colors:
  - Immediate/Urgent: 🔴 red icon + left border
  - High: 🟠 orange icon + left border  
  - Normal: no special indicator (clean default)
  - Low: 🔵 blue icon
  - Lowest: ⬇️ grey icon
- Priority as colored left border on the card (3-4px)

## 3. Configurable Card Fields
- Board settings should allow choosing which fields appear on cards
- Available fields (all toggleable):
  - ✅ Subject (always shown)
  - ✅ Assignee (avatar + name)
  - ☐ Priority (icon + color)
  - ☐ Tracker (badge: Bug, Feature, Task...)
  - ☐ Due date (with overdue highlighting in red)
  - ☐ Estimated time
  - ☐ Spent time
  - ☐ Done ratio (progress bar)
  - ☐ Category
  - ☐ Target version
  - ☐ Custom fields (by ID)
- Store config in `kanban_boards.settings` JSON field
- Settings UI: checkboxes in board settings page

## 4. Task Detail — Sidebar/Modal
- Clicking a card opens a **slide-in sidebar** (right side, ~40% width)
- Sidebar shows full issue details:
  - Subject (editable inline)
  - Description (rendered markdown/textile)
  - Status, Priority, Assignee, Tracker (editable dropdowns)
  - Due date, Estimated/Spent time
  - Subtasks list
  - Recent journal entries (comments/changes)
  - Link to full Redmine issue page
- Close with X button, Escape key, or clicking outside
- AJAX loaded — no page reload
- Alternative: if sidebar is too complex, use a **modal dialog** (centered, 60% width)

## 5. Subtask Filter
- Add filter toggle above board: "Show subtasks" / "Hide subtasks"
- When OFF: only parent tasks shown on board
- When ON: subtasks shown as nested cards or with indent indicator
- Visual: subtask cards slightly indented or with a "↳" prefix
- Parent cards show subtask count badge: "3/5 subtasks done"
- Filter state persisted in board settings or URL param

## Technical Notes
- Card field config: extend `kanban_boards.settings` JSON
- Sidebar: new partial `_issue_sidebar.html.erb`, AJAX endpoint `GET /kanban/issue/:id.json`
- Subtask filter: query param `?show_subtasks=0|1`, default from board settings
- Priority colors: CSS custom properties for theming
- All changes must be backward compatible with existing installations
