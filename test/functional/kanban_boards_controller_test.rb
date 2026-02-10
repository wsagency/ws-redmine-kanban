# frozen_string_literal: true

require File.expand_path('../test_helper', __dir__)

class KanbanBoardsControllerTest < ActionController::TestCase
  fixtures :projects, :users, :roles, :members, :member_roles,
           :issue_statuses, :trackers, :projects_trackers,
           :issues, :enumerations, :workflows,
           :kanban_boards, :kanban_columns

  def setup
    @project = Project.find(1)
    @board = KanbanBoard.find(1)
    @request.session[:user_id] = 2 # admin user

    # Enable the kanban module on the project
    @project.enable_module!(:kanban) unless @project.module_enabled?(:kanban)

    # Grant permissions to the admin role
    Role.find(1).add_permission!(:view_kanban_board)
    Role.find(1).add_permission!(:manage_kanban_board)
    Role.find(1).add_permission!(:move_kanban_issues)
  end

  # --- show ---

  def test_show
    get :show, params: { project_id: @project.identifier }
    assert_response :success
    assert_not_nil assigns(:board)
    assert_not_nil assigns(:columns)
  end

  def test_show_assigns_board
    get :show, params: { project_id: @project.identifier }
    board = assigns(:board)
    assert_kind_of KanbanBoard, board
    assert_equal @project.id, board.project_id
  end

  def test_show_creates_default_board
    project = Project.find(3)
    project.enable_module!(:kanban)

    # Add member with permissions
    user = User.find(2)
    role = Role.find(1)
    Member.create!(project: project, user: user, roles: [role]) unless project.members.where(user_id: user.id).exists?

    KanbanBoard.where(project: project).destroy_all

    get :show, params: { project_id: project.identifier }
    assert_response :success
    board = assigns(:board)
    assert_not_nil board
    assert board.persisted?
    assert board.is_default?
  end

  def test_show_requires_permission
    # Log in as a user without kanban permission
    @request.session[:user_id] = 4 # non-member user
    get :show, params: { project_id: @project.identifier }
    assert_response 403
  end

  def test_show_requires_login
    @request.session[:user_id] = nil
    get :show, params: { project_id: @project.identifier }
    assert_response 302 # redirect to login
  end

  # --- board_data ---

  def test_board_data_json
    get :board_data, params: { project_id: @project.identifier }, format: :json
    assert_response :success

    json = JSON.parse(@response.body)
    assert json.key?('columns')
    assert json.key?('swimlane_by')
    assert_kind_of Array, json['columns']
  end

  def test_board_data_json_column_structure
    get :board_data, params: { project_id: @project.identifier }, format: :json
    json = JSON.parse(@response.body)

    column = json['columns'].first
    assert column.key?('id')
    assert column.key?('status_id')
    assert column.key?('name')
    assert column.key?('position')
    assert column.key?('wip_limit')
    assert column.key?('issue_count')
    assert column.key?('wip_reached')
    assert column.key?('wip_exceeded')
    assert column.key?('issues')
  end

  def test_board_data_json_issue_structure
    # Ensure there is at least one issue on the board
    issue = @project.issues.first
    if issue
      get :board_data, params: { project_id: @project.identifier }, format: :json
      json = JSON.parse(@response.body)

      # Find a column with issues
      column_with_issues = json['columns'].detect { |c| c['issues'].any? }
      if column_with_issues
        issue_json = column_with_issues['issues'].first
        assert issue_json.key?('id')
        assert issue_json.key?('subject')
        assert issue_json.key?('status_id')
        assert issue_json.key?('tracker_name')
        assert issue_json.key?('priority_name')
        assert issue_json.key?('assigned_to_name')
        assert issue_json.key?('url')
      end
    end
  end

  def test_board_data_with_filters
    get :board_data, params: {
      project_id: @project.identifier,
      tracker_id: Tracker.first.id
    }, format: :json
    assert_response :success
  end

  # --- move_issue ---

  def test_move_issue
    issue = @project.issues.first
    target_status = IssueStatus.find(2) # In Progress
    target_column = @board.column_for_status(target_status.id)

    # Set a generous WIP limit to ensure the move succeeds
    target_column.update_column(:wip_limit, 999) if target_column

    patch :move_issue, params: {
      project_id: @project.identifier,
      issue_id: issue.id,
      target_status_id: target_status.id
    }, format: :json

    assert_response :success
    json = JSON.parse(@response.body)
    assert json['success']

    issue.reload
    assert_equal target_status.id, issue.status_id
  end

  def test_move_issue_wip_exceeded
    target_status = IssueStatus.find(2)
    target_column = @board.column_for_status(target_status.id)

    # Set WIP limit to 0 so any move will be rejected
    target_column.update_column(:wip_limit, 1)

    # Ensure enough issues are in the target status
    issue_in_status = @project.issues.where(status_id: target_status.id).first
    unless issue_in_status
      issue_in_status = @project.issues.first
      issue_in_status.update_column(:status_id, target_status.id)
    end

    # Pick a different issue to move
    issue_to_move = @project.issues.where.not(status_id: target_status.id).first
    if issue_to_move
      patch :move_issue, params: {
        project_id: @project.identifier,
        issue_id: issue_to_move.id,
        target_status_id: target_status.id
      }, format: :json

      assert_response :unprocessable_entity
      json = JSON.parse(@response.body)
      assert_not json['success']
      assert json['error'].present?
    end
  end

  def test_move_issue_invalid_column
    issue = @project.issues.first

    patch :move_issue, params: {
      project_id: @project.identifier,
      issue_id: issue.id,
      target_status_id: 999 # Non-existent status
    }, format: :json

    # This should fail because status 999 doesn't exist
    assert_includes [404, 422], @response.status.to_i
  end

  def test_move_issue_requires_permission
    @request.session[:user_id] = 4 # non-member user
    issue = Issue.find(1)

    patch :move_issue, params: {
      project_id: @project.identifier,
      issue_id: issue.id,
      target_status_id: 2
    }, format: :json

    assert_response 403
  end

  # --- quick_create ---

  def test_quick_create
    status = IssueStatus.first
    tracker = @project.trackers.first

    assert_difference 'Issue.count', 1 do
      post :quick_create, params: {
        project_id: @project.identifier,
        subject: 'Quick created issue',
        status_id: status.id,
        tracker_id: tracker.id
      }, format: :json
    end

    assert_response :success
    json = JSON.parse(@response.body)
    assert json['success']
    assert json['issue'].present?
    assert_equal 'Quick created issue', json['issue']['subject']
  end

  def test_quick_create_with_assignee
    status = IssueStatus.first
    tracker = @project.trackers.first
    user = User.find(2)

    post :quick_create, params: {
      project_id: @project.identifier,
      subject: 'Assigned issue',
      status_id: status.id,
      tracker_id: tracker.id,
      assigned_to_id: user.id
    }, format: :json

    assert_response :success
    json = JSON.parse(@response.body)
    assert json['success']
  end

  def test_quick_create_missing_subject
    status = IssueStatus.first

    assert_no_difference 'Issue.count' do
      post :quick_create, params: {
        project_id: @project.identifier,
        subject: '',
        status_id: status.id
      }, format: :json
    end

    assert_response :unprocessable_entity
    json = JSON.parse(@response.body)
    assert_not json['success']
    assert json['error'].present?
  end

  def test_quick_create_uses_default_tracker_if_none_specified
    status = IssueStatus.first

    post :quick_create, params: {
      project_id: @project.identifier,
      subject: 'Issue with default tracker',
      status_id: status.id
    }, format: :json

    assert_response :success
    json = JSON.parse(@response.body)
    assert json['success']
    assert_equal @project.trackers.first.id, json['issue']['tracker_id']
  end

  def test_quick_create_requires_permission
    @request.session[:user_id] = 4 # non-member user

    post :quick_create, params: {
      project_id: @project.identifier,
      subject: 'Unauthorized issue',
      status_id: 1
    }, format: :json

    assert_response 403
  end

  # --- settings ---

  def test_settings
    get :settings, params: { project_id: @project.identifier }
    assert_response :success
    assert_not_nil assigns(:columns)
    assert_not_nil assigns(:available_statuses)
  end

  def test_settings_requires_permission
    # Remove manage permission, keep only view
    role = Role.find(1)
    role.remove_permission!(:manage_kanban_board)

    get :settings, params: { project_id: @project.identifier }
    assert_response 403
  end

  # --- update_settings ---

  def test_update_settings
    patch :update_settings, params: {
      project_id: @project.identifier,
      board: {
        swimlane_by: 'assignee',
        card_fields: %w[assignee priority]
      }
    }

    assert_response :redirect
    @board.reload
    assert_equal 'assignee', @board.swimlane_setting
    assert_equal %w[assignee priority], @board.card_fields
  end

  def test_update_settings_saves_flash_notice
    patch :update_settings, params: {
      project_id: @project.identifier,
      board: { swimlane_by: 'tracker' }
    }

    assert_redirected_to settings_project_kanban_path(@project)
    assert flash[:notice].present?
  end

  def test_update_settings_with_columns
    column = @board.kanban_columns.first

    patch :update_settings, params: {
      project_id: @project.identifier,
      board: { swimlane_by: 'none' },
      columns: [
        { id: column.id, position: 10, wip_limit: 5 }
      ]
    }

    assert_response :redirect
    column.reload
    assert_equal 10, column.position
    assert_equal 5, column.wip_limit
  end

  def test_update_settings_requires_permission
    role = Role.find(1)
    role.remove_permission!(:manage_kanban_board)

    patch :update_settings, params: {
      project_id: @project.identifier,
      board: { swimlane_by: 'assignee' }
    }

    assert_response 403
  end

  # --- create_board ---

  def test_create_board
    assert_difference 'KanbanBoard.count', 1 do
      post :create_board, params: {
        project_id: @project.identifier,
        name: 'New Custom Board'
      }
    end

    assert_response :redirect
    board = KanbanBoard.last
    assert_equal 'New Custom Board', board.name
    assert_equal @project.id, board.project_id
  end

  def test_create_board_default_name
    post :create_board, params: {
      project_id: @project.identifier
    }

    assert_response :redirect
    board = KanbanBoard.last
    assert_includes board.name, @project.name
  end

  def test_create_board_sets_default_flag_correctly
    # First board already exists and is default; new board should not be default
    post :create_board, params: {
      project_id: @project.identifier,
      name: 'Non-default Board'
    }

    board = KanbanBoard.last
    assert_not board.is_default?, "Second board should not be default when one already exists"
  end

  def test_create_board_creates_columns
    post :create_board, params: {
      project_id: @project.identifier,
      name: 'Board With Columns'
    }

    board = KanbanBoard.last
    assert board.kanban_columns.any?, "New board should have columns created"
  end

  def test_create_board_requires_permission
    role = Role.find(1)
    role.remove_permission!(:manage_kanban_board)

    post :create_board, params: {
      project_id: @project.identifier,
      name: 'Unauthorized Board'
    }

    assert_response 403
  end
end
