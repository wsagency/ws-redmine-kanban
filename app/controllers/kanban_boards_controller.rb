# frozen_string_literal: true

class KanbanBoardsController < ApplicationController
  accept_api_auth :board_data, :issue_detail, :move_issue, :quick_create, :update_issue
  before_action :find_project_by_project_id
  before_action :authorize
  before_action :find_board, except: [:create_board]

  helper :kanban_boards

  def show
    load_board_data
  end

  def board_data
    load_board_data
    columns_data = @columns.map do |column|
      issues = @issues_by_column[column.issue_status_id] || []
      {
        id: column.id,
        status_id: column.issue_status_id,
        name: column.status_name,
        position: column.position,
        wip_limit: column.wip_limit,
        issue_count: issues.size,
        wip_reached: column.wip_reached?(@project),
        wip_exceeded: column.wip_exceeded?(@project),
        issues: issues.map { |issue| issue_to_json(issue) }
      }
    end

    render json: { columns: columns_data, swimlane_by: @board.swimlane_setting }
  end

  def move_issue
    issue = @project.issues.find(params[:issue_id])
    target_status = IssueStatus.find(params[:target_status_id])
    target_column = @board.column_for_status(target_status.id)

    if target_column.nil?
      render json: { success: false, error: l(:error_kanban_move_failed) }, status: :unprocessable_entity
      return
    end

    if @board.wip_limit_exceeded?(target_column, exclude_issue: issue)
      render json: {
        success: false,
        error: l(:error_kanban_wip_limit_reached, column: target_column.status_name)
      }, status: :unprocessable_entity
      return
    end

    issue.init_journal(User.current)
    issue.status = target_status

    if issue.save
      render json: { success: true, message: l(:notice_kanban_issue_moved) }
    else
      render json: {
        success: false,
        error: issue.errors.full_messages.join(', ')
      }, status: :unprocessable_entity
    end
  end

  def quick_create
    unless User.current.allowed_to?(:add_issues, @project)
      render json: { success: false, error: l(:error_kanban_create_failed) }, status: :forbidden
      return
    end

    issue = Issue.new
    issue.project = @project
    issue.author = User.current
    issue.subject = params[:subject]
    issue.status_id = params[:status_id]
    issue.tracker_id = params[:tracker_id].presence || @project.trackers.first&.id
    issue.assigned_to_id = params[:assigned_to_id] if params[:assigned_to_id].present?
    issue.priority = IssuePriority.default || IssuePriority.first

    if issue.save
      render json: {
        success: true,
        message: l(:notice_kanban_issue_created),
        issue: issue_to_json(issue)
      }
    else
      render json: {
        success: false,
        error: issue.errors.full_messages.join(', ')
      }, status: :unprocessable_entity
    end
  end

  def issue_detail
    @issue = @project.issues.includes(:status, :assigned_to, :tracker, :priority, :category, :fixed_version, :author).find(params[:issue_id])
    children = Issue.where(parent_id: @issue.id).includes(:status, :priority, :assigned_to, :tracker).to_a
    journals = @issue.journals.includes(:user, :details).reorder(created_on: :desc).limit(10).to_a

    render json: {
      id: @issue.id,
      subject: @issue.subject,
      description: @issue.description.to_s,
      status_id: @issue.status_id,
      status_name: @issue.status.name,
      tracker_id: @issue.tracker_id,
      tracker_name: @issue.tracker.name,
      priority_id: @issue.priority_id,
      priority_name: @issue.priority.name,
      assigned_to_id: @issue.assigned_to_id,
      assigned_to_name: @issue.assigned_to&.name,
      category_id: @issue.category_id,
      category_name: @issue.category&.name,
      fixed_version_id: @issue.fixed_version_id,
      fixed_version_name: @issue.fixed_version&.name,
      author_name: @issue.author&.name,
      due_date: @issue.due_date&.iso8601,
      estimated_hours: @issue.estimated_hours,
      spent_hours: @issue.spent_hours,
      done_ratio: @issue.done_ratio,
      created_on: @issue.created_on&.iso8601,
      updated_on: @issue.updated_on&.iso8601,
      url: issue_path(@issue),
      children: children.map { |c|
        {
          id: c.id,
          subject: c.subject,
          status_name: c.status.name,
          tracker_name: c.tracker.name,
          priority_name: c.priority.name,
          assigned_to_name: c.assigned_to&.name,
          done_ratio: c.done_ratio,
          closed: c.closed?
        }
      },
      journals: journals.map { |j|
        {
          id: j.id,
          user_name: j.user&.name || 'Unknown',
          notes: j.notes.to_s,
          created_on: j.created_on&.iso8601,
          details: j.details.map { |d|
            {
              property: d.property,
              prop_key: d.prop_key,
              old_value: d.old_value,
              value: d.value
            }
          }
        }
      },
      available_statuses: @issue.new_statuses_allowed_to(User.current).map { |s| { id: s.id, name: s.name } },
      available_priorities: IssuePriority.active.map { |p| { id: p.id, name: p.name } },
      available_assignees: @project.assignable_users.map { |u| { id: u.id, name: u.name } }
    }
  end

  def update_issue
    issue = @project.issues.find(params[:issue_id])
    issue.init_journal(User.current)

    issue.subject = params[:subject] if params[:subject].present?
    issue.status_id = params[:status_id] if params[:status_id].present?
    issue.priority_id = params[:priority_id] if params[:priority_id].present?
    if params.key?(:assigned_to_id)
      issue.assigned_to_id = params[:assigned_to_id].presence
    end

    if issue.save
      render json: { success: true, message: l(:notice_kanban_issue_updated) }
    else
      render json: { success: false, error: issue.errors.full_messages.join(', ') }, status: :unprocessable_entity
    end
  end

  def settings
    @columns = @board.kanban_columns.includes(:issue_status)
    @available_statuses = IssueStatus.sorted
  end

  def update_settings
    if params[:board].present?
      settings = @board.settings || {}
      settings['swimlane_by'] = params[:board][:swimlane_by] if params[:board][:swimlane_by].present?
      settings['card_fields'] = params[:board][:card_fields] if params[:board][:card_fields].present?
      settings['hide_subtasks'] = params[:board][:hide_subtasks] == '1'
      @board.settings = settings
    end

    update_columns_from_params if params[:columns].present?

    if @board.save
      flash[:notice] = l(:notice_kanban_settings_saved)
      redirect_to settings_project_kanban_path(@project)
    else
      @columns = @board.kanban_columns.includes(:issue_status)
      @available_statuses = IssueStatus.sorted
      render action: 'settings'
    end
  end

  def create_board
    @board = KanbanBoard.new(
      project: @project,
      name: params[:name] || "#{@project.name} Board",
      board_type: 'kanban',
      is_default: !KanbanBoard.where(project: @project, is_default: true).exists?
    )

    if @board.save
      @board.create_default_columns!
      flash[:notice] = l(:notice_kanban_settings_saved)
      redirect_to project_kanban_path(@project)
    else
      flash[:error] = @board.errors.full_messages.join(', ')
      redirect_to settings_project_kanban_path(@project)
    end
  end

  private

  def find_board
    @board = KanbanBoard.find_or_create_default(@project)
  end

  def load_board_data
    @columns = @board.kanban_columns.includes(:issue_status)
    @filters = extract_filters
    @issues_by_column = @board.issues_by_column(@filters)
  end

  def extract_filters
    filters = {}
    filters[:assignee_id] = params[:assignee_id] if params[:assignee_id].present?
    filters[:tracker_id] = params[:tracker_id] if params[:tracker_id].present?
    filters[:priority_id] = params[:priority_id] if params[:priority_id].present?
    filters[:version_id] = params[:version_id] if params[:version_id].present?
    filters[:category_id] = params[:category_id] if params[:category_id].present?
    filters[:search] = params[:search] if params[:search].present?
    if params[:only_my_issues] == '1' && User.current.logged?
      filters[:assignee_id] = User.current.id
    end
    filters[:hide_subtasks] = params[:hide_subtasks] == '1'
    filters
  end

  def issue_to_json(issue)
    {
      id: issue.id,
      subject: issue.subject,
      status_id: issue.status_id,
      status_name: issue.status.name,
      tracker_id: issue.tracker_id,
      tracker_name: issue.tracker.name,
      priority_id: issue.priority_id,
      priority_name: issue.priority.name,
      priority_position: issue.priority.position,
      assigned_to_id: issue.assigned_to_id,
      assigned_to_name: issue.assigned_to&.name,
      due_date: issue.due_date&.iso8601,
      category_id: issue.category_id,
      fixed_version_id: issue.fixed_version_id,
      url: issue_path(issue),
      parent_id: issue.parent_id,
      is_subtask: issue.parent_id.present?,
      children_count: Issue.where(parent_id: issue.id).count,
      children_done_count: Issue.where(parent_id: issue.id).where(status_id: IssueStatus.where(is_closed: true).select(:id)).count,
      estimated_hours: issue.estimated_hours,
      spent_hours: issue.spent_hours,
      done_ratio: issue.done_ratio,
      category_name: issue.category&.name,
      fixed_version_name: issue.fixed_version&.name
    }
  end

  def update_columns_from_params
    params[:columns].each do |column_params|
      column = @board.kanban_columns.find_by(id: column_params[:id])
      next unless column
      column.position = column_params[:position] if column_params[:position].present?
      column.wip_limit = column_params[:wip_limit].presence
      unless column.save
        @board.errors.add(:base, column.errors.full_messages.join(', '))
      end
    end
  end
end
