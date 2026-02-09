# frozen_string_literal: true

class KanbanColumn < ActiveRecord::Base
  belongs_to :board, class_name: 'KanbanBoard'
  belongs_to :issue_status, class_name: 'IssueStatus'

  validates :issue_status_id, presence: true,
            uniqueness: { scope: :board_id, message: 'is already mapped in this board' }
  validates :position, presence: true, numericality: { only_integer: true, greater_than: 0 }
  validates :wip_limit, numericality: { only_integer: true, greater_than: 0 }, allow_nil: true

  default_scope { order(:position) }

  # Returns the count of issues currently in this column.
  def issue_count(project)
    project.issues.where(status_id: issue_status_id).count
  end

  # Returns whether the column's WIP limit is reached.
  def wip_reached?(project)
    return false if wip_limit.blank?
    issue_count(project) >= wip_limit
  end

  # Returns whether the column's WIP limit is exceeded.
  def wip_exceeded?(project)
    return false if wip_limit.blank?
    issue_count(project) > wip_limit
  end

  def status_name
    issue_status&.name
  end
end
