/**
 * Redmine Agile Kanban V6 - Full Issue Modal & Live Sync
 *
 * Complete issue editing: all fields, custom fields, description,
 * related issues, attachments, watchers, notes, time logging.
 * Live sync: updates board cards after modal changes.
 */
(function () {
  'use strict';

  // ---------------------------------------------------------------------------
  // Utility helpers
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

  function formatFilesize(bytes) {
    if (!bytes) return '0 B';
    var units = ['B', 'KB', 'MB', 'GB'];
    var i = 0;
    while (bytes >= 1024 && i < units.length - 1) {
      bytes /= 1024;
      i++;
    }
    return bytes.toFixed(i > 0 ? 1 : 0) + ' ' + units[i];
  }

  function kanbanFetch(url, options) {
    var defaults = {
      credentials: 'same-origin',
      headers: {
        'X-Requested-With': 'XMLHttpRequest',
        'X-CSRF-Token': getCsrfToken()
      }
    };
    if (options.headers) {
      Object.keys(options.headers).forEach(function (k) { defaults.headers[k] = options.headers[k]; });
    }
    var opts = Object.assign({}, options, { headers: defaults.headers, credentials: defaults.credentials });
    return fetch(url, opts);
  }

  // ---------------------------------------------------------------------------
  // Priority helpers
  // ---------------------------------------------------------------------------

  var PRIORITY_MAP = {
    1: { cls: 'priority-lowest',  symbol: '\u25bc\u25bc' },
    2: { cls: 'priority-low',     symbol: '\u25bc' },
    3: { cls: 'priority-normal',  symbol: '\u25ac' },
    4: { cls: 'priority-high',    symbol: '\u25b2' },
    5: { cls: 'priority-highest', symbol: '\u25b2\u25b2' }
  };

  function priorityInfo(position) {
    return PRIORITY_MAP[position] || PRIORITY_MAP[3];
  }

  // ---------------------------------------------------------------------------
  // Safe DOM builder (avoids innerHTML for user content)
  // ---------------------------------------------------------------------------

  function buildEl(tag, attrs, children) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (key) {
        if (key === 'className') {
          node.className = attrs[key];
        } else if (key === 'textContent') {
          node.textContent = attrs[key];
        } else if (key.indexOf('on') === 0 && typeof attrs[key] === 'function') {
          node.addEventListener(key.slice(2).toLowerCase(), attrs[key]);
        } else {
          node.setAttribute(key, attrs[key]);
        }
      });
    }
    if (children) {
      children.forEach(function (child) {
        if (typeof child === 'string') {
          node.appendChild(document.createTextNode(child));
        } else if (child) {
          node.appendChild(child);
        }
      });
    }
    return node;
  }

  // ---------------------------------------------------------------------------
  // KanbanSidebar — Full Issue Modal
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
    this.addWatcherUrl = boardEl.getAttribute('data-add-watcher-url') || '';
    this.removeWatcherUrl = boardEl.getAttribute('data-remove-watcher-url') || '';
    this.addRelationUrl = boardEl.getAttribute('data-add-relation-url') || '';
    this.currentIssueId = null;
    this.currentIssueData = null;

    this.init();
  }

  KanbanSidebar.prototype.init = function () {
    var self = this;

    this.boardEl.addEventListener('click', function (e) {
      var card = e.target.closest('.kanban-card');
      if (!card) return;
      if (e.target.closest('a')) return;
      e.preventDefault();
      e.stopPropagation();
      var issueId = card.getAttribute('data-issue-id');
      if (issueId) self.open(issueId);
    });

    if (this.closeBtn) {
      this.closeBtn.addEventListener('click', function () { self.close(); });
    }
    if (this.overlayEl) {
      this.overlayEl.addEventListener('click', function () { self.close(); });
    }
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && self.isOpen()) self.close();
    });
  };

  KanbanSidebar.prototype.isOpen = function () {
    return this.sidebarEl && this.sidebarEl.classList.contains('active');
  };

  KanbanSidebar.prototype.open = function (issueId) {
    this.currentIssueId = issueId;
    this.sidebarEl.style.display = '';
    this.contentEl.textContent = '';
    this.contentEl.appendChild(buildEl('div', { className: 'kanban-sidebar-loading', textContent: 'Loading...' }));
    this.titleEl.textContent = 'Issue #' + issueId;
    this.sidebarEl.offsetHeight;
    this.sidebarEl.classList.add('active');
    document.body.style.overflow = 'hidden';
    this.loadIssueDetail(issueId);
  };

  KanbanSidebar.prototype.close = function () {
    var self = this;
    this.sidebarEl.classList.remove('active');
    document.body.style.overflow = '';
    this.currentIssueId = null;
    this.currentIssueData = null;
    setTimeout(function () { self.sidebarEl.style.display = 'none'; }, 250);
  };

  KanbanSidebar.prototype.loadIssueDetail = function (issueId) {
    var self = this;
    var url = this.issueDetailUrl + '?issue_id=' + encodeURIComponent(issueId);

    kanbanFetch(url, { method: 'GET' })
      .then(function (resp) {
        if (!resp.ok) {
          throw new Error('HTTP ' + resp.status);
        }
        var ct = resp.headers.get('content-type') || '';
        if (ct.indexOf('json') === -1) {
          throw new Error('Non-JSON response. Please reload the page.');
        }
        return resp.json();
      })
      .then(function (data) {
        if (String(self.currentIssueId) === String(issueId)) {
          if (!data || !data.id) {
            throw new Error('Invalid issue data received.');
          }
          self.currentIssueData = data;
          self.renderIssueDetail(data);
        }
      })
      .catch(function (err) {
        console.error('Kanban sidebar: failed to load issue #' + issueId, err);
        self.contentEl.textContent = '';
        var msg = (err && err.message) || 'Failed to load issue details.';
        if (String(msg).indexOf('403') !== -1) {
          msg = 'Access denied. Please reload the page and try again.';
        }
        self.contentEl.appendChild(buildEl('div', { className: 'kanban-sidebar-loading', textContent: msg }));
      });
  };

  // ---------------------------------------------------------------------------
  // Render full issue modal using DOM builder
  // ---------------------------------------------------------------------------

  KanbanSidebar.prototype.renderIssueDetail = function (issue) {
    var self = this;
    var canEdit = issue.can_edit;
    this.titleEl.textContent = (issue.tracker_name || 'Issue') + ' #' + (issue.id || '?');

    var container = document.createDocumentFragment();

    // Subject
    var subjectSection = buildEl('div', { className: 'kanban-sidebar-section' });
    var subjectDiv = buildEl('div', { className: 'kanban-sidebar-subject', textContent: issue.subject || '(no subject)' });
    if (canEdit) {
      subjectDiv.setAttribute('data-field', 'subject');
      subjectDiv.title = 'Click to edit';
    }
    subjectSection.appendChild(subjectDiv);
    container.appendChild(subjectSection);

    // Details section
    var detailsSection = buildEl('div', { className: 'kanban-sidebar-section' });
    detailsSection.appendChild(buildEl('div', { className: 'kanban-sidebar-section-title', textContent: 'Details' }));
    var fieldsGrid = buildEl('div', { className: 'kanban-sidebar-fields' });

    this.appendSelectField(fieldsGrid, 'Status', 'status_id', issue.status_id, issue.available_statuses, canEdit);
    this.appendSelectField(fieldsGrid, 'Priority', 'priority_id', issue.priority_id, issue.available_priorities, canEdit);
    this.appendSelectField(fieldsGrid, 'Assignee', 'assigned_to_id', issue.assigned_to_id, issue.available_assignees, canEdit, '-- Unassigned --');
    this.appendSelectField(fieldsGrid, 'Tracker', 'tracker_id', issue.tracker_id, issue.available_trackers, canEdit);
    this.appendSelectField(fieldsGrid, 'Category', 'category_id', issue.category_id, issue.available_categories, canEdit, '-- None --');
    this.appendSelectField(fieldsGrid, 'Target version', 'fixed_version_id', issue.fixed_version_id, issue.available_versions, canEdit, '-- None --');

    // Author (read-only)
    fieldsGrid.appendChild(buildEl('span', { className: 'kanban-sidebar-field-label', textContent: 'Author' }));
    fieldsGrid.appendChild(buildEl('span', { className: 'kanban-sidebar-field-value', textContent: issue.author_name || '\u2014' }));

    // Parent task
    fieldsGrid.appendChild(buildEl('span', { className: 'kanban-sidebar-field-label', textContent: 'Parent task' }));
    var parentVal = buildEl('span', { className: 'kanban-sidebar-field-value kanban-sidebar-field-with-link' });
    if (canEdit) {
      var parentInput = buildEl('input', {
        'type': 'text', 'data-field': 'parent_issue_id',
        className: 'kanban-sidebar-input', 'placeholder': 'Issue ID',
        'value': issue.parent_id || ''
      });
      parentVal.appendChild(parentInput);
      var parentLink = buildEl('a', {
        href: issue.parent_id ? ('/issues/' + issue.parent_id) : '#',
        target: '_blank',
        className: 'kanban-sidebar-field-link',
        title: 'Open parent issue',
        textContent: '\u2197'
      });
      if (!issue.parent_id) parentLink.style.display = 'none';
      parentVal.appendChild(parentLink);
      parentInput.addEventListener('input', function () {
        var val = parentInput.value.trim();
        if (val && /^\d+$/.test(val)) {
          parentLink.href = '/issues/' + val;
          parentLink.style.display = '';
        } else {
          parentLink.style.display = 'none';
        }
      });
    } else {
      parentVal.textContent = issue.parent_id ? ('#' + issue.parent_id + ' ' + (issue.parent_subject || '')) : '-- None --';
    }
    fieldsGrid.appendChild(parentVal);

    // Date fields
    this.appendInputField(fieldsGrid, 'Start date', 'start_date', 'date', issue.start_date || '', canEdit);
    this.appendInputField(fieldsGrid, 'Due date', 'due_date', 'date', issue.due_date || '', canEdit);
    this.appendInputField(fieldsGrid, 'Estimated time', 'estimated_hours', 'number', issue.estimated_hours || '', canEdit, 'hours');

    // Spent time (read-only)
    fieldsGrid.appendChild(buildEl('span', { className: 'kanban-sidebar-field-label', textContent: 'Spent time' }));
    fieldsGrid.appendChild(buildEl('span', { className: 'kanban-sidebar-field-value', textContent: (issue.spent_hours != null ? issue.spent_hours : 0) + ' hours' }));

    // Done ratio
    fieldsGrid.appendChild(buildEl('span', { className: 'kanban-sidebar-field-label', textContent: '% Done' }));
    var doneVal = buildEl('span', { className: 'kanban-sidebar-field-value' });
    if (canEdit) {
      var doneSelect = document.createElement('select');
      doneSelect.setAttribute('data-field', 'done_ratio');
      for (var dr = 0; dr <= 100; dr += 10) {
        var opt = document.createElement('option');
        opt.value = dr;
        opt.textContent = dr + '%';
        if (dr === issue.done_ratio) opt.selected = true;
        doneSelect.appendChild(opt);
      }
      doneVal.appendChild(doneSelect);
    } else {
      doneVal.textContent = (issue.done_ratio || 0) + '%';
    }
    fieldsGrid.appendChild(doneVal);

    // Timestamps
    fieldsGrid.appendChild(buildEl('span', { className: 'kanban-sidebar-field-label', textContent: 'Created' }));
    fieldsGrid.appendChild(buildEl('span', { className: 'kanban-sidebar-field-value', textContent: formatDate(issue.created_on) }));
    fieldsGrid.appendChild(buildEl('span', { className: 'kanban-sidebar-field-label', textContent: 'Updated' }));
    fieldsGrid.appendChild(buildEl('span', { className: 'kanban-sidebar-field-value', textContent: formatDate(issue.updated_on) }));

    detailsSection.appendChild(fieldsGrid);
    container.appendChild(detailsSection);

    // Custom fields
    if (issue.custom_field_values && issue.custom_field_values.length > 0) {
      var cfSection = buildEl('div', { className: 'kanban-sidebar-section' });
      cfSection.appendChild(buildEl('div', { className: 'kanban-sidebar-section-title', textContent: 'Custom Fields' }));
      var cfGrid = buildEl('div', { className: 'kanban-sidebar-fields' });
      for (var cfi = 0; cfi < issue.custom_field_values.length; cfi++) {
        var cfv = issue.custom_field_values[cfi];
        cfGrid.appendChild(buildEl('span', { className: 'kanban-sidebar-field-label', textContent: cfv.name }));
        var isLinkField = cfv.field_format === 'link';
        var cfValEl = buildEl('span', { className: 'kanban-sidebar-field-value' + (isLinkField ? ' kanban-sidebar-field-with-link' : '') });
        if (canEdit) {
          var cfInput = this.buildCustomFieldInput(cfv);
          cfValEl.appendChild(cfInput);
          if (isLinkField) {
            var cfLink = buildEl('a', {
              href: cfv.value || '#',
              target: '_blank',
              className: 'kanban-sidebar-field-link',
              title: 'Open link',
              textContent: '\u2197'
            });
            if (!cfv.value) cfLink.style.display = 'none';
            cfValEl.appendChild(cfLink);
            (function (input, link) {
              input.addEventListener('input', function () {
                var v = input.value.trim();
                if (v) {
                  link.href = v;
                  link.style.display = '';
                } else {
                  link.style.display = 'none';
                }
              });
            })(cfInput, cfLink);
          }
        } else {
          if (isLinkField && cfv.value) {
            cfValEl.classList.add('kanban-sidebar-field-with-link');
            cfValEl.appendChild(buildEl('span', { textContent: cfv.value }));
            cfValEl.appendChild(buildEl('a', {
              href: cfv.value,
              target: '_blank',
              className: 'kanban-sidebar-field-link',
              title: 'Open link',
              textContent: '\u2197'
            }));
          } else {
            cfValEl.textContent = Array.isArray(cfv.value) ? cfv.value.join(', ') : (cfv.value || '');
          }
        }
        cfGrid.appendChild(cfValEl);
      }
      cfSection.appendChild(cfGrid);
      container.appendChild(cfSection);
    }

    // Description
    var descSection = buildEl('div', { className: 'kanban-sidebar-section' });
    descSection.appendChild(buildEl('div', { className: 'kanban-sidebar-section-title', textContent: 'Description' }));
    var descDiv = buildEl('div', { className: 'kanban-sidebar-description' });
    descDiv.setAttribute('data-field', 'description');
    if (issue.description && issue.description.trim()) {
      // Using simpleFormat for basic line-break rendering of server-provided description
      descDiv.innerHTML = simpleFormat(issue.description);
      if (canEdit) descDiv.classList.add('kanban-sidebar-editable');
    } else {
      descDiv.classList.add('kanban-sidebar-no-description');
      if (canEdit) {
        descDiv.classList.add('kanban-sidebar-editable');
        descDiv.textContent = 'No description provided. Click to add.';
      } else {
        descDiv.textContent = 'No description provided.';
      }
    }
    descSection.appendChild(descDiv);
    container.appendChild(descSection);

    // Subtasks
    if (issue.children && issue.children.length > 0) {
      var subSection = buildEl('div', { className: 'kanban-sidebar-section' });
      subSection.appendChild(buildEl('div', { className: 'kanban-sidebar-section-title', textContent: 'Subtasks (' + issue.children.length + ')' }));
      for (var ci = 0; ci < issue.children.length; ci++) {
        var ch = issue.children[ci];
        var subRow = buildEl('div', { className: 'kanban-sidebar-subtask' + (ch.closed ? ' closed' : '') });
        subRow.appendChild(buildEl('span', { className: 'kanban-sidebar-subtask-status ' + (ch.closed ? 'done' : 'open'), textContent: ch.closed ? '\u2713' : '\u25CB' }));
        subRow.appendChild(buildEl('span', { className: 'kanban-sidebar-subtask-subject', textContent: '#' + ch.id + ' ' + ch.subject }));
        if (ch.done_ratio > 0 && !ch.closed) {
          subRow.appendChild(buildEl('span', { className: 'kanban-card-field', textContent: ch.done_ratio + '%' }));
        }
        subSection.appendChild(subRow);
      }
      container.appendChild(subSection);
    }

    // Related issues
    if (issue.relations && issue.relations.length > 0) {
      var relSection = buildEl('div', { className: 'kanban-sidebar-section' });
      relSection.appendChild(buildEl('div', { className: 'kanban-sidebar-section-title', textContent: 'Related Issues (' + issue.relations.length + ')' }));
      for (var ri = 0; ri < issue.relations.length; ri++) {
        var rel = issue.relations[ri];
        var relRow = buildEl('div', { className: 'kanban-sidebar-relation' + (rel.issue_closed ? ' closed' : '') });
        relRow.appendChild(buildEl('span', { className: 'kanban-sidebar-relation-type', textContent: rel.relation_type }));
        relRow.appendChild(document.createTextNode(' '));
        relRow.appendChild(buildEl('span', { className: 'kanban-sidebar-relation-issue', textContent: '#' + rel.issue_id + ' ' + rel.issue_subject }));
        relRow.appendChild(buildEl('span', { className: 'kanban-sidebar-relation-status', textContent: rel.issue_status }));
        relSection.appendChild(relRow);
      }
      container.appendChild(relSection);
    }

    // Watchers
    var watchSection = buildEl('div', { className: 'kanban-sidebar-section', id: 'kanban-watchers-section' });
    watchSection.appendChild(buildEl('div', { className: 'kanban-sidebar-section-title', textContent: 'Watchers (' + (issue.watchers ? issue.watchers.length : 0) + ')' }));
    var watchList = buildEl('div', { id: 'kanban-watchers-list' });
    if (issue.watchers && issue.watchers.length > 0) {
      for (var wi = 0; wi < issue.watchers.length; wi++) {
        var watcher = issue.watchers[wi];
        var watchSpan = buildEl('span', { className: 'kanban-sidebar-watcher', textContent: watcher.name });
        if (issue.can_delete_watchers) {
          watchSpan.appendChild(document.createTextNode(' '));
          watchSpan.appendChild(buildEl('button', {
            className: 'kanban-sidebar-watcher-remove',
            'data-user-id': String(watcher.id),
            title: 'Remove',
            textContent: '\u00d7'
          }));
        }
        watchList.appendChild(watchSpan);
      }
    } else {
      watchList.appendChild(buildEl('span', { className: 'kanban-sidebar-no-description', textContent: 'No watchers.' }));
    }
    watchSection.appendChild(watchList);
    if (issue.can_add_watchers && issue.available_watchers && issue.available_watchers.length > 0) {
      var addWatchDiv = buildEl('div', { className: 'kanban-sidebar-watcher-add' });
      var addWatchSel = document.createElement('select');
      addWatchSel.id = 'kanban-add-watcher-select';
      var emptyOpt = document.createElement('option');
      emptyOpt.value = '';
      emptyOpt.textContent = 'Add watcher...';
      addWatchSel.appendChild(emptyOpt);
      for (var awi = 0; awi < issue.available_watchers.length; awi++) {
        var avw = issue.available_watchers[awi];
        var awOpt = document.createElement('option');
        awOpt.value = avw.id;
        awOpt.textContent = avw.name;
        addWatchSel.appendChild(awOpt);
      }
      addWatchDiv.appendChild(addWatchSel);
      watchSection.appendChild(addWatchDiv);
    }
    container.appendChild(watchSection);

    // Attachments
    var attSection = buildEl('div', { className: 'kanban-sidebar-section' });
    attSection.appendChild(buildEl('div', { className: 'kanban-sidebar-section-title', textContent: 'Attachments (' + (issue.attachments ? issue.attachments.length : 0) + ')' }));
    if (issue.attachments && issue.attachments.length > 0) {
      for (var ati = 0; ati < issue.attachments.length; ati++) {
        var att = issue.attachments[ati];
        var attRow = buildEl('div', { className: 'kanban-sidebar-attachment' });
        attRow.appendChild(buildEl('a', { href: att.url, className: 'kanban-sidebar-attachment-link', textContent: att.filename }));
        attRow.appendChild(buildEl('span', { className: 'kanban-sidebar-attachment-size', textContent: formatFilesize(att.filesize) }));
        attRow.appendChild(buildEl('span', { className: 'kanban-sidebar-attachment-author', textContent: att.author_name || '' }));
        attSection.appendChild(attRow);
      }
    } else {
      attSection.appendChild(buildEl('span', { className: 'kanban-sidebar-no-description', textContent: 'No attachments.' }));
    }
    container.appendChild(attSection);

    // Journals / Activity
    if (issue.journals && issue.journals.length > 0) {
      var actSection = buildEl('div', { className: 'kanban-sidebar-section' });
      actSection.appendChild(buildEl('div', { className: 'kanban-sidebar-section-title', textContent: 'Activity' }));
      for (var ji = 0; ji < issue.journals.length; ji++) {
        var jnl = issue.journals[ji];
        var jnlDiv = buildEl('div', { className: 'kanban-sidebar-journal' });
        var jnlHeader = buildEl('div', { className: 'kanban-sidebar-journal-header' });
        jnlHeader.appendChild(buildEl('span', { className: 'kanban-sidebar-journal-user', textContent: jnl.user_name }));
        jnlHeader.appendChild(buildEl('span', { className: 'kanban-sidebar-journal-date', textContent: formatDate(jnl.created_on) }));
        jnlDiv.appendChild(jnlHeader);

        if (jnl.notes && jnl.notes.trim()) {
          var notesDiv = buildEl('div', { className: 'kanban-sidebar-journal-notes' });
          // Server-provided journal notes rendered with line breaks
          notesDiv.innerHTML = simpleFormat(jnl.notes);
          jnlDiv.appendChild(notesDiv);
        }
        if (jnl.details && jnl.details.length > 0) {
          var detDiv = buildEl('div', { className: 'kanban-sidebar-journal-details' });
          for (var di = 0; di < jnl.details.length; di++) {
            var det = jnl.details[di];
            var detRow = buildEl('div', { className: 'kanban-sidebar-journal-detail' });
            var detText = det.prop_key + ' changed';
            if (det.old_value) detText += ' from ' + det.old_value;
            if (det.value) detText += ' to ' + det.value;
            detRow.textContent = detText;
            detDiv.appendChild(detRow);
          }
          jnlDiv.appendChild(detDiv);
        }
        actSection.appendChild(jnlDiv);
      }
      container.appendChild(actSection);
    }

    // Add Note section
    if (canEdit) {
      var noteSection = buildEl('div', { className: 'kanban-sidebar-section' });
      noteSection.appendChild(buildEl('div', { className: 'kanban-sidebar-section-title', textContent: 'Add Note' }));
      var noteTextarea = buildEl('textarea', { id: 'kanban-add-note', className: 'kanban-sidebar-textarea', placeholder: 'Add a comment...', rows: '3' });
      noteSection.appendChild(noteTextarea);
      noteSection.appendChild(buildEl('button', { id: 'kanban-add-note-btn', className: 'kanban-sidebar-btn kanban-sidebar-btn-primary', textContent: 'Add Note' }));
      container.appendChild(noteSection);
    }

    // Log Time section
    if (issue.can_log_time) {
      var timeSection = buildEl('div', { className: 'kanban-sidebar-section' });
      timeSection.appendChild(buildEl('div', { className: 'kanban-sidebar-section-title', textContent: 'Log Time' }));
      var timeDiv = buildEl('div', { className: 'kanban-sidebar-log-time' });
      timeDiv.appendChild(buildEl('input', { type: 'number', id: 'kanban-log-hours', className: 'kanban-sidebar-input', step: '0.25', min: '0.25', placeholder: 'Hours' }));
      var actSelect = document.createElement('select');
      actSelect.id = 'kanban-log-activity';
      if (issue.time_activities) {
        for (var tai = 0; tai < issue.time_activities.length; tai++) {
          var taOpt = document.createElement('option');
          taOpt.value = issue.time_activities[tai].id;
          taOpt.textContent = issue.time_activities[tai].name;
          actSelect.appendChild(taOpt);
        }
      }
      timeDiv.appendChild(actSelect);
      timeDiv.appendChild(buildEl('input', { type: 'text', id: 'kanban-log-comment', className: 'kanban-sidebar-input', placeholder: 'Comment' }));
      timeDiv.appendChild(buildEl('button', { id: 'kanban-log-time-btn', className: 'kanban-sidebar-btn kanban-sidebar-btn-primary', textContent: 'Log' }));
      timeSection.appendChild(timeDiv);
      container.appendChild(timeSection);
    }

    // Replace content
    this.contentEl.textContent = '';
    this.contentEl.appendChild(container);

    // Footer
    var footer = this.sidebarEl.querySelector('.kanban-sidebar-footer');
    if (!footer) {
      footer = document.createElement('div');
      footer.className = 'kanban-sidebar-footer';
      this.panelEl.appendChild(footer);
    }
    footer.textContent = '';
    var footerLink = buildEl('a', { href: issue.url });
    footerLink.innerHTML = 'View full issue &rarr;';
    footer.appendChild(footerLink);

    // Bind all interactions
    this.bindFieldEditing(issue);
    this.bindDescriptionEditing(issue);
    this.bindNoteSubmit(issue);
    this.bindTimeLogging(issue);
    this.bindWatcherActions(issue);
  };

  // ---------------------------------------------------------------------------
  // Helper: append select field to grid
  // ---------------------------------------------------------------------------

  KanbanSidebar.prototype.appendSelectField = function (grid, label, field, currentVal, options, canEdit, emptyLabel) {
    grid.appendChild(buildEl('span', { className: 'kanban-sidebar-field-label', textContent: label }));
    var valEl = buildEl('span', { className: 'kanban-sidebar-field-value' });

    // Normalize options to always be an array
    if (!options || !Array.isArray(options)) options = [];

    if (canEdit && options.length > 0) {
      var select = document.createElement('select');
      select.setAttribute('data-field', field);
      if (emptyLabel) {
        var emOpt = document.createElement('option');
        emOpt.value = '';
        emOpt.textContent = emptyLabel;
        if (!currentVal) emOpt.selected = true;
        select.appendChild(emOpt);
      }
      for (var i = 0; i < options.length; i++) {
        var opt = document.createElement('option');
        opt.value = options[i].id;
        opt.textContent = options[i].name || '\u2014';
        if (String(options[i].id) === String(currentVal)) opt.selected = true;
        select.appendChild(opt);
      }
      valEl.appendChild(select);
    } else {
      var display = emptyLabel || '\u2014';
      if (options.length > 0 && currentVal != null) {
        for (var k = 0; k < options.length; k++) {
          if (String(options[k].id) === String(currentVal)) { display = options[k].name || '\u2014'; break; }
        }
      }
      valEl.textContent = display;
    }
    grid.appendChild(valEl);
  };

  // ---------------------------------------------------------------------------
  // Helper: append input field to grid
  // ---------------------------------------------------------------------------

  KanbanSidebar.prototype.appendInputField = function (grid, label, field, type, value, canEdit, placeholder) {
    grid.appendChild(buildEl('span', { className: 'kanban-sidebar-field-label', textContent: label }));
    var valEl = buildEl('span', { className: 'kanban-sidebar-field-value' });
    if (canEdit) {
      var attrs = {
        type: type, 'data-field': field, className: 'kanban-sidebar-input', value: (value != null ? value : '')
      };
      if (placeholder) attrs.placeholder = placeholder;
      if (type === 'number') { attrs.step = '0.25'; attrs.min = '0'; }
      valEl.appendChild(buildEl('input', attrs));
    } else {
      if (type === 'number' && value != null && value !== '') {
        valEl.textContent = value + (placeholder ? ' ' + placeholder : '');
      } else if (type === 'date' && value) {
        valEl.textContent = value;
      } else {
        valEl.textContent = value || '\u2014';
      }
    }
    grid.appendChild(valEl);
  };

  // ---------------------------------------------------------------------------
  // Helper: build custom field input element
  // ---------------------------------------------------------------------------

  KanbanSidebar.prototype.buildCustomFieldInput = function (cfv) {
    var val = cfv.value || '';
    var attrs = { 'data-custom-field-id': String(cfv.id), className: 'kanban-sidebar-cf-input' };

    switch (cfv.field_format) {
      case 'list': {
        var select = document.createElement('select');
        select.setAttribute('data-custom-field-id', String(cfv.id));
        select.className = 'kanban-sidebar-cf-input';
        if (!cfv.is_required) {
          var emOpt = document.createElement('option');
          emOpt.value = '';
          emOpt.textContent = '-- None --';
          select.appendChild(emOpt);
        }
        var pv = cfv.possible_values || [];
        for (var i = 0; i < pv.length; i++) {
          var pvVal = typeof pv[i] === 'object' ? pv[i].value : pv[i];
          var opt = document.createElement('option');
          opt.value = pvVal;
          opt.textContent = pvVal;
          if (Array.isArray(val) ? val.indexOf(pvVal) >= 0 : val === pvVal) opt.selected = true;
          select.appendChild(opt);
        }
        return select;
      }
      case 'bool': {
        var boolSel = document.createElement('select');
        boolSel.setAttribute('data-custom-field-id', String(cfv.id));
        boolSel.className = 'kanban-sidebar-cf-input';
        [['', '-- None --'], ['1', 'Yes'], ['0', 'No']].forEach(function (pair) {
          var o = document.createElement('option');
          o.value = pair[0];
          o.textContent = pair[1];
          if ((val === '' && pair[0] === '') || (String(val) === pair[0])) o.selected = true;
          boolSel.appendChild(o);
        });
        return boolSel;
      }
      case 'date':
        return buildEl('input', Object.assign(attrs, { type: 'date', value: val, className: 'kanban-sidebar-input kanban-sidebar-cf-input' }));
      case 'int':
        return buildEl('input', Object.assign(attrs, { type: 'number', step: '1', value: val, className: 'kanban-sidebar-input kanban-sidebar-cf-input' }));
      case 'float':
        return buildEl('input', Object.assign(attrs, { type: 'number', step: '0.01', value: val, className: 'kanban-sidebar-input kanban-sidebar-cf-input' }));
      case 'text': {
        var ta = buildEl('textarea', Object.assign(attrs, { rows: '2', className: 'kanban-sidebar-textarea kanban-sidebar-cf-input' }));
        ta.textContent = val;
        return ta;
      }
      case 'user': {
        var userSel = document.createElement('select');
        userSel.setAttribute('data-custom-field-id', String(cfv.id));
        userSel.className = 'kanban-sidebar-cf-input';
        var uEmOpt = document.createElement('option');
        uEmOpt.value = '';
        uEmOpt.textContent = '-- None --';
        userSel.appendChild(uEmOpt);
        var users = (this.currentIssueData && this.currentIssueData.available_assignees) || [];
        for (var ui = 0; ui < users.length; ui++) {
          var uOpt = document.createElement('option');
          uOpt.value = users[ui].id;
          uOpt.textContent = users[ui].name;
          if (String(users[ui].id) === String(val)) uOpt.selected = true;
          userSel.appendChild(uOpt);
        }
        return userSel;
      }
      case 'version': {
        var verSel = document.createElement('select');
        verSel.setAttribute('data-custom-field-id', String(cfv.id));
        verSel.className = 'kanban-sidebar-cf-input';
        var vEmOpt = document.createElement('option');
        vEmOpt.value = '';
        vEmOpt.textContent = '-- None --';
        verSel.appendChild(vEmOpt);
        var versions = (this.currentIssueData && this.currentIssueData.available_versions) || [];
        for (var vi = 0; vi < versions.length; vi++) {
          var vOpt = document.createElement('option');
          vOpt.value = versions[vi].id;
          vOpt.textContent = versions[vi].name;
          if (String(versions[vi].id) === String(val)) vOpt.selected = true;
          verSel.appendChild(vOpt);
        }
        return verSel;
      }
      case 'link':
        return buildEl('input', Object.assign(attrs, { type: 'url', value: val, className: 'kanban-sidebar-input kanban-sidebar-cf-input' }));
      default:
        return buildEl('input', Object.assign(attrs, { type: 'text', value: val, className: 'kanban-sidebar-input kanban-sidebar-cf-input' }));
    }
  };

  // ---------------------------------------------------------------------------
  // Bind: field editing (selects, inputs)
  // ---------------------------------------------------------------------------

  KanbanSidebar.prototype.bindFieldEditing = function (issue) {
    var self = this;

    // Subject click-to-edit
    var subjectEl = this.contentEl.querySelector('[data-field="subject"]');
    if (subjectEl && issue.can_edit) {
      subjectEl.style.cursor = 'pointer';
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
            self.updateField(issue.id, 'subject', newVal, function (data) {
              subjectEl.textContent = newVal;
              self.syncCardToBoard(data.issue);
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

    // Dropdown changes
    var selects = this.contentEl.querySelectorAll('select[data-field]');
    for (var i = 0; i < selects.length; i++) {
      (function (sel) {
        sel.addEventListener('change', function () {
          self.updateField(issue.id, sel.getAttribute('data-field'), sel.value, function (data) {
            self.syncCardToBoard(data.issue);
          });
        });
      })(selects[i]);
    }

    // Input changes
    var inputs = this.contentEl.querySelectorAll('input[data-field]');
    for (var k = 0; k < inputs.length; k++) {
      (function (inp) {
        inp.addEventListener('change', function () {
          self.updateField(issue.id, inp.getAttribute('data-field'), inp.value, function (data) {
            self.syncCardToBoard(data.issue);
          });
        });
      })(inputs[k]);
    }

    // Custom field changes
    var cfInputs = this.contentEl.querySelectorAll('[data-custom-field-id]');
    for (var m = 0; m < cfInputs.length; m++) {
      (function (cfInp) {
        cfInp.addEventListener('change', function () {
          var cfId = cfInp.getAttribute('data-custom-field-id');
          self.updateCustomField(issue.id, cfId, cfInp.value);
        });
      })(cfInputs[m]);
    }
  };

  // ---------------------------------------------------------------------------
  // Bind: description click-to-edit
  // ---------------------------------------------------------------------------

  KanbanSidebar.prototype.bindDescriptionEditing = function (issue) {
    var self = this;
    if (!issue.can_edit) return;

    var descEl = this.contentEl.querySelector('[data-field="description"]');
    if (!descEl) return;

    descEl.style.cursor = 'pointer';
    descEl.addEventListener('click', function () {
      if (descEl.querySelector('textarea')) return;
      var currentDesc = issue.description || '';

      var textarea = document.createElement('textarea');
      textarea.className = 'kanban-sidebar-textarea kanban-sidebar-desc-edit';
      textarea.rows = 8;
      textarea.value = currentDesc;

      var btnRow = document.createElement('div');
      btnRow.className = 'kanban-sidebar-desc-actions';

      var saveBtn = document.createElement('button');
      saveBtn.className = 'kanban-sidebar-btn kanban-sidebar-btn-primary';
      saveBtn.textContent = 'Save';

      var cancelBtn = document.createElement('button');
      cancelBtn.className = 'kanban-sidebar-btn';
      cancelBtn.textContent = 'Cancel';

      btnRow.appendChild(saveBtn);
      btnRow.appendChild(cancelBtn);

      descEl.textContent = '';
      descEl.appendChild(textarea);
      descEl.appendChild(btnRow);
      textarea.focus();

      cancelBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        descEl.textContent = '';
        if (currentDesc.trim()) {
          descEl.innerHTML = simpleFormat(currentDesc);
          descEl.classList.remove('kanban-sidebar-no-description');
        } else {
          descEl.textContent = 'No description provided. Click to add.';
          descEl.classList.add('kanban-sidebar-no-description');
        }
      });

      saveBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        var newDesc = textarea.value;
        self.updateField(issue.id, 'description', newDesc, function () {
          issue.description = newDesc;
          descEl.textContent = '';
          if (newDesc.trim()) {
            descEl.innerHTML = simpleFormat(newDesc);
            descEl.classList.remove('kanban-sidebar-no-description');
          } else {
            descEl.textContent = 'No description provided. Click to add.';
            descEl.classList.add('kanban-sidebar-no-description');
          }
        }, function () {
          descEl.textContent = '';
          if (currentDesc.trim()) {
            descEl.innerHTML = simpleFormat(currentDesc);
          } else {
            descEl.textContent = 'No description provided. Click to add.';
          }
        });
      });
    });
  };

  // ---------------------------------------------------------------------------
  // Bind: Add note
  // ---------------------------------------------------------------------------

  KanbanSidebar.prototype.bindNoteSubmit = function (issue) {
    var self = this;
    var noteBtn = document.getElementById('kanban-add-note-btn');
    if (!noteBtn) return;

    noteBtn.addEventListener('click', function () {
      var textarea = document.getElementById('kanban-add-note');
      if (!textarea) return;
      var notes = textarea.value.trim();
      if (!notes) return;

      noteBtn.disabled = true;
      self.updateField(issue.id, 'notes', notes, function () {
        textarea.value = '';
        noteBtn.disabled = false;
        self.loadIssueDetail(issue.id);
      }, function () {
        noteBtn.disabled = false;
      });
    });
  };

  // ---------------------------------------------------------------------------
  // Bind: Log time
  // ---------------------------------------------------------------------------

  KanbanSidebar.prototype.bindTimeLogging = function (issue) {
    var self = this;
    var logBtn = document.getElementById('kanban-log-time-btn');
    if (!logBtn) return;

    logBtn.addEventListener('click', function () {
      var hoursInput = document.getElementById('kanban-log-hours');
      var activitySelect = document.getElementById('kanban-log-activity');
      var commentInput = document.getElementById('kanban-log-comment');
      if (!hoursInput) return;

      var hours = parseFloat(hoursInput.value);
      if (!hours || hours <= 0) {
        if (window.KanbanUtils) window.KanbanUtils.showNotification('Please enter hours.', 'error');
        return;
      }

      var body = new FormData();
      body.append('issue_id', issue.id);
      body.append('time_entry[hours]', hours);
      body.append('time_entry[activity_id]', activitySelect ? activitySelect.value : '');
      body.append('time_entry[comments]', commentInput ? commentInput.value : '');
      body.append(getCsrfParam(), getCsrfToken());

      logBtn.disabled = true;

      kanbanFetch(self.updateIssueUrl, { method: 'PATCH', body: body })
        .then(function (resp) { return resp.json(); })
        .then(function (data) {
          logBtn.disabled = false;
          if (data.success) {
            if (window.KanbanUtils) window.KanbanUtils.showNotification('Time logged.', 'success');
            hoursInput.value = '';
            if (commentInput) commentInput.value = '';
            self.loadIssueDetail(issue.id);
          } else {
            if (window.KanbanUtils) window.KanbanUtils.showNotification(data.error || 'Failed.', 'error');
          }
        })
        .catch(function () {
          logBtn.disabled = false;
          if (window.KanbanUtils) window.KanbanUtils.showNotification('Network error.', 'error');
        });
    });
  };

  // ---------------------------------------------------------------------------
  // Bind: Watcher actions
  // ---------------------------------------------------------------------------

  KanbanSidebar.prototype.bindWatcherActions = function (issue) {
    var self = this;

    var removeBtns = this.contentEl.querySelectorAll('.kanban-sidebar-watcher-remove');
    for (var i = 0; i < removeBtns.length; i++) {
      (function (btn) {
        btn.addEventListener('click', function (e) {
          e.stopPropagation();
          var userId = btn.getAttribute('data-user-id');
          var body = new FormData();
          body.append('issue_id', issue.id);
          body.append('user_id', userId);
          body.append(getCsrfParam(), getCsrfToken());

          kanbanFetch(self.removeWatcherUrl, { method: 'POST', body: body })
            .then(function (r) { return r.json(); })
            .then(function (data) {
              if (data.success) self.loadIssueDetail(issue.id);
            });
        });
      })(removeBtns[i]);
    }

    var addSelect = document.getElementById('kanban-add-watcher-select');
    if (addSelect) {
      addSelect.addEventListener('change', function () {
        var userId = addSelect.value;
        if (!userId) return;

        var body = new FormData();
        body.append('issue_id', issue.id);
        body.append('user_id', userId);
        body.append(getCsrfParam(), getCsrfToken());

        kanbanFetch(self.addWatcherUrl, { method: 'POST', body: body })
          .then(function (r) { return r.json(); })
          .then(function (data) {
            if (data.success) self.loadIssueDetail(issue.id);
          });
      });
    }
  };

  // ---------------------------------------------------------------------------
  // Update field via AJAX
  // ---------------------------------------------------------------------------

  KanbanSidebar.prototype.updateField = function (issueId, field, value, onSuccess, onError) {
    var body = new FormData();
    body.append('issue_id', issueId);
    body.append(field, value);
    body.append(getCsrfParam(), getCsrfToken());

    kanbanFetch(this.updateIssueUrl, { method: 'PATCH', body: body })
      .then(function (resp) { return resp.json(); })
      .then(function (data) {
        if (data.success) {
          if (window.KanbanUtils) window.KanbanUtils.showNotification(data.message || 'Updated.', 'success');
          if (onSuccess) onSuccess(data);
        } else {
          if (window.KanbanUtils) window.KanbanUtils.showNotification(data.error || 'Update failed.', 'error');
          if (onError) onError();
        }
      })
      .catch(function () {
        if (window.KanbanUtils) window.KanbanUtils.showNotification('Network error.', 'error');
        if (onError) onError();
      });
  };

  KanbanSidebar.prototype.updateCustomField = function (issueId, cfId, value) {
    var body = new FormData();
    body.append('issue_id', issueId);
    body.append('custom_field_values[' + cfId + ']', value);
    body.append(getCsrfParam(), getCsrfToken());

    kanbanFetch(this.updateIssueUrl, { method: 'PATCH', body: body })
      .then(function (resp) { return resp.json(); })
      .then(function (data) {
        if (data.success) {
          if (window.KanbanUtils) window.KanbanUtils.showNotification('Custom field updated.', 'success');
        } else {
          if (window.KanbanUtils) window.KanbanUtils.showNotification(data.error || 'Update failed.', 'error');
        }
      })
      .catch(function () {
        if (window.KanbanUtils) window.KanbanUtils.showNotification('Network error.', 'error');
      });
  };

  // ---------------------------------------------------------------------------
  // Live Sync: update kanban board card after modal edit
  // ---------------------------------------------------------------------------

  KanbanSidebar.prototype.syncCardToBoard = function (issueData) {
    if (!issueData) return;

    var boardEl = this.boardEl;
    var card = boardEl.querySelector('.kanban-card[data-issue-id="' + issueData.id + '"]');
    if (!card) return;

    var oldStatusId = card.getAttribute('data-status-id');
    var newStatusId = String(issueData.status_id);

    // Update card data attributes
    card.setAttribute('data-status-id', newStatusId);
    card.setAttribute('data-assignee-id', issueData.assigned_to_id || '');
    card.setAttribute('data-tracker-id', issueData.tracker_id || '');
    card.setAttribute('data-priority-id', issueData.priority_id || '');
    card.setAttribute('data-priority-position', issueData.priority_position || 3);
    card.setAttribute('data-version-id', issueData.fixed_version_id || '');
    card.setAttribute('data-category-id', issueData.category_id || '');
    card.setAttribute('data-subject', issueData.subject || '');

    // Update card content
    this.updateCardContent(card, issueData);

    // If status changed, move card to new column
    if (oldStatusId !== newStatusId) {
      this.moveCardToColumn(card, oldStatusId, newStatusId);
    }
  };

  KanbanSidebar.prototype.updateCardContent = function (card, issue) {
    var pInfo = priorityInfo(issue.priority_position);

    // Update priority border
    var borderEl = card.querySelector('.kanban-card-priority-border');
    if (borderEl) {
      borderEl.className = 'kanban-card-priority-border ' + pInfo.cls;
    }

    // Update subject
    var subjectEl = card.querySelector('.kanban-card-subject');
    if (subjectEl) {
      subjectEl.textContent = issue.subject || '';
      subjectEl.title = issue.subject || '';
    }

    // Update assignee avatar (now in footer)
    var avatarEl = card.querySelector('.kanban-card-avatar');
    if (avatarEl) {
      avatarEl.textContent = '';
      if (issue.assigned_to_name) {
        var initials = issue.assigned_to_name.split(' ')
          .map(function (n) { return n.charAt(0); })
          .join('').toUpperCase().substring(0, 2);
        avatarEl.appendChild(buildEl('span', {
          className: 'kanban-avatar',
          title: issue.assigned_to_name,
          textContent: initials
        }));
      } else {
        avatarEl.appendChild(buildEl('span', {
          className: 'kanban-avatar kanban-avatar-unassigned',
          textContent: '?'
        }));
      }
    }

    // Update meta row — new order: tracker, category, due date, priority, est, progress, version
    var metaEl = card.querySelector('.kanban-card-meta');
    if (metaEl) {
      metaEl.textContent = '';

      if (issue.tracker_name) {
        metaEl.appendChild(buildEl('span', {
          className: 'kanban-card-tracker tracker-' + (issue.tracker_id || ''),
          textContent: issue.tracker_name
        }));
      }
      if (issue.category_name) {
        metaEl.appendChild(buildEl('span', { className: 'kanban-card-category', textContent: issue.category_name }));
      }
      if (issue.due_date) {
        var dueDate = new Date(issue.due_date);
        var today = new Date(); today.setHours(0, 0, 0, 0);
        var dueClass = 'kanban-card-due-date';
        if (dueDate < today) dueClass += ' due-overdue';
        else if (dueDate.getTime() === today.getTime()) dueClass += ' due-today';
        metaEl.appendChild(buildEl('span', { className: dueClass, textContent: '\uD83D\uDCC5 ' + issue.due_date }));
      }
      if (issue.priority_name) {
        metaEl.appendChild(buildEl('span', {
          className: 'kanban-card-priority-badge ' + pInfo.cls,
          title: issue.priority_name,
          textContent: pInfo.symbol + ' ' + issue.priority_name
        }));
      }
      if (issue.estimated_hours) {
        metaEl.appendChild(buildEl('span', {
          className: 'kanban-card-field',
          title: 'Estimated',
          textContent: 'Est: ' + Number(issue.estimated_hours).toFixed(1) + 'h'
        }));
      }
      if (issue.done_ratio && issue.done_ratio > 0) {
        var progEl = buildEl('span', { className: 'kanban-card-progress', title: issue.done_ratio + '% done' });
        progEl.appendChild(buildEl('span', { className: 'kanban-card-progress-bar', style: 'width: ' + issue.done_ratio + '%' }));
        progEl.appendChild(buildEl('span', { className: 'kanban-card-progress-text', textContent: issue.done_ratio + '%' }));
        metaEl.appendChild(progEl);
      }
      if (issue.fixed_version_name) {
        metaEl.appendChild(buildEl('span', { className: 'kanban-card-field kanban-card-version', textContent: issue.fixed_version_name }));
      }
    }
  };

  KanbanSidebar.prototype.moveCardToColumn = function (card, oldStatusId, newStatusId) {
    var oldColumn = this.boardEl.querySelector('.kanban-column-cards[data-status-id="' + oldStatusId + '"]');
    var newColumn = this.boardEl.querySelector('.kanban-column-cards[data-status-id="' + newStatusId + '"]');
    if (!newColumn) return;

    card.style.transition = 'opacity 0.3s, transform 0.3s';
    card.style.opacity = '0';
    card.style.transform = 'scale(0.95)';

    setTimeout(function () {
      if (card.parentNode) card.parentNode.removeChild(card);

      card.style.opacity = '0';
      card.style.transform = 'scale(0.95)';
      newColumn.insertBefore(card, newColumn.firstChild);

      card.offsetHeight;
      card.style.opacity = '1';
      card.style.transform = 'scale(1)';

      setTimeout(function () {
        card.style.transition = '';
        card.style.transform = '';
      }, 300);

      if (oldColumn && window.KanbanUtils) window.KanbanUtils.updateColumnCount(oldColumn);
      if (window.KanbanUtils) window.KanbanUtils.updateColumnCount(newColumn);

      newColumn.scrollTop = 0;
    }, 300);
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
  // Initialize
  // ---------------------------------------------------------------------------

  document.addEventListener('DOMContentLoaded', function () {
    var boardEl = document.getElementById('kanban-board');
    if (!boardEl) return;
    window.kanbanSidebar = new KanbanSidebar(boardEl);
    window.kanbanSubtaskFilter = new KanbanSubtaskFilter(boardEl);
  });
})();
