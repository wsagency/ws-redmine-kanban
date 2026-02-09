# frozen_string_literal: true

module RedmineAgileKanban
  class Hooks < Redmine::Hook::ViewListener
    # Assets are loaded via content_for :header_tags in show.html.erb
    # so they only appear on kanban pages, not globally.
  end
end
