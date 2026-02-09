/**
 * Redmine Agile Kanban - Sidebar & Subtask Filter JavaScript
 *
 * Handles the slide-in sidebar for issue detail view,
 * inline editing of issue fields, and subtask filter toggle.
 */
(function () {
  'use strict';

  // ---------------------------------------------------------------------------
  // Sidebar
  // ---------------------------------------------------------------------------

  function KanbanSidebar(boardEl) {
    this.boardEl = boardEl;
    this.sidebarEl = document.getElementById('kanban-sidebar');
    if (!this.sidebarEl) return;

    this.panelEl = this.sidebarEl.querySelector('.kanban-sidebar-panel');
    this.contentEl = this.sidebarEl.querySelector('.kanban-sidebar-content');
    this.titleEl = this.sidebarEl.querySelector('.kanban-sidebar-title');
    this.closeBtn = this.sidebarEl.querySelector('.kanban-sidebar-close');
    this.overlayEl = this.sidebarEl.querySelector('.kanban-sidebar-overlay');
    this.issueDetailUrl = boardEl.getAttribute('data-issue-detail-url');
    this.updateIssueUrl = boardEl.getAttribute('data-update-issue-url');
    this.currentIssueId = null;

    this.init();
  }

  KanbanSidebar.prototype.init = function () {
    var self = this;

    // Click on card to open sidebar (but not on links)
    this.boardEl.addEventListener('click', function (e) {
      var card = e.target.closest('.kanban-card');
      if (!card) return;

      // Don't open sidebar if clicking a link
      if (e.target.closest('a')) return;

      e.preventDefault();
      e.stopPropagation();
      var issueId = card.getAttribute('data-issue-id');
      if (issueId) {
        self.open(issueId);
      }
    });

    // Close button
    if (this.closeBtn) {
      this.closeBtn.addEventListener('click', function () {
        self.close();
      });
    }

    // Overlay click to close
    if (this.overlayEl) {
      this.overlayEl.addEventListener('click', function () {
        self.close();
      });
    }

    // Escape key to close
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && self.isOpen()) {
        self.close();
      }
    });
  };

  KanbanSidebar.prototype.isOpen = function () {
    return this.sidebarEl && this.sidebarEl.classList.contains('active');
  };

  KanbanSidebar.prototype.open = function (issueId) {
    this.currentIssueId = issueId;
    this.sidebarEl.style.display = '';
    this.contentEl.innerHTML = '<div class="kanban-sidebar-loading">Loading...</div>';
    this.titleEl.textContent = 'Issue #' + issueId;

    // Force reflow for transition
    this.sidebarEl.offsetHeight;
    this.sidebarEl.classList.add('active');

    // Prevent body scroll
    document.body.style.overflow = 'hidden';

    this.loadIssueDetail(issueId);
  };

  KanbanSidebar.prototype.close = function () {
    var self = this;
    this.sidebarEl.classList.remove('active');
    document.body.style.overflow = '';
    this.currentIssueId = null;

    setTimeout(function () {
      self.sidebarEl.style.display = 'none';
    }, 250);
  };

  KanbanSidebar.prototype.loadIssueDetail = function (issueId) {
    var self = this;
    var url = this.issueDetailUrl + '?issue_id=' + encodeURIComponent(issueId) + '&format=json';

    fetch(url, {
      method: 'GET',
      headers: {
        'X-Requested-With': 'XMLHttpRequest',
        'X-CSRF-Token': getCsrfToken()
      },
      credentials: 'same-origin'
    })
    .then(function (resp) { return resp.json(); })
    .then(function (data) {
      if (self.currentIssueId === String(issueId) || self.currentIssueId === issueId) {
        self.renderIssueDetail(data);
      }
    })
    .catch(function (err) {
      self.contentEl.innerHTML = '<div class="kanban-sidebar-loading">Failed to load issue details.</div>';
    });
  };

  KanbanSidebar.prototype.renderIssueDetail = function (issue) {
    var self = this;
    this.titleEl.textContent = issue.tracker_name + ' #' + issue.id;

    var html = '';

    // Subject (click to edit)
    html += '<div class="kanban-sidebar-section">';
    html += '<div class="kanban-sidebar-subject" data-field="subject" title="Click to edit">' + escapeHtml(issue.subject) + '</div>';
    html += '</div>';

    // Fields grid
    html += '<div class="kanban-sidebar-section">';
    html += '<div class="kanban-sidebar-section-title">Details</div>';
    html += '<div class="kanban-sidebar-fields">';

    // Status (editable)
    html += '<span class="kanban-sidebar-field-label">Status</span>';
    html += '<span class="kanban-sidebar-field-value">';
    if (issue.available_statuses && issue.available_statuses.length > 0) {
      html += '<select data-field="status_id">';
      for (var s = 0; s < issue.available_statuses.length; s++) {
        var st = issue.available_statuses[s];
        html += '<option value="' + st.id + '"' + (st.id === issue.status_id ? ' selected' : '') + '>' + escapeHtml(st.name) + '</option>';
      }
      html += '</select>';
    } else {
      html += escapeHtml(issue.status_name);
    }
    html += '</span>';

    // Priority (editable)
    html += '<span class="kanban-sidebar-field-label">Priority</span>';
    html += '<span class="kanban-sidebar-field-value">';
    if (issue.available_priorities && issue.available_priorities.length > 0) {
      html += '<select data-field="priority_id">';
      for (var p = 0; p < issue.available_priorities.length; p++) {
        var pr = issue.available_priorities[p];
        html += '<option value="' + pr.id + '"' + (pr.id === issue.priority_id ? ' selected' : '') + '>' + escapeHtml(pr.name) + '</option>';
      }
      html += '</select>';
    } else {
      html += escapeHtml(issue.priority_name);
    }
    html += '</span>';

    // Assignee (editable)
    html += '<span class="kanban-sidebar-field-label">Assignee</span>';
    html += '<span class="kanban-sidebar-field-value">';
    if (issue.available_assignees && issue.available_assignees.length > 0) {
      html += '<select data-field="assigned_to_id">';
      html += '<option value="">-- Unassigned --</option>';
      for (var a = 0; a < issue.available_assignees.length; a++) {
        var as = issue.available_assignees[a];
        html += '<option value="' + as.id + '"' + (as.id === issue.assigned_to_id ? ' selected' : '') + '>' + escapeHtml(as.name) + '</option>';
      }
      html += '</select>';
    } else {
      html += escapeHtml(issue.assigned_to_name || 'Unassigned');
    }
    html += '</span>';

    // Tracker
    html += '<span class="kanban-sidebar-field-label">Tracker</span>';
    html += '<span class="kanban-sidebar-field-value">' + escapeHtml(issue.tracker_name) + '</span>';

    // Author
    html += '<span class="kanban-sidebar-field-label">Author</span>';
    html += '<span class="kanban-sidebar-field-value">' + escapeHtml(issue.author_name || '') + '</span>';

    // Category
    if (issue.category_name) {
      html += '<span class="kanban-sidebar-field-label">Category</span>';
      html += '<span class="kanban-sidebar-field-value">' + escapeHtml(issue.category_name) + '</span>';
    }

    // Version
    if (issue.fixed_version_name) {
      html += '<span class="kanban-sidebar-field-label">Target version</span>';
      html += '<span class="kanban-sidebar-field-value">' + escapeHtml(issue.fixed_version_name) + '</span>';
    }

    // Due date
    if (issue.due_date) {
      html += '<span class="kanban-sidebar-field-label">Due date</span>';
      html += '<span class="kanban-sidebar-field-value">' + escapeHtml(issue.due_date) + '</span>';
    }

    // Estimated / Spent time
    if (issue.estimated_hours) {
      html += '<span class="kanban-sidebar-field-label">Estimated</span>';
      html += '<span class="kanban-sidebar-field-value">' + issue.estimated_hours + ' hours</span>';
    }
    if (issue.spent_hours) {
      html += '<span class="kanban-sidebar-field-label">Spent</span>';
      html += '<span class="kanban-sidebar-field-value">' + issue.spent_hours + ' hours</span>';
    }

    // Done ratio
    if (issue.done_ratio !== null && issue.done_ratio !== undefined) {
      html += '<span class="kanban-sidebar-field-label">Done</span>';
      html += '<span class="kanban-sidebar-field-value">' + issue.done_ratio + '%</span>';
    }

    // Timestamps
    if (issue.created_on) {
      html += '<span class="kanban-sidebar-field-label">Created</span>';
      html += '<span class="kanban-sidebar-field-value">' + formatDate(issue.created_on) + '</span>';
    }
    if (issue.updated_on) {
      html += '<span class="kanban-sidebar-field-label">Updated</span>';
      html += '<span class="kanban-sidebar-field-value">' + formatDate(issue.updated_on) + '</span>';
    }

    html += '</div>'; // fields grid
    html += '</div>'; // section

    // Description
    html += '<div class="kanban-sidebar-section">';
    html += '<div class="kanban-sidebar-section-title">Description</div>';
    if (issue.description && issue.description.trim()) {
      html += '<div class="kanban-sidebar-description">' + simpleFormat(issue.description) + '</div>';
    } else {
      html += '<div class="kanban-sidebar-no-description">No description provided.</div>';
    }
    html += '</div>';

    // Subtasks
    if (issue.children && issue.children.length > 0) {
      html += '<div class="kanban-sidebar-section">';
      html += '<div class="kanban-sidebar-section-title">Subtasks (' + issue.children.length + ')</div>';
      for (var c = 0; c < issue.children.length; c++) {
        var child = issue.children[c];
        var closedClass = child.closed ? ' closed' : '';
        var statusClass = child.closed ? 'done' : 'open';
        var statusIcon = child.closed ? '\u2713' : '\u25CB';
        html += '<div class="kanban-sidebar-subtask' + closedClass + '">';
        html += '<span class="kanban-sidebar-subtask-status ' + statusClass + '">' + statusIcon + '</span>';
        html += '<span class="kanban-sidebar-subtask-subject">#' + child.id + ' ' + escapeHtml(child.subject) + '</span>';
        if (child.done_ratio > 0 && !child.closed) {
          html += '<span class="kanban-card-field">' + child.done_ratio + '%</span>';
        }
        html += '</div>';
      }
      html += '</div>';
    }

    // Journals
    if (issue.journals && issue.journals.length > 0) {
      html += '<div class="kanban-sidebar-section">';
      html += '<div class="kanban-sidebar-section-title">Activity</div>';
      for (var j = 0; j < issue.journals.length; j++) {
        var journal = issue.journals[j];
        html += '<div class="kanban-sidebar-journal">';
        html += '<div class="kanban-sidebar-journal-header">';
        html += '<span class="kanban-sidebar-journal-user">' + escapeHtml(journal.user_name) + '</span>';
        html += '<span class="kanban-sidebar-journal-date">' + formatDate(journal.created_on) + '</span>';
        html += '</div>';

        if (journal.notes && journal.notes.trim()) {
          html += '<div class="kanban-sidebar-journal-notes">' + simpleFormat(journal.notes) + '</div>';
        }

        if (journal.details && journal.details.length > 0) {
          html += '<div class="kanban-sidebar-journal-details">';
          for (var d = 0; d < journal.details.length; d++) {
            var detail = journal.details[d];
            html += '<div class="kanban-sidebar-journal-detail">';
            html += escapeHtml(detail.prop_key) + ' changed';
            if (detail.old_value) html += ' from <em>' + escapeHtml(detail.old_value) + '</em>';
            if (detail.value) html += ' to <em>' + escapeHtml(detail.value) + '</em>';
            html += '</div>';
          }
          html += '</div>';
        }

        html += '</div>';
      }
      html += '</div>';
    }

    // Footer with full issue link
    this.contentEl.innerHTML = html;

    // Add footer
    var footer = this.sidebarEl.querySelector('.kanban-sidebar-footer');
    if (!footer) {
      footer = document.createElement('div');
      footer.className = 'kanban-sidebar-footer';
      this.panelEl.appendChild(footer);
    }
    footer.innerHTML = '<a href="' + escapeHtml(issue.url) + '">View full issue &rarr;</a>';

    // Bind inline editing
    this.bindFieldEditing(issue);
  };

  KanbanSidebar.prototype.bindFieldEditing = function (issue) {
    var self = this;

    // Subject click-to-edit
    var subjectEl = this.contentEl.querySelector('[data-field="subject"]');
    if (subjectEl) {
      subjectEl.addEventListener('click', function () {
        if (subjectEl.querySelector('input')) return;
        var currentText = subjectEl.textContent;
        var input = document.createElement('input');
        input.type = 'text';
        input.className = 'kanban-sidebar-subject-input';
        input.value = currentText;
        subjectEl.textContent = '';
        subjectEl.appendChild(input);
        input.focus();
        input.select();

        var save = function () {
          var newVal = input.value.trim();
          if (newVal && newVal !== currentText) {
            self.updateField(issue.id, 'subject', newVal, function () {
              subjectEl.textContent = newVal;
            }, function () {
              subjectEl.textContent = currentText;
            });
          } else {
            subjectEl.textContent = currentText;
          }
        };

        input.addEventListener('blur', save);
        input.addEventListener('keydown', function (e) {
          if (e.key === 'Enter') { e.preventDefault(); input.blur(); }
          if (e.key === 'Escape') { subjectEl.textContent = currentText; }
        });
      });
    }

    // Dropdown changes (status, priority, assignee)
    var selects = this.contentEl.querySelectorAll('select[data-field]');
    for (var i = 0; i < selects.length; i++) {
      (function (sel) {
        sel.addEventListener('change', function () {
          self.updateField(issue.id, sel.getAttribute('data-field'), sel.value);
        });
      })(selects[i]);
    }
  };

  KanbanSidebar.prototype.updateField = function (issueId, field, value, onSuccess, onError) {
    var body = new FormData();
    body.append('issue_id', issueId);
    body.append(field, value);
    body.append(getCsrfParam(), getCsrfToken());

    fetch(this.updateIssueUrl + '?format=json', {
      method: 'PATCH',
      headers: {
        'X-Requested-With': 'XMLHttpRequest',
        'X-CSRF-Token': getCsrfToken()
      },
      body: body,
      credentials: 'same-origin'
    })
    .then(function (resp) { return resp.json(); })
    .then(function (data) {
      if (data.success) {
        if (window.KanbanUtils && window.KanbanUtils.showNotification) {
          window.KanbanUtils.showNotification(data.message || 'Updated.', 'success');
        }
        if (onSuccess) onSuccess();
      } else {
        if (window.KanbanUtils && window.KanbanUtils.showNotification) {
          window.KanbanUtils.showNotification(data.error || 'Update failed.', 'error');
        }
        if (onError) onError();
      }
    })
    .catch(function () {
      if (window.KanbanUtils && window.KanbanUtils.showNotification) {
        window.KanbanUtils.showNotification('Network error.', 'error');
      }
      if (onError) onError();
    });
  };

  // ---------------------------------------------------------------------------
  // Subtask Filter
  // ---------------------------------------------------------------------------

  function KanbanSubtaskFilter(boardEl) {
    this.boardEl = boardEl;
    this.hideSubtasks = boardEl.getAttribute('data-hide-subtasks') === 'true';
    this.init();
  }

  KanbanSubtaskFilter.prototype.init = function () {
    var self = this;
    var checkbox = document.getElementById('kanban-filter-subtasks');
    if (!checkbox) return;

    checkbox.addEventListener('change', function () {
      self.hideSubtasks = checkbox.checked;
      self.applyFilter();
    });

    // Apply initial state
    if (this.hideSubtasks) {
      checkbox.checked = true;
      this.applyFilter();
    }
  };

  KanbanSubtaskFilter.prototype.applyFilter = function () {
    var cards = this.boardEl.querySelectorAll('.kanban-card');
    for (var i = 0; i < cards.length; i++) {
      var card = cards[i];
      var parentId = card.getAttribute('data-parent-id');

      if (this.hideSubtasks && parentId && parentId !== '') {
        card.classList.add('kanban-subtask-hidden');
        card.style.display = 'none';
      } else {
        card.classList.remove('kanban-subtask-hidden');
        card.style.display = '';
      }
    }

    if (window.KanbanUtils && window.KanbanUtils.updateAllColumnCounts) {
      window.KanbanUtils.updateAllColumnCounts();
    }
  };

  // ---------------------------------------------------------------------------
  // Utility helpers (shared)
  // ---------------------------------------------------------------------------

  function getCsrfToken() {
    if (window.KanbanUtils && window.KanbanUtils.getCsrfToken) {
      return window.KanbanUtils.getCsrfToken();
    }
    var meta = document.querySelector('meta[name="csrf-token"]');
    return meta ? meta.getAttribute('content') : '';
  }

  function getCsrfParam() {
    var meta = document.querySelector('meta[name="csrf-param"]');
    return meta ? meta.getAttribute('content') : 'authenticity_token';
  }

  function escapeHtml(text) {
    if (!text) return '';
    var div = document.createElement('div');
    div.appendChild(document.createTextNode(String(text)));
    return div.innerHTML;
  }

  function simpleFormat(text) {
    if (!text) return '';
    // Basic text -> HTML: escape, then convert newlines to <br>
    var escaped = escapeHtml(text);
    return escaped.replace(/\n\n/g, '</p><p>').replace(/\n/g, '<br>');
  }

  function formatDate(isoString) {
    if (!isoString) return '';
    try {
      var d = new Date(isoString);
      return d.toLocaleDateString() + ' ' + d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    } catch (e) {
      return isoString;
    }
  }

  // ---------------------------------------------------------------------------
  // Initialize on DOMContentLoaded
  // ---------------------------------------------------------------------------

  document.addEventListener('DOMContentLoaded', function () {
    var boardEl = document.getElementById('kanban-board');
    if (!boardEl) return;

    window.kanbanSidebar = new KanbanSidebar(boardEl);
    window.kanbanSubtaskFilter = new KanbanSubtaskFilter(boardEl);
  });
})();
