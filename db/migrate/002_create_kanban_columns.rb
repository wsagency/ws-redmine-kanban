# frozen_string_literal: true

class CreateKanbanColumns < ActiveRecord::Migration[5.2]
  def change
    create_table :kanban_columns do |t|
      t.references :board, null: false, foreign_key: { to_table: :kanban_boards }
      t.integer :issue_status_id, null: false
      t.integer :position, null: false, default: 1
      t.integer :wip_limit
    end

    add_index :kanban_columns, [:board_id, :issue_status_id], unique: true,
              name: 'idx_kanban_columns_board_status'
    add_index :kanban_columns, [:board_id, :position],
              name: 'idx_kanban_columns_board_position'
    add_foreign_key :kanban_columns, :issue_statuses, column: :issue_status_id
  end
end
