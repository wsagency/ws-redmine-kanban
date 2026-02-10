# frozen_string_literal: true

require 'redmine'

Rails.configuration.to_prepare do
  require_dependency 'redmine_agile_kanban/hooks'
end

Redmine::Plugin.register :redmine_agile_kanban do
  name 'Redmine Agile Kanban'
  author 'Redmine Agile Kanban Contributors'
  description 'A modern, Jira-inspired Agile/Kanban board plugin for Redmine. ' \
              'Provides visual project management with drag-and-drop Kanban boards, ' \
              'WIP limits, swimlanes, and agile workflows.'
  version '2.0.0'
  url 'https://github.com/redmine-agile-kanban/redmine_agile_kanban'

  requires_redmine version_or_higher: '5.0'

  project_module :kanban do
    permission :view_kanban_board, {
      kanban_boards: [:show, :board_data, :issue_detail]
    }, read: true

    permission :manage_kanban_board, {
      kanban_boards: [:settings, :update_settings, :create_board]
    }

    permission :move_kanban_issues, {
      kanban_boards: [:move_issue, :quick_create, :update_issue,
                      :add_watcher, :remove_watcher, :add_relation]
    }
  end

  menu :project_menu, :kanban,
       { controller: 'kanban_boards', action: 'show' },
       caption: :label_kanban_board,
       after: :issues,
       param: :project_id
end
