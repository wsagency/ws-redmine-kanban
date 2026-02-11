# Changelog

## [0.10.0] - 2026-02-11 (V10)
### Fixed
- IssueRelation query — use `IssueRelation.where()` instead of `@issue.relations.includes()`

## [0.9.0] - 2026-02-11 (V9)
### Fixed
- Remove `accept_api_auth` and `format=json` completely — fixes browser basic auth dialog
- Pure session-based auth for all AJAX endpoints

## [0.8.0] - 2026-02-11 (V8)
### Fixed
- Add `restore_session_user_for_api` for AJAX auth (superseded by V9)

## [0.7.0] - 2026-02-10 (V7)
### Fixed
- Modal "undefined #undefined" — defensive null checks on all field names
- All modal fields now have proper fallback values
### Changed
- Jira-style card redesign: white cards, priority border, issue key, label badges, avatars, shadows

## [0.6.0] - 2026-02-10 (V6)
### Added
- Full issue modal with all Redmine fields (tracker, category, version, dates, custom fields)
- Description click-to-edit
- Related issues, attachments, watchers sections
- Add note/comment, log time inline
- Per-project board settings (gear icon → settings page)
- Card layout configuration (checkboxes for visible fields)
- Live kanban sync — status/priority/assignee changes reflect on board immediately

## [0.5.0] - 2026-02-09 (V5)
### Fixed
- AJAX auth: use `format=json` param + `X-Requested-With` instead of `Accept` header

## [0.4.0] - 2026-02-09 (V4)
### Fixed
- Add `accept_api_auth` for JSON endpoints (superseded by V9)

## [0.3.0] - 2026-02-09 (V3)
### Fixed
- Replace `.children` with `Issue.where(parent_id:)` for Redmine 6.1 compatibility

## [0.2.0] - 2026-02-09 (V2)
### Added
- Card readability improvements (full-width title, better spacing)
- Priority indicators (colored left border, icons)
- Configurable card fields (board settings)
- Task detail sidebar (AJAX, slide-in, close with X/Escape)
- Subtask filter (toggle, count badge)
### Fixed
- `serialize :settings, coder: JSON` for Rails 7.2
- Route helper naming (`action_project_kanban_path` format)

## [0.1.0] - 2026-02-09 (V1)
### Added
- Initial MVP: Kanban board per project
- Columns mapped to Redmine issue statuses
- Drag & drop with SortableJS
- Issue cards with subject, assignee, priority, tracker
- WIP limits per column with visual warnings
- Swimlanes (group by assignee, priority, tracker)
- Quick filters and inline issue creation
- Board settings page
- i18n: English + Croatian
- Unit and functional tests
