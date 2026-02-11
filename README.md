# WS Redmine Kanban Plugin

A modern, Jira-inspired Agile/Kanban board plugin for Redmine. Provides visual project management with drag-and-drop Kanban boards, swimlanes, WIP limits, and agile workflows — bringing the best of Jira's UX to Redmine.

## Screenshots

### Kanban Board
![Kanban Board](docs/screenshots/kanban-board.png)

### Board Settings
![Board Settings](docs/screenshots/board-settings.png)

## Why

Existing Redmine kanban plugins are outdated, clunky, or paid. This plugin aims to be:
- **Free & open-source** (GPL-2.0, matching Redmine's license)
- **Modern UX** — feels like Jira, not like 2010
- **Feature-rich** — Kanban + Scrum boards, swimlanes, WIP limits, reporting
- **Lightweight** — no heavy dependencies, fast rendering
- **Compatible** — Redmine 5.x and 6.x

## Features (Target MVP)

### Core Board
- [x] Kanban board view per project
- [ ] Columns mapped to issue statuses (configurable)
- [ ] Drag-and-drop issue cards between columns
- [ ] Card displays: subject, assignee avatar, priority, tracker icon, due date
- [ ] Real-time column counts

### Swimlanes
- [ ] Group by: tracker, priority, assignee, category, version
- [ ] Collapsible swimlane rows
- [ ] Swimlane issue counts

### WIP Limits
- [ ] Per-column WIP (Work in Progress) limits
- [ ] Visual warning when limit reached (yellow)
- [ ] Visual block when limit exceeded (red)

### Backlog
- [ ] Dedicated backlog panel (left sidebar or separate tab)
- [ ] Drag from backlog to board
- [ ] Backlog sorting: priority, created date, due date, custom

### Filtering & Quick Actions
- [ ] Filter by: assignee, tracker, priority, version, category
- [ ] Quick search within board
- [ ] Quick-add issue from board (inline creation)
- [ ] Bulk operations (select multiple → change status/assignee)

### Reporting (v2)
- [ ] Cumulative Flow Diagram (CFD)
- [ ] Cycle time tracking
- [ ] Lead time tracking
- [ ] WIP age indicator on cards

## Tech Stack

- **Backend:** Ruby on Rails (Redmine plugin architecture)
- **Frontend:** Vanilla JS + Stimulus (Redmine 5.x compatible) or Turbo
- **CSS:** Modern CSS with CSS Grid/Flexbox, minimal dependencies
- **Drag & Drop:** SortableJS (lightweight, no jQuery UI dependency)
- **Charts:** Chart.js (for CFD/reports, lazy loaded)

## Plugin Structure

```
redmine_agile_kanban/
├── app/
│   ├── controllers/
│   │   ├── kanban_boards_controller.rb
│   │   └── kanban_settings_controller.rb
│   ├── models/
│   │   ├── kanban_board.rb
│   │   ├── kanban_column.rb
│   │   └── kanban_swimlane.rb
│   ├── views/
│   │   ├── kanban_boards/
│   │   │   ├── show.html.erb        # Main board view
│   │   │   └── _card.html.erb       # Issue card partial
│   │   └── settings/
│   │       └── _kanban_settings.html.erb
│   └── helpers/
│       └── kanban_boards_helper.rb
├── assets/
│   ├── javascripts/
│   │   ├── kanban_board.js           # Board logic + drag & drop
│   │   └── kanban_filters.js         # Filtering logic
│   └── stylesheets/
│       └── kanban.css                # Board styles
├── config/
│   ├── locales/
│   │   ├── en.yml
│   │   └── hr.yml                    # Croatian translation
│   └── routes.rb
├── db/
│   └── migrate/
│       ├── 001_create_kanban_boards.rb
│       ├── 002_create_kanban_columns.rb
│       └── 003_create_kanban_swimlanes.rb
├── lib/
│   ├── redmine_agile_kanban/
│   │   ├── hooks.rb                  # View hooks
│   │   └── patches/
│   │       └── issue_patch.rb        # Extend Issue model if needed
│   └── tasks/
│       └── kanban.rake
├── test/
│   ├── unit/
│   ├── functional/
│   └── fixtures/
├── init.rb                           # Plugin registration
├── Gemfile                           # Plugin dependencies
└── README.md
```

## Data Model

### kanban_boards
| Column | Type | Description |
|--------|------|-------------|
| id | integer | PK |
| project_id | integer | FK → projects |
| name | string | Board name |
| board_type | string | 'kanban' or 'scrum' |
| is_default | boolean | Default board for project |
| settings | jsonb/text | Serialized board settings |
| created_at | datetime | |
| updated_at | datetime | |

### kanban_columns
| Column | Type | Description |
|--------|------|-------------|
| id | integer | PK |
| board_id | integer | FK → kanban_boards |
| issue_status_id | integer | FK → issue_statuses |
| position | integer | Column order |
| wip_limit | integer | Max issues (null = unlimited) |
| width | integer | Column width in px (optional) |

### kanban_swimlanes (optional, stored as board settings)
Swimlane config stored in board.settings JSON — no separate table needed for MVP.

## API Endpoints

```
GET    /projects/:project_id/kanban                    # Board view
GET    /projects/:project_id/kanban/board_data.json    # Board data (AJAX)
PATCH  /projects/:project_id/kanban/move_issue         # Move issue (drag & drop)
POST   /projects/:project_id/kanban/quick_create       # Inline issue creation
GET    /projects/:project_id/kanban/settings            # Board settings
PATCH  /projects/:project_id/kanban/settings            # Update settings
```

## Installation (future)

```bash
cd /path/to/redmine
git clone <repo> plugins/redmine_agile_kanban
bundle install
bundle exec rake redmine:plugins:migrate RAILS_ENV=production
# Restart Redmine
```

## Development Setup

```bash
# Clone Redmine for local dev
git clone https://github.com/redmine/redmine.git
cd redmine
git checkout 5.1-stable

# Link plugin
ln -s /path/to/redmine_agile_kanban plugins/redmine_agile_kanban

# Setup
bundle install
bundle exec rake db:create db:migrate redmine:plugins:migrate RAILS_ENV=development
bundle exec rails server
```

## License

MIT — see [LICENSE](LICENSE)
