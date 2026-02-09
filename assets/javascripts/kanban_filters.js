/**
 * Redmine Agile Kanban - Filters & Swimlane JavaScript
 *
 * Client-side filtering (assignee, tracker, priority, version, search, "my issues")
 * and swimlane grouping with collapsible rows and localStorage persistence.
 */
(function () {
  'use strict';

  var STORAGE_PREFIX = 'kanban_swimlane_';

  // ---------------------------------------------------------------------------
  // KanbanFilters
  // ---------------------------------------------------------------------------

  function KanbanFilters(boardEl) {
    this.boardEl = boardEl;
    this.currentUserId = boardEl.getAttribute('data-current-user-id') || '';
    this.swimlaneBy = boardEl.getAttribute('data-swimlane') || '';
    this.debounceTimer = null;
    this.init();
  }

  KanbanFilters.prototype.init = function () {
    this.bindFilterEvents();
    if (this.swimlaneBy) {
      this.buildSwimlanes();
    }
  };

  // -- Filter event binding ---------------------------------------------------

  KanbanFilters.prototype.bindFilterEvents = function () {
    var self = this;

    // Dropdown filters
    var filterIds = [
      'kanban-filter-assignee',
      'kanban-filter-tracker',
      'kanban-filter-priority',
      'kanban-filter-version'
    ];

    filterIds.forEach(function (id) {
      var select = document.getElementById(id);
      if (select) {
        select.addEventListener('change', function () { self.applyFilters(); });
      }
    });

    // Search box with debounce
    var searchInput = document.getElementById('kanban-filter-search');
    if (searchInput) {
      searchInput.addEventListener('input', function () {
        clearTimeout(self.debounceTimer);
        self.debounceTimer = setTimeout(function () { self.applyFilters(); }, 200);
      });
    }

    // "Only My Issues" toggle
    var myIssuesToggle = document.getElementById('kanban-filter-my-issues');
    if (myIssuesToggle) {
      myIssuesToggle.addEventListener('change', function () {
        self.applyFilters();
      });
    }
  };

  // -- Filter application -----------------------------------------------------

  KanbanFilters.prototype.applyFilters = function () {
    var assigneeId = this.getSelectValue('kanban-filter-assignee');
    var trackerId = this.getSelectValue('kanban-filter-tracker');
    var priorityId = this.getSelectValue('kanban-filter-priority');
    var versionId = this.getSelectValue('kanban-filter-version');
    var searchText = this.getInputValue('kanban-filter-search').toLowerCase();
    var myIssuesOnly = this.isToggleActive('kanban-filter-my-issues');

    var cards = this.boardEl.querySelectorAll('.kanban-card');

    for (var i = 0; i < cards.length; i++) {
      var card = cards[i];
      var visible = true;

      // "Only My Issues" filter
      if (myIssuesOnly && this.currentUserId) {
        if (card.getAttribute('data-assignee-id') !== this.currentUserId) {
          visible = false;
        }
      }

      // Assignee filter
      if (visible && assigneeId) {
        if (card.getAttribute('data-assignee-id') !== assigneeId) {
          visible = false;
        }
      }

      // Tracker filter
      if (visible && trackerId) {
        if (card.getAttribute('data-tracker-id') !== trackerId) {
          visible = false;
        }
      }

      // Priority filter
      if (visible && priorityId) {
        if (card.getAttribute('data-priority-id') !== priorityId) {
          visible = false;
        }
      }

      // Version filter
      if (visible && versionId) {
        if (card.getAttribute('data-version-id') !== versionId) {
          visible = false;
        }
      }

      // Search text filter (case-insensitive on subject + card ID)
      if (visible && searchText) {
        var subjectEl = card.querySelector('.kanban-card-subject');
        var keyEl = card.querySelector('.kanban-card-id');
        var cardText = '';
        if (subjectEl) cardText += subjectEl.textContent.toLowerCase();
        if (keyEl) cardText += ' ' + keyEl.textContent.toLowerCase();
        var subjectData = card.getAttribute('data-subject');
        if (subjectData) cardText += ' ' + subjectData.toLowerCase();
        if (cardText.indexOf(searchText) === -1) {
          visible = false;
        }
      }

      if (visible) {
        card.classList.remove('kanban-filtered-out');
      } else {
        card.classList.add('kanban-filtered-out');
      }
    }

    // Update column counts after filtering
    if (window.KanbanUtils && window.KanbanUtils.updateAllColumnCounts) {
      window.KanbanUtils.updateAllColumnCounts();
    }

    // Update swimlane counts if active
    if (this.swimlaneBy) {
      this.updateSwimlaneCounts();
    }
  };

  // -- Swimlane support -------------------------------------------------------

  KanbanFilters.prototype.buildSwimlanes = function () {
    var attr = this.getSwimlanDataAttr();
    if (!attr) return;

    var columns = this.boardEl.querySelectorAll('.kanban-column-cards');
    var self = this;

    for (var c = 0; c < columns.length; c++) {
      var container = columns[c];
      var cards = Array.prototype.slice.call(container.querySelectorAll('.kanban-card'));
      if (cards.length === 0) continue;

      // Group cards by swimlane value
      var groups = {};
      var order = [];

      cards.forEach(function (card) {
        var value = card.getAttribute(attr) || 'unassigned';
        if (!groups[value]) {
          groups[value] = [];
          order.push(value);
        }
        groups[value].push(card);
      });

      // If only one group, no need for swimlanes
      if (order.length <= 1) continue;

      // Clear container and rebuild with swimlane sections
      while (container.firstChild) {
        container.removeChild(container.firstChild);
      }

      order.forEach(function (key) {
        var swimlaneSection = self.createSwimlaneSection(key, groups[key], container);
        container.appendChild(swimlaneSection);
      });
    }
  };

  KanbanFilters.prototype.createSwimlaneSection = function (key, cards, container) {
    var label = this.getSwimlaneLabelFor(key, cards[0]);
    var storageKey = STORAGE_PREFIX + this.swimlaneBy + '_' + key;
    var collapsed = false;

    try {
      collapsed = localStorage.getItem(storageKey) === '1';
    } catch (e) { /* localStorage not available */ }

    var section = document.createElement('div');
    section.className = 'kanban-swimlane-section';
    section.setAttribute('data-swimlane-key', key);

    var header = document.createElement('div');
    header.className = 'kanban-swimlane-header';
    if (collapsed) header.classList.add('collapsed');

    var toggle = document.createElement('span');
    toggle.className = 'kanban-swimlane-toggle';
    toggle.textContent = collapsed ? '\u25b6' : '\u25bc';

    var labelEl = document.createElement('span');
    labelEl.className = 'kanban-swimlane-label';
    labelEl.textContent = label;

    var count = document.createElement('span');
    count.className = 'kanban-swimlane-count';
    count.textContent = '(' + cards.length + ')';

    header.appendChild(toggle);
    header.appendChild(labelEl);
    header.appendChild(count);

    var body = document.createElement('div');
    body.className = 'kanban-swimlane-body';
    if (collapsed) body.style.display = 'none';

    cards.forEach(function (card) {
      body.appendChild(card);
    });

    header.addEventListener('click', function () {
      var isCollapsed = body.style.display === 'none';
      body.style.display = isCollapsed ? '' : 'none';
      toggle.textContent = isCollapsed ? '\u25bc' : '\u25b6';
      header.classList.toggle('collapsed', !isCollapsed);

      try {
        if (!isCollapsed) {
          localStorage.setItem(storageKey, '1');
        } else {
          localStorage.removeItem(storageKey);
        }
      } catch (e) { /* ignore */ }
    });

    section.appendChild(header);
    section.appendChild(body);
    return section;
  };

  KanbanFilters.prototype.getSwimlanDataAttr = function () {
    var map = {
      'assignee': 'data-assignee-id',
      'tracker': 'data-tracker-id',
      'priority': 'data-priority-id',
      'version': 'data-version-id',
      'category': 'data-category-id'
    };
    return map[this.swimlaneBy] || null;
  };

  KanbanFilters.prototype.getSwimlaneLabelFor = function (key, sampleCard) {
    if (key === 'unassigned' || key === '') return 'Unassigned';

    // Try to find a readable label from the card content
    if (this.swimlaneBy === 'assignee') {
      var avatar = sampleCard.querySelector('.kanban-card-assignee');
      if (avatar && avatar.getAttribute('title')) return avatar.getAttribute('title');
    }
    if (this.swimlaneBy === 'tracker') {
      var tracker = sampleCard.querySelector('.kanban-card-tracker');
      if (tracker) return tracker.textContent;
    }

    return this.swimlaneBy.charAt(0).toUpperCase() + this.swimlaneBy.slice(1) + ': ' + key;
  };

  KanbanFilters.prototype.updateSwimlaneCounts = function () {
    var sections = this.boardEl.querySelectorAll('.kanban-swimlane-section');
    for (var i = 0; i < sections.length; i++) {
      var body = sections[i].querySelector('.kanban-swimlane-body');
      var countEl = sections[i].querySelector('.kanban-swimlane-count');
      if (body && countEl) {
        var visible = body.querySelectorAll('.kanban-card:not(.kanban-filtered-out):not(.kanban-subtask-hidden)').length;
        countEl.textContent = '(' + visible + ')';
      }
    }
  };

  // -- Helpers ----------------------------------------------------------------

  KanbanFilters.prototype.getSelectValue = function (id) {
    var el = document.getElementById(id);
    return el ? el.value : '';
  };

  KanbanFilters.prototype.getInputValue = function (id) {
    var el = document.getElementById(id);
    return el ? el.value : '';
  };

  KanbanFilters.prototype.isToggleActive = function (id) {
    var el = document.getElementById(id);
    if (!el) return false;
    // Support both checkbox and toggle-button patterns
    if (el.type === 'checkbox') return el.checked;
    return el.classList.contains('active');
  };

  // ---------------------------------------------------------------------------
  // Initialize on DOMContentLoaded
  // ---------------------------------------------------------------------------

  document.addEventListener('DOMContentLoaded', function () {
    var boardEl = document.getElementById('kanban-board');
    if (boardEl) {
      window.kanbanFilters = new KanbanFilters(boardEl);
    }
  });
})();
