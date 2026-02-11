# frozen_string_literal: true

class KanbanBoardsController < ApplicationController
  # NOTE: Do NOT use accept_api_auth here! It causes Redmine to send
  # WWW-Authenticate: Basic header on 401, which triggers browser's
  # basic auth dialog for AJAX requests. Instead, we rely on normal
  # session-based auth and use respond_to for JSON responses.
  before_action :find_project_by_project_id
  before_action :authorize
  before_action :find_board, except: [:create_board]

  helper :kanban_boards

  def show
    @all_boards = KanbanBoard.where(project: @project).order(:created_at)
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

    render json: {
      columns: columns_data,
      swimlane_by: @board.swimlane_setting,
      board_id: @board.id,
      board_name: @board.name
    }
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
    @issue = @project.issues.includes(
      :status, :assigned_to, :tracker, :priority, :category,
      :fixed_version, :author, :watchers
    ).find(params[:issue_id])

    children = Issue.where(parent_id: @issue.id)
                    .includes(:status, :priority, :assigned_to, :tracker).to_a
    journals = @issue.journals.includes(:user, :details)
                     .reorder(created_on: :desc).limit(20).to_a
    relations = IssueRelation.where('issue_from_id = ? OR issue_to_id = ?', @issue.id, @issue.id)
                             .includes(:issue_from, :issue_to).to_a
    attachments = @issue.attachments.to_a
    watchers = @issue.watcher_users.to_a

    custom_field_values = @issue.custom_field_values.map do |cfv|
      cf = cfv.custom_field
      {
        id: cf.id,
        name: cf.name,
        value: cfv.value,
        field_format: cf.field_format,
        possible_values: cf.possible_values || [],
        is_required: cf.is_required,
        multiple: cf.multiple?
      }
    end

    available_custom_fields = @project.all_issue_custom_fields.map do |cf|
      {
        id: cf.id,
        name: cf.name,
        field_format: cf.field_format,
        possible_values: cf.possible_values || [],
        is_required: cf.is_required,
        multiple: cf.multiple?,
        default_value: cf.default_value
      }
    end

    time_activities = TimeEntryActivity.active.map { |a| { id: a.id, name: a.name } }

    can_edit = User.current.allowed_to?(:edit_issues, @project)
    can_log_time = User.current.allowed_to?(:log_time, @project)
    can_add_watchers = User.current.allowed_to?(:add_issue_watchers, @project)
    can_delete_watchers = User.current.allowed_to?(:delete_issue_watchers, @project)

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
      priority_position: @issue.priority.position,
      assigned_to_id: @issue.assigned_to_id,
      assigned_to_name: @issue.assigned_to&.name,
      category_id: @issue.category_id,
      category_name: @issue.category&.name,
      fixed_version_id: @issue.fixed_version_id,
      fixed_version_name: @issue.fixed_version&.name,
      author_name: @issue.author&.name,
      start_date: @issue.start_date&.iso8601,
      due_date: @issue.due_date&.iso8601,
      estimated_hours: @issue.estimated_hours,
      spent_hours: @issue.spent_hours,
      done_ratio: @issue.done_ratio,
      parent_id: @issue.parent_id,
      parent_subject: @issue.parent&.subject,
      created_on: @issue.created_on&.iso8601,
      updated_on: @issue.updated_on&.iso8601,
      url: issue_path(@issue),
      can_edit: can_edit,
      can_log_time: can_log_time,
      can_add_watchers: can_add_watchers,
      can_delete_watchers: can_delete_watchers,
      custom_field_values: custom_field_values,
      available_custom_fields: available_custom_fields,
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
      relations: relations.map { |r|
        other = r.other_issue(@issue)
        {
          id: r.id,
          relation_type: r.relation_type,
          issue_id: other.id,
          issue_subject: other.subject,
          issue_status: other.status.name,
          issue_closed: other.closed?
        }
      },
      watchers: watchers.map { |w| { id: w.id, name: w.name } },
      attachments: attachments.map { |a|
        {
          id: a.id,
          filename: a.filename,
          filesize: a.filesize,
          content_type: a.content_type,
          author_name: a.author&.name,
          created_on: a.created_on&.iso8601,
          url: download_named_attachment_path(a, a.filename)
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
      time_entries_total: @issue.spent_hours,
      time_activities: time_activities,
      available_statuses: @issue.new_statuses_allowed_to(User.current).map { |s| { id: s.id, name: s.name } },
      available_priorities: IssuePriority.active.map { |p| { id: p.id, name: p.name } },
      available_assignees: @project.assignable_users.map { |u| { id: u.id, name: u.name } },
      available_trackers: @project.trackers.map { |t| { id: t.id, name: t.name } },
      available_categories: @project.issue_categories.map { |c| { id: c.id, name: c.name } },
      available_versions: @project.shared_versions.open.map { |v| { id: v.id, name: v.name } },
      available_watchers: @project.users.map { |u| { id: u.id, name: u.name } }
    }
  end

  def update_issue
    issue = @project.issues.find(params[:issue_id])
    issue.init_journal(User.current)

    # Core fields
    issue.subject = params[:subject] if params[:subject].present?
    issue.status_id = params[:status_id] if params[:status_id].present?
    issue.priority_id = params[:priority_id] if params[:priority_id].present?
    issue.tracker_id = params[:tracker_id] if params[:tracker_id].present?
    issue.category_id = params[:category_id] if params.key?(:category_id)
    issue.fixed_version_id = params[:fixed_version_id] if params.key?(:fixed_version_id)
    issue.start_date = params[:start_date] if params.key?(:start_date)
    issue.due_date = params[:due_date] if params.key?(:due_date)
    issue.estimated_hours = params[:estimated_hours] if params.key?(:estimated_hours)
    issue.done_ratio = params[:done_ratio] if params.key?(:done_ratio)
    issue.description = params[:description] if params.key?(:description)
    if params.key?(:assigned_to_id)
      issue.assigned_to_id = params[:assigned_to_id].presence
    end
    if params.key?(:parent_issue_id)
      issue.parent_issue_id = params[:parent_issue_id].presence
    end

    # Custom fields
    if params[:custom_field_values].present?
      issue.custom_field_values = params[:custom_field_values].to_unsafe_h
    end

    # Journal notes
    if params[:notes].present? && issue.current_journal
      issue.current_journal.notes = params[:notes]
    end

    if issue.save
      # Log time if provided
      if params[:time_entry].present? && User.current.allowed_to?(:log_time, @project)
        te = TimeEntry.new(
          project: @project,
          issue: issue,
          user: User.current,
          hours: params[:time_entry][:hours],
          activity_id: params[:time_entry][:activity_id],
          comments: params[:time_entry][:comments].to_s,
          spent_on: Date.today
        )
        te.save
      end

      render json: {
        success: true,
        message: l(:notice_kanban_issue_updated),
        issue: issue_to_json(issue.reload)
      }
    else
      render json: { success: false, error: issue.errors.full_messages.join(', ') }, status: :unprocessable_entity
    end
  end

  def add_watcher
    issue = @project.issues.find(params[:issue_id])
    user = User.find(params[:user_id])
    can_add = issue.respond_to?(:addable_watcher_users) ? issue.addable_watcher_users.include?(user) : true
    if can_add
      issue.add_watcher(user)
      render json: { success: true, watcher: { id: user.id, name: user.name } }
    else
      render json: { success: false, error: 'User cannot be added as watcher.' }, status: :unprocessable_entity
    end
  end

  def remove_watcher
    issue = @project.issues.find(params[:issue_id])
    user = User.find(params[:user_id])
    issue.remove_watcher(user)
    render json: { success: true }
  end

  def add_relation
    issue_from = @project.issues.find(params[:issue_id])
    relation = IssueRelation.new(
      issue_from: issue_from,
      issue_to_id: params[:related_issue_id],
      relation_type: params[:relation_type]
    )
    if relation.save
      other = relation.other_issue(issue_from)
      render json: {
        success: true,
        relation: {
          id: relation.id,
          relation_type: relation.relation_type,
          issue_id: other.id,
          issue_subject: other.subject,
          issue_status: other.status.name,
          issue_closed: other.closed?
        }
      }
    else
      render json: { success: false, error: relation.errors.full_messages.join(', ') }, status: :unprocessable_entity
    end
  end

  def settings
    @columns = @board.kanban_columns.includes(:issue_status)
    @available_statuses = IssueStatus.sorted
    @project_custom_fields = @project.all_issue_custom_fields
    @available_versions = @project.shared_versions.open
    @all_boards = KanbanBoard.where(project: @project).order(:created_at)
  end

  def update_settings
    if params[:board].present?
      settings = @board.settings || {}
      settings['swimlane_by'] = params[:board][:swimlane_by] if params[:board][:swimlane_by].present?
      settings['card_fields'] = params[:board][:card_fields] if params[:board][:card_fields].present?
      settings['hide_subtasks'] = params[:board][:hide_subtasks] == '1'
      settings['show_parent_task'] = params[:board][:show_parent_task] == '1'
      settings['board_name'] = params[:board][:board_name] if params[:board][:board_name].present?
      settings['default_sort'] = params[:board][:default_sort] if params[:board][:default_sort].present?
      settings['default_version_id'] = params[:board][:default_version_id].presence
      settings['card_custom_fields'] = Array(params[:board][:card_custom_fields]).map(&:to_i).reject(&:zero?)
      @board.settings = settings
      @board.name = params[:board][:board_name] if params[:board][:board_name].present?
    end

    update_columns_from_params if params[:columns].present?
    add_column_from_params if params[:add_column].present?
    remove_column_from_params if params[:remove_column].present?

    if @board.save
      flash[:notice] = l(:notice_kanban_settings_saved)
      redirect_to settings_project_kanban_path(@project, board_id: @board.id)
    else
      @columns = @board.kanban_columns.includes(:issue_status)
      @available_statuses = IssueStatus.sorted
      @project_custom_fields = @project.all_issue_custom_fields
      @available_versions = @project.shared_versions.open
      @all_boards = KanbanBoard.where(project: @project).order(:created_at)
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
      if request.xhr?
        render json: { success: true, board_id: @board.id, name: @board.name }
      else
        flash[:notice] = l(:notice_kanban_settings_saved)
        redirect_to switch_board_project_kanban_path(@project, board_id: @board.id)
      end
    else
      if request.xhr?
        render json: { success: false, error: @board.errors.full_messages.join(', ') }, status: :unprocessable_entity
      else
        flash[:error] = @board.errors.full_messages.join(', ')
        redirect_to settings_project_kanban_path(@project)
      end
    end
  end

  def delete_board
    board = KanbanBoard.where(project: @project).find(params[:board_id])

    if board.is_default && KanbanBoard.where(project: @project).count == 1
      flash[:error] = l(:error_kanban_cannot_delete_last_board)
      redirect_to settings_project_kanban_path(@project)
      return
    end

    # If deleting the default board, promote another one
    if board.is_default
      next_board = KanbanBoard.where(project: @project).where.not(id: board.id).first
      next_board&.update(is_default: true)
    end

    board.destroy
    flash[:notice] = l(:notice_kanban_board_deleted)
    redirect_to project_kanban_path(@project)
  end

  private

  def find_board
    if params[:board_id].present?
      @board = KanbanBoard.where(project: @project).find_by(id: params[:board_id])
    end
    @board ||= KanbanBoard.find_or_create_default(@project)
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
    json = {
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
      category_name: issue.category&.name,
      fixed_version_id: issue.fixed_version_id,
      fixed_version_name: issue.fixed_version&.name,
      url: issue_path(issue),
      parent_id: issue.parent_id,
      parent_subject: issue.parent_id.present? ? Issue.find_by(id: issue.parent_id)&.subject : nil,
      is_subtask: issue.parent_id.present?,
      children_count: Issue.where(parent_id: issue.id).count,
      children_done_count: Issue.where(parent_id: issue.id).where(status_id: IssueStatus.where(is_closed: true).select(:id)).count,
      estimated_hours: issue.estimated_hours,
      spent_hours: issue.spent_hours,
      done_ratio: issue.done_ratio
    }

    # Include selected custom fields for card display
    cf_ids = @board&.card_custom_field_ids || []
    if cf_ids.any?
      json[:custom_fields] = issue.custom_field_values.select { |cfv|
        cf_ids.include?(cfv.custom_field.id)
      }.map { |cfv|
        cf = cfv.custom_field
        {
          id: cf.id,
          name: cf.name,
          value: cfv.value,
          field_format: cf.field_format
        }
      }
    end

    json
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

  def add_column_from_params
    status_id = params[:add_column][:status_id]
    return if status_id.blank?
    return if @board.kanban_columns.exists?(issue_status_id: status_id)

    max_pos = @board.kanban_columns.maximum(:position) || 0
    @board.kanban_columns.create(
      issue_status_id: status_id,
      position: max_pos + 1
    )
  end

  def remove_column_from_params
    column_id = params[:remove_column][:id]
    return if column_id.blank?
    @board.kanban_columns.find_by(id: column_id)&.destroy
  end
end
