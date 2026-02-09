# Development Task

## Goal
Build a complete, production-ready Redmine plugin that provides Jira-style Agile/Kanban boards.

## Phase 1: Foundation (MVP)

### 1. Plugin Scaffold
- Create standard Redmine plugin structure
- `init.rb` with plugin registration, permissions, menus
- Database migrations for `kanban_boards` and `kanban_columns`
- Routes configuration
- Gemfile with `sortable-rails` or bundled SortableJS

### 2. Models
- `KanbanBoard` model (belongs_to project, has_many columns)
- `KanbanColumn` model (belongs_to board + issue_status, position, wip_limit)
- Board auto-creation: when project enables module, create default board with existing statuses
- Validations: unique status per board, position ordering

### 3. Controller & Views
- `KanbanBoardsController#show` — main board view
- Board data loading: issues grouped by status/column
- Issue card partial with: subject, assignee, priority, tracker, due date
- Board settings page (column management)
- AJAX endpoint for drag & drop (move_issue)
- AJAX endpoint for quick issue creation

### 4. JavaScript
- SortableJS integration for drag & drop
- AJAX move handler with optimistic UI
- Error handling and rollback on failed move
- WIP limit enforcement (client-side warning + server-side block)
- Filter controls (assignee, priority, tracker)

### 5. CSS
- Modern board layout using CSS Grid
- Card design matching Jira aesthetics
- Priority color indicators
- WIP limit visual states (normal, warning, exceeded)
- Responsive design (works on smaller screens)
- Redmine theme compatibility (light/dark)

### 6. Permissions & Menus
- `view_kanban_board` permission
- `manage_kanban_board` permission
- `move_kanban_issues` permission
- Project menu item "Kanban Board"
- Project module registration

### 7. Internationalization
- English locale (en.yml)
- Croatian locale (hr.yml)

## Phase 2: Enhanced Features

### 8. Swimlanes
- Configurable grouping (assignee, priority, tracker, category, version)
- Collapsible swimlane rows
- "Unassigned" / "No category" groups

### 9. Backlog Panel
- Sidebar or separate tab for backlog items
- Drag from backlog to board columns
- Backlog sorting options

### 10. Reporting
- Cumulative Flow Diagram
- Cycle time per issue
- Average time in each column

## Quality Requirements
- Follow Redmine coding conventions
- Write unit and functional tests
- Ensure compatibility with Redmine 5.x and 6.x
- No conflicts with standard Redmine features
- Performance: handle 500+ issues on a board without lag
- Accessible: keyboard navigation, ARIA labels
