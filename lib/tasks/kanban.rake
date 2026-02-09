# frozen_string_literal: true

namespace :redmine do
  namespace :kanban do
    desc 'Create default Kanban boards for all projects with the kanban module enabled'
    task setup_boards: :environment do
      Project.where(id: EnabledModule.where(name: 'kanban').select(:project_id)).find_each do |project|
        board = KanbanBoard.find_or_create_default(project)
        puts "  Board '#{board.name}' ready for project '#{project.name}' (#{board.kanban_columns.count} columns)"
      end
      puts 'Done.'
    end
  end
end
