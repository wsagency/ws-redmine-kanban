# V12 Sprint — Custom Fields, Multi-Board, Permissions, Version Filter

## 1. Custom Fields in Issue Modal (editable)

Custom fields configured for the project's trackers should appear in the modal and be editable.

### Backend (issue_detail endpoint)
Already returns `custom_field_values` array. Verify it includes:
```json
{
  "id": 1,
  "name": "JIRA URL",
  "value": "https://...",
  "field_format": "link",       // string, text, int, float, list, date, bool, user, version, link
  "possible_values": [],         // for list type
  "is_required": false,
  "multiple": false              // list can be multi-select
}
```

### Frontend (sidebar JS)
Render appropriate input for each field_format:
- `string` → `<input type="text">`
- `text` → `<textarea>`
- `int` / `float` → `<input type="number">`
- `list` → `<select>` (or multi-select if `multiple: true`)
- `date` → `<input type="date">`
- `bool` → `<input type="checkbox">`
- `user` → `<select>` with project members
- `version` → `<select>` with project versions
- `link` → `<input type="url">` + ↗ link icon (already from V11)

### Backend (update_issue endpoint)
Handle custom field updates:
```ruby
if params[:custom_field_values].present?
  @issue.custom_field_values = params[:custom_field_values]
end
```

## 2. Custom Fields on Cards (configurable)

### Board Settings
In Card Fields section, add custom fields dynamically:
- Query project's custom fields: `@project.all_issue_custom_fields`
- Render a checkbox for each: `☐ JIRA ID`, `☐ JIRA URL`, `☐ Sprint`, etc.
- Store selected custom field IDs in board.settings: `{ "card_custom_fields": [1, 5, 12] }`

### Card Rendering
- In `_card.html.erb` and `issue_to_json`, include selected custom field values
- Display on card as small text/badge below other fields
- For `link` type: show as clickable link
- For `list` type: show as badge/pill
- For `bool` type: show as ✓/✗ icon

## 3. Multiple Boards Per Project

### Data Model Changes
Current: one KanbanBoard per project (find_or_create_default).
New: multiple boards per project.

- Remove `is_default` constraint or add proper handling
- Each board has: name, project_id, settings (including version filter)
- One board marked as `is_default: true`

### Board Switcher UI
Add a **board switcher** in the kanban header:
```
┌─────────────────────────────────────────────┐
│ [Sprint 24 ▼]  Filters...           ⚙ + │
│                                               │
│ BACKLOG    TO DO    IN PROGRESS    DONE       │
```

- Dropdown shows all boards for this project
- Current board name shown
- **"+ New Board"** option at bottom of dropdown
- Quick switch without page reload (AJAX load board data)

### New Board Creation
- Click "+ New Board" → mini form: board name + optional version filter
- Creates new KanbanBoard with default columns (copy from existing or use project statuses)
- Redirect to new board

### Routes
```ruby
resource :kanban, controller: 'kanban_boards', only: [:show] do
  # Existing routes...
  # Add:
  get 'switch/:board_id', action: 'show', as: 'switch_board'
  post 'create_board'     # already exists
  delete 'delete_board'   # new
end
```

### Controller
- `show` action: accept optional `board_id` param, default to is_default board
- `create_board`: create new board for project
- `delete_board`: delete board (with confirmation)

## 4. Board Permissions (Redmine Roles)

### init.rb — Register Permissions
```ruby
project_module :kanban_boards do
  permission :view_kanban_board, {
    kanban_boards: [:show, :board_data, :issue_detail]
  }
  permission :use_kanban_board, {
    kanban_boards: [:move_issue, :quick_create, :update_issue, :add_watcher, :remove_watcher]
  }, require: :member
  permission :manage_kanban_board, {
    kanban_boards: [:settings, :update_settings, :create_board, :delete_board]
  }, require: :member
end
```

### How It Works
- Redmine admin assigns permissions to roles (Manager, Developer, Reporter, etc.)
- `view_kanban_board`: can see the board (read-only)
- `use_kanban_board`: can drag cards, create issues, edit in modal
- `manage_kanban_board`: can access settings, create/delete boards, configure columns

### Controller Authorization
Already uses `before_action :authorize` which checks Redmine permissions.
Just need to register the right actions under the right permissions.

## 5. Default Version Filter (Sprint Boards)

### Board Settings
Add "Default Version" dropdown in settings:
- Options: "-- All versions --" + list of open project versions
- Stored in `board.settings['default_version_id']`

### Board Loading
When loading board data:
```ruby
scope = @project.issues
if @board.default_version_id.present?
  scope = scope.where(fixed_version_id: @board.default_version_id)
end
```

### Multi-Board + Version = Sprint Boards
Typical setup:
- Board "Sprint 24" → default_version = "Sprint 24"
- Board "Sprint 25" → default_version = "Sprint 25"
- Board "All Issues" → no version filter (default)

Users switch between sprint boards using the board switcher.

### Version in Board Switcher
Show version name next to board name in switcher:
```
Sprint 24 (v2.4.0)
Sprint 25 (v2.5.0)
All Issues
+ New Board
```

## CRITICAL COMPAT RULES (from CLAUDE.md)
1. serialize :settings, coder: JSON
2. Route helpers: action_project_kanban_path format
3. Issue.where(parent_id:) not .children
4. NO accept_api_auth
5. NO format=json in routes or JS
6. X-Requested-With: XMLHttpRequest for AJAX
7. IssueRelation.where() not @issue.relations.includes()
