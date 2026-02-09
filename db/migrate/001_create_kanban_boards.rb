# frozen_string_literal: true

class CreateKanbanBoards < ActiveRecord::Migration[5.2]
  def change
    create_table :kanban_boards do |t|
      t.references :project, null: false, foreign_key: true
      t.string :name, null: false, limit: 255
      t.string :board_type, null: false, default: 'kanban', limit: 20
      t.boolean :is_default, null: false, default: false
      t.text :settings

      t.timestamps null: false
    end

    add_index :kanban_boards, [:project_id, :is_default], name: 'idx_kanban_boards_project_default'
  end
end
