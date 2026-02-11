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
        'X-Requested-With': 'XMLHttpRequest',
        'X-CSRF-Token': getCsrfToken()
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
    var inputs = this.boardEl.querySelectorAll('.kanban-quick-add-input');

    for (var i = 0; i < inputs.length; i++) {
      (function (input) {
        input.addEventListener('keydown', function (e) {
          if (e.key === 'Enter') {
            e.preventDefault();
            var subject = input.value.trim();
            if (!subject) return;
            var statusId = input.getAttribute('data-status-id');
            var columnEl = input.closest('.kanban-column');
            input.disabled = true;
            self.submitQuickCreate(subject, statusId, columnEl, input);
          }
        });
      })(inputs[i]);
    }
  };

  KanbanBoard.prototype.submitQuickCreate = function (subject, statusId, columnEl, inputEl) {
    var self = this;
    var body = new FormData();
    body.append('subject', subject);
    body.append('status_id', statusId);
    body.append(getCsrfParam(), getCsrfToken());

    fetch(this.quickCreateUrl, {
      method: 'POST',
      headers: {
        'X-Requested-With': 'XMLHttpRequest',
        'X-CSRF-Token': getCsrfToken()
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
        inputEl.value = '';
        inputEl.disabled = false;
        showNotification('Issue #' + issue.id + ' created.', 'success');
      } else {
        var msg = (result.data && result.data.error) || 'Failed to create issue.';
        showNotification(msg, 'error');
        inputEl.disabled = false;
      }
    }).catch(function () {
      showNotification('Network error. Please try again.', 'error');
      inputEl.disabled = false;
    });
  };

  KanbanBoard.prototype.createCardElement = function (issue) {
    var pInfo = priorityInfo(issue.priority_position);

    // Priority border
    var priorityBorder = buildEl('div', { className: 'kanban-card-priority-border ' + pInfo.cls });

    // Parent reference (for subtask cards)
    var parentRef = null;
    var isSubtask = issue.parent_id && issue.parent_id !== '' && issue.parent_id !== null;
    var showParent = this.boardEl.getAttribute('data-show-parent-task') === 'true';
    if (isSubtask && showParent && issue.parent_subject) {
      var parentSubjectText = issue.parent_subject.length > 30
        ? issue.parent_subject.substring(0, 30) + '...'
        : issue.parent_subject;
      parentRef = buildEl('div', { className: 'kanban-card-parent-ref' }, [
        buildEl('span', { className: 'kanban-card-parent-arrow', textContent: '\u21B5' }),
        buildEl('a', {
          href: '/issues/' + issue.parent_id,
          className: 'kanban-card-parent-link',
          target: '_blank',
          title: issue.parent_subject,
          textContent: '#' + issue.parent_id
        }),
        buildEl('span', { className: 'kanban-card-parent-subject', textContent: parentSubjectText })
      ]);
    }

    // Issue key at top
    var issueKey = buildEl('div', { className: 'kanban-card-id' }, [
      buildEl('a', { href: issue.url, className: 'kanban-card-link', textContent: '#' + issue.id })
    ]);

    // Subject
    var subject = buildEl('div', {
      className: 'kanban-card-subject',
      textContent: issue.subject,
      title: issue.subject
    });

    // Meta row
    var metaChildren = [];
    if (issue.tracker_name) {
      metaChildren.push(buildEl('span', {
        className: 'kanban-card-tracker tracker-' + (issue.tracker_id || ''),
        textContent: issue.tracker_name
      }));
    }
    if (issue.category_name) {
      metaChildren.push(buildEl('span', { className: 'kanban-card-category', textContent: issue.category_name }));
    }
    if (issue.due_date) {
      var dueDate = new Date(issue.due_date);
      var today = new Date(); today.setHours(0, 0, 0, 0);
      var dueClass = 'kanban-card-due-date';
      if (dueDate < today) dueClass += ' due-overdue';
      else if (dueDate.getTime() === today.getTime()) dueClass += ' due-today';
      metaChildren.push(buildEl('span', { className: dueClass, textContent: '\uD83D\uDCC5 ' + issue.due_date }));
    }
    if (issue.priority_name) {
      metaChildren.push(buildEl('span', {
        className: 'kanban-card-priority-badge ' + pInfo.cls,
        title: issue.priority_name,
        textContent: pInfo.symbol + ' ' + issue.priority_name
      }));
    }
    if (issue.estimated_hours) {
      metaChildren.push(buildEl('span', {
        className: 'kanban-card-field',
        title: 'Estimated',
        textContent: 'Est: ' + Number(issue.estimated_hours).toFixed(1) + 'h'
      }));
    }
    if (issue.done_ratio && issue.done_ratio > 0) {
      var progEl = buildEl('span', { className: 'kanban-card-progress', title: issue.done_ratio + '% done' });
      progEl.appendChild(buildEl('span', { className: 'kanban-card-progress-bar', style: 'width: ' + issue.done_ratio + '%' }));
      progEl.appendChild(buildEl('span', { className: 'kanban-card-progress-text', textContent: issue.done_ratio + '%' }));
      metaChildren.push(progEl);
    }
    if (issue.fixed_version_name) {
      metaChildren.push(buildEl('span', { className: 'kanban-card-field kanban-card-version', textContent: issue.fixed_version_name }));
    }
    var metaRow = buildEl('div', { className: 'kanban-card-meta' }, metaChildren);

    // Footer: subtasks left, avatar right
    var footerLeftChildren = [];
    if (issue.children_count && issue.children_count > 0) {
      var badgeText = (issue.children_done_count || 0) + '/' + issue.children_count;
      footerLeftChildren.push(buildEl('span', { className: 'kanban-subtask-badge' }, [
        buildEl('span', { className: 'kanban-subtask-icon', textContent: '\u2630' }),
        document.createTextNode(' ' + badgeText)
      ]));
    }
    var footerLeft = buildEl('div', { className: 'kanban-card-footer-left' }, footerLeftChildren);

    var footerRightChildren = [];
    if (issue.assigned_to_name) {
      var initials = issue.assigned_to_name.split(' ')
        .map(function (n) { return n.charAt(0); })
        .join('').toUpperCase().substring(0, 2);
      footerRightChildren.push(buildEl('div', { className: 'kanban-card-avatar' }, [
        buildEl('span', {
          className: 'kanban-avatar',
          title: issue.assigned_to_name,
          textContent: initials
        })
      ]));
    } else {
      footerRightChildren.push(buildEl('div', { className: 'kanban-card-avatar' }, [
        buildEl('span', {
          className: 'kanban-avatar kanban-avatar-unassigned',
          textContent: '?'
        })
      ]));
    }
    var footerRight = buildEl('div', {}, footerRightChildren);

    var footer = buildEl('div', { className: 'kanban-card-footer' }, [footerLeft, footerRight]);

    // Custom fields on card
    var cfRow = null;
    if (issue.custom_fields && issue.custom_fields.length > 0) {
      var cfChildren = [];
      for (var cfi = 0; cfi < issue.custom_fields.length; cfi++) {
        var cf = issue.custom_fields[cfi];
        if (!cf.value || cf.value === '') continue;
        if (cf.field_format === 'bool') {
          cfChildren.push(buildEl('span', {
            className: 'kanban-card-cf kanban-card-cf-bool',
            title: cf.name,
            textContent: (cf.value === '1' ? '\u2713' : '\u2717') + ' ' + cf.name
          }));
        } else if (cf.field_format === 'list') {
          var listVal = Array.isArray(cf.value) ? cf.value.join(', ') : cf.value;
          cfChildren.push(buildEl('span', {
            className: 'kanban-card-cf kanban-card-cf-list',
            title: cf.name,
            textContent: listVal
          }));
        } else if (cf.field_format === 'link') {
          cfChildren.push(buildEl('a', {
            href: cf.value,
            target: '_blank',
            className: 'kanban-card-cf kanban-card-cf-link',
            title: cf.name,
            textContent: cf.name + ' \u2197'
          }));
        } else {
          var cfText = String(cf.value);
          if (cfText.length > 30) cfText = cfText.substring(0, 30) + '...';
          cfChildren.push(buildEl('span', {
            className: 'kanban-card-cf',
            title: cf.name,
            textContent: cfText
          }));
        }
      }
      if (cfChildren.length > 0) {
        cfRow = buildEl('div', { className: 'kanban-card-custom-fields' }, cfChildren);
      }
    }

    var bodyChildren = [];
    if (parentRef) bodyChildren.push(parentRef);
    bodyChildren.push(issueKey, subject, metaRow);
    if (cfRow) bodyChildren.push(cfRow);
    bodyChildren.push(footer);
    var body = buildEl('div', { className: 'kanban-card-body' }, bodyChildren);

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
  // Board Switcher
  // ---------------------------------------------------------------------------

  function initBoardSwitcher(boardEl) {
    var select = document.getElementById('kanban-board-select');
    if (!select) return;

    var baseUrl = boardEl.getAttribute('data-switch-board-base-url') || '';

    select.addEventListener('change', function () {
      var boardId = select.value;
      if (boardId && baseUrl) {
        window.location.href = baseUrl.replace('__BOARD_ID__', boardId);
      }
    });

    // New board button + modal
    var newBoardBtn = document.getElementById('kanban-new-board-btn');
    var modal = document.getElementById('kanban-new-board-modal');
    if (!newBoardBtn || !modal) return;

    var overlay = modal.querySelector('.kanban-modal-overlay');
    var nameInput = document.getElementById('kanban-new-board-name');
    var createBtn = document.getElementById('kanban-new-board-create');
    var cancelBtn = document.getElementById('kanban-new-board-cancel');

    function openModal() {
      modal.style.display = '';
      modal.offsetHeight;
      modal.classList.add('active');
      if (nameInput) { nameInput.value = ''; nameInput.focus(); }
    }

    function closeModal() {
      modal.classList.remove('active');
      setTimeout(function () { modal.style.display = 'none'; }, 200);
    }

    newBoardBtn.addEventListener('click', openModal);
    if (cancelBtn) cancelBtn.addEventListener('click', closeModal);
    if (overlay) overlay.addEventListener('click', closeModal);

    if (createBtn) {
      createBtn.addEventListener('click', function () {
        var name = nameInput ? nameInput.value.trim() : '';
        if (!name) {
          showNotification('Please enter a board name.', 'error');
          return;
        }

        createBtn.disabled = true;
        var createUrl = boardEl.getAttribute('data-create-board-url');
        var body = new FormData();
        body.append('name', name);
        body.append(getCsrfParam(), getCsrfToken());

        fetch(createUrl, {
          method: 'POST',
          headers: {
            'X-Requested-With': 'XMLHttpRequest',
            'X-CSRF-Token': getCsrfToken()
          },
          body: body,
          credentials: 'same-origin'
        }).then(function (resp) {
          return resp.json();
        }).then(function (data) {
          createBtn.disabled = false;
          if (data.success) {
            var boardId = data.board_id;
            window.location.href = baseUrl.replace('__BOARD_ID__', boardId);
          } else {
            showNotification(data.error || 'Failed to create board.', 'error');
          }
        }).catch(function () {
          createBtn.disabled = false;
          showNotification('Network error.', 'error');
        });
      });
    }
  }

  // ---------------------------------------------------------------------------
  // Initialize on DOMContentLoaded
  // ---------------------------------------------------------------------------

  document.addEventListener('DOMContentLoaded', function () {
    var boardEl = document.getElementById('kanban-board');
    if (!boardEl) return;
    window.kanbanBoard = new KanbanBoard(boardEl);
    initBoardSwitcher(boardEl);
  });
})();
