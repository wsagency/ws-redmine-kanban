# Architecture

## Overview

The plugin follows Redmine's standard plugin architecture (Rails MVC pattern) with a modern JavaScript frontend for the board UI.

```
┌─────────────────────────────────────────────────────┐
│                    Browser                           │
│  ┌───────────────────────────────────────────────┐  │
│  │         Kanban Board UI (JS + CSS)            │  │
│  │  ┌──────┐ ┌──────┐ ┌──────┐ ┌──────┐        │  │
│  │  │Backlog│ │ TODO │ │ WIP  │ │ Done │ ...    │  │
│  │  │      ││ │      │ │      │ │      │        │  │
│  │  │ Card ││ │ Card │ │ Card │ │ Card │        │  │
│  │  │ Card ││ │ Card │ │      │ │ Card │        │  │
│  │  │ Card ││ │      │ │      │ │      │        │  │
│  │  └──────┘ └──────┘ └──────┘ └──────┘        │  │
│  │                                               │  │
│  │  SortableJS (drag & drop)                     │  │
│  │  Stimulus controllers (optional)              │  │
│  └───────────────────────────────────────────────┘  │
│                        │ AJAX/JSON                   │
└────────────────────────┼────────────────────────────┘
                         │
┌────────────────────────┼────────────────────────────┐
│              Redmine Server (Rails)                   │
│                        │                              │
│  ┌─────────────────────┼───────────────────────────┐ │
│  │         KanbanBoardsController                   │ │
│  │  - show (HTML board page)                        │ │
│  │  - board_data (JSON issue data)                  │ │
│  │  - move_issue (PATCH, status change)             │ │
│  │  - quick_create (POST, new issue)                │ │
│  └─────────────────────┼───────────────────────────┘ │
│                        │                              │
│  ┌─────────────────────┼───────────────────────────┐ │
│  │              Models                               │ │
│  │  KanbanBoard → has_many :kanban_columns          │ │
│  │  KanbanColumn → belongs_to :issue_status         │ │
│  │  Issue (patched) → board position methods        │ │
│  └─────────────────────┼───────────────────────────┘ │
│                        │                              │
│  ┌─────────────────────┼───────────────────────────┐ │
│  │           Database (PostgreSQL/MySQL)              │ │
│  │  kanban_boards | kanban_columns | issues          │ │
│  └───────────────────────────────────────────────────┘ │
└──────────────────────────────────────────────────────┘
```

## Key Design Decisions

### 1. Status-based columns (not custom statuses)
Columns map directly to Redmine's existing `IssueStatus` model. Moving a card between columns = changing issue status. This means:
- No data duplication
- Works with existing workflows
- Respects status transitions defined in Redmine

### 2. Minimal database footprint
Only 2 tables: `kanban_boards` and `kanban_columns`. Swimlane config is stored as serialized JSON in board settings. Issues stay in their native table — we never duplicate issue data.

### 3. SortableJS over jQuery UI
- 10KB gzipped (vs 250KB+ for jQuery UI)
- No jQuery dependency (Redmine 6.x is moving away from jQuery)
- Touch support built-in
- Smooth animations

### 4. Progressive enhancement
- Board loads as server-rendered HTML first
- JavaScript enhances with drag & drop and live updates
- Without JS: board still displays (read-only grid)

### 5. Permission-aware
Uses Redmine's built-in permission system:
- `view_kanban_board` — see the board
- `manage_kanban_board` — configure columns, WIP limits
- `move_kanban_issues` — drag & drop (implies edit issue)

## Request Flow: Drag & Drop

```
1. User drags card from "In Progress" to "Done"
2. SortableJS fires onEnd event
3. JS sends PATCH /kanban/move_issue
   { issue_id: 123, target_status_id: 5, position: 2 }
4. Controller:
   a. Check permissions
   b. Check WIP limit on target column
   c. Update issue.status_id
   d. Return { ok: true, issue: {...} } or { error: "WIP limit reached" }
5. JS updates UI (or reverts on error)
```

## Request Flow: Board Load

```
1. User visits /projects/myproject/kanban
2. KanbanBoardsController#show
   a. Load board config (columns, WIP limits, swimlane settings)
   b. Load issues for project (with status, assignee, priority)
   c. Group issues by status → column mapping
   d. Render HTML with board layout + issue cards
3. JS initializes SortableJS on each column
4. Optional: periodic AJAX refresh for multi-user boards
```

## File Organization

### Controllers
- `KanbanBoardsController` — main board actions
- `KanbanSettingsController` — board configuration (admin)

### Models
- `KanbanBoard` — board config per project
- `KanbanColumn` — column ↔ status mapping with position and WIP
- Issue monkey-patch: adds `#kanban_position` method

### JavaScript
- `kanban_board.js` — SortableJS init, drag handlers, AJAX calls
- `kanban_filters.js` — client-side filtering (assignee, priority, etc.)

### CSS
- `kanban.css` — full board styling, responsive, dark mode support
  - CSS custom properties for theming
  - Grid layout for columns
  - Card design with priority indicators
