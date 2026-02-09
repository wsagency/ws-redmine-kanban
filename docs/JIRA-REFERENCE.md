# Jira Kanban Board — Feature Reference

This document captures the key UX patterns and features from Jira's Kanban board that we want to replicate or improve upon.

## Board Layout

### Columns
- Left-to-right flow: Backlog → To Do → In Progress → Done
- Each column has a header with: name, issue count, WIP limit indicator
- Column widths are flexible (equal distribution or configurable)
- Columns can be collapsed to save space
- Status categories: To Do (blue), In Progress (blue), Done (green)

### Cards
- **Title** — issue summary (clickable → opens detail)
- **Key** — issue identifier (e.g., PROJ-123)
- **Assignee avatar** — small circular avatar, bottom-right
- **Priority icon** — left side (Highest ↑↑, High ↑, Medium, Low ↓, Lowest ↓↓)
- **Labels** — colored pills
- **Due date** — with overdue highlighting (red)
- **Story points** — badge
- **Epic** — colored bar/tag at top of card
- **Subtask progress** — mini progress bar (3/5 subtasks done)
- **Flag** — impediment marker (red flag icon)

### Swimlanes
Jira offers these grouping options:
- **None** — flat list
- **Assignee** — one row per person + "Unassigned" row
- **Priority** — Critical, Major, Normal, Minor, Trivial
- **Epic** — group by parent epic
- **JQL** — custom grouping via query
- Swimlanes are collapsible with issue counts

### Backlog
- Separate view or integrated sidebar
- Items in backlog are NOT on the board
- Can set "Board" and "Backlog" column mapping
- Backlog supports ranking (manual drag ordering)

## Key UX Patterns

### Drag & Drop
- Smooth animation on move
- Ghost card follows cursor
- Drop zones highlight on hover
- Card snaps into position
- Undo toast appears after move ("Moved PROJ-123 to Done — Undo")

### Quick Filters
- Row of toggle buttons above the board
- "Only My Issues" — most used filter
- Custom quick filters based on JQL
- Search box for text search across visible cards
- Filters are additive (AND logic)

### Inline Actions
- Right-click context menu on card
- Quick-edit assignee (click avatar → dropdown)
- Flag/unflag toggle
- Change priority inline

### Board Configuration
- Column management: add, remove, reorder, set status mappings
- WIP limits per column with visual feedback
- Swimlane configuration
- Card layout: choose which fields to display on cards
- Column constraints: min/max issues
- Quick filter definitions

## Visual Design Cues

### Colors
- Priority colors: Highest (red), High (orange), Medium (yellow), Low (blue), Lowest (grey)
- Status category colors: To Do (#4BADE8), In Progress (#0052CC), Done (#36B37E)
- Card background: white (light mode), dark grey (dark mode)
- Board background: light grey (#F4F5F7)
- WIP warning: yellow background on column header
- WIP exceeded: red background on column header

### Typography
- Card title: 14px, medium weight
- Card key: 12px, grey, regular
- Column header: 12px, uppercase, grey
- Issue count: 12px, badge style

### Spacing
- Column gap: 8px
- Card padding: 8-12px
- Card margin-bottom: 8px
- Card border-radius: 3px
- Card shadow: subtle (0 1px 2px rgba(0,0,0,0.1))

## Features We Should Prioritize (MVP)

1. ✅ Column-based board with status mapping
2. ✅ Drag & drop with smooth UX
3. ✅ Card design with key fields visible
4. ✅ WIP limits with visual feedback
5. ✅ Basic swimlanes (assignee, priority, tracker)
6. ✅ Quick filters (assignee, priority)
7. ✅ Responsive design
8. 🔜 Backlog panel
9. 🔜 Inline issue creation
10. 🔜 Board configuration UI

## Features for v2

- Cumulative Flow Diagram
- Cycle/lead time analytics
- Card aging visualization
- Sprint support (Scrum board mode)
- Multi-board per project
- Board templates
- Keyboard shortcuts
- Real-time updates (ActionCable/WebSocket)
