# frozen_string_literal: true

class KanbanBoard < ActiveRecord::Base
  belongs_to :project
  has_many :kanban_columns, foreign_key: :board_id, dependent: :destroy

  serialize :settings, coder: JSON

  validates :name, presence: true, length: { maximum: 255 }
  validates :board_type, presence: true, inclusion: { in: %w[kanban scrum] }
  validates :project_id, presence: true

  before_validation :set_defaults

  scope :default_boards, -> { where(is_default: true) }

  # Find or create the default board for a project.
  # Creates columns from existing issue statuses when building a new board.
  def self.find_or_create_default(project)
    board = where(project: project, is_default: true).first
    return board if board

    board = create!(
      project: project,
      name: "#{project.name} Board",
      board_type: 'kanban',
      is_default: true,
      settings: default_settings
    )
    board.create_default_columns!
    board
  end

  def self.default_settings
    {
      'swimlane_by' => 'none',
      'card_fields' => %w[assignee priority tracker due_date],
      'collapsed_swimlanes' => [],
      'card_custom_fields' => [],
      'default_version_id' => nil
    }
  end

  # Build default columns from the project's available issue statuses.
  def create_default_columns!
    statuses = available_statuses
    statuses.each_with_index do |status, index|
      kanban_columns.create!(
        issue_status_id: status.id,
        position: index + 1
      )
    end
  end

  # Returns issues for this board grouped by column (status_id).
  def issues_by_column(filters = {})
    scope = project.issues
                   .includes(:status, :assigned_to, :tracker, :priority, :category, :fixed_version)
                   .where(status_id: kanban_columns.pluck(:issue_status_id))

    # Apply default version filter from board settings
    if default_version_id.present?
      scope = scope.where(fixed_version_id: default_version_id)
    end

    scope = apply_filters(scope, filters)

    scope.group_by(&:status_id)
  end

  # Returns the kanban column for a given issue status.
  def column_for_status(status_id)
    kanban_columns.find_by(issue_status_id: status_id)
  end

  # Check if moving an issue to target column would exceed WIP limit.
  def wip_limit_exceeded?(target_column, exclude_issue: nil)
    return false if target_column.wip_limit.blank?

    count = project.issues.where(status_id: target_column.issue_status_id).count
    count -= 1 if exclude_issue && exclude_issue.status_id == target_column.issue_status_id
    count >= target_column.wip_limit
  end

  def swimlane_setting
    (settings || {}).fetch('swimlane_by', 'none')
  end

  def card_fields
    (settings || {}).fetch('card_fields', %w[assignee priority tracker due_date])
  end

  def hide_subtasks_default
    (settings || {}).fetch('hide_subtasks', false)
  end

  def show_parent_task
    (settings || {}).fetch('show_parent_task', true)
  end

  def default_version_id
    (settings || {}).fetch('default_version_id', nil)
  end

  def card_custom_field_ids
    (settings || {}).fetch('card_custom_fields', []).map(&:to_i)
  end

  private

  def available_statuses
    if project.trackers.any?
      IssueStatus.where(
        id: WorkflowTransition.where(tracker_id: project.tracker_ids).select(:old_status_id)
      ).sorted.presence || IssueStatus.sorted
    else
      IssueStatus.sorted
    end
  end

  def set_defaults
    self.board_type ||= 'kanban'
    self.settings ||= self.class.default_settings
  end

  def apply_filters(scope, filters)
    scope = scope.where(assigned_to_id: filters[:assignee_id]) if filters[:assignee_id].present?
    scope = scope.where(tracker_id: filters[:tracker_id]) if filters[:tracker_id].present?
    scope = scope.where(priority_id: filters[:priority_id]) if filters[:priority_id].present?
    scope = scope.where(fixed_version_id: filters[:version_id]) if filters[:version_id].present?
    scope = scope.where(category_id: filters[:category_id]) if filters[:category_id].present?
    if filters[:search].present?
      term = sanitize_sql_like(filters[:search].downcase)
      scope = scope.where('LOWER(subject) LIKE ?', "%#{term}%")
    end
    scope = scope.where(parent_id: nil) if filters[:hide_subtasks]
    scope
  end
end
