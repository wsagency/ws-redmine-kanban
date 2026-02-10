# V7 Bugfix Sprint — Modal Broken + Card Redesign

## Screenshots from production (Redmine 6.1 + Rails 7.2.3)

### Modal Bug
- Header shows "undefined #undefined" instead of "Bug #3" or "Task #5"
- ALL field values are EMPTY (Status, Priority, Author show nothing)
- Fields are NOT editable — no dropdowns, no inputs, just empty labels
- Sections render (Details, Description, Watchers, Attachments) but with no data
- This means: AJAX call succeeds (200) BUT response JSON field names don't match what JS expects

### Card Design (current vs desired)
Current cards are plain. Jira cards look like this:
- **Title** at top, full width, clean font
- **Colored label badges** below title (category/tags as colored pills)
- **Due date** with calendar-style formatting
- **Issue key** at bottom-left (e.g., "AG25-13689")
- **Blocked/priority icon** (red circle = blocked, colored icons)
- **Assignee avatar** at bottom-right (circular, small)
- Clean white card with subtle shadow
- Colored left border for priority

## Task 1: FIX MODAL (Critical)

### Root Cause Analysis
The renderIssueDetail function in kanban_sidebar.js expects specific field names from the JSON response.
If the controller returns different names or the endpoint fails silently, all values show as undefined.

### Required Fixes

1. **Debug issue_detail endpoint**: Verify it returns ALL expected fields:
   ```json
   {
     "id": 3,
     "subject": "Task name",
     "tracker_name": "Bug",
     "tracker_id": 1,
     "status_name": "New",
     "status_id": 1,
     "priority_name": "Normal",
     "priority_id": 2,
     "assigned_to_name": "John",
     "author_name": "Admin",
     ...
   }
   ```

2. **Add defensive coding in JS**: If a field is null/undefined, show "—" not "undefined"
   ```javascript
   // BAD: 
   this.titleEl.textContent = issue.tracker_name + ' #' + issue.id;
   // GOOD:
   this.titleEl.textContent = (issue.tracker_name || 'Issue') + ' #' + (issue.id || '?');
   ```

3. **Make ALL fields actually editable with proper inputs:**
   - Status: `<select>` dropdown with available_statuses
   - Priority: `<select>` dropdown with available_priorities  
   - Assignee: `<select>` dropdown with available_assignees
   - Tracker: `<select>` dropdown with available_trackers
   - Category: `<select>` dropdown
   - Target version: `<select>` dropdown
   - Start date: `<input type="date">`
   - Due date: `<input type="date">`
   - Estimated time: `<input type="number">`
   - Done ratio: `<input type="range" min="0" max="100" step="10">`
   - Subject: click to edit → inline `<input type="text">`
   - Description: click to edit → `<textarea>`

4. **On change → AJAX save + update kanban board:**
   - Every `<select>` change fires update_issue immediately
   - Show saving indicator, then success/error
   - After save: update the card on the kanban board to reflect changes

5. **Add note/comment section:**
   - `<textarea>` at bottom with "Add note" button
   - POST to update_issue with notes field

6. **Error handling:**
   - If AJAX fails, show actual error message not just "Failed to load"
   - Log response to console for debugging
   - Handle 403 with message "Please reload the page"

## Task 2: CARD REDESIGN (Jira-style)

### Card Layout (top to bottom):
```
┌─────────────────────────────────┐
│ ◉ PROJ-123                      │  ← Issue key + tracker color dot
├─────────────────────────────────┤
│ Regional - APAC, Agilent        │  ← Subject (full width, bold)
│ Genomics Day 2026...            │
│                                 │
│ [edm] [form] [lp] [lpty]       │  ← Category/labels as colored badges
│                                 │
│ 📅 06.02.2026                   │  ← Due date (red if overdue)
│                                 │
│ ⊘ blocked                       │  ← Status icon if blocked
│                                 │
│  AG25-13689        👤 avatar    │  ← Issue key (left) + Assignee (right)
└─────────────────────────────────┘
```

### Card CSS:
- White background, border-radius: 8px
- Subtle box-shadow (0 1px 3px rgba(0,0,0,0.12))
- Left border 4px colored by priority (red=urgent, orange=high, none=normal, blue=low)
- Padding: 12px
- Font: 14px for title, 11-12px for metadata
- Hover: slightly elevated shadow
- Card gap: 8px between cards

### Card Fields:
- **Issue key** (e.g., "PROJ-123") — top-left, small grey text, always visible
- **Subject** — bold, full width, 1-3 lines max with ellipsis
- **Labels/Category** — colored pill badges (if category exists)
- **Due date** — with 📅 icon, RED text if overdue
- **Assignee avatar** — bottom-right, small circle (initials if no avatar)
- **Priority** — left border color + small icon
- **Done ratio** — thin progress bar at bottom of card (if > 0%)
- **Subtask count** — small badge "2/5" if has subtasks

## Task 3: VERIFY ALL AJAX ENDPOINTS

Test each endpoint manually in the controller:
1. `board_data` — returns issues grouped by column
2. `issue_detail` — returns full issue with all fields
3. `move_issue` — changes status, returns updated issue
4. `quick_create` — creates new issue
5. `update_issue` — updates any field

For EACH: ensure proper JSON response, proper auth (session cookies work), proper error handling.

## CRITICAL COMPAT RULES (from previous bugs):
- `serialize :settings, coder: JSON`
- Route helpers: `action_project_kanban_path` (e.g., `settings_project_kanban_path`)
- `Issue.where(parent_id: id)` NOT `.children`
- AJAX: `?format=json` param + `X-Requested-With: XMLHttpRequest` (NOT Accept: application/json)
- `accept_api_auth` on controller
- Rails 7.2.3, Redmine 6.1
