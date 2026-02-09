# frozen_string_literal: true

module KanbanBoardsHelper
  def kanban_priority_class(priority)
    case priority.position
    when 1 then 'priority-lowest'
    when 2 then 'priority-low'
    when 3 then 'priority-normal'
    when 4 then 'priority-high'
    when 5 then 'priority-highest'
    else 'priority-normal'
    end
  end

  def kanban_priority_icon(priority)
    case priority.position
    when 1 then '&#9660;&#9660;' # ▼▼
    when 2 then '&#9660;'        # ▼
    when 3 then '&#9644;'        # ▬
    when 4 then '&#9650;'        # ▲
    when 5 then '&#9650;&#9650;' # ▲▲
    else '&#9644;'
    end
  end

  def kanban_wip_class(column, project)
    return '' if column.wip_limit.blank?
    if column.wip_exceeded?(project)
      'wip-exceeded'
    elsif column.wip_reached?(project)
      'wip-warning'
    else
      ''
    end
  end

  def kanban_card_assignee_avatar(user)
    if user
      avatar(user, size: '24')
    else
      content_tag(:span, '?', class: 'kanban-avatar kanban-avatar-unassigned')
    end
  end

  def kanban_card_due_date_class(issue)
    return '' unless issue.due_date
    if issue.due_date < Date.today
      'due-overdue'
    elsif issue.due_date == Date.today
      'due-today'
    elsif issue.due_date <= Date.today + 2
      'due-soon'
    else
      ''
    end
  end

  def kanban_filter_options_for_assignees(project)
    project.assignable_users.map { |u| [u.name, u.id] }
  end

  def kanban_filter_options_for_trackers(project)
    project.trackers.map { |t| [t.name, t.id] }
  end

  def kanban_filter_options_for_priorities
    IssuePriority.active.map { |p| [p.name, p.id] }
  end

  def kanban_filter_options_for_versions(project)
    project.shared_versions.open.map { |v| [v.name, v.id] }
  end
end
