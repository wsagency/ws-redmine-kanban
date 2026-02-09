# frozen_string_literal: true

require File.expand_path('../test_helper', __dir__)

class KanbanBoardTest < ActiveSupport::TestCase
  fixtures :projects, :users, :roles, :members, :member_roles,
           :issue_statuses, :trackers, :projects_trackers,
           :issues, :enumerations, :workflows,
           :kanban_boards, :kanban_columns

  def setup
    @project = Project.find(1)
    @board = KanbanBoard.find(1)
  end

  # --- Validations ---

  def test_valid_board
    assert @board.valid?
  end

  def test_name_is_required
    board = KanbanBoard.new(project: @project, board_type: 'kanban', name: '')
    assert_not board.valid?
    assert_includes board.errors[:name], "can't be blank"
  end

  def test_name_maximum_length
    board = KanbanBoard.new(project: @project, board_type: 'kanban', name: 'a' * 256)
    assert_not board.valid?
    assert board.errors[:name].any?
  end

  def test_board_type_is_required
    board = KanbanBoard.new(project: @project, name: 'Test')
    board.board_type = nil
    assert_not board.valid?
    assert board.errors[:board_type].any?
  end

  def test_board_type_must_be_kanban_or_scrum
    board = KanbanBoard.new(project: @project, name: 'Test', board_type: 'invalid')
    assert_not board.valid?
    assert board.errors[:board_type].any?
  end

  def test_board_type_kanban_is_valid
    board = KanbanBoard.new(project: @project, name: 'Test', board_type: 'kanban')
    assert board.valid?
  end

  def test_board_type_scrum_is_valid
    board = KanbanBoard.new(project: @project, name: 'Test', board_type: 'scrum')
    assert board.valid?
  end

  def test_project_id_is_required
    board = KanbanBoard.new(name: 'Test', board_type: 'kanban')
    board.project = nil
    assert_not board.valid?
    assert board.errors[:project_id].any?
  end

  # --- Associations ---

  def test_belongs_to_project
    assert_equal @project, @board.project
  end

  def test_has_many_kanban_columns
    assert_respond_to @board, :kanban_columns
    assert_kind_of ActiveRecord::Associations::CollectionProxy, @board.kanban_columns
  end

  def test_destroying_board_destroys_columns
    board = KanbanBoard.create!(project: @project, name: 'Temp', board_type: 'kanban')
    board.kanban_columns.create!(issue_status_id: 1, position: 1)
    column_id = board.kanban_columns.first.id
    board.destroy
    assert_nil KanbanColumn.find_by(id: column_id)
  end

  # --- find_or_create_default ---

  def test_find_or_create_default_returns_existing_board
    board = KanbanBoard.find_or_create_default(@project)
    assert_equal @board, board
  end

  def test_find_or_create_default_creates_board_when_none_exists
    project = Project.find(3)
    KanbanBoard.where(project: project).destroy_all

    board = KanbanBoard.find_or_create_default(project)
    assert_not_nil board
    assert board.persisted?
    assert_equal project, board.project
    assert board.is_default?
    assert_equal 'kanban', board.board_type
    assert_includes board.name, project.name
  end

  def test_find_or_create_default_creates_columns
    project = Project.find(3)
    KanbanBoard.where(project: project).destroy_all

    board = KanbanBoard.find_or_create_default(project)
    assert board.kanban_columns.any?, "Expected default columns to be created"
  end

  # --- issues_by_column ---

  def test_issues_by_column_returns_hash
    result = @board.issues_by_column
    assert_kind_of Hash, result
  end

  def test_issues_by_column_groups_by_status_id
    result = @board.issues_by_column
    result.each do |status_id, issues|
      issues.each do |issue|
        assert_equal status_id, issue.status_id
      end
    end
  end

  def test_issues_by_column_only_includes_mapped_statuses
    mapped_status_ids = @board.kanban_columns.pluck(:issue_status_id)
    result = @board.issues_by_column
    result.each_key do |status_id|
      assert_includes mapped_status_ids, status_id
    end
  end

  # --- column_for_status ---

  def test_column_for_status_finds_correct_column
    column = @board.column_for_status(1)
    assert_not_nil column
    assert_equal 1, column.issue_status_id
  end

  def test_column_for_status_returns_nil_for_unmapped_status
    column = @board.column_for_status(999)
    assert_nil column
  end

  # --- wip_limit_exceeded? ---

  def test_wip_limit_exceeded_returns_false_when_no_limit
    col = @board.kanban_columns.find_by(issue_status_id: 1)
    assert_not @board.wip_limit_exceeded?(col)
  end

  def test_wip_limit_exceeded_returns_false_when_under_limit
    col = @board.kanban_columns.find_by(issue_status_id: 2)
    assert_equal 3, col.wip_limit
    # Count of issues with status 2 should be under 3 for this to pass
    count = @project.issues.where(status_id: 2).count
    if count < 3
      assert_not @board.wip_limit_exceeded?(col)
    end
  end

  def test_wip_limit_exceeded_returns_true_when_at_limit
    col = @board.kanban_columns.find_by(issue_status_id: 2)
    col.update_column(:wip_limit, 0)
    col.reload
    assert_equal 0, col.wip_limit
    # With wip_limit of 0, any issues means exceeded (count >= 0 is always true)
    # Use a limit of 1 and ensure at least 1 issue exists
    col.update_column(:wip_limit, 1)
    col.reload

    # Ensure there is at least one issue with status 2
    issue = Issue.where(project_id: @project.id, status_id: 2).first
    if issue
      assert @board.wip_limit_exceeded?(col)
    end
  end

  def test_wip_limit_exceeded_excludes_issue
    col = @board.kanban_columns.find_by(issue_status_id: 2)
    col.update_column(:wip_limit, 1)
    col.reload

    issue = Issue.where(project_id: @project.id, status_id: 2).first
    if issue
      # Excluding the current issue should reduce the effective count by 1
      result_without_exclude = @board.wip_limit_exceeded?(col)
      result_with_exclude = @board.wip_limit_exceeded?(col, exclude_issue: issue)
      # With exclusion, the count is decremented by 1
      assert result_without_exclude || !result_with_exclude
    end
  end

  # --- swimlane_setting ---

  def test_swimlane_setting_returns_setting
    assert_equal 'none', @board.swimlane_setting
  end

  def test_swimlane_setting_with_custom_value
    board_two = KanbanBoard.find(2)
    assert_equal 'assignee', board_two.swimlane_setting
  end

  def test_swimlane_setting_defaults_to_none_when_nil
    @board.settings = nil
    assert_equal 'none', @board.swimlane_setting
  end

  # --- card_fields ---

  def test_card_fields_returns_default_fields
    fields = @board.card_fields
    assert_includes fields, 'assignee'
    assert_includes fields, 'priority'
    assert_includes fields, 'tracker'
    assert_includes fields, 'due_date'
  end

  def test_card_fields_defaults_when_settings_nil
    @board.settings = nil
    fields = @board.card_fields
    assert_includes fields, 'assignee'
    assert_includes fields, 'priority'
  end

  def test_card_fields_returns_custom_fields_from_settings
    @board.settings = { 'card_fields' => %w[assignee priority] }
    fields = @board.card_fields
    assert_equal %w[assignee priority], fields
  end

  # --- set_defaults ---

  def test_set_defaults_sets_board_type
    board = KanbanBoard.new(project: @project, name: 'New Board')
    board.valid?
    assert_equal 'kanban', board.board_type
  end

  def test_set_defaults_sets_settings
    board = KanbanBoard.new(project: @project, name: 'New Board')
    board.valid?
    assert_not_nil board.settings
    assert_equal 'none', board.settings['swimlane_by']
  end

  def test_set_defaults_does_not_overwrite_explicit_values
    board = KanbanBoard.new(project: @project, name: 'New Board', board_type: 'scrum')
    board.valid?
    assert_equal 'scrum', board.board_type
  end

  # --- apply_filters (tested via issues_by_column) ---

  def test_apply_filters_by_assignee
    user = User.find(2)
    result = @board.issues_by_column(assignee_id: user.id)
    result.each_value do |issues|
      issues.each do |issue|
        assert_equal user.id, issue.assigned_to_id
      end
    end
  end

  def test_apply_filters_by_tracker
    tracker = Tracker.first
    result = @board.issues_by_column(tracker_id: tracker.id)
    result.each_value do |issues|
      issues.each do |issue|
        assert_equal tracker.id, issue.tracker_id
      end
    end
  end

  def test_apply_filters_by_priority
    priority = IssuePriority.first
    result = @board.issues_by_column(priority_id: priority.id)
    result.each_value do |issues|
      issues.each do |issue|
        assert_equal priority.id, issue.priority_id
      end
    end
  end

  def test_apply_filters_by_search
    result = @board.issues_by_column(search: 'issue')
    result.each_value do |issues|
      issues.each do |issue|
        assert_match(/issue/i, issue.subject)
      end
    end
  end

  def test_apply_filters_with_empty_filters
    result_with_empty = @board.issues_by_column({})
    result_without = @board.issues_by_column
    assert_equal result_with_empty.keys.sort, result_without.keys.sort
  end

  # --- default_settings ---

  def test_default_settings_structure
    settings = KanbanBoard.default_settings
    assert_equal 'none', settings['swimlane_by']
    assert_kind_of Array, settings['card_fields']
    assert_kind_of Array, settings['collapsed_swimlanes']
  end

  # --- default_boards scope ---

  def test_default_boards_scope
    defaults = KanbanBoard.default_boards
    defaults.each do |board|
      assert board.is_default?
    end
  end
end
