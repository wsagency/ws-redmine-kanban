# V6 Sprint — Full Issue Modal + Settings + Live Sync

## 1. Full Issue Modal (parity with Redmine issue page)

The current sidebar shows basic fields. It needs to match everything on `/issues/:id`:

### 1a. Missing Editable Fields (add to modal)
- **Tracker** — dropdown (editable, all project trackers)
- **Category** — dropdown (editable, project categories)
- **Target version** — dropdown (editable, open versions)
- **Start date** — date picker input
- **Due date** — date picker input (currently display-only, make editable)
- **Estimated time** — number input (currently display-only, make editable)
- **Done ratio** — slider or dropdown 0-100% (currently display-only, make editable)
- **Parent task** — text/autocomplete input (issue ID or search)
- **Custom fields** — render all project custom fields with appropriate inputs (text, list, date, bool, etc.)

### 1b. Missing Sections (add to modal)
- **Related issues** — list of related issues with relation type (blocks, duplicates, etc.)
- **Watchers** — list of watchers, add/remove if permission allows
- **Attachments** — list of attached files with download links, upload button
- **Add note/comment** — textarea at bottom to add a journal entry
- **Log time** — inline time logging (hours + activity + comment)
- **Subtask actions** — link to create new subtask from modal

### 1c. Description Editing
- **Click-to-edit** on description
- Support Redmine's Textile/Markdown formatting (render preview)
- Save with AJAX, no page reload

### 1d. Backend: Expand issue_detail endpoint
The `issue_detail` JSON endpoint needs to return ALL data:
```ruby
# Additional data needed:
- start_date
- custom_field_values (array of {id, name, value, field_format, possible_values})
- related_issues (array of {id, subject, relation_type, status})
- watchers (array of {id, name})
- attachments (array of {id, filename, filesize, content_type, url, author, created_on})
- available_trackers
- available_categories
- available_versions
- available_custom_field_definitions
- time_entries_total
- can_edit (boolean - current user permission check)
- can_log_time (boolean)
- can_add_watchers (boolean)
```

### 1e. Backend: Expand update_issue endpoint
The `update_issue` action needs to handle ALL fields:
```ruby
# Additional updatable fields:
- tracker_id
- category_id
- fixed_version_id
- start_date
- due_date
- estimated_hours
- done_ratio
- parent_issue_id
- custom_field_values (hash)
- notes (add journal entry)
- time_entry (log time: hours, activity_id, comments)
```

### 1f. Backend: New endpoints
```ruby
# Add/remove watchers
POST   /kanban/add_watcher    { issue_id, user_id }
DELETE /kanban/remove_watcher  { issue_id, user_id }

# Add related issue
POST   /kanban/add_relation    { issue_id, relation_type, related_issue_id }

# Upload attachment
POST   /kanban/upload_attachment  { issue_id, file (multipart) }
```

## 2. Per-Project Board Settings

Currently settings are stored in `kanban_boards.settings` but there's no UI to access them.

### 2a. Settings Access
- Add **"Settings"** link/gear icon in the kanban board header (top right)
- Only visible to users with `manage_kanban_board` permission
- Settings page shows board configuration options

### 2b. Card Layout Settings (per board = per project)
Checkboxes for which fields appear on kanban cards:
- [x] Subject (always shown, not toggleable)
- [x] Assignee (avatar + name)
- [ ] Priority (icon + colored border)
- [ ] Tracker (badge)
- [ ] Due date (with overdue highlighting)
- [ ] Estimated time
- [ ] Spent time
- [ ] Done ratio (progress bar)
- [ ] Category
- [ ] Target version
- [ ] Custom fields (select which ones)

### 2c. Column Settings (per board)
- Map columns to statuses
- Set WIP limits per column
- Column ordering (drag to reorder)
- Add/remove columns

### 2d. Board Settings
- Default swimlane grouping
- Default sort order within columns
- Show/hide subtasks by default
- Board name

### 2e. Settings Route
- Settings page: accessible from kanban board (gear icon)
- URL: `/projects/:id/kanban/settings`
- This already exists but needs a visible link from the board

## 3. Live Kanban Sync After Modal Update

When a field is updated in the modal, the kanban board must reflect changes immediately:

### 3a. Status change in modal → card moves to new column
- After status dropdown change, animate card from old column to new column
- Update column counts
- Check WIP limits on new column

### 3b. Priority change → card updates priority indicator
- Update left border color
- Update priority icon on card

### 3c. Assignee change → card updates assignee
- Update avatar and name on card

### 3d. Other field changes → card updates display
- Due date, tracker, done ratio, etc.

### 3e. Implementation
After successful `update_issue` response:
1. Backend returns full updated issue JSON
2. JS finds the card element by `data-issue-id`
3. If status changed: move card to new column (remove from old, add to new)
4. Re-render card HTML with new data
5. Update column counts
6. If card moved, scroll new column to show card
7. Show success notification

## Technical Notes

### AJAX Pattern (from V5 fix)
All fetch calls must use:
- `?format=json` query parameter (NOT `Accept: application/json` header)
- `X-Requested-With: XMLHttpRequest` header
- `credentials: 'same-origin'`
- CSRF token in header or FormData

### Redmine Compatibility
- Use `Issue.where(parent_id:)` not `.children`
- Use `serialize :settings, coder: JSON` (Rails 7.2)
- Route helpers: `action_project_kanban_path` format
- Redmine 6.1 + Rails 7.2.3

### File Upload
- Use FormData with multipart/form-data
- Redmine stores attachments in `files/` directory
- Use Redmine's `Attachment.create` API

### Custom Fields
- `@project.all_issue_custom_fields` for available fields
- `issue.custom_field_values` for current values
- Different input types: string, text, int, float, list, date, bool, user, version
- List fields have `possible_values` array
