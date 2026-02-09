# frozen_string_literal: true

module RedmineAgileKanban
  class Hooks < Redmine::Hook::ViewListener
    def view_layouts_base_html_head(context = {})
      stylesheet_link_tag('kanban', plugin: :redmine_agile_kanban) +
        javascript_include_tag('sortable.min', plugin: :redmine_agile_kanban) +
        javascript_include_tag('kanban_board', plugin: :redmine_agile_kanban) +
        javascript_include_tag('kanban_filters', plugin: :redmine_agile_kanban)
    end
  end
end
