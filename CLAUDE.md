# CLAUDE.md — ws-redmine-kanban

## Project
Redmine Agile Kanban plugin — Jira-style kanban boards for Redmine.
Open source, MIT license. https://github.com/wsagency/ws-redmine-kanban

## Stack
- **Backend:** Ruby on Rails (Redmine 6.1 plugin architecture)
- **Frontend:** Vanilla JS + SortableJS (drag & drop), CSS Grid
- **Target:** Redmine 5.x–6.x, Rails 7.x

## Critical Compatibility Rules (Redmine 6.1 + Rails 7.2)

These rules exist because of REAL BUGS found in V1–V10. Do NOT violate them:

1. **Serialize:** `serialize :settings, coder: JSON` (NOT `serialize :settings, JSON`)
2. **Route helpers:** `action_project_kanban_path` format (e.g., `settings_project_kanban_path` NOT `project_kanban_settings_path`)
3. **Children:** `Issue.where(parent_id: id)` NOT `issue.children` (nested set, no AR association)
4. **Relations:** `IssueRelation.where(...)` NOT `@issue.relations.includes(...)` (custom Relations object)
5. **AJAX Auth:** Do NOT use `accept_api_auth` — it triggers browser basic auth dialogs. Use pure session auth with `X-Requested-With: XMLHttpRequest` header.
6. **AJAX Format:** Do NOT use `Accept: application/json` header or `format=json` param. Both trigger Redmine API auth mode.
7. **Routes:** Do NOT set `defaults: { format: 'json' }` on routes — same issue as #6.

## Development Workflow
- All work in feature branches
- Commit to git, push to GitHub
- Deploy via zip to Redmine server

## Key Files
- `app/controllers/kanban_boards_controller.rb` — main controller (all actions)
- `assets/javascripts/kanban_sidebar.js` — issue detail modal (biggest file)
- `assets/javascripts/kanban_board.js` — board + drag & drop
- `assets/stylesheets/kanban.css` — all styles
- `init.rb` — plugin registration, permissions, menus
- `config/routes.rb` — URL routing

## Testing
- Deploy to pm.wsagency.io (Redmine 6.1, Rails 7.2.3)
- DevOps channel handles deployment
