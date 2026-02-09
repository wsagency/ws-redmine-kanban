/**
 * Redmine Agile Kanban - Board JavaScript
 *
 * Handles SortableJS initialization, drag-and-drop issue movement,
 * quick issue creation, undo functionality, and WIP limit enforcement.
 */
(function () {
  'use strict';

  // ---------------------------------------------------------------------------
  // Utility helpers
  // ---------------------------------------------------------------------------

  function getCsrfToken() {
    var meta = document.querySelector('meta[name="csrf-token"]');
    return meta ? meta.getAttribute('content') : '';
  }

  function getCsrfParam() {
    var meta = document.querySelector('meta[name="csrf-param"]');
    return meta ? meta.getAttribute('content') : 'authenticity_token';
  }

  /**
   * Safe DOM element builder.
   * @param {string} tag
   * @param {Object} [attrs] - className, textContent, data-*, on* handlers
   * @param {Array} [children] - child nodes or strings
   */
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

  function escapeHtml(text) {
    var div = document.createElement('div');
    div.appendChild(document.createTextNode(text));
    return div.innerHTML;
  }

  // -- Toast notifications ----------------------------------------------------

  function getToastContainer() {
    var container = document.getElementById('kanban-toast-container');
    if (!container) {
      container = buildEl('div', { id: 'kanban-toast-container', className: 'kanban-toast-container' });
      document.body.appendChild(container);
    }
    return container;
  }

  function dismissToast(toast) {
    toast.classList.remove('kanban-toast-visible');
    toast.classList.add('kanban-toast-hiding');
    setTimeout(function () {
      if (toast.parentNode) toast.parentNode.removeChild(toast);
    }, 300);
  }

  function showNotification(message, type) {
    type = type || 'success';
    var toast = buildEl('div', { className: 'kanban-toast kanban-toast-' + type }, [
      buildEl('span', { className: 'kanban-toast-message', textContent: message }),
      buildEl('button', {
        className: 'kanban-toast-close',
        'aria-label': 'Close',
        textContent: '\u00d7',
        onClick: function () { dismissToast(toast); }
      })
    ]);

    getToastContainer().appendChild(toast);
    toast.offsetHeight; // force reflow for CSS transition
    toast.classList.add('kanban-toast-visible');

    setTimeout(function () { dismissToast(toast); }, 5000);
    return toast;
  }

  function showUndoToast(message, undoCallback) {
    var dismissed = false;
    var toast = buildEl('div', { className: 'kanban-toast kanban-toast-success' }, [
      buildEl('span', { className: 'kanban-toast-message', textContent: message }),
      buildEl('button', {
        className: 'kanban-toast-undo',
        textContent: 'Undo',
        onClick: function () {
          if (!dismissed) {
            dismissed = true;
            undoCallback();
            dismissToast(toast);
          }
        }
      }),
      buildEl('button', {
        className: 'kanban-toast-close',
        'aria-label': 'Close',
        textContent: '\u00d7',
        onClick: function () { dismissed = true; dismissToast(toast); }
      })
    ]);

    getToastContainer().appendChild(toast);
    toast.offsetHeight;
    toast.classList.add('kanban-toast-visible');

    setTimeout(function () {
      if (!dismissed) { dismissed = true; dismissToast(toast); }
    }, 5000);
  }

  // -- Column count & WIP helpers ---------------------------------------------

  function updateColumnCount(columnCardsEl) {
    var visibleCards = columnCardsEl.querySelectorAll('.kanban-card:not(.kanban-filtered-out):not(.kanban-subtask-hidden)');
    var column = columnCardsEl.closest('.kanban-column');
    if (!column) return;

    var countEl = column.querySelector('.kanban-column-count');
    if (countEl) {
      var count = visibleCards.length;
      var wipLimit = column.getAttribute('data-wip-limit');
      if (wipLimit && wipLimit !== '') {
        countEl.textContent = count + '/' + wipLimit;
      } else {
        countEl.textContent = String(count);
      }
    }
    updateWipStatus(column);
  }

  function updateWipStatus(columnEl) {
    var cardsContainer = columnEl.querySelector('.kanban-column-cards');
    if (!cardsContainer) return;

    var count = cardsContainer.querySelectorAll('.kanban-card:not(.kanban-filtered-out):not(.kanban-subtask-hidden)').length;
    var wipLimit = parseInt(columnEl.getAttribute('data-wip-limit'), 10);

    columnEl.classList.remove('wip-warning', 'wip-exceeded');
    if (wipLimit && wipLimit > 0) {
      if (count > wipLimit) {
        columnEl.classList.add('wip-exceeded');
      } else if (count === wipLimit) {
        columnEl.classList.add('wip-warning');
      }
    }
  }

  function updateAllColumnCounts() {
    var containers = document.querySelectorAll('.kanban-column-cards');
    for (var i = 0; i < containers.length; i++) {
      updateColumnCount(containers[i]);
    }
  }

  // ---------------------------------------------------------------------------
  // Priority symbol mapping
  // ---------------------------------------------------------------------------

  var PRIORITY_MAP = {
    1: { cls: 'priority-lowest',  symbol: '\u25bc\u25bc' },  // double down arrow
    2: { cls: 'priority-low',     symbol: '\u25bc' },         // down arrow
    3: { cls: 'priority-normal',  symbol: '\u25ac' },         // bar
    4: { cls: 'priority-high',    symbol: '\u25b2' },         // up arrow
    5: { cls: 'priority-highest', symbol: '\u25b2\u25b2' }    // double up arrow
  };

  function priorityInfo(position) {
    return PRIORITY_MAP[position] || PRIORITY_MAP[3];
  }

  // ---------------------------------------------------------------------------
  // KanbanBoard constructor
  // ---------------------------------------------------------------------------

  function KanbanBoard(boardEl) {
    this.boardEl = boardEl;
    this.moveUrl = boardEl.getAttribute('data-move-url');
    this.quickCreateUrl = boardEl.getAttribute('data-quick-create-url');
    this.sortables = [];
    this.init();
  }

  KanbanBoard.prototype.init = function () {
    this.initSortable();
    this.initQuickCreate();
    updateAllColumnCounts();
  };

  // -- SortableJS setup -------------------------------------------------------

  KanbanBoard.prototype.initSortable = function () {
    var self = this;
    var containers = this.boardEl.querySelectorAll('.kanban-column-cards');

    for (var i = 0; i < containers.length; i++) {
      var sortable = Sortable.create(containers[i], {
        group: 'kanban',
        animation: 150,
        ghostClass: 'kanban-ghost',
        chosenClass: 'kanban-chosen',
        dragClass: 'kanban-drag',
        handle: '.kanban-card',
        fallbackOnBody: true,
        swapThreshold: 0.65,
        onEnd: function (evt) {
          self.onDragEnd(evt);
        }
      });
      this.sortables.push(sortable);
    }
  };

  KanbanBoard.prototype.onDragEnd = function (evt) {
    var cardEl = evt.item;
    var issueId = cardEl.getAttribute('data-issue-id');
    var targetColumn = evt.to.closest('.kanban-column');
    var sourceColumn = evt.from.closest('.kanban-column');
    var targetStatusId = targetColumn.getAttribute('data-status-id');
    var sourceStatusId = sourceColumn.getAttribute('data-status-id');

    // No-op if same position
    if (targetStatusId === sourceStatusId && evt.oldIndex === evt.newIndex) {
      return;
    }

    var fromContainer = evt.from;
    var oldIndex = evt.oldIndex;
    var position = Array.prototype.indexOf.call(evt.to.children, cardEl);

    // Optimistic UI: card is already in new position, update counts
    updateColumnCount(evt.from);
    updateColumnCount(evt.to);

    var self = this;
    var nameEl = targetColumn.querySelector('.kanban-column-name');
    var targetStatusName = nameEl ? nameEl.textContent.trim() : 'target';

    this.sendMoveRequest(issueId, targetStatusId, position, function () {
      // Success: show undo toast
      showUndoToast(
        'Moved #' + issueId + ' to ' + targetStatusName,
        function () {
          self.undoMove(cardEl, issueId, sourceStatusId, fromContainer, oldIndex);
        }
      );
    }, function (errorData) {
      // Error: revert card to original position
      self.revertCard(cardEl, fromContainer, oldIndex);
      updateColumnCount(evt.from);
      updateColumnCount(evt.to);

      var errorMsg = (errorData && errorData.error) || 'Failed to move issue.';
      showNotification(errorMsg, 'error');
    });
  };

  KanbanBoard.prototype.sendMoveRequest = function (issueId, targetStatusId, position, onSuccess, onError) {
    var body = new FormData();
    body.append('issue_id', issueId);
    body.append('target_status_id', targetStatusId);
    body.append('position', position);
    body.append(getCsrfParam(), getCsrfToken());

    fetch(this.moveUrl, {
      method: 'PATCH',
      headers: {
        'X-CSRF-Token': getCsrfToken(),
        'Accept': 'application/json'
      },
      body: body,
      credentials: 'same-origin'
    }).then(function (resp) {
      return resp.json().then(function (data) {
        return { ok: resp.ok, data: data };
      });
    }).then(function (result) {
      if (result.ok && result.data.success) {
        onSuccess(result.data);
      } else {
        onError(result.data);
      }
    }).catch(function () {
      onError({ error: 'Network error. Please try again.' });
    });
  };

  KanbanBoard.prototype.revertCard = function (cardEl, originalContainer, originalIndex) {
    if (cardEl.parentNode) {
      cardEl.parentNode.removeChild(cardEl);
    }
    var children = originalContainer.children;
    if (originalIndex >= children.length) {
      originalContainer.appendChild(cardEl);
    } else {
      originalContainer.insertBefore(cardEl, children[originalIndex]);
    }
  };

  KanbanBoard.prototype.undoMove = function (cardEl, issueId, sourceStatusId, fromContainer, oldIndex) {
    var self = this;
    this.sendMoveRequest(issueId, sourceStatusId, oldIndex, function () {
      self.revertCard(cardEl, fromContainer, oldIndex);
      updateAllColumnCounts();
      showNotification('Move undone.', 'success');
    }, function (errorData) {
      var msg = (errorData && errorData.error) || 'Failed to undo move.';
      showNotification(msg, 'error');
    });
  };

  // -- Quick create -----------------------------------------------------------

  KanbanBoard.prototype.initQuickCreate = function () {
    var self = this;
    var buttons = this.boardEl.querySelectorAll('.kanban-quick-add-btn');

    for (var i = 0; i < buttons.length; i++) {
      buttons[i].addEventListener('click', function (e) {
        var column = e.target.closest('.kanban-column');
        self.showQuickCreateForm(column);
      });
    }
  };

  KanbanBoard.prototype.showQuickCreateForm = function (columnEl) {
    // If form already visible, just focus it
    var existing = columnEl.querySelector('.kanban-quick-add-form');
    if (existing) {
      var existingInput = existing.querySelector('.kanban-quick-add-input');
      if (existingInput) existingInput.focus();
      return;
    }

    var addBtn = columnEl.querySelector('.kanban-quick-add');
    if (addBtn) addBtn.style.display = 'none';

    var statusId = columnEl.getAttribute('data-status-id');
    var self = this;

    var input = buildEl('input', {
      type: 'text',
      className: 'kanban-quick-add-input',
      placeholder: 'Issue subject...',
      autocomplete: 'off'
    });

    var submitBtn = buildEl('button', {
      type: 'button',
      className: 'kanban-quick-add-submit',
      textContent: 'Add'
    });

    var cancelBtn = buildEl('button', {
      type: 'button',
      className: 'kanban-quick-add-cancel',
      textContent: 'Cancel'
    });

    var form = buildEl('div', { className: 'kanban-quick-add-form' }, [
      input,
      buildEl('div', { className: 'kanban-quick-add-actions' }, [submitBtn, cancelBtn])
    ]);

    var cardsContainer = columnEl.querySelector('.kanban-column-cards');
    cardsContainer.parentNode.insertBefore(form, cardsContainer.nextSibling);

    input.focus();

    var doSubmit = function () {
      var subject = input.value.trim();
      if (!subject) return;
      submitBtn.disabled = true;
      input.disabled = true;
      self.submitQuickCreate(subject, statusId, columnEl, form);
    };

    submitBtn.addEventListener('click', doSubmit);
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); doSubmit(); }
      else if (e.key === 'Escape') { self.hideQuickCreateForm(columnEl, form); }
    });
    cancelBtn.addEventListener('click', function () {
      self.hideQuickCreateForm(columnEl, form);
    });
  };

  KanbanBoard.prototype.hideQuickCreateForm = function (columnEl, formEl) {
    if (formEl && formEl.parentNode) formEl.parentNode.removeChild(formEl);
    var addBtn = columnEl.querySelector('.kanban-quick-add');
    if (addBtn) addBtn.style.display = '';
  };

  KanbanBoard.prototype.submitQuickCreate = function (subject, statusId, columnEl, formEl) {
    var self = this;
    var body = new FormData();
    body.append('subject', subject);
    body.append('status_id', statusId);
    body.append(getCsrfParam(), getCsrfToken());

    fetch(this.quickCreateUrl, {
      method: 'POST',
      headers: {
        'X-CSRF-Token': getCsrfToken(),
        'Accept': 'application/json'
      },
      body: body,
      credentials: 'same-origin'
    }).then(function (resp) {
      return resp.json().then(function (data) {
        return { ok: resp.ok, data: data };
      });
    }).then(function (result) {
      if (result.ok && result.data.success) {
        var issue = result.data.issue;
        var cardsContainer = columnEl.querySelector('.kanban-column-cards');
        var card = self.createCardElement(issue);
        cardsContainer.appendChild(card);
        updateColumnCount(cardsContainer);
        self.hideQuickCreateForm(columnEl, formEl);
        showNotification('Issue #' + issue.id + ' created.', 'success');
      } else {
        var msg = (result.data && result.data.error) || 'Failed to create issue.';
        showNotification(msg, 'error');
        self.reenableFormInputs(formEl);
      }
    }).catch(function () {
      showNotification('Network error. Please try again.', 'error');
      self.reenableFormInputs(formEl);
    });
  };

  KanbanBoard.prototype.reenableFormInputs = function (formEl) {
    var input = formEl.querySelector('.kanban-quick-add-input');
    var btn = formEl.querySelector('.kanban-quick-add-submit');
    if (input) input.disabled = false;
    if (btn) btn.disabled = false;
  };

  KanbanBoard.prototype.createCardElement = function (issue) {
    var pInfo = priorityInfo(issue.priority_position);

    // Priority border
    var priorityBorder = buildEl('div', { className: 'kanban-card-priority-border ' + pInfo.cls });

    // Title row: issue ID + avatar
    var titleChildren = [
      buildEl('span', { className: 'kanban-card-id' }, [
        buildEl('a', { href: issue.url, className: 'kanban-card-link', textContent: '#' + issue.id })
      ])
    ];

    if (issue.assigned_to_name) {
      var initials = issue.assigned_to_name.split(' ')
        .map(function (n) { return n.charAt(0); })
        .join('')
        .toUpperCase()
        .substring(0, 2);
      titleChildren.push(buildEl('div', { className: 'kanban-card-avatar' }, [
        buildEl('span', {
          className: 'kanban-avatar',
          title: issue.assigned_to_name,
          textContent: initials
        })
      ]));
    }

    var titleRow = buildEl('div', { className: 'kanban-card-title-row' }, titleChildren);

    // Subject
    var subject = buildEl('div', {
      className: 'kanban-card-subject',
      textContent: issue.subject,
      title: issue.subject
    });

    // Meta row
    var metaChildren = [];
    if (issue.tracker_name) {
      metaChildren.push(buildEl('span', { className: 'kanban-card-tracker', textContent: issue.tracker_name }));
    }

    if (issue.due_date) {
      var dueDate = new Date(issue.due_date);
      var today = new Date();
      today.setHours(0, 0, 0, 0);
      var dueClass = 'kanban-card-due-date';
      if (dueDate < today) dueClass += ' due-overdue';
      else if (dueDate.getTime() === today.getTime()) dueClass += ' due-today';
      metaChildren.push(buildEl('span', { className: dueClass, textContent: issue.due_date }));
    }

    var metaRow = buildEl('div', { className: 'kanban-card-meta' }, metaChildren);

    // Card body children
    var bodyChildren = [titleRow, subject, metaRow];

    // Subtask badge
    if (issue.children_count && issue.children_count > 0) {
      var badgeText = (issue.children_done_count || 0) + '/' + issue.children_count;
      var subtaskDiv = buildEl('div', { className: 'kanban-card-subtasks' }, [
        buildEl('span', { className: 'kanban-subtask-badge' }, [
          buildEl('span', { className: 'kanban-subtask-icon', textContent: '\u2630' }),
          document.createTextNode(' ' + badgeText)
        ])
      ]);
      bodyChildren.push(subtaskDiv);
    }

    var body = buildEl('div', { className: 'kanban-card-body' }, bodyChildren);

    var isSubtask = issue.parent_id && issue.parent_id !== '' && issue.parent_id !== null;

    return buildEl('div', {
      className: 'kanban-card' + (isSubtask ? ' kanban-subtask' : ''),
      'data-issue-id': String(issue.id),
      'data-status-id': String(issue.status_id || ''),
      'data-assignee-id': String(issue.assigned_to_id || ''),
      'data-tracker-id': String(issue.tracker_id || ''),
      'data-priority-id': String(issue.priority_id || ''),
      'data-priority-position': String(issue.priority_position || 3),
      'data-version-id': String(issue.fixed_version_id || ''),
      'data-category-id': String(issue.category_id || ''),
      'data-parent-id': String(issue.parent_id || ''),
      'data-subject': issue.subject || ''
    }, [priorityBorder, body]);
  };

  // ---------------------------------------------------------------------------
  // Expose utilities for kanban_filters.js
  // ---------------------------------------------------------------------------

  window.KanbanUtils = {
    getCsrfToken: getCsrfToken,
    showNotification: showNotification,
    updateColumnCount: updateColumnCount,
    updateAllColumnCounts: updateAllColumnCounts
  };

  // ---------------------------------------------------------------------------
  // Initialize on DOMContentLoaded
  // ---------------------------------------------------------------------------

  document.addEventListener('DOMContentLoaded', function () {
    var boardEl = document.getElementById('kanban-board');
    if (!boardEl) return;
    window.kanbanBoard = new KanbanBoard(boardEl);
  });
})();
