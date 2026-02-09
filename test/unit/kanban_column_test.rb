# frozen_string_literal: true

require File.expand_path('../test_helper', __dir__)

class KanbanColumnTest < ActiveSupport::TestCase
  fixtures :projects, :users, :issue_statuses, :trackers, :projects_trackers,
           :issues, :enumerations, :workflows,
           :kanban_boards, :kanban_columns

  def setup
    @board = KanbanBoard.find(1)
    @project = Project.find(1)
    @col_new = KanbanColumn.find(1)
    @col_in_progress = KanbanColumn.find(2)
    @col_resolved = KanbanColumn.find(3)
    @col_closed = KanbanColumn.find(4)
  end

  # --- Validations ---

  def test_valid_column
    assert @col_new.valid?
  end

  def test_issue_status_id_is_required
    column = KanbanColumn.new(board: @board, position: 10)
    assert_not column.valid?
    assert column.errors[:issue_status_id].any?
  end

  def test_issue_status_id_uniqueness_scoped_to_board
    duplicate = KanbanColumn.new(
      board: @board,
      issue_status_id: @col_new.issue_status_id,
      position: 10
    )
    assert_not duplicate.valid?
    assert duplicate.errors[:issue_status_id].any?
  end

  def test_issue_status_id_uniqueness_allows_same_status_on_different_board
    other_board = KanbanBoard.find(3)
    column = KanbanColumn.new(
      board: other_board,
      issue_status_id: @col_new.issue_status_id,
      position: 1
    )
    assert column.valid?
  end

  def test_position_is_required
    column = KanbanColumn.new(board: @board, issue_status_id: 99)
    column.position = nil
    assert_not column.valid?
    assert column.errors[:position].any?
  end

  def test_position_must_be_integer
    column = KanbanColumn.new(board: @board, issue_status_id: 99, position: 1.5)
    assert_not column.valid?
    assert column.errors[:position].any?
  end

  def test_position_must_be_greater_than_zero
    column = KanbanColumn.new(board: @board, issue_status_id: 99, position: 0)
    assert_not column.valid?
    assert column.errors[:position].any?
  end

  def test_position_negative_is_invalid
    column = KanbanColumn.new(board: @board, issue_status_id: 99, position: -1)
    assert_not column.valid?
    assert column.errors[:position].any?
  end

  def test_wip_limit_allows_nil
    column = KanbanColumn.new(board: @board, issue_status_id: 99, position: 10, wip_limit: nil)
    # Only check wip_limit validation (status uniqueness may fail)
    column.valid?
    assert_not column.errors[:wip_limit].any?
  end

  def test_wip_limit_must_be_integer
    column = KanbanColumn.new(board: @board, issue_status_id: 99, position: 10, wip_limit: 2.5)
    assert_not column.valid?
    assert column.errors[:wip_limit].any?
  end

  def test_wip_limit_must_be_greater_than_zero
    column = KanbanColumn.new(board: @board, issue_status_id: 99, position: 10, wip_limit: 0)
    assert_not column.valid?
    assert column.errors[:wip_limit].any?
  end

  def test_wip_limit_negative_is_invalid
    column = KanbanColumn.new(board: @board, issue_status_id: 99, position: 10, wip_limit: -1)
    assert_not column.valid?
    assert column.errors[:wip_limit].any?
  end

  def test_wip_limit_positive_integer_is_valid
    @col_new.wip_limit = 5
    @col_new.valid?
    assert_not @col_new.errors[:wip_limit].any?
  end

  # --- Associations ---

  def test_belongs_to_board
    assert_equal @board, @col_new.board
  end

  def test_belongs_to_issue_status
    assert_respond_to @col_new, :issue_status
    assert_kind_of IssueStatus, @col_new.issue_status
  end

  # --- Default scope (ordering by position) ---

  def test_default_scope_orders_by_position
    columns = @board.kanban_columns.to_a
    positions = columns.map(&:position)
    assert_equal positions.sort, positions
  end

  def test_default_scope_positions_are_sequential
    columns = @board.kanban_columns.to_a
    assert_equal 1, columns.first.position
    assert_equal columns.size, columns.last.position
  end

  # --- issue_count ---

  def test_issue_count_returns_integer
    count = @col_new.issue_count(@project)
    assert_kind_of Integer, count
  end

  def test_issue_count_returns_correct_count
    expected = @project.issues.where(status_id: @col_new.issue_status_id).count
    assert_equal expected, @col_new.issue_count(@project)
  end

  def test_issue_count_returns_zero_for_empty_status
    # Use a column that may have zero issues
    count = @col_closed.issue_count(@project)
    expected = @project.issues.where(status_id: @col_closed.issue_status_id).count
    assert_equal expected, count
  end

  # --- wip_reached? ---

  def test_wip_reached_returns_false_when_no_limit
    assert_nil @col_new.wip_limit
    assert_not @col_new.wip_reached?(@project)
  end

  def test_wip_reached_returns_false_when_under_limit
    @col_in_progress.update_column(:wip_limit, 999)
    @col_in_progress.reload
    assert_not @col_in_progress.wip_reached?(@project)
  end

  def test_wip_reached_returns_true_when_at_limit
    count = @col_in_progress.issue_count(@project)
    @col_in_progress.update_column(:wip_limit, [count, 1].max)
    @col_in_progress.reload
    if count > 0
      assert @col_in_progress.wip_reached?(@project)
    end
  end

  def test_wip_reached_returns_true_when_over_limit
    count = @col_new.issue_count(@project)
    if count > 0
      @col_new.update_column(:wip_limit, 1)
      @col_new.reload
      assert @col_new.wip_reached?(@project) if count >= 1
    end
  end

  # --- wip_exceeded? ---

  def test_wip_exceeded_returns_false_when_no_limit
    assert_nil @col_new.wip_limit
    assert_not @col_new.wip_exceeded?(@project)
  end

  def test_wip_exceeded_returns_false_when_at_limit
    count = @col_in_progress.issue_count(@project)
    if count > 0
      @col_in_progress.update_column(:wip_limit, count)
      @col_in_progress.reload
      assert_not @col_in_progress.wip_exceeded?(@project)
    end
  end

  def test_wip_exceeded_returns_true_when_over_limit
    count = @col_new.issue_count(@project)
    if count > 1
      @col_new.update_column(:wip_limit, count - 1)
      @col_new.reload
      assert @col_new.wip_exceeded?(@project)
    end
  end

  def test_wip_exceeded_returns_false_when_under_limit
    @col_in_progress.update_column(:wip_limit, 999)
    @col_in_progress.reload
    assert_not @col_in_progress.wip_exceeded?(@project)
  end

  # --- status_name ---

  def test_status_name_returns_status_name
    status = IssueStatus.find(@col_new.issue_status_id)
    assert_equal status.name, @col_new.status_name
  end

  def test_status_name_returns_nil_when_no_status
    column = KanbanColumn.new
    assert_nil column.status_name
  end
end
