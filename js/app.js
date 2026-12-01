/**
 * Hauptcontroller für den HTL Notentracker.
 * Verwaltet Zustand, Routing zwischen Ansichten, Formulare, Modals, Kalender und Events.
 */
(function (global) {
  'use strict';

  const {
    ALL_GRADE_TYPES,
    EVENT_TYPES,
    DEFAULT_NSCS_THRESHOLDS,
    SYMBOL_OPTIONS
  } = global.HTLDefaults;

  const Calc = global.HTLCalculator;
  const Storage = global.HTLStorage;
  const Charts = global.HTLCharts;

  // Anwendungszustand
  const ui = {
    view: 'dashboard', // 'dashboard' | 'subject' | 'agenda'
    activeSubjectId: null,
    dashboardSearch: '',
    dashboardFilter: 'all', // 'all' | 'graded' | 'open' | 'special'
    detailSortDesc: true,
    detailFilter: 'all',
    editingEntryId: null,
    entryInputMode: null, // 'grade' | 'percent' | 'symbol'
    agendaStatusFilter: 'open', // 'all' | 'open' | 'done'
    agendaTypeFilter: 'all', // 'all' | 'exam' | 'task'
    agendaSubjectFilter: 'all',
    calendarYear: new Date().getFullYear(),
    calendarMonth: new Date().getMonth(),
    selectedCalendarDate: null
  };

  let state = null;
  let currentTheme = 'dark';

  // =========================================================================
  // Hilfsfunktionen
  // =========================================================================

  function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function todayIso() {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + d;
  }

  function formatDateDe(isoDate) {
    if (!isoDate) return 'Kein Datum';
    const parts = isoDate.split('-');
    if (parts.length !== 3) return isoDate;
    return parts[2] + '.' + parts[1] + '.' + parts[0];
  }

  function daysUntil(isoDate) {
    if (!isoDate) return null;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const parts = isoDate.split('-').map(Number);
    if (parts.length !== 3) return null;
    const target = new Date(parts[0], parts[1] - 1, parts[2]);
    target.setHours(0, 0, 0, 0);
    return Math.round((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
  }

  function getCountdownBadge(isoDate, isDone) {
    if (isDone) return { text: 'Erledigt', cls: 'badge-good' };
    const diff = daysUntil(isoDate);
    if (diff === null) return { text: 'Ohne Datum', cls: 'badge-neutral' };
    if (diff < 0) return { text: Math.abs(diff) === 1 ? 'Gestern fällig' : 'Überfällig (' + Math.abs(diff) + ' T.)', cls: 'badge-critical' };
    if (diff === 0) return { text: 'Heute', cls: 'badge-critical' };
    if (diff === 1) return { text: 'Morgen', cls: 'badge-medium' };
    if (diff <= 7) return { text: 'In ' + diff + ' Tagen', cls: 'badge-medium' };
    return { text: 'In ' + diff + ' Tagen', cls: 'badge-neutral' };
  }

  function getSubjectById(id) {
    return state.subjects.find(function (s) {
      return s.id === id;
    }) || null;
  }

  function getEventTypeMeta(typeId) {
    return EVENT_TYPES.find(function (t) { return t.id === typeId; }) || { id: typeId, label: typeId, category: 'task' };
  }

  function persist() {
    Storage.saveState(state);
    updateSidebarBadges();
  }

  function showToast(message, tone) {
    const container = document.getElementById('toast-container');
    if (!container) return;
    const toast = document.createElement('div');
    toast.className = 'toast' + (tone ? ' toast-' + tone : '');
    toast.textContent = message;
    container.appendChild(toast);
    setTimeout(function () {
      toast.style.opacity = '0';
      toast.style.transform = 'translateY(8px)';
      toast.style.transition = 'all 180ms ease';
      setTimeout(function () {
        if (toast.parentNode) toast.parentNode.removeChild(toast);
      }, 200);
    }, 3000);
  }

  // =========================================================================
  // Theme Management
  // =========================================================================

  function applyTheme(theme) {
    currentTheme = theme === 'light' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', currentTheme);
    Storage.saveTheme(currentTheme);

    const sunSvg = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/></svg>';
    const moonSvg = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>';

    document.querySelectorAll('[data-theme-icon]').forEach(function (el) {
      el.innerHTML = currentTheme === 'dark' ? sunSvg : moonSvg;
    });
    document.querySelectorAll('[data-theme-label]').forEach(function (el) {
      el.textContent = currentTheme === 'dark' ? 'Light Mode' : 'Dark Mode';
    });

    // Diagramm bei Theme-Wechsel neu zeichnen
    if (ui.view === 'subject' && ui.activeSubjectId) {
      const subj = getSubjectById(ui.activeSubjectId);
      const canvas = document.getElementById('subject-chart-canvas');
      if (subj && canvas) {
        const history = Calc.buildSubjectHistory(subj);
        Charts.renderSubjectChart(canvas, subj, history);
      }
    }
  }

  // =========================================================================
  // Navigation & Sidebar
  // =========================================================================

  function updateSidebarBadges() {
    const subjCount = document.getElementById('sidebar-subject-count');
    const evCount = document.getElementById('sidebar-event-count');
    if (subjCount) subjCount.textContent = String(state.subjects.length);
    if (evCount) {
      const openEvents = state.events.filter(function (e) { return !e.done; }).length;
      evCount.textContent = String(openEvents);
    }

    document.querySelectorAll('[data-nav]').forEach(function (btn) {
      const target = btn.getAttribute('data-nav');
      const isActive = (ui.view === 'subject' && target === 'dashboard') || ui.view === target;
      btn.classList.toggle('active', isActive);
    });
  }

  function navigateTo(view, subjectId) {
    Charts.destroyChart();
    ui.view = view;
    ui.editingEntryId = null;
    ui.entryInputMode = null;
    ui.detailFilter = 'all';
    if (view === 'subject') {
      ui.activeSubjectId = subjectId;
    } else {
      ui.activeSubjectId = null;
    }
    updateSidebarBadges();
    render();
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  // =========================================================================
  // Modals
  // =========================================================================

  function openModal(title, bodyHtml, onReady) {
    const backdrop = document.getElementById('modal-backdrop');
    const titleEl = document.getElementById('modal-title');
    const bodyEl = document.getElementById('modal-body');
    if (!backdrop || !titleEl || !bodyEl) return;

    titleEl.textContent = title;
    bodyEl.innerHTML = bodyHtml;
    backdrop.classList.add('open');
    document.body.style.overflow = 'hidden';

    if (typeof onReady === 'function') {
      onReady(bodyEl);
    }
  }

  function closeModal() {
    const backdrop = document.getElementById('modal-backdrop');
    if (!backdrop) return;
    backdrop.classList.remove('open');
    document.body.style.overflow = '';
  }

  // =========================================================================
  // Main Render Router
  // =========================================================================

  function render() {
    const main = document.getElementById('app-main');
    if (!main) return;

    if (ui.view === 'subject' && ui.activeSubjectId) {
      const subject = getSubjectById(ui.activeSubjectId);
      if (subject) {
        renderSubjectDetail(main, subject);
        return;
      }
      ui.view = 'dashboard';
    }

    if (ui.view === 'agenda') {
      renderAgenda(main);
      return;
    }

    renderDashboard(main);
  }

  // =========================================================================
  // VIEW 1: DASHBOARD / ÜBERSICHT
  // =========================================================================

  function getUpcomingOpenEvents() {
    return state.events
      .filter(function (e) { return !e.done; })
      .slice()
      .sort(function (a, b) {
        if (a.date && b.date) return a.date.localeCompare(b.date);
        if (a.date) return -1;
        if (b.date) return 1;
        return (a.createdAt || '').localeCompare(b.createdAt || '');
      });
  }

  function renderDashboard(container) {
    const summary = Calc.calculateOverallSummary(state.subjects);
    const openEvents = getUpcomingOpenEvents();
    const nextEvent = openEvents[0] || null;
    const nextEventSubj = nextEvent && nextEvent.subjectId ? getSubjectById(nextEvent.subjectId) : null;

    const filteredSubjects = state.subjects.filter(function (s) {
      const q = ui.dashboardSearch.trim().toLowerCase();
      if (q) {
        const hay = (s.code + ' ' + s.name + ' ' + (s.description || '')).toLowerCase();
        if (!hay.includes(q)) return false;
      }
      const calc = Calc.calculateSubject(s);
      if (ui.dashboardFilter === 'graded') return calc.grade !== null;
      if (ui.dashboardFilter === 'open') return calc.grade === null;
      if (ui.dashboardFilter === 'special') {
        return s.mode === 'percentage' || s.mode === 'combo' || s.mode === 'fixed' || s.mode === 'choice';
      }
      return true;
    });

    const upcomingHtml = openEvents.length === 0
      ? '<div class="upcoming-empty">' +
          '<span>Keine offenen Termine oder Abgaben eingetragen.</span>' +
          '<button type="button" class="btn btn-sm" id="dash-add-event-empty">+ Ersten Termin eintragen</button>' +
        '</div>'
      : '<div class="upcoming-list">' +
          openEvents.slice(0, 6).map(function (ev) {
            const subj = ev.subjectId ? getSubjectById(ev.subjectId) : null;
            const countdown = getCountdownBadge(ev.date, ev.done);
            const typeMeta = getEventTypeMeta(ev.type);
            return (
              '<div class="upcoming-item">' +
                '<button type="button" class="check-btn" data-toggle-event="' + escapeHtml(ev.id) + '" title="Als erledigt abhaken" aria-label="Als erledigt abhaken">' +
                  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>' +
                '</button>' +
                '<div class="upcoming-body">' +
                  '<div class="upcoming-title" title="' + escapeHtml(ev.title) + '">' + escapeHtml(ev.title) + '</div>' +
                  '<div class="upcoming-meta">' +
                    (subj ? '<span class="badge badge-accent mono">' + escapeHtml(subj.code) + '</span>' : '') +
                    '<span class="badge badge-neutral">' + escapeHtml(typeMeta.label) + '</span>' +
                    '<span class="badge ' + countdown.cls + '">' + escapeHtml(countdown.text) + '</span>' +
                    (ev.date ? '<span class="mono">' + escapeHtml(formatDateDe(ev.date)) + '</span>' : '') +
                  '</div>' +
                '</div>' +
              '</div>'
            );
          }).join('') +
        '</div>';

    const subjectCardsHtml = filteredSubjects.length === 0
      ? '<div class="panel empty-state">Keine Fächer entsprechen dem aktuellen Filter.</div>'
      : '<div class="subjects-grid">' +
          filteredSubjects.map(function (subject) {
            return renderSubjectCard(subject);
          }).join('') +
        '</div>';

    // SVG GPA Gauge Ring berechnen (1.0 -> 100%, 5.0 -> 12%)
    const ringRadius = 40;
    const ringCircumference = 2 * Math.PI * ringRadius;
    const ringFillRatio = summary.exactAverage !== null
      ? Math.max(0.12, Math.min(1, 1 - ((summary.exactAverage - 1) / 4) * 0.88))
      : 0;
    const ringOffset = ringCircumference * (1 - ringFillRatio);
    const gradedPct = summary.totalSubjects > 0
      ? Math.round((summary.gradedCount / summary.totalSubjects) * 100)
      : 0;

    container.innerHTML =
      '<div class="page-header">' +
        '<div>' +
          '<h1 class="page-title">Notenübersicht</h1>' +
          '<p class="page-subtitle">Alle ' + state.subjects.length + ' HTL-Fächer mit automatischer Gewichtung, Prozent-, Symbol- &amp; Notenmodus.</p>' +
        '</div>' +
        '<div class="header-actions">' +
          '<button type="button" class="btn" id="btn-quick-add-event">+ Termin</button>' +
          '<button type="button" class="btn btn-primary" id="btn-add-subject">+ Fach hinzufügen</button>' +
        '</div>' +
      '</div>' +

      // Hero Banner: GPA Gauge Ring + 3 Stat Cards
      '<section class="dashboard-hero" aria-label="Kennzahlen">' +
        '<div class="hero-gpa-card">' +
          '<div class="gpa-ring-wrap">' +
            '<svg class="gpa-ring-svg" viewBox="0 0 96 96" aria-hidden="true">' +
              '<circle class="gpa-ring-track" cx="48" cy="48" r="' + ringRadius + '"/>' +
              '<circle class="gpa-ring-progress tone-' + summary.tone + '" cx="48" cy="48" r="' + ringRadius + '" ' +
                'stroke-dasharray="' + ringCircumference.toFixed(1) + '" ' +
                'stroke-dashoffset="' + ringOffset.toFixed(1) + '"/>' +
            '</svg>' +
            '<div class="gpa-ring-center">' +
              '<span class="gpa-ring-val tone-' + summary.tone + '">' + Calc.formatGrade(summary.exactAverage, 2) + '</span>' +
              '<span class="gpa-ring-sub">Schnitt</span>' +
            '</div>' +
          '</div>' +
          '<div class="hero-gpa-details">' +
            '<span class="kpi-label">Gesamtdurchschnitt</span>' +
            '<div><span class="badge badge-' + summary.statusTone + '">' + escapeHtml(summary.statusLabel) + '</span></div>' +
            '<span class="kpi-meta">' +
              (summary.certificateAverage !== null
                ? 'Zeugnisschnitt (gerundet): <strong class="mono">' + Calc.formatGrade(summary.certificateAverage, 2) + '</strong>'
                : 'Trage erste Noten ein') +
            '</span>' +
          '</div>' +
        '</div>' +

        '<div class="hero-stat-grid">' +
          '<div class="kpi-card">' +
            '<span class="kpi-label">Bewertete Fächer</span>' +
            '<div class="kpi-value-row">' +
              '<span class="kpi-value">' + summary.gradedCount + '<span style="color:var(--text-muted);font-size:1.05rem"> / ' + summary.totalSubjects + '</span></span>' +
            '</div>' +
            '<div class="mini-progress-track"><div class="mini-progress-fill" style="width:' + gradedPct + '%"></div></div>' +
            '<span class="kpi-meta">' + summary.totalEntries + ' eingetragene Leistungen</span>' +
          '</div>' +

          '<div class="kpi-card">' +
            '<span class="kpi-label">Nächster Termin</span>' +
            (nextEvent
              ? '<div class="kpi-value-row">' +
                  '<span class="kpi-value" style="font-size:1.06rem;font-family:var(--font-display);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%">' + escapeHtml(nextEvent.title) + '</span>' +
                '</div>' +
                '<span class="kpi-meta">' +
                  (nextEventSubj ? '<strong class="mono">' + escapeHtml(nextEventSubj.code) + '</strong> · ' : '') +
                  escapeHtml(formatDateDe(nextEvent.date)) + ' · ' + escapeHtml(getCountdownBadge(nextEvent.date, false).text) +
                '</span>'
              : '<div class="kpi-value-row"><span class="kpi-value tone-neutral" style="font-size:1.3rem">—</span></div>' +
                '<span class="kpi-meta">Kein anstehender Termin</span>') +
          '</div>' +

          '<div class="kpi-card">' +
            '<span class="kpi-label">Offene Termine &amp; To-Dos</span>' +
            '<div class="kpi-value-row">' +
              '<span class="kpi-value">' + openEvents.length + '</span>' +
              '<button type="button" class="btn btn-sm btn-ghost" id="kpi-open-agenda" style="margin-left:auto">Agenda →</button>' +
            '</div>' +
            '<span class="kpi-meta">' + state.events.filter(function (e) { return e.done; }).length + ' bereits erledigt</span>' +
          '</div>' +
        '</div>' +
      '</section>' +

      // Anstehende Termine & Abgaben
      '<section class="panel upcoming-panel" aria-label="Anstehende Termine">' +
        '<div class="section-bar">' +
          '<h2 class="section-title">Anstehende Termine &amp; Abgaben</h2>' +
          '<div class="header-actions">' +
            '<button type="button" class="btn btn-sm btn-ghost" id="dash-view-all-events">Alle Termine (' + state.events.length + ') →</button>' +
          '</div>' +
        '</div>' +
        upcomingHtml +
      '</section>' +

      // Fächer-Grid
      '<section aria-label="Fächerübersicht">' +
        '<div class="section-bar">' +
          '<h2 class="section-title">Fächer (' + filteredSubjects.length + ')</h2>' +
          '<div class="filter-controls">' +
            '<div class="search-input-wrap">' +
              '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>' +
              '<input type="search" id="subject-search" class="search-input" placeholder="Fach suchen (z. B. POS, NSCS)..." value="' + escapeHtml(ui.dashboardSearch) + '">' +
            '</div>' +
            '<div class="filter-pills" role="group" aria-label="Fächer filtern">' +
              renderFilterPill('all', 'Alle') +
              renderFilterPill('graded', 'Bewertet') +
              renderFilterPill('open', 'Offen') +
              renderFilterPill('special', 'Kombi & Spezial') +
            '</div>' +
          '</div>' +
        '</div>' +
        subjectCardsHtml +
      '</section>';

    bindDashboardEvents(container);
  }

  function renderFilterPill(value, label) {
    return (
      '<button type="button" class="filter-pill' + (ui.dashboardFilter === value ? ' active' : '') + '" data-dash-filter="' + value + '">' +
        escapeHtml(label) +
      '</button>'
    );
  }

  function renderSubjectCard(subject) {
    const calc = Calc.calculateSubject(subject);
    let gradeDisplay = Calc.formatGrade(calc.grade, 2);
    let gradeSub = '';

    if (subject.mode === 'percentage') {
      gradeDisplay = calc.grade !== null ? String(calc.grade) : '—';
      gradeSub = calc.averagePercent !== null ? Calc.formatPercent(calc.averagePercent, 1) : '0–100 %';
    } else if (subject.mode === 'fixed' || subject.mode === 'choice') {
      gradeDisplay = calc.grade !== null ? String(calc.grade) : '—';
      if (subject.mode === 'fixed') gradeSub = 'Fix';
      if (subject.mode === 'choice') gradeSub = 'Wahl';
    } else if (calc.grade !== null) {
      gradeSub = 'Zeugnis: ' + calc.certificateGrade;
    }

    let middleContent = '';
    if (subject.mode === 'combo' && calc.parts) {
      middleContent =
        '<div class="combo-mini-row">' +
          calc.parts.map(function (p) {
            return (
              '<span class="combo-mini-chip">' +
                escapeHtml(p.name) + ': <strong class="tone-' + p.tone + '">' + Calc.formatGrade(p.average, 2) + '</strong>' +
              '</span>'
            );
          }).join('') +
        '</div>';
    } else if (subject.mode === 'weighted' && calc.breakdown) {
      const summaryParts = calc.breakdown.map(function (b) {
        const plannedTxt = b.planned ? ' (' + b.count + '/' + b.planned + ')' : '';
        return b.configuredWeight + ' % ' + b.name + plannedTxt;
      });
      middleContent = '<div class="subject-card-meta">' + escapeHtml(summaryParts.join(' · ')) + '</div>';
    } else {
      middleContent = '<div class="subject-card-meta">' + escapeHtml(subject.description || '') + '</div>';
    }

    // Footer badges & inline choice dropdown for GD
    let footerLeft = '';
    let footerRight = '';

    if (subject.mode === 'fixed') {
      footerLeft = '<span class="badge ' + (calc.isOverridden ? 'badge-medium' : 'badge-good') + '">' + escapeHtml(calc.badgeText) + '</span>';
      footerRight = '<span class="card-arrow" aria-hidden="true">→</span>';
    } else if (subject.mode === 'choice') {
      footerLeft = '<span class="badge badge-accent">Wunschnote / Selbstwahl</span>';
      footerRight =
        '<select class="inline-choice-select" data-inline-choice="' + escapeHtml(subject.id) + '" aria-label="Wunschnote für ' + escapeHtml(subject.name) + '">' +
          '<option value="">Offen</option>' +
          [1, 2, 3, 4, 5].map(function (n) {
            const sel = subject.selectedGrade === n ? ' selected' : '';
            return '<option value="' + n + '"' + sel + '>Note ' + n + '</option>';
          }).join('') +
        '</select>';
    } else if (subject.mode === 'percentage') {
      footerLeft = '<span class="badge badge-accent">100 % Protokolle</span>';
      footerRight = '<span class="mono">' + calc.entryCount + ' Protokoll' + (calc.entryCount === 1 ? '' : 'e') + ' <span class="card-arrow" aria-hidden="true">→</span></span>';
    } else if (calc.pendingNotices && calc.pendingNotices.length > 0) {
      footerLeft = '<span class="badge badge-medium">' + escapeHtml(calc.pendingNotices[0]) + '</span>';
      footerRight = '<span class="mono">' + calc.entryCount + ' Eintr. <span class="card-arrow" aria-hidden="true">→</span></span>';
    } else if (subject.mode === 'combo') {
      footerLeft = '<span class="badge badge-neutral">Kombi-Fach</span>';
      footerRight = '<span class="mono">' + calc.entryCount + ' Noten <span class="card-arrow" aria-hidden="true">→</span></span>';
    } else {
      footerLeft = calc.isScaled
        ? '<span class="badge badge-neutral">Anteilig hochgerechnet</span>'
        : '<span>' + (calc.entryCount === 0 ? 'Noch keine Noten' : 'Vollständig gewichtet') + '</span>';
      footerRight = '<span class="mono">' + calc.entryCount + ' ' + (calc.entryCount === 1 ? 'Note' : 'Noten') + ' <span class="card-arrow" aria-hidden="true">→</span></span>';
    }

    return (
      '<article class="subject-card card-tone-' + calc.tone + '" tabindex="0" role="button" data-open-subject="' + escapeHtml(subject.id) + '" aria-label="Fach ' + escapeHtml(subject.name) + ' öffnen">' +
        '<div class="subject-card-top">' +
          '<div class="subject-id-group">' +
            '<span class="subject-code">' + escapeHtml(subject.code) + '</span>' +
            '<h3 class="subject-name">' + escapeHtml(subject.name) + '</h3>' +
          '</div>' +
          '<div class="grade-pill tone-' + calc.tone + '">' +
            escapeHtml(gradeDisplay) +
            (gradeSub ? '<span class="grade-pill-sub">' + escapeHtml(gradeSub) + '</span>' : '') +
          '</div>' +
        '</div>' +
        middleContent +
        '<div class="subject-card-footer">' +
          footerLeft +
          footerRight +
        '</div>' +
      '</article>'
    );
  }

  function bindDashboardEvents(container) {
    const addSubjBtn = container.querySelector('#btn-add-subject');
    if (addSubjBtn) addSubjBtn.addEventListener('click', openAddSubjectModal);

    const quickEvBtn = container.querySelector('#btn-quick-add-event');
    if (quickEvBtn) quickEvBtn.addEventListener('click', function () { openEventModal(null); });

    const emptyEvBtn = container.querySelector('#dash-add-event-empty');
    if (emptyEvBtn) emptyEvBtn.addEventListener('click', function () { openEventModal(null); });

    const kpiAgenda = container.querySelector('#kpi-open-agenda');
    if (kpiAgenda) kpiAgenda.addEventListener('click', function () { navigateTo('agenda'); });

    const allEventsBtn = container.querySelector('#dash-view-all-events');
    if (allEventsBtn) allEventsBtn.addEventListener('click', function () { navigateTo('agenda'); });

    const searchInput = container.querySelector('#subject-search');
    if (searchInput) {
      searchInput.addEventListener('input', function (e) {
        ui.dashboardSearch = e.target.value;
        renderDashboard(container);
        const refocus = container.querySelector('#subject-search');
        if (refocus) {
          refocus.focus();
          refocus.setSelectionRange(refocus.value.length, refocus.value.length);
        }
      });
    }

    container.querySelectorAll('[data-dash-filter]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        ui.dashboardFilter = btn.getAttribute('data-dash-filter');
        renderDashboard(container);
      });
    });

    container.querySelectorAll('[data-toggle-event]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        toggleEventDone(btn.getAttribute('data-toggle-event'));
      });
    });

    container.querySelectorAll('[data-inline-choice]').forEach(function (sel) {
      sel.addEventListener('click', function (e) { e.stopPropagation(); });
      sel.addEventListener('keydown', function (e) { e.stopPropagation(); });
      sel.addEventListener('change', function (e) {
        e.stopPropagation();
        const subj = getSubjectById(sel.getAttribute('data-inline-choice'));
        if (!subj) return;
        subj.selectedGrade = sel.value ? Number(sel.value) : null;
        persist();
        render();
        showToast(subj.code + ': Wunschnote aktualisiert.', 'good');
      });
    });

    container.querySelectorAll('[data-open-subject]').forEach(function (card) {
      const openFn = function () {
        navigateTo('subject', card.getAttribute('data-open-subject'));
      };
      card.addEventListener('click', openFn);
      card.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          openFn();
        }
      });
    });
  }

  // =========================================================================
  // VIEW 2: FACH-DETAILANSICHT
  // =========================================================================

  function renderSubjectDetail(container, subject) {
    const calc = Calc.calculateSubject(subject);
    const history = Calc.buildSubjectHistory(subject);

    const modeLabels = {
      weighted: 'Gewichtetes Fach',
      percentage: 'Prozentfach (Protokolle)',
      combo: 'Kombi-Fach',
      fixed: 'Fixierte Note',
      choice: 'Wunschnote / Selbstwahl'
    };

    const switcherOptions = state.subjects.map(function (s) {
      return (
        '<option value="' + escapeHtml(s.id) + '"' + (s.id === subject.id ? ' selected' : '') + '>' +
          escapeHtml(s.code + ' — ' + s.name) +
        '</option>'
      );
    }).join('');

    let heroPrimary = Calc.formatGrade(calc.grade, 2);
    let heroCaption = calc.certificateGrade !== null ? 'Zeugnisnote: ' + calc.certificateGrade : 'Noch offen';
    if (subject.mode === 'percentage') {
      heroPrimary = calc.averagePercent !== null ? Calc.formatPercent(calc.averagePercent, 1) : '—';
      heroCaption = calc.grade !== null ? 'Umgerechnet: Note ' + calc.grade : '0–100 % Protokolle';
    } else if (subject.mode === 'fixed' || subject.mode === 'choice') {
      heroPrimary = calc.grade !== null ? String(calc.grade) : '—';
      heroCaption = subject.mode === 'fixed' ? calc.badgeText : 'Wunschnote';
    }

    const pendingBannerHtml =
      calc.pendingNotices && calc.pendingNotices.length > 0
        ? '<div class="notice-banner" role="status">' +
            '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>' +
            '<span><strong>' + escapeHtml(calc.pendingNotices.join(' · ')) + ':</strong> ' +
              (calc.grade !== null
                ? 'Der aktuelle Zwischenschnitt wird vorübergehend anteilig auf 100 % aus den bereits vorhandenen Kategorien berechnet.'
                : 'Trage erste Leistungen ein, um deinen aktuellen Zwischenschnitt zu sehen.') +
            '</span>' +
          '</div>'
        : '';

    let modeSectionHtml = '';
    if (subject.mode === 'weighted') {
      modeSectionHtml = renderWeightedBreakdownPanel(subject, calc);
    } else if (subject.mode === 'percentage') {
      modeSectionHtml = renderPercentageBreakdownPanel(subject, calc);
    } else if (subject.mode === 'combo') {
      modeSectionHtml = renderComboBreakdownPanel(subject, calc);
    } else if (subject.mode === 'fixed') {
      modeSectionHtml = renderFixedControlPanel(subject, calc);
    } else if (subject.mode === 'choice') {
      modeSectionHtml = renderChoiceControlPanel(subject, calc);
    }

    const supportsEntries = subject.mode === 'weighted' || subject.mode === 'percentage' || subject.mode === 'combo';

    const workspaceHtml = supportsEntries
      ? '<div class="detail-workspace">' +
          renderEntryFormPanel(subject) +
          renderChartPanel(subject, history) +
        '</div>' +
        renderEntriesTablePanel(subject)
      : '';

    container.innerHTML =
      '<div class="detail-topbar">' +
        '<button type="button" class="btn btn-ghost" id="btn-back-dashboard">' +
          '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/></svg>' +
          'Zurück zur Übersicht' +
        '</button>' +
        '<div class="detail-switcher">' +
          '<select class="form-select" id="subject-quick-switch" aria-label="Schnell zu anderem Fach wechseln">' +
            switcherOptions +
          '</select>' +
          '<button type="button" class="btn" id="btn-edit-subject-rules">Regeln anpassen</button>' +
        '</div>' +
      '</div>' +

      '<section class="detail-hero">' +
        '<div class="detail-hero-info">' +
          '<div class="detail-code-row">' +
            '<span class="badge badge-accent mono">' + escapeHtml(subject.code) + '</span>' +
            '<span class="badge badge-neutral">' + escapeHtml(modeLabels[subject.mode] || 'Fach') + '</span>' +
          '</div>' +
          '<h1 class="page-title">' + escapeHtml(subject.name) + '</h1>' +
          '<p class="page-subtitle">' + escapeHtml(subject.description || '') + '</p>' +
        '</div>' +
        '<div class="detail-hero-grade">' +
          '<div class="hero-grade-box tone-' + calc.tone + '">' +
            '<div class="hero-grade-number">' + escapeHtml(heroPrimary) + '</div>' +
            '<div class="hero-grade-caption">' + escapeHtml(heroCaption) + '</div>' +
          '</div>' +
        '</div>' +
      '</section>' +

      pendingBannerHtml +
      modeSectionHtml +
      workspaceHtml;

    bindSubjectDetailEvents(container, subject);

    if (supportsEntries && history.length > 0) {
      const canvas = document.getElementById('subject-chart-canvas');
      if (canvas) {
        Charts.renderSubjectChart(canvas, subject, history);
      }
    }
  }

  function renderWeightedBreakdownPanel(subject, calc) {
    const cardsHtml = calc.breakdown.map(function (b) {
      const tone = Calc.getGradeTone(b.average);
      const effText = calc.isScaled && b.hasEntries
        ? 'Konfiguriert: ' + b.configuredWeight + ' % → aktuell ' + Calc.roundTo(b.effectiveWeight, 1) + ' %'
        : 'Gewichtung: ' + b.configuredWeight + ' %';
      const plannedText = b.plannedLabel
        ? b.count + ' eingetragen (' + b.plannedLabel + ')'
        : b.planned
          ? b.count + ' / ' + b.planned + ' geplant'
          : b.count + ' ' + (b.count === 1 ? 'Eintrag' : 'Einträge');
      const barWidth = Math.min(100, Math.max(0, calc.isScaled && b.hasEntries ? b.effectiveWeight : b.configuredWeight));

      return (
        '<div class="breakdown-item">' +
          '<div class="breakdown-item-head">' +
            '<span class="breakdown-item-name">' + escapeHtml(b.name) + '</span>' +
            '<span class="breakdown-item-avg tone-' + tone + '">' + Calc.formatGrade(b.average, 2) + '</span>' +
          '</div>' +
          '<div class="breakdown-bar-track">' +
            '<div class="breakdown-bar-fill" style="width:' + barWidth + '%;opacity:' + (b.hasEntries ? '1' : '0.28') + '"></div>' +
          '</div>' +
          '<div class="breakdown-item-foot">' +
            '<span>' + escapeHtml(effText) + '</span>' +
            '<span class="mono">' + escapeHtml(plannedText) + '</span>' +
          '</div>' +
        '</div>'
      );
    }).join('');

    return (
      '<section class="panel breakdown-panel" aria-label="Gewichtungs-Zusammensetzung">' +
        '<div class="section-bar">' +
          '<h2 class="section-title">Gewichtung &amp; Zusammensetzung</h2>' +
          (calc.isScaled ? '<span class="badge badge-neutral">Fehlende Kategorien anteilig hochgerechnet</span>' : '') +
        '</div>' +
        '<div class="formula-bar">' + escapeHtml(calc.formulaText) + '</div>' +
        '<div class="breakdown-grid">' + cardsHtml + '</div>' +
      '</section>'
    );
  }

  function renderPercentageBreakdownPanel(subject, calc) {
    const t = subject.thresholds || DEFAULT_NSCS_THRESHOLDS;
    const bands = [
      { grade: 1, label: '≥ ' + t.grade1 + ' %', tone: 'good' },
      { grade: 2, label: '≥ ' + t.grade2 + ' %', tone: 'good' },
      { grade: 3, label: '≥ ' + t.grade3 + ' %', tone: 'medium' },
      { grade: 4, label: '≥ ' + t.grade4 + ' %', tone: 'critical' },
      { grade: 5, label: '< ' + t.grade4 + ' %', tone: 'critical' }
    ];

    return (
      '<section class="panel breakdown-panel" aria-label="NSCS Prozent-Schwellenwerte">' +
        '<div class="section-bar">' +
          '<h2 class="section-title">Prozentbewertung &amp; Notenschlüssel (100 % Protokolle)</h2>' +
          '<button type="button" class="btn btn-sm" id="btn-edit-thresholds">Schwellenwerte anpassen</button>' +
        '</div>' +
        '<div class="formula-bar">' + escapeHtml(calc.formulaText) + '</div>' +
        '<div class="threshold-grid">' +
          bands.map(function (b) {
            const isCurrent = calc.grade === b.grade;
            return (
              '<div class="threshold-chip' + (isCurrent ? ' active-grade' : '') + '">' +
                '<div class="threshold-grade tone-' + b.tone + '">Note ' + b.grade + '</div>' +
                '<div class="threshold-range">' + escapeHtml(b.label) + '</div>' +
              '</div>'
            );
          }).join('') +
        '</div>' +
      '</section>'
    );
  }

  function renderComboBreakdownPanel(subject, calc) {
    const partsHtml = calc.parts.map(function (part) {
      const catRows = part.breakdown.map(function (b) {
        const planned = b.plannedLabel
          ? b.count + ' (' + b.plannedLabel + ')'
          : b.planned
            ? b.count + '/' + b.planned
            : String(b.count);
        return (
          '<div class="breakdown-item">' +
            '<div class="breakdown-item-head">' +
              '<span class="breakdown-item-name">' + escapeHtml(b.name) + ' (' + b.configuredWeight + ' %)</span>' +
              '<span class="breakdown-item-avg tone-' + Calc.getGradeTone(b.average) + '">' + Calc.formatGrade(b.average, 2) + '</span>' +
            '</div>' +
            '<div class="breakdown-item-foot">' +
              '<span>' + (part.isScaled && b.hasEntries ? 'Aktuell anteilig ' + Calc.roundTo(b.effectiveWeight, 1) + ' %' : 'Gewichtung ' + b.configuredWeight + ' %') + '</span>' +
              '<span class="mono">' + escapeHtml(planned) + '</span>' +
            '</div>' +
          '</div>'
        );
      }).join('');

      return (
        '<div class="combo-part-card">' +
          '<div class="combo-part-head">' +
            '<div>' +
              '<span class="subject-code">' + escapeHtml(part.code) + ' · ' + part.configuredWeight + ' % Anteil</span>' +
              '<h3 class="section-title">' + escapeHtml(part.name) + '</h3>' +
            '</div>' +
            '<div class="grade-pill tone-' + part.tone + '">' + Calc.formatGrade(part.average, 2) + '</div>' +
          '</div>' +
          '<div class="breakdown-grid">' + catRows + '</div>' +
        '</div>'
      );
    }).join('');

    return (
      '<section class="panel breakdown-panel" aria-label="Kombi-Fach Gesamtberechnung">' +
        '<div class="section-bar">' +
          '<h2 class="section-title">Gemeinsame Jahresnote (Kombi-Fach)</h2>' +
          '<span class="badge badge-neutral">Getrennte Teilschnitte + Gesamtnote</span>' +
        '</div>' +
        '<div class="formula-bar">' + escapeHtml(calc.formulaText) + '</div>' +
      '</section>' +
      '<section class="combo-grid" aria-label="Teilfächer">' + partsHtml + '</section>'
    );
  }

  function renderFixedControlPanel(subject, calc) {
    const current = calc.grade;
    return (
      '<section class="panel direct-grade-panel">' +
        '<div class="section-bar">' +
          '<h2 class="section-title">Fixierte Note verwalten</h2>' +
          '<span class="badge ' + (calc.isOverridden ? 'badge-medium' : 'badge-good') + '">' + escapeHtml(calc.badgeText) + '</span>' +
        '</div>' +
        '<p class="page-subtitle">Dieses Fach ist standardmäßig auf <strong>Note ' + calc.defaultGrade + '</strong> voreingestellt, kann aber jederzeit manuell überschrieben werden.</p>' +
        '<div class="grade-selector-row">' +
          [1, 2, 3, 4, 5].map(function (n) {
            return (
              '<button type="button" class="grade-pick-btn' + (current === n ? ' selected' : '') + '" data-set-fixed-grade="' + n + '">Note ' + n + '</button>'
            );
          }).join('') +
          (calc.isOverridden
            ? '<button type="button" class="btn btn-ghost" id="btn-reset-fixed-grade">Auf Standard (' + calc.defaultGrade + ') zurücksetzen</button>'
            : '') +
        '</div>' +
        '<div class="form-field" style="margin-top:16px">' +
          '<label class="form-label" for="direct-subject-note">Persönliche Notiz (optional)</label>' +
          '<textarea id="direct-subject-note" class="form-textarea" placeholder="z. B. Mitarbeit, Turnbefreiung, Referat...">' + escapeHtml(subject.note || '') + '</textarea>' +
        '</div>' +
      '</section>'
    );
  }

  function renderChoiceControlPanel(subject, calc) {
    const current = subject.selectedGrade;
    return (
      '<section class="panel direct-grade-panel">' +
        '<div class="section-bar">' +
          '<h2 class="section-title">Wunschnote / Selbstwahl</h2>' +
          '<span class="badge badge-accent">Wunschnote / Selbstwahl</span>' +
        '</div>' +
        '<p class="page-subtitle">Wähle deine gewünschte Note direkt über das Dropdown oder die Schnellauswahl — es müssen keine Einzelleistungen eingetragen werden.</p>' +
        '<div class="form-grid" style="max-width:420px;margin-top:14px">' +
          '<div class="form-field full">' +
            '<label class="form-label" for="choice-grade-select">Wunschnote auswählen</label>' +
            '<select id="choice-grade-select" class="form-select">' +
              '<option value="">Noch nicht festgelegt (nicht im Schnitt)</option>' +
              [1, 2, 3, 4, 5].map(function (n) {
                const labels = { 1: '1 — Sehr gut', 2: '2 — Gut', 3: '3 — Befriedigend', 4: '4 — Genügend', 5: '5 — Nicht genügend' };
                return '<option value="' + n + '"' + (current === n ? ' selected' : '') + '>' + labels[n] + '</option>';
              }).join('') +
            '</select>' +
          '</div>' +
        '</div>' +
        '<div class="grade-selector-row">' +
          [1, 2, 3, 4, 5].map(function (n) {
            return (
              '<button type="button" class="grade-pick-btn' + (current === n ? ' selected' : '') + '" data-set-choice-grade="' + n + '">' + n + '</button>'
            );
          }).join('') +
          (current !== null
            ? '<button type="button" class="btn btn-ghost" data-set-choice-grade="">Zurücksetzen</button>'
            : '') +
        '</div>' +
        '<div class="form-field" style="margin-top:16px">' +
          '<label class="form-label" for="direct-subject-note">Notiz zum Freifach (optional)</label>' +
          '<textarea id="direct-subject-note" class="form-textarea" placeholder="z. B. gewähltes Modul oder Projekt...">' + escapeHtml(subject.note || '') + '</textarea>' +
        '</div>' +
      '</section>'
    );
  }

  function renderEntryFormPanel(subject) {
    const editingEntry = ui.editingEntryId
      ? subject.entries.find(function (e) { return e.id === ui.editingEntryId; })
      : null;

    const isEditing = Boolean(editingEntry);
    const isPercentageSubj = subject.mode === 'percentage';
    const formTitle = isEditing
      ? 'Eintrag bearbeiten'
      : (isPercentageSubj ? 'Protokoll eintragen' : 'Neue Leistung eintragen');

    const defaultInputMode = isEditing
      ? (editingEntry.inputMode || (isPercentageSubj ? 'percent' : 'grade'))
      : (ui.entryInputMode || (isPercentageSubj ? 'percent' : 'grade'));

    const thresholds = subject.thresholds || DEFAULT_NSCS_THRESHOLDS;
    const defaultDate = editingEntry ? editingEntry.date : todayIso();
    const defaultTopic = editingEntry ? editingEntry.topic : '';

    // Werte für die 3 Eingabemodi vorbelegen
    const defaultGrade = editingEntry && typeof editingEntry.grade === 'number'
      ? editingEntry.grade
      : (editingEntry && typeof editingEntry.percent === 'number'
          ? Calc.percentToGrade(editingEntry.percent, thresholds)
          : 1);

    const defaultPercent = editingEntry && typeof editingEntry.percent === 'number'
      ? editingEntry.percent
      : '';

    const defaultPointsReached = editingEntry && editingEntry.pointsReached !== undefined
      ? editingEntry.pointsReached
      : '';

    const defaultPointsMax = editingEntry && editingEntry.pointsMax !== undefined
      ? editingEntry.pointsMax
      : '';

    const defaultSymbol = editingEntry && editingEntry.symbol
      ? editingEntry.symbol
      : '+';

    const defaultSymbolGrade = editingEntry && editingEntry.inputMode === 'symbol' && typeof editingEntry.grade === 'number'
      ? editingEntry.grade
      : (SYMBOL_OPTIONS.find(function (o) { return o.symbol === defaultSymbol; }) || SYMBOL_OPTIONS[0]).grade;

    const pctPreviewGrade = defaultPercent !== '' ? Calc.percentToGrade(Number(defaultPercent), thresholds) : null;
    const pctPreviewTone = pctPreviewGrade !== null ? Calc.getGradeTone(pctPreviewGrade) : 'neutral';

    // Segmented Mode Switcher (Note | Prozent | + o -)
    const modeSwitchHtml =
      '<input type="hidden" id="entry-input-mode" value="' + escapeHtml(defaultInputMode) + '">' +
      '<div class="mode-switch" role="tablist" aria-label="Bewertungsformat wählen">' +
        '<button type="button" role="tab" class="mode-switch-btn' + (defaultInputMode === 'grade' ? ' active' : '') + '" data-input-mode="grade" aria-selected="' + (defaultInputMode === 'grade') + '">Note (1–5)</button>' +
        '<button type="button" role="tab" class="mode-switch-btn' + (defaultInputMode === 'percent' ? ' active' : '') + '" data-input-mode="percent" aria-selected="' + (defaultInputMode === 'percent') + '">Prozent (%)</button>' +
        '<button type="button" role="tab" class="mode-switch-btn' + (defaultInputMode === 'symbol' ? ' active' : '') + '" data-input-mode="symbol" aria-selected="' + (defaultInputMode === 'symbol') + '">+ / o / -</button>' +
      '</div>';

    // Panel 1: Klassische Note (1–5)
    const gradePanelHtml =
      '<div id="scoring-panel-grade" style="' + (defaultInputMode === 'grade' ? '' : 'display:none') + '">' +
        '<label class="form-label" for="entry-grade">Note (1–5)</label>' +
        '<div class="quick-grades" role="group" aria-label="Schnellauswahl Note 1 bis 5" style="margin-top:5px">' +
          [1, 2, 3, 4, 5].map(function (n) {
            return '<button type="button" class="quick-grade-btn' + (Number(defaultGrade) === n ? ' active' : '') + '" data-quick-grade="' + n + '">' + n + '</button>';
          }).join('') +
        '</div>' +
        '<input type="number" id="entry-grade" class="form-input mono" style="margin-top:7px" min="1" max="5" step="0.25" value="' + escapeHtml(defaultGrade) + '" placeholder="1 bis 5 (z. B. 1.5 möglich)">' +
        (isPercentageSubj
          ? '<span class="form-hint" id="grade-percent-preview" style="display:block;margin-top:5px">Wird in NSCS automatisch auf ca. ' + Calc.formatPercent(Calc.gradeToPercent(defaultGrade, thresholds), 1) + ' umgerechnet</span>'
          : '') +
      '</div>';

    // Panel 2: Prozent (%) + Punkterechner
    const percentPanelHtml =
      '<div id="scoring-panel-percent" style="' + (defaultInputMode === 'percent' ? '' : 'display:none') + '">' +
        '<label class="form-label" for="entry-percent">Prozentwert (0–100 %)</label>' +
        '<input type="number" id="entry-percent" class="form-input mono" style="margin-top:5px" min="0" max="100" step="0.5" placeholder="z. B. 86,5" value="' + escapeHtml(defaultPercent) + '">' +
        '<div class="points-calc-row">' +
          '<input type="number" id="entry-points-reached" class="form-input mono" min="0" step="0.5" placeholder="Erreichte Pkt." value="' + escapeHtml(defaultPointsReached) + '" aria-label="Erreichte Punkte">' +
          '<span class="points-slash">/</span>' +
          '<input type="number" id="entry-points-max" class="form-input mono" min="0.5" step="0.5" placeholder="Max. Pkt. (opt.)" value="' + escapeHtml(defaultPointsMax) + '" aria-label="Maximale Punkte">' +
        '</div>' +
        '<div class="percent-live-box">' +
          '<span class="form-hint" id="percent-scale-hint">Schlüssel: 1 ≥ ' + thresholds.grade1 + '% · 2 ≥ ' + thresholds.grade2 + '% · 3 ≥ ' + thresholds.grade3 + '% · 4 ≥ ' + thresholds.grade4 + '%</span>' +
          '<span class="badge badge-' + pctPreviewTone + ' mono" id="percent-grade-preview">' +
            (pctPreviewGrade !== null ? 'Note ' + pctPreviewGrade : '—') +
          '</span>' +
        '</div>' +
      '</div>';

    // Panel 3: + / +o / o / o- / -
    const symbolPanelHtml =
      '<div id="scoring-panel-symbol" style="' + (defaultInputMode === 'symbol' ? '' : 'display:none') + '">' +
        '<input type="hidden" id="entry-symbol" value="' + escapeHtml(defaultSymbol) + '">' +
        '<label class="form-label">Bewertung mit + / o / -</label>' +
        '<div class="symbol-grid" role="group" aria-label="Symbolbewertung wählen" style="margin-top:6px">' +
          SYMBOL_OPTIONS.map(function (opt) {
            const isSel = opt.symbol === defaultSymbol;
            return (
              '<button type="button" class="symbol-btn sym-' + opt.tone + (isSel ? ' active' : '') + '" data-pick-symbol="' + escapeHtml(opt.symbol) + '" data-symbol-grade="' + opt.grade + '" title="' + escapeHtml(opt.label) + '">' +
                '<span class="symbol-char">' + escapeHtml(opt.symbol) + '</span>' +
                '<span class="symbol-sub">Note ' + opt.grade + '</span>' +
              '</button>'
            );
          }).join('') +
        '</div>' +
        '<div class="percent-live-box" style="margin-top:9px">' +
          '<label class="form-hint" for="entry-symbol-grade" style="margin:0">Notenwert (anpassbar):</label>' +
          '<input type="number" id="entry-symbol-grade" class="form-input mono" style="width:92px;padding:5px 8px;text-align:center" min="1" max="5" step="0.25" value="' + escapeHtml(defaultSymbolGrade) + '">' +
        '</div>' +
      '</div>';

    // Zusatzfelder je nach Fach-Typ (Weighted / Combo vs NSCS Percentage)
    let contextFieldsHtml = '';
    let weightFieldHtml = '';

    if (!isPercentageSubj) {
      const defaultPartId = subject.mode === 'combo'
        ? (editingEntry ? editingEntry.partId : subject.parts[0].id)
        : null;

      const activeCategories = subject.mode === 'combo'
        ? (subject.parts.find(function (p) { return p.id === defaultPartId; }) || subject.parts[0]).categories
        : subject.categories;

      const defaultCatId = editingEntry ? editingEntry.categoryId : activeCategories[0].id;
      const selectedCat = activeCategories.find(function (c) { return c.id === defaultCatId; }) || activeCategories[0];
      const defaultType = editingEntry ? editingEntry.type : (selectedCat.types && selectedCat.types[0] ? selectedCat.types[0] : 'Test');
      const defaultWeight = editingEntry && editingEntry.weight ? editingEntry.weight : 1;
      const showWeightField = activeCategories.some(function (c) { return c.supportsEntryWeight; }) || (editingEntry && editingEntry.weight && editingEntry.weight !== 1);

      const partFieldHtml = subject.mode === 'combo'
        ? '<div class="form-field full">' +
            '<label class="form-label" for="entry-part">Teilfach</label>' +
            '<select id="entry-part" class="form-select">' +
              subject.parts.map(function (p) {
                return '<option value="' + escapeHtml(p.id) + '"' + (p.id === defaultPartId ? ' selected' : '') + '>' + escapeHtml(p.name) + ' (' + p.weight + ' %)</option>';
              }).join('') +
            '</select>' +
          '</div>'
        : '';

      const categoryOptionsHtml = activeCategories.map(function (c) {
        return '<option value="' + escapeHtml(c.id) + '"' + (c.id === selectedCat.id ? ' selected' : '') + '>' + escapeHtml(c.name) + ' (' + c.weight + ' %)</option>';
      }).join('');

      const typeOptions = buildTypeOptionsForCategory(selectedCat, defaultType);

      contextFieldsHtml =
        partFieldHtml +
        '<div class="form-field">' +
          '<label class="form-label" for="entry-category">Kategorie (Gewichtung)</label>' +
          '<select id="entry-category" class="form-select">' + categoryOptionsHtml + '</select>' +
        '</div>' +
        '<div class="form-field">' +
          '<label class="form-label" for="entry-type">Leistungstyp</label>' +
          '<select id="entry-type" class="form-select">' + typeOptions + '</select>' +
        '</div>';

      if (showWeightField) {
        weightFieldHtml =
          '<div class="form-field" id="entry-weight-wrap" style="' + (selectedCat.supportsEntryWeight || (editingEntry && editingEntry.weight && editingEntry.weight !== 1) ? '' : 'display:none') + '">' +
            '<label class="form-label" for="entry-weight">Gewicht innerhalb Kategorie</label>' +
            '<select id="entry-weight" class="form-select">' +
              '<option value="1"' + (defaultWeight === 1 ? ' selected' : '') + '>1× Standard (z. B. Mitarbeit)</option>' +
              '<option value="1.5"' + (defaultWeight === 1.5 ? ' selected' : '') + '>1,5× Erhöht (z. B. SMÜ/Referat)</option>' +
              '<option value="2"' + (defaultWeight === 2 ? ' selected' : '') + '>2× Doppelt (z. B. Test)</option>' +
              '<option value="3"' + (defaultWeight === 3 ? ' selected' : '') + '>3× Dreifach</option>' +
            '</select>' +
          '</div>';
      }
    }

    return (
      '<section class="panel">' +
        '<div class="section-bar">' +
          '<h2 class="section-title">' + formTitle + '</h2>' +
          (isEditing ? '<span class="badge badge-medium">Bearbeitungsmodus</span>' : '') +
        '</div>' +
        '<form id="entry-form" novalidate>' +
          modeSwitchHtml +
          '<div class="form-grid">' +
            contextFieldsHtml +
            '<div class="form-field full">' +
              gradePanelHtml +
              percentPanelHtml +
              symbolPanelHtml +
            '</div>' +
            '<div class="form-field">' +
              '<label class="form-label" for="entry-date">Datum</label>' +
              '<input type="date" id="entry-date" class="form-input mono" required value="' + escapeHtml(defaultDate) + '">' +
            '</div>' +
            weightFieldHtml +
            '<div class="form-field full">' +
              '<label class="form-label" for="entry-topic">' + (isPercentageSubj ? 'Protokollname / Thema' : 'Thema / Bezeichnung') + '</label>' +
              '<input type="text" id="entry-topic" class="form-input" placeholder="' + (isPercentageSubj ? 'z. B. Protokoll 03 — VLAN &amp; Routing' : 'z. B. 1. PLF — Objektorientierung') + '" value="' + escapeHtml(defaultTopic) + '">' +
            '</div>' +
          '</div>' +
          '<div class="form-actions">' +
            '<button type="submit" class="btn btn-primary">' + (isEditing ? 'Änderungen speichern' : (isPercentageSubj ? 'Protokoll speichern' : 'Eintrag speichern')) + '</button>' +
            (isEditing ? '<button type="button" class="btn btn-ghost" id="btn-cancel-edit">Abbrechen</button>' : '') +
          '</div>' +
        '</form>' +
      '</section>'
    );
  }

  function buildTypeOptionsForCategory(category, selectedType) {
    const primaryTypes = Array.isArray(category && category.types) && category.types.length > 0
      ? category.types
      : ALL_GRADE_TYPES;
    const others = ALL_GRADE_TYPES.filter(function (t) { return !primaryTypes.includes(t); });

    let html = '<optgroup label="Empfohlen für ' + escapeHtml(category ? category.name : 'Kategorie') + '">';
    primaryTypes.forEach(function (t) {
      html += '<option value="' + escapeHtml(t) + '"' + (t === selectedType ? ' selected' : '') + '>' + escapeHtml(t) + '</option>';
    });
    html += '</optgroup>';

    if (others.length > 0) {
      html += '<optgroup label="Weitere Typen">';
      others.forEach(function (t) {
        html += '<option value="' + escapeHtml(t) + '"' + (t === selectedType ? ' selected' : '') + '>' + escapeHtml(t) + '</option>';
      });
      html += '</optgroup>';
    }
    return html;
  }

  function renderChartPanel(subject, history) {
    const subtitle = subject.mode === 'percentage'
      ? 'Protokoll-Prozente (0–100 %) & laufender Schnitt'
      : 'Notenverlauf (1 oben bis 5 unten) & laufender Gesamtschnitt';

    return (
      '<section class="panel">' +
        '<div class="section-bar">' +
          '<div>' +
            '<h2 class="section-title">Zeitlicher Verlauf</h2>' +
            '<span class="form-hint">' + subtitle + '</span>' +
          '</div>' +
          '<span class="badge badge-neutral mono">' + history.length + ' Datenpunkte</span>' +
        '</div>' +
        (history.length > 0
          ? '<div class="chart-container"><canvas id="subject-chart-canvas" aria-label="Liniendiagramm Notenverlauf"></canvas></div>'
          : '<div class="chart-empty">' +
              '<svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>' +
              '<span>Sobald du Einträge hinzufügst, wird hier der zeitliche Verlauf inklusive Durchschnittskurve angezeigt.</span>' +
            '</div>') +
      '</section>'
    );
  }

  function renderEntriesTablePanel(subject) {
    let entries = (subject.entries || []).slice();

    // Filter anwenden
    if (ui.detailFilter !== 'all') {
      if (subject.mode === 'combo') {
        entries = entries.filter(function (e) { return e.partId === ui.detailFilter; });
      } else if (subject.mode === 'weighted') {
        entries = entries.filter(function (e) { return e.categoryId === ui.detailFilter; });
      }
    }

    // Sortieren chronologisch
    entries.sort(function (a, b) {
      const cmp = (a.date || '').localeCompare(b.date || '') || (a.createdAt || '').localeCompare(b.createdAt || '');
      return ui.detailSortDesc ? -cmp : cmp;
    });

    // Filter-Dropdown für Weighted / Combo
    let filterHtml = '';
    if (subject.mode === 'combo') {
      filterHtml =
        '<select id="detail-table-filter" class="form-select" style="width:auto;padding:5px 10px;font-size:0.8rem">' +
          '<option value="all"' + (ui.detailFilter === 'all' ? ' selected' : '') + '>Alle Teilfächer</option>' +
          subject.parts.map(function (p) {
            return '<option value="' + escapeHtml(p.id) + '"' + (ui.detailFilter === p.id ? ' selected' : '') + '>' + escapeHtml(p.name) + '</option>';
          }).join('') +
        '</select>';
    } else if (subject.mode === 'weighted') {
      filterHtml =
        '<select id="detail-table-filter" class="form-select" style="width:auto;padding:5px 10px;font-size:0.8rem">' +
          '<option value="all"' + (ui.detailFilter === 'all' ? ' selected' : '') + '>Alle Kategorien</option>' +
          subject.categories.map(function (c) {
            return '<option value="' + escapeHtml(c.id) + '"' + (ui.detailFilter === c.id ? ' selected' : '') + '>' + escapeHtml(c.name) + '</option>';
          }).join('') +
        '</select>';
    }

    const hasWeights = subject.entries.some(function (e) { return e.weight && e.weight !== 1; });

    const tableBody = entries.length === 0
      ? '<div class="empty-state">Noch keine Einträge vorhanden. Nutze das Formular oben, um deine erste Leistung einzutragen.</div>'
      : '<div class="table-wrap">' +
          '<table class="data-table">' +
            '<thead><tr>' +
              '<th>Datum</th>' +
              (subject.mode === 'combo' ? '<th>Teilfach</th>' : '') +
              (subject.mode !== 'percentage' ? '<th>Kategorie / Typ</th>' : '<th>Typ</th>') +
              '<th>Thema</th>' +
              (hasWeights ? '<th>Faktor</th>' : '') +
              '<th>Ergebnis</th>' +
              '<th style="text-align:right">Aktionen</th>' +
            '</tr></thead>' +
            '<tbody>' +
              entries.map(function (entry) {
                let partName = '';
                let catName = '';
                if (subject.mode === 'combo') {
                  const part = subject.parts.find(function (p) { return p.id === entry.partId; });
                  partName = part ? part.name : '—';
                  const cat = part && part.categories ? part.categories.find(function (c) { return c.id === entry.categoryId; }) : null;
                  catName = cat ? cat.name : '';
                } else if (subject.mode === 'weighted') {
                  const cat = subject.categories.find(function (c) { return c.id === entry.categoryId; });
                  catName = cat ? cat.name : '';
                }

                const effGrade = subject.mode === 'percentage'
                  ? Calc.percentToGrade(entry.percent, subject.thresholds)
                  : Calc.resolveEntryGrade(entry, subject.thresholds);
                const tone = Calc.getGradeTone(effGrade);

                let scoreHtml = '';
                if (subject.mode === 'percentage') {
                  const symTag = entry.inputMode === 'symbol' && entry.symbol ? ' (' + escapeHtml(entry.symbol) + ')' : '';
                  const ptsTag = entry.pointsReached !== undefined && entry.pointsMax !== undefined
                    ? ' <span style="color:var(--text-muted);font-size:0.75rem" class="mono">' + entry.pointsReached + '/' + entry.pointsMax + ' Pkt</span>'
                    : '';
                  scoreHtml =
                    '<span class="badge badge-' + tone + ' mono">' +
                      Calc.formatPercent(entry.percent, 1) + ' → ' + effGrade + symTag +
                    '</span>' + ptsTag;
                } else if (entry.inputMode === 'percent' && typeof entry.percent === 'number') {
                  const ptsTag = entry.pointsReached !== undefined && entry.pointsMax !== undefined
                    ? ' <span style="color:var(--text-muted);font-size:0.75rem" class="mono">' + entry.pointsReached + '/' + entry.pointsMax + ' Pkt</span>'
                    : '';
                  scoreHtml =
                    '<span class="badge badge-' + tone + ' mono">' +
                      Calc.formatPercent(entry.percent, 1) + ' → ' + effGrade +
                    '</span>' + ptsTag;
                } else if (entry.inputMode === 'symbol' && entry.symbol) {
                  scoreHtml =
                    '<span class="badge badge-' + tone + ' mono">' +
                      escapeHtml(entry.symbol) + ' (' + Calc.formatGrade(effGrade, Number.isInteger(effGrade) ? 0 : 2) + ')' +
                    '</span>';
                } else {
                  scoreHtml =
                    '<span class="badge badge-' + tone + ' mono">' +
                      Calc.formatGrade(effGrade, Number.isInteger(effGrade) ? 0 : 2) +
                    '</span>';
                }

                return (
                  '<tr>' +
                    '<td class="mono">' + escapeHtml(formatDateDe(entry.date)) + '</td>' +
                    (subject.mode === 'combo' ? '<td><span class="badge badge-accent">' + escapeHtml(partName) + '</span></td>' : '') +
                    '<td>' +
                      '<span class="badge badge-neutral">' + escapeHtml(entry.type || 'Protokoll') + '</span>' +
                      (catName && catName !== entry.type ? ' <span style="color:var(--text-muted);font-size:0.78rem">' + escapeHtml(catName) + '</span>' : '') +
                    '</td>' +
                    '<td>' + escapeHtml(entry.topic || '—') + '</td>' +
                    (hasWeights ? '<td class="mono">' + (entry.weight && entry.weight !== 1 ? entry.weight + '×' : '1×') + '</td>' : '') +
                    '<td>' + scoreHtml + '</td>' +
                    '<td>' +
                      '<div class="table-actions">' +
                        '<button type="button" class="btn btn-icon btn-ghost" data-edit-entry="' + escapeHtml(entry.id) + '" title="Bearbeiten" aria-label="Eintrag bearbeiten">' +
                          '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>' +
                        '</button>' +
                        '<button type="button" class="btn btn-icon btn-ghost" data-delete-entry="' + escapeHtml(entry.id) + '" title="Löschen" aria-label="Eintrag löschen">' +
                          '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/></svg>' +
                        '</button>' +
                      '</div>' +
                    '</td>' +
                  '</tr>'
                );
              }).join('') +
            '</tbody>' +
          '</table>' +
        '</div>';

    return (
      '<section class="panel" aria-label="Notentabelle">' +
        '<div class="section-bar">' +
          '<h2 class="section-title">' + (subject.mode === 'percentage' ? 'Protokoll-Tabelle' : 'Notentabelle') + ' (' + entries.length + ')</h2>' +
          '<div class="header-actions">' +
            filterHtml +
            '<button type="button" class="btn btn-sm" id="btn-toggle-sort">' +
              (ui.detailSortDesc ? 'Neueste zuerst ↓' : 'Älteste zuerst ↑') +
            '</button>' +
          '</div>' +
        '</div>' +
        tableBody +
      '</section>'
    );
  }

  function bindSubjectDetailEvents(container, subject) {
    const backBtn = container.querySelector('#btn-back-dashboard');
    if (backBtn) backBtn.addEventListener('click', function () { navigateTo('dashboard'); });

    const switcher = container.querySelector('#subject-quick-switch');
    if (switcher) {
      switcher.addEventListener('change', function () {
        navigateTo('subject', switcher.value);
      });
    }

    const editRulesBtn = container.querySelector('#btn-edit-subject-rules');
    if (editRulesBtn) {
      editRulesBtn.addEventListener('click', function () {
        openEditRulesModal(subject);
      });
    }

    const editThresholdsBtn = container.querySelector('#btn-edit-thresholds');
    if (editThresholdsBtn) {
      editThresholdsBtn.addEventListener('click', function () {
        openEditRulesModal(subject);
      });
    }

    // Fixed subject controls
    container.querySelectorAll('[data-set-fixed-grade]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const val = Number(btn.getAttribute('data-set-fixed-grade'));
        subject.overrideGrade = val === subject.defaultGrade ? null : val;
        persist();
        render();
        showToast(subject.code + ': Note ' + val + ' gespeichert.', 'good');
      });
    });

    const resetFixedBtn = container.querySelector('#btn-reset-fixed-grade');
    if (resetFixedBtn) {
      resetFixedBtn.addEventListener('click', function () {
        subject.overrideGrade = null;
        persist();
        render();
        showToast(subject.code + ': Auf Standard (Note ' + subject.defaultGrade + ') zurückgesetzt.', 'good');
      });
    }

    // Choice subject controls
    const choiceSelect = container.querySelector('#choice-grade-select');
    if (choiceSelect) {
      choiceSelect.addEventListener('change', function () {
        subject.selectedGrade = choiceSelect.value ? Number(choiceSelect.value) : null;
        persist();
        render();
        showToast(subject.code + ': Wunschnote aktualisiert.', 'good');
      });
    }

    container.querySelectorAll('[data-set-choice-grade]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const raw = btn.getAttribute('data-set-choice-grade');
        subject.selectedGrade = raw ? Number(raw) : null;
        persist();
        render();
        showToast(subject.code + (raw ? ': Wunschnote ' + raw + ' gewählt.' : ': Wunschnote zurückgesetzt.'), 'good');
      });
    });

    const directNote = container.querySelector('#direct-subject-note');
    if (directNote) {
      directNote.addEventListener('change', function () {
        subject.note = directNote.value.trim();
        persist();
        showToast('Notiz gespeichert.', 'good');
      });
    }

    // Entry form interactions
    const entryForm = container.querySelector('#entry-form');
    if (entryForm) {
      const modeHidden = entryForm.querySelector('#entry-input-mode');
      const modeButtons = entryForm.querySelectorAll('[data-input-mode]');
      const panelGrade = entryForm.querySelector('#scoring-panel-grade');
      const panelPercent = entryForm.querySelector('#scoring-panel-percent');
      const panelSymbol = entryForm.querySelector('#scoring-panel-symbol');

      const partSelect = entryForm.querySelector('#entry-part');
      const catSelect = entryForm.querySelector('#entry-category');
      const typeSelect = entryForm.querySelector('#entry-type');
      const gradeInput = entryForm.querySelector('#entry-grade');
      const gradePercentPreview = entryForm.querySelector('#grade-percent-preview');
      const weightSelect = entryForm.querySelector('#entry-weight');
      const weightWrap = entryForm.querySelector('#entry-weight-wrap');
      const percentInput = entryForm.querySelector('#entry-percent');
      const ptsReachedInput = entryForm.querySelector('#entry-points-reached');
      const ptsMaxInput = entryForm.querySelector('#entry-points-max');
      const percentPreview = entryForm.querySelector('#percent-grade-preview');
      const symbolHidden = entryForm.querySelector('#entry-symbol');
      const symbolGradeInput = entryForm.querySelector('#entry-symbol-grade');
      const symbolBtns = entryForm.querySelectorAll('[data-pick-symbol]');

      // Segmented Switcher (Note | Prozent | + o -)
      modeButtons.forEach(function (btn) {
        btn.addEventListener('click', function () {
          const nextMode = btn.getAttribute('data-input-mode');
          ui.entryInputMode = nextMode;
          if (modeHidden) modeHidden.value = nextMode;
          modeButtons.forEach(function (b) {
            const active = b === btn;
            b.classList.toggle('active', active);
            b.setAttribute('aria-selected', String(active));
          });
          if (panelGrade) panelGrade.style.display = nextMode === 'grade' ? '' : 'none';
          if (panelPercent) panelPercent.style.display = nextMode === 'percent' ? '' : 'none';
          if (panelSymbol) panelSymbol.style.display = nextMode === 'symbol' ? '' : 'none';
        });
      });

      // Live Prozent-Vorschau + Punkterechner
      function refreshPercentPreview() {
        if (!percentInput || !percentPreview) return;
        const val = parseFloat(percentInput.value);
        if (!Number.isNaN(val) && val >= 0 && val <= 100) {
          const g = Calc.percentToGrade(val, subject.thresholds);
          const tone = Calc.getGradeTone(g);
          percentPreview.className = 'badge badge-' + tone + ' mono';
          percentPreview.textContent = 'Note ' + g;
        } else {
          percentPreview.className = 'badge badge-neutral mono';
          percentPreview.textContent = '—';
        }
      }

      if (percentInput) {
        percentInput.addEventListener('input', refreshPercentPreview);
      }

      function recalcFromPoints() {
        if (!ptsReachedInput || !ptsMaxInput || !percentInput) return;
        const reached = parseFloat(ptsReachedInput.value);
        const max = parseFloat(ptsMaxInput.value);
        if (!Number.isNaN(reached) && !Number.isNaN(max) && max > 0 && reached >= 0) {
          const pct = Math.min(100, Math.max(0, Calc.roundTo((reached / max) * 100, 1)));
          percentInput.value = String(pct);
          refreshPercentPreview();
        }
      }

      if (ptsReachedInput && ptsMaxInput) {
        ptsReachedInput.addEventListener('input', recalcFromPoints);
        ptsMaxInput.addEventListener('input', recalcFromPoints);
      }

      // Symbol-Buttons (+ / +o / o / o- / -)
      symbolBtns.forEach(function (btn) {
        btn.addEventListener('click', function () {
          const sym = btn.getAttribute('data-pick-symbol');
          const g = btn.getAttribute('data-symbol-grade');
          if (symbolHidden) symbolHidden.value = sym;
          if (symbolGradeInput) symbolGradeInput.value = g;
          symbolBtns.forEach(function (b) { b.classList.toggle('active', b === btn); });
        });
      });

      if (partSelect && catSelect && typeSelect) {
        partSelect.addEventListener('change', function () {
          const part = subject.parts.find(function (p) { return p.id === partSelect.value; }) || subject.parts[0];
          catSelect.innerHTML = part.categories.map(function (c) {
            return '<option value="' + escapeHtml(c.id) + '">' + escapeHtml(c.name) + ' (' + c.weight + ' %)</option>';
          }).join('');
          const firstCat = part.categories[0];
          typeSelect.innerHTML = buildTypeOptionsForCategory(firstCat, firstCat.types[0]);
        });
      }

      if (catSelect && typeSelect) {
        catSelect.addEventListener('change', function () {
          const cats = subject.mode === 'combo'
            ? (subject.parts.find(function (p) { return p.id === partSelect.value; }) || subject.parts[0]).categories
            : subject.categories;
          const cat = cats.find(function (c) { return c.id === catSelect.value; });
          if (cat) {
            typeSelect.innerHTML = buildTypeOptionsForCategory(cat, cat.types[0]);
            if (weightWrap) {
              weightWrap.style.display = cat.supportsEntryWeight ? '' : 'none';
              if (!cat.supportsEntryWeight && weightSelect) {
                weightSelect.value = '1';
              }
            }
            applyDefaultTypeWeight(cat, typeSelect.value, weightSelect);
          }
        });

        typeSelect.addEventListener('change', function () {
          const cats = subject.mode === 'combo'
            ? (subject.parts.find(function (p) { return p.id === partSelect.value; }) || subject.parts[0]).categories
            : subject.categories;
          const cat = cats.find(function (c) { return c.id === catSelect.value; });
          applyDefaultTypeWeight(cat, typeSelect.value, weightSelect);
        });
      }

      if (gradeInput) {
        const quickBtns = entryForm.querySelectorAll('[data-quick-grade]');
        const updateGradePctPreview = function () {
          if (!gradePercentPreview) return;
          const num = parseFloat(gradeInput.value);
          if (!Number.isNaN(num) && num >= 1 && num <= 5) {
            gradePercentPreview.textContent = 'Wird in NSCS automatisch auf ca. ' + Calc.formatPercent(Calc.gradeToPercent(num, subject.thresholds), 1) + ' umgerechnet';
          }
        };
        quickBtns.forEach(function (btn) {
          btn.addEventListener('click', function () {
            const val = btn.getAttribute('data-quick-grade');
            gradeInput.value = val;
            quickBtns.forEach(function (b) { b.classList.toggle('active', b === btn); });
            updateGradePctPreview();
          });
        });
        gradeInput.addEventListener('input', function () {
          const num = Number(gradeInput.value);
          quickBtns.forEach(function (b) {
            b.classList.toggle('active', Number(b.getAttribute('data-quick-grade')) === num);
          });
          updateGradePctPreview();
        });
      }

      const cancelEditBtn = entryForm.querySelector('#btn-cancel-edit');
      if (cancelEditBtn) {
        cancelEditBtn.addEventListener('click', function () {
          ui.editingEntryId = null;
          ui.entryInputMode = null;
          render();
        });
      }

      entryForm.addEventListener('submit', function (e) {
        e.preventDefault();
        handleSaveEntry(subject, entryForm);
      });
    }

    // Table actions
    const sortBtn = container.querySelector('#btn-toggle-sort');
    if (sortBtn) {
      sortBtn.addEventListener('click', function () {
        ui.detailSortDesc = !ui.detailSortDesc;
        render();
      });
    }

    const tableFilter = container.querySelector('#detail-table-filter');
    if (tableFilter) {
      tableFilter.addEventListener('change', function () {
        ui.detailFilter = tableFilter.value;
        render();
      });
    }

    container.querySelectorAll('[data-edit-entry]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const entryId = btn.getAttribute('data-edit-entry');
        const ent = subject.entries.find(function (e) { return e.id === entryId; });
        ui.editingEntryId = entryId;
        ui.entryInputMode = ent && ent.inputMode ? ent.inputMode : (subject.mode === 'percentage' ? 'percent' : 'grade');
        render();
        const formEl = document.getElementById('entry-form');
        if (formEl) formEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
      });
    });

    container.querySelectorAll('[data-delete-entry]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const id = btn.getAttribute('data-delete-entry');
        subject.entries = subject.entries.filter(function (ent) { return ent.id !== id; });
        if (ui.editingEntryId === id) {
          ui.editingEntryId = null;
          ui.entryInputMode = null;
        }
        persist();
        render();
        showToast('Eintrag gelöscht.', 'good');
      });
    });
  }

  function applyDefaultTypeWeight(category, typeValue, weightSelect) {
    if (!weightSelect || !category || !category.defaultTypeWeights) return;
    const suggested = category.defaultTypeWeights[typeValue];
    if (suggested) {
      weightSelect.value = String(suggested);
    }
  }

  function handleSaveEntry(subject, form) {
    const inputMode = (form.querySelector('#entry-input-mode') || { value: 'grade' }).value;
    const dateVal = form.querySelector('#entry-date').value || todayIso();
    const topicVal = (form.querySelector('#entry-topic').value || '').trim();
    const thresholds = subject.thresholds || DEFAULT_NSCS_THRESHOLDS;

    let gradeVal = null;
    let percentVal = null;
    let symbolVal = null;
    let pointsReached = undefined;
    let pointsMax = undefined;

    if (inputMode === 'percent') {
      const rawPct = parseFloat(form.querySelector('#entry-percent').value);
      if (Number.isNaN(rawPct) || rawPct < 0 || rawPct > 100) {
        showToast('Bitte einen gültigen Prozentwert zwischen 0 und 100 % eingeben.', 'critical');
        return;
      }
      percentVal = rawPct;
      gradeVal = Calc.percentToGrade(rawPct, thresholds);

      const ptsR = parseFloat(form.querySelector('#entry-points-reached').value);
      const ptsM = parseFloat(form.querySelector('#entry-points-max').value);
      if (!Number.isNaN(ptsR) && !Number.isNaN(ptsM) && ptsM > 0) {
        pointsReached = ptsR;
        pointsMax = ptsM;
      }
    } else if (inputMode === 'symbol') {
      symbolVal = (form.querySelector('#entry-symbol') || { value: '+' }).value || '+';
      const rawSymGrade = parseFloat(form.querySelector('#entry-symbol-grade').value);
      if (Number.isNaN(rawSymGrade) || rawSymGrade < 1 || rawSymGrade > 5) {
        showToast('Bitte einen gültigen Notenwert (1–5) für das Symbol eingeben.', 'critical');
        return;
      }
      gradeVal = rawSymGrade;
      if (subject.mode === 'percentage') {
        percentVal = Calc.gradeToPercent(gradeVal, thresholds);
      }
    } else {
      const rawGrade = parseFloat(form.querySelector('#entry-grade').value);
      if (Number.isNaN(rawGrade) || rawGrade < 1 || rawGrade > 5) {
        showToast('Bitte eine gültige Note zwischen 1 und 5 eingeben.', 'critical');
        return;
      }
      gradeVal = rawGrade;
      if (subject.mode === 'percentage') {
        percentVal = Calc.gradeToPercent(gradeVal, thresholds);
      }
    }

    let payload;
    if (subject.mode === 'percentage') {
      payload = {
        inputMode: inputMode,
        date: dateVal,
        type: 'Protokoll',
        topic: topicVal || 'Protokoll',
        percent: percentVal,
        grade: gradeVal,
        symbol: symbolVal || undefined,
        pointsReached: pointsReached,
        pointsMax: pointsMax
      };
    } else {
      const catId = form.querySelector('#entry-category').value;
      const typeVal = form.querySelector('#entry-type').value;
      const weightEl = form.querySelector('#entry-weight');
      const weightVal = weightEl ? parseFloat(weightEl.value) || 1 : 1;

      payload = {
        inputMode: inputMode,
        date: dateVal,
        categoryId: catId,
        type: typeVal,
        topic: topicVal,
        grade: gradeVal,
        percent: percentVal !== null ? percentVal : undefined,
        symbol: symbolVal || undefined,
        pointsReached: pointsReached,
        pointsMax: pointsMax,
        weight: weightVal
      };
      if (subject.mode === 'combo') {
        payload.partId = form.querySelector('#entry-part').value;
      }
    }

    if (ui.editingEntryId) {
      const idx = subject.entries.findIndex(function (e) { return e.id === ui.editingEntryId; });
      if (idx !== -1) {
        const updated = Object.assign(
          { id: subject.entries[idx].id, createdAt: subject.entries[idx].createdAt },
          payload
        );
        // Ungenutzte optionale Felder entfernen
        Object.keys(updated).forEach(function (k) {
          if (updated[k] === undefined) delete updated[k];
        });
        subject.entries[idx] = updated;
      }
      ui.editingEntryId = null;
      showToast('Eintrag aktualisiert.', 'good');
    } else {
      const freshEntry = Object.assign(
        {
          id: Storage.generateId('ent'),
          createdAt: new Date().toISOString()
        },
        payload
      );
      Object.keys(freshEntry).forEach(function (k) {
        if (freshEntry[k] === undefined) delete freshEntry[k];
      });
      subject.entries.push(freshEntry);
      showToast(subject.mode === 'percentage' ? 'Protokoll eingetragen.' : 'Eintrag gespeichert.', 'good');
    }

    persist();
    render();
  }

  // =========================================================================
  // VIEW 3: TERMINE & SONSTIGES (AGENDA + KALENDER)
  // =========================================================================

  function renderAgenda(container) {
    let events = state.events.slice();

    if (ui.agendaStatusFilter === 'open') {
      events = events.filter(function (e) { return !e.done; });
    } else if (ui.agendaStatusFilter === 'done') {
      events = events.filter(function (e) { return e.done; });
    }

    if (ui.agendaTypeFilter !== 'all') {
      events = events.filter(function (e) {
        return getEventTypeMeta(e.type).category === ui.agendaTypeFilter;
      });
    }

    if (ui.agendaSubjectFilter !== 'all') {
      events = events.filter(function (e) {
        return ui.agendaSubjectFilter === 'none'
          ? !e.subjectId
          : e.subjectId === ui.agendaSubjectFilter;
      });
    }

    if (ui.selectedCalendarDate) {
      events = events.filter(function (e) { return e.date === ui.selectedCalendarDate; });
    }

    events.sort(function (a, b) {
      if (a.done !== b.done) return a.done ? 1 : -1;
      if (a.date && b.date) return a.date.localeCompare(b.date);
      if (a.date) return -1;
      if (b.date) return 1;
      return (b.createdAt || '').localeCompare(a.createdAt || '');
    });

    const subjectFilterOptions =
      '<option value="all"' + (ui.agendaSubjectFilter === 'all' ? ' selected' : '') + '>Alle Fächer</option>' +
      '<option value="none"' + (ui.agendaSubjectFilter === 'none' ? ' selected' : '') + '>Allgemein / Ohne Fach</option>' +
      state.subjects.map(function (s) {
        return '<option value="' + escapeHtml(s.id) + '"' + (ui.agendaSubjectFilter === s.id ? ' selected' : '') + '>' + escapeHtml(s.code + ' — ' + s.name) + '</option>';
      }).join('');

    const listHtml = events.length === 0
      ? '<div class="empty-state">' +
          '<p>Keine Termine oder To-Dos für die aktuelle Auswahl gefunden.</p>' +
          '<button type="button" class="btn btn-primary btn-sm" id="agenda-empty-add">+ Termin / To-Do erstellen</button>' +
        '</div>'
      : '<div class="agenda-list">' +
          events.map(function (ev) {
            const subj = ev.subjectId ? getSubjectById(ev.subjectId) : null;
            const typeMeta = getEventTypeMeta(ev.type);
            const countdown = getCountdownBadge(ev.date, ev.done);

            return (
              '<article class="event-row' + (ev.done ? ' is-done' : '') + '">' +
                '<button type="button" class="check-btn' + (ev.done ? ' checked' : '') + '" data-toggle-event="' + escapeHtml(ev.id) + '" aria-label="Status umschalten">' +
                  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>' +
                '</button>' +
                '<div class="event-main">' +
                  '<div class="event-title">' + escapeHtml(ev.title) + '</div>' +
                  (ev.note ? '<div class="event-note">' + escapeHtml(ev.note) + '</div>' : '') +
                  '<div class="event-tags">' +
                    (subj ? '<span class="badge badge-accent mono">' + escapeHtml(subj.code) + '</span>' : '<span class="badge badge-neutral">Allgemein</span>') +
                    '<span class="badge badge-neutral">' + escapeHtml(typeMeta.label) + '</span>' +
                    '<span class="badge ' + countdown.cls + '">' + escapeHtml(countdown.text) + '</span>' +
                    (ev.date ? '<span class="mono" style="font-size:0.77rem;color:var(--text-secondary)">' + escapeHtml(formatDateDe(ev.date)) + (ev.time ? ' · ' + escapeHtml(ev.time) : '') + '</span>' : '') +
                  '</div>' +
                '</div>' +
                '<div class="table-actions">' +
                  '<button type="button" class="btn btn-icon btn-ghost" data-edit-event="' + escapeHtml(ev.id) + '" title="Bearbeiten" aria-label="Termin bearbeiten">' +
                    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>' +
                  '</button>' +
                  '<button type="button" class="btn btn-icon btn-ghost" data-delete-event="' + escapeHtml(ev.id) + '" title="Löschen" aria-label="Termin löschen">' +
                    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/></svg>' +
                  '</button>' +
                '</div>' +
              '</article>'
            );
          }).join('') +
        '</div>';

    container.innerHTML =
      '<div class="page-header">' +
        '<div>' +
          '<h1 class="page-title">Termine &amp; Sonstiges</h1>' +
          '<p class="page-subtitle">PLFs, Schularbeiten, Tests, Protokoll-Abgaben, Referate und persönliche To-Dos.</p>' +
        '</div>' +
        '<div class="header-actions">' +
          '<button type="button" class="btn btn-primary" id="btn-new-event">+ Neuer Termin / To-Do</button>' +
        '</div>' +
      '</div>' +

      '<div class="agenda-layout">' +
        '<section class="panel">' +
          '<div class="section-bar">' +
            '<div class="filter-controls">' +
              '<div class="filter-pills">' +
                renderAgendaPill('status', 'open', 'Offen') +
                renderAgendaPill('status', 'done', 'Erledigt') +
                renderAgendaPill('status', 'all', 'Alle') +
              '</div>' +
              '<div class="filter-pills">' +
                renderAgendaPill('type', 'all', 'Alles') +
                renderAgendaPill('type', 'exam', 'Prüfungen') +
                renderAgendaPill('type', 'task', 'Abgaben & To-Dos') +
              '</div>' +
            '</div>' +
            '<select id="agenda-subject-filter" class="form-select" style="width:auto;min-width:170px;padding:6px 10px;font-size:0.82rem">' +
              subjectFilterOptions +
            '</select>' +
          '</div>' +
          (ui.selectedCalendarDate
            ? '<div style="margin-bottom:12px;display:flex;align-items:center;gap:8px">' +
                '<span class="badge badge-accent">Gefiltert nach Datum: ' + escapeHtml(formatDateDe(ui.selectedCalendarDate)) + '</span>' +
                '<button type="button" class="btn btn-sm btn-ghost" id="btn-clear-cal-date">Filter entfernen</button>' +
                '<button type="button" class="btn btn-sm" id="btn-add-for-cal-date">+ Termin an diesem Tag</button>' +
              '</div>'
            : '') +
          listHtml +
        '</section>' +

        '<aside class="panel" aria-label="Monatskalender">' +
          renderMiniCalendar() +
        '</aside>' +
      '</div>';

    bindAgendaEvents(container);
  }

  function renderAgendaPill(kind, value, label) {
    const active = kind === 'status' ? ui.agendaStatusFilter === value : ui.agendaTypeFilter === value;
    return (
      '<button type="button" class="filter-pill' + (active ? ' active' : '') + '" data-agenda-' + kind + '="' + value + '">' +
        escapeHtml(label) +
      '</button>'
    );
  }

  function renderMiniCalendar() {
    const year = ui.calendarYear;
    const month = ui.calendarMonth;
    const monthNames = [
      'Jänner', 'Februar', 'März', 'April', 'Mai', 'Juni',
      'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'
    ];
    const firstDay = new Date(year, month, 1);
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    // Montag = 0 .. Sonntag = 6
    const startOffset = (firstDay.getDay() + 6) % 7;
    const todayStr = todayIso();

    // Events pro Tag mappen
    const dayMap = {};
    state.events.forEach(function (ev) {
      if (!ev.date || ev.done) return;
      if (!dayMap[ev.date]) dayMap[ev.date] = [];
      dayMap[ev.date].push(getEventTypeMeta(ev.type).category);
    });

    let cellsHtml = '';
    for (let i = 0; i < startOffset; i++) {
      cellsHtml += '<span class="cal-day empty" aria-hidden="true"></span>';
    }

    for (let day = 1; day <= daysInMonth; day++) {
      const iso = year + '-' + String(month + 1).padStart(2, '0') + '-' + String(day).padStart(2, '0');
      const isToday = iso === todayStr;
      const isSelected = iso === ui.selectedCalendarDate;
      const cats = dayMap[iso] || [];
      const dotsHtml = cats.slice(0, 3).map(function (c) {
        return '<span class="cal-dot ' + (c === 'exam' ? 'exam' : '') + '"></span>';
      }).join('');

      cellsHtml +=
        '<button type="button" class="cal-day' + (isToday ? ' is-today' : '') + (isSelected ? ' is-selected' : '') + '" data-cal-date="' + iso + '" title="' + formatDateDe(iso) + '">' +
          '<span>' + day + '</span>' +
          '<span class="cal-dot-row">' + dotsHtml + '</span>' +
        '</button>';
    }

    return (
      '<div class="calendar-header">' +
        '<button type="button" class="btn btn-icon btn-ghost" id="cal-prev" aria-label="Vorheriger Monat">‹</button>' +
        '<span class="calendar-month">' + monthNames[month] + ' ' + year + '</span>' +
        '<button type="button" class="btn btn-icon btn-ghost" id="cal-next" aria-label="Nächster Monat">›</button>' +
      '</div>' +
      '<div class="calendar-weekdays">' +
        '<span>Mo</span><span>Di</span><span>Mi</span><span>Do</span><span>Fr</span><span>Sa</span><span>So</span>' +
      '</div>' +
      '<div class="calendar-days">' + cellsHtml + '</div>' +
      '<div style="display:flex;align-items:center;justify-content:space-between;margin-top:14px;padding-top:12px;border-top:1px solid var(--border-subtle);font-size:0.74rem;color:var(--text-secondary)">' +
        '<div style="display:flex;gap:10px">' +
          '<span style="display:inline-flex;align-items:center;gap:4px"><span class="cal-dot exam"></span> Prüfung</span>' +
          '<span style="display:inline-flex;align-items:center;gap:4px"><span class="cal-dot"></span> Abgabe/To-Do</span>' +
        '</div>' +
        '<button type="button" class="btn btn-sm btn-ghost" id="cal-today">Heute</button>' +
      '</div>'
    );
  }

  function bindAgendaEvents(container) {
    const newBtn = container.querySelector('#btn-new-event');
    if (newBtn) newBtn.addEventListener('click', function () { openEventModal(null, ui.selectedCalendarDate); });

    const emptyAdd = container.querySelector('#agenda-empty-add');
    if (emptyAdd) emptyAdd.addEventListener('click', function () { openEventModal(null, ui.selectedCalendarDate); });

    const addForDate = container.querySelector('#btn-add-for-cal-date');
    if (addForDate) addForDate.addEventListener('click', function () { openEventModal(null, ui.selectedCalendarDate); });

    const clearDate = container.querySelector('#btn-clear-cal-date');
    if (clearDate) {
      clearDate.addEventListener('click', function () {
        ui.selectedCalendarDate = null;
        render();
      });
    }

    container.querySelectorAll('[data-agenda-status]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        ui.agendaStatusFilter = btn.getAttribute('data-agenda-status');
        render();
      });
    });

    container.querySelectorAll('[data-agenda-type]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        ui.agendaTypeFilter = btn.getAttribute('data-agenda-type');
        render();
      });
    });

    const subjFilter = container.querySelector('#agenda-subject-filter');
    if (subjFilter) {
      subjFilter.addEventListener('change', function () {
        ui.agendaSubjectFilter = subjFilter.value;
        render();
      });
    }

    container.querySelectorAll('[data-toggle-event]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        toggleEventDone(btn.getAttribute('data-toggle-event'));
      });
    });

    container.querySelectorAll('[data-edit-event]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const ev = state.events.find(function (e) { return e.id === btn.getAttribute('data-edit-event'); });
        if (ev) openEventModal(ev);
      });
    });

    container.querySelectorAll('[data-delete-event]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const id = btn.getAttribute('data-delete-event');
        state.events = state.events.filter(function (e) { return e.id !== id; });
        persist();
        render();
        showToast('Termin entfernt.', 'good');
      });
    });

    // Calendar navigation
    const prevBtn = container.querySelector('#cal-prev');
    if (prevBtn) {
      prevBtn.addEventListener('click', function () {
        ui.calendarMonth--;
        if (ui.calendarMonth < 0) {
          ui.calendarMonth = 11;
          ui.calendarYear--;
        }
        render();
      });
    }

    const nextBtn = container.querySelector('#cal-next');
    if (nextBtn) {
      nextBtn.addEventListener('click', function () {
        ui.calendarMonth++;
        if (ui.calendarMonth > 11) {
          ui.calendarMonth = 0;
          ui.calendarYear++;
        }
        render();
      });
    }

    const todayBtn = container.querySelector('#cal-today');
    if (todayBtn) {
      todayBtn.addEventListener('click', function () {
        const now = new Date();
        ui.calendarYear = now.getFullYear();
        ui.calendarMonth = now.getMonth();
        ui.selectedCalendarDate = null;
        render();
      });
    }

    container.querySelectorAll('[data-cal-date]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const iso = btn.getAttribute('data-cal-date');
        ui.selectedCalendarDate = ui.selectedCalendarDate === iso ? null : iso;
        render();
      });
    });
  }

  function toggleEventDone(eventId) {
    const ev = state.events.find(function (e) { return e.id === eventId; });
    if (!ev) return;
    ev.done = !ev.done;
    persist();
    render();
    showToast(ev.done ? 'Als erledigt markiert.' : 'Wieder als offen markiert.', 'good');
  }

  // =========================================================================
  // MODAL: TERMIN / TO-DO ERSTELLEN & BEARBEITEN
  // =========================================================================

  function openEventModal(existingEvent, presetDate) {
    const isEdit = Boolean(existingEvent);
    const titleVal = existingEvent ? existingEvent.title : '';
    const typeVal = existingEvent ? existingEvent.type : 'PLF';
    const subjVal = existingEvent ? existingEvent.subjectId : (ui.activeSubjectId || '');
    const dateVal = existingEvent ? existingEvent.date : (presetDate || todayIso());
    const timeVal = existingEvent ? existingEvent.time : '';
    const noteVal = existingEvent ? existingEvent.note : '';

    const html =
      '<form id="modal-event-form">' +
        '<div class="form-grid">' +
          '<div class="form-field full">' +
            '<label class="form-label" for="ev-title">Titel</label>' +
            '<input type="text" id="ev-title" class="form-input" required placeholder="z. B. 2. POS PLF — Vererbung &amp; Interfaces" value="' + escapeHtml(titleVal) + '">' +
          '</div>' +
          '<div class="form-field">' +
            '<label class="form-label" for="ev-type">Typ</label>' +
            '<select id="ev-type" class="form-select">' +
              EVENT_TYPES.map(function (t) {
                return '<option value="' + escapeHtml(t.id) + '"' + (t.id === typeVal ? ' selected' : '') + '>' + escapeHtml(t.label) + '</option>';
              }).join('') +
            '</select>' +
          '</div>' +
          '<div class="form-field">' +
            '<label class="form-label" for="ev-subject">Fach-Zuordnung</label>' +
            '<select id="ev-subject" class="form-select">' +
              '<option value="">Allgemein / Sonstiges</option>' +
              state.subjects.map(function (s) {
                return '<option value="' + escapeHtml(s.id) + '"' + (s.id === subjVal ? ' selected' : '') + '>' + escapeHtml(s.code + ' — ' + s.name) + '</option>';
              }).join('') +
            '</select>' +
          '</div>' +
          '<div class="form-field">' +
            '<label class="form-label" for="ev-date">Datum</label>' +
            '<input type="date" id="ev-date" class="form-input mono" value="' + escapeHtml(dateVal) + '">' +
          '</div>' +
          '<div class="form-field">' +
            '<label class="form-label" for="ev-time">Uhrzeit (optional)</label>' +
            '<input type="time" id="ev-time" class="form-input mono" value="' + escapeHtml(timeVal) + '">' +
          '</div>' +
          '<div class="form-field full">' +
            '<label class="form-label" for="ev-note">Notiz / Stoffumfang (optional)</label>' +
            '<textarea id="ev-note" class="form-textarea" placeholder="Stoffgebiete, Raum, Abgabehinweise...">' + escapeHtml(noteVal) + '</textarea>' +
          '</div>' +
        '</div>' +
        '<div class="modal-footer">' +
          '<button type="button" class="btn btn-ghost" data-close-modal>Abbrechen</button>' +
          '<button type="submit" class="btn btn-primary">' + (isEdit ? 'Speichern' : 'Termin anlegen') + '</button>' +
        '</div>' +
      '</form>';

    openModal(isEdit ? 'Termin bearbeiten' : 'Neuer Termin / To-Do', html, function (bodyEl) {
      const form = bodyEl.querySelector('#modal-event-form');
      bodyEl.querySelector('[data-close-modal]').addEventListener('click', closeModal);
      form.querySelector('#ev-title').focus();

      form.addEventListener('submit', function (e) {
        e.preventDefault();
        const title = form.querySelector('#ev-title').value.trim();
        if (!title) {
          showToast('Bitte einen Titel eingeben.', 'critical');
          return;
        }
        const data = {
          title: title,
          type: form.querySelector('#ev-type').value,
          subjectId: form.querySelector('#ev-subject').value,
          date: form.querySelector('#ev-date').value,
          time: form.querySelector('#ev-time').value,
          note: form.querySelector('#ev-note').value.trim()
        };

        if (isEdit) {
          Object.assign(existingEvent, data);
          showToast('Termin aktualisiert.', 'good');
        } else {
          state.events.push(
            Object.assign(
              {
                id: Storage.generateId('ev'),
                done: false,
                createdAt: new Date().toISOString()
              },
              data
            )
          );
          showToast('Termin erstellt.', 'good');
        }
        persist();
        closeModal();
        render();
      });
    });
  }

  // =========================================================================
  // MODAL: NEUES FACH HINZUFÜGEN
  // =========================================================================

  function openAddSubjectModal() {
    const html =
      '<form id="modal-add-subject-form">' +
        '<div class="form-grid">' +
          '<div class="form-field">' +
            '<label class="form-label" for="new-subj-code">Kürzel</label>' +
            '<input type="text" id="new-subj-code" class="form-input mono" required maxlength="8" placeholder="z. B. SEW">' +
          '</div>' +
          '<div class="form-field">' +
            '<label class="form-label" for="new-subj-mode">Bewertungsmodus</label>' +
            '<select id="new-subj-mode" class="form-select">' +
              '<option value="weighted">Gewichtete Kategorien (Standard)</option>' +
              '<option value="percentage">Prozentbewertung 0–100 % (wie NSCS)</option>' +
              '<option value="combo">Kombi-Fach (2 Teilfächer)</option>' +
              '<option value="fixed">Fixiert auf Standardnote (wie RK/BSP)</option>' +
              '<option value="choice">Wunschnote / Selbstwahl (wie GD)</option>' +
            '</select>' +
          '</div>' +
          '<div class="form-field full">' +
            '<label class="form-label" for="new-subj-name">Fachname</label>' +
            '<input type="text" id="new-subj-name" class="form-input" required placeholder="z. B. Softwareentwicklung Freifach">' +
          '</div>' +
          '<div class="form-field full" id="new-subj-weighted-box">' +
            '<label class="form-label">Gewichtungskategorien (Summe idealerweise 100 %)</label>' +
            '<div id="new-subj-cats">' +
              renderCategoryEditorRow('PLF / Tests', 70, 4) +
              renderCategoryEditorRow('Mitarbeit / HÜ', 30, '') +
            '</div>' +
            '<button type="button" class="btn btn-sm btn-ghost" id="btn-add-new-cat" style="align-self:flex-start;margin-top:4px">+ Weitere Kategorie</button>' +
          '</div>' +
          '<div class="form-field full" id="new-subj-combo-box" style="display:none">' +
            '<div class="form-grid">' +
              '<div class="form-field">' +
                '<label class="form-label" for="combo-p1">Teilfach 1</label>' +
                '<input type="text" id="combo-p1" class="form-input" value="Teilfach A">' +
              '</div>' +
              '<div class="form-field">' +
                '<label class="form-label" for="combo-p2">Teilfach 2</label>' +
                '<input type="text" id="combo-p2" class="form-input" value="Teilfach B">' +
              '</div>' +
            '</div>' +
          '</div>' +
        '</div>' +
        '<div class="modal-footer">' +
          '<button type="button" class="btn btn-ghost" data-close-modal>Abbrechen</button>' +
          '<button type="submit" class="btn btn-primary">Fach anlegen</button>' +
        '</div>' +
      '</form>';

    openModal('Neues Fach hinzufügen', html, function (bodyEl) {
      const form = bodyEl.querySelector('#modal-add-subject-form');
      const modeSel = form.querySelector('#new-subj-mode');
      const weightedBox = form.querySelector('#new-subj-weighted-box');
      const comboBox = form.querySelector('#new-subj-combo-box');
      const catsWrap = form.querySelector('#new-subj-cats');

      bodyEl.querySelector('[data-close-modal]').addEventListener('click', closeModal);

      modeSel.addEventListener('change', function () {
        weightedBox.style.display = modeSel.value === 'weighted' ? 'flex' : 'none';
        comboBox.style.display = modeSel.value === 'combo' ? 'flex' : 'none';
      });

      form.querySelector('#btn-add-new-cat').addEventListener('click', function () {
        const div = document.createElement('div');
        div.innerHTML = renderCategoryEditorRow('Kategorie', 20, '');
        catsWrap.appendChild(div.firstElementChild);
        bindRemoveCatButtons(catsWrap);
      });
      bindRemoveCatButtons(catsWrap);

      form.addEventListener('submit', function (e) {
        e.preventDefault();
        const code = form.querySelector('#new-subj-code').value.trim().toUpperCase();
        const name = form.querySelector('#new-subj-name').value.trim();
        const mode = modeSel.value;

        if (!code || !name) {
          showToast('Bitte Kürzel und Fachname angeben.', 'critical');
          return;
        }

        const newSubj = {
          id: Storage.generateId('subj'),
          code: code,
          name: name,
          mode: mode,
          description: '',
          entries: []
        };

        if (mode === 'weighted') {
          const categories = readCategoryEditorRows(catsWrap);
          if (categories.length === 0) {
            showToast('Mindestens eine Kategorie mit Gewichtung > 0 erforderlich.', 'critical');
            return;
          }
          newSubj.categories = categories;
          newSubj.description = categories.map(function (c) { return c.weight + ' % ' + c.name; }).join(' · ');
        } else if (mode === 'percentage') {
          newSubj.thresholds = Object.assign({}, DEFAULT_NSCS_THRESHOLDS);
          newSubj.description = '100 % Protokolle (Prozentbewertung 0–100 %)';
        } else if (mode === 'combo') {
          const p1 = form.querySelector('#combo-p1').value.trim() || 'Teilfach A';
          const p2 = form.querySelector('#combo-p2').value.trim() || 'Teilfach B';
          newSubj.parts = [
            {
              id: 'part_a',
              code: p1.slice(0, 3).toUpperCase(),
              name: p1,
              weight: 50,
              categories: [
                { id: 'tests', name: 'Tests', weight: 70, planned: 4, types: ['Test', 'SMÜ'] },
                { id: 'mitarbeit', name: 'Mitarbeit', weight: 30, planned: null, types: ['Mitarbeit', 'Referat'] }
              ]
            },
            {
              id: 'part_b',
              code: p2.slice(0, 3).toUpperCase(),
              name: p2,
              weight: 50,
              categories: [
                { id: 'tests', name: 'Tests', weight: 70, planned: 4, types: ['Test', 'SMÜ'] },
                { id: 'mitarbeit', name: 'Mitarbeit', weight: 30, planned: null, types: ['Mitarbeit', 'Referat'] }
              ]
            }
          ];
          newSubj.description = 'Kombi-Fach: ' + p1 + ' + ' + p2;
        } else if (mode === 'fixed') {
          newSubj.defaultGrade = 1;
          newSubj.overrideGrade = null;
          newSubj.note = '';
          newSubj.description = 'Standardmäßig fix auf Note 1 (manuell überschreibbar)';
        } else if (mode === 'choice') {
          newSubj.selectedGrade = null;
          newSubj.note = '';
          newSubj.description = 'Wunschnote / Selbstwahl (1–5 direkt wählbar)';
        }

        state.subjects.push(newSubj);
        persist();
        closeModal();
        render();
        showToast('Fach "' + name + '" hinzugefügt.', 'good');
      });
    });
  }

  function renderCategoryEditorRow(name, weight, planned, catId) {
    return (
      '<div class="rule-cat-row" data-cat-id="' + escapeHtml(catId || '') + '">' +
        '<input type="text" class="form-input" data-cat-name placeholder="Kategorie" value="' + escapeHtml(name) + '">' +
        '<input type="number" class="form-input mono" data-cat-weight min="1" max="100" placeholder="%" value="' + escapeHtml(weight) + '" title="Gewichtung in %">' +
        '<input type="number" class="form-input mono" data-cat-planned min="0" max="30" placeholder="Gepl." value="' + escapeHtml(planned !== null && planned !== undefined ? planned : '') + '" title="Geplante Anzahl (optional)">' +
        '<button type="button" class="btn btn-icon btn-ghost" data-remove-cat title="Kategorie entfernen" aria-label="Kategorie entfernen">×</button>' +
      '</div>'
    );
  }

  function bindRemoveCatButtons(container) {
    container.querySelectorAll('[data-remove-cat]').forEach(function (btn) {
      btn.onclick = function () {
        if (container.querySelectorAll('.rule-cat-row').length <= 1) {
          showToast('Mindestens eine Kategorie muss bestehen bleiben.', 'critical');
          return;
        }
        btn.closest('.rule-cat-row').remove();
      };
    });
  }

  function readCategoryEditorRows(container, existingCategories) {
    const rows = Array.from(container.querySelectorAll('.rule-cat-row'));
    return rows
      .map(function (row) {
        const existingId = row.getAttribute('data-cat-id');
        const old = existingCategories ? existingCategories.find(function (c) { return c.id === existingId; }) : null;
        const name = row.querySelector('[data-cat-name]').value.trim();
        const weight = Number(row.querySelector('[data-cat-weight]').value);
        const plannedRaw = row.querySelector('[data-cat-planned]').value;
        const planned = plannedRaw !== '' ? Number(plannedRaw) : null;

        if (!name || Number.isNaN(weight) || weight <= 0) return null;

        return Object.assign({}, old || {}, {
          id: existingId || Storage.generateId('cat'),
          name: name,
          weight: weight,
          planned: planned,
          types: old && Array.isArray(old.types) ? old.types : ['PLF', 'Test', 'SA', 'HÜ', 'Mitarbeit', 'Protokoll']
        });
      })
      .filter(Boolean);
  }

  // =========================================================================
  // MODAL: FACH-REGELN ANPASSEN (GEWICHTUNG / SCHWELLENWERTE / LÖSCHEN)
  // =========================================================================

  function openEditRulesModal(subject) {
    let specificHtml = '';
    const t = subject.thresholds || DEFAULT_NSCS_THRESHOLDS;
    const thresholdFieldsHtml =
      '<div class="form-grid">' +
        '<div class="form-field"><label class="form-label" for="th-1">Note 1 ab (%)</label><input type="number" id="th-1" class="form-input mono" min="1" max="100" value="' + t.grade1 + '"></div>' +
        '<div class="form-field"><label class="form-label" for="th-2">Note 2 ab (%)</label><input type="number" id="th-2" class="form-input mono" min="1" max="100" value="' + t.grade2 + '"></div>' +
        '<div class="form-field"><label class="form-label" for="th-3">Note 3 ab (%)</label><input type="number" id="th-3" class="form-input mono" min="1" max="100" value="' + t.grade3 + '"></div>' +
        '<div class="form-field"><label class="form-label" for="th-4">Note 4 ab (%)</label><input type="number" id="th-4" class="form-input mono" min="1" max="100" value="' + t.grade4 + '"></div>' +
      '</div>';

    if (subject.mode === 'weighted') {
      specificHtml =
        '<div class="form-field full">' +
          '<label class="form-label">Kategorien (Name · Gewicht % · Geplant)</label>' +
          '<div id="edit-rule-cats">' +
            subject.categories.map(function (c) {
              return renderCategoryEditorRow(c.name, c.weight, c.planned, c.id);
            }).join('') +
          '</div>' +
          '<button type="button" class="btn btn-sm btn-ghost" id="btn-edit-add-cat" style="align-self:flex-start;margin-top:4px">+ Kategorie hinzufügen</button>' +
        '</div>' +
        '<details class="form-field full" style="padding:10px 12px;border-radius:8px;background:var(--bg-elevated);border:1px solid var(--border-subtle)">' +
          '<summary class="form-label" style="cursor:pointer">Prozent-Notenschlüssel für Prozent-Einträge anpassen</summary>' +
          '<div style="margin-top:10px">' + thresholdFieldsHtml + '</div>' +
        '</details>';
    } else if (subject.mode === 'percentage') {
      specificHtml =
        '<div class="form-field full">' +
          '<label class="form-label">Noten-Schwellenwerte (Mindestprozent für Note 1–4)</label>' +
          thresholdFieldsHtml +
          '<span class="form-hint">Unterhalb der Grenze für Note 4 wird automatisch Note 5 vergeben.</span>' +
        '</div>';
    } else if (subject.mode === 'combo') {
      specificHtml = subject.parts.map(function (part, idx) {
        return (
          '<div class="form-field full" style="padding:12px;border-radius:8px;background:var(--bg-elevated);border:1px solid var(--border-subtle)">' +
            '<div class="form-grid" style="margin-bottom:8px">' +
              '<div class="form-field">' +
                '<label class="form-label">Teilfach ' + (idx + 1) + ' Name</label>' +
                '<input type="text" class="form-input" data-part-name="' + escapeHtml(part.id) + '" value="' + escapeHtml(part.name) + '">' +
              '</div>' +
              '<div class="form-field">' +
                '<label class="form-label">Anteil an Jahresnote (%)</label>' +
                '<input type="number" class="form-input mono" data-part-weight="' + escapeHtml(part.id) + '" min="1" max="100" value="' + part.weight + '">' +
              '</div>' +
            '</div>' +
            '<label class="form-label" style="margin-bottom:4px">Kategorien in ' + escapeHtml(part.name) + '</label>' +
            '<div data-part-cats="' + escapeHtml(part.id) + '">' +
              part.categories.map(function (c) {
                return renderCategoryEditorRow(c.name, c.weight, c.planned, c.id);
              }).join('') +
            '</div>' +
          '</div>'
        );
      }).join('') +
      '<details class="form-field full" style="padding:10px 12px;border-radius:8px;background:var(--bg-elevated);border:1px solid var(--border-subtle)">' +
        '<summary class="form-label" style="cursor:pointer">Prozent-Notenschlüssel für Prozent-Einträge anpassen</summary>' +
        '<div style="margin-top:10px">' + thresholdFieldsHtml + '</div>' +
      '</details>';
    } else if (subject.mode === 'fixed') {
      specificHtml =
        '<div class="form-field full">' +
          '<label class="form-label" for="edit-fixed-default">Standardnote</label>' +
          '<select id="edit-fixed-default" class="form-select">' +
            [1, 2, 3, 4, 5].map(function (n) {
              return '<option value="' + n + '"' + (subject.defaultGrade === n ? ' selected' : '') + '>Note ' + n + '</option>';
            }).join('') +
          '</select>' +
        '</div>';
    }

    const html =
      '<form id="modal-edit-rules-form">' +
        '<div class="form-grid">' +
          '<div class="form-field">' +
            '<label class="form-label" for="edit-subj-code">Kürzel</label>' +
            '<input type="text" id="edit-subj-code" class="form-input mono" required maxlength="8" value="' + escapeHtml(subject.code) + '">' +
          '</div>' +
          '<div class="form-field">' +
            '<label class="form-label" for="edit-subj-name">Fachname</label>' +
            '<input type="text" id="edit-subj-name" class="form-input" required value="' + escapeHtml(subject.name) + '">' +
          '</div>' +
          specificHtml +
        '</div>' +
        '<div class="modal-footer" style="justify-content:space-between">' +
          '<button type="button" class="btn btn-danger btn-sm" id="btn-delete-subject">Fach löschen</button>' +
          '<div style="display:flex;gap:8px">' +
            '<button type="button" class="btn btn-ghost" data-close-modal>Abbrechen</button>' +
            '<button type="submit" class="btn btn-primary">Regeln speichern</button>' +
          '</div>' +
        '</div>' +
      '</form>';

    openModal('Regeln anpassen — ' + subject.code, html, function (bodyEl) {
      const form = bodyEl.querySelector('#modal-edit-rules-form');
      bodyEl.querySelector('[data-close-modal]').addEventListener('click', closeModal);

      if (subject.mode === 'weighted') {
        const catsWrap = form.querySelector('#edit-rule-cats');
        bindRemoveCatButtons(catsWrap);
        form.querySelector('#btn-edit-add-cat').addEventListener('click', function () {
          const div = document.createElement('div');
          div.innerHTML = renderCategoryEditorRow('Neue Kategorie', 20, '');
          catsWrap.appendChild(div.firstElementChild);
          bindRemoveCatButtons(catsWrap);
        });
      } else if (subject.mode === 'combo') {
        form.querySelectorAll('[data-part-cats]').forEach(function (wrap) {
          bindRemoveCatButtons(wrap);
        });
      }

      form.querySelector('#btn-delete-subject').addEventListener('click', function () {
        if (state.subjects.length <= 1) {
          showToast('Das letzte Fach kann nicht gelöscht werden.', 'critical');
          return;
        }
        state.subjects = state.subjects.filter(function (s) { return s.id !== subject.id; });
        persist();
        closeModal();
        navigateTo('dashboard');
        showToast('Fach "' + subject.name + '" gelöscht.', 'good');
      });

      form.addEventListener('submit', function (e) {
        e.preventDefault();
        const newCode = form.querySelector('#edit-subj-code').value.trim().toUpperCase();
        const newName = form.querySelector('#edit-subj-name').value.trim();
        if (!newCode || !newName) {
          showToast('Kürzel und Name dürfen nicht leer sein.', 'critical');
          return;
        }

        // Schwellenwerte prüfen, falls vorhanden
        const th1El = form.querySelector('#th-1');
        let parsedThresholds = null;
        if (th1El) {
          const g1 = Number(th1El.value);
          const g2 = Number(form.querySelector('#th-2').value);
          const g3 = Number(form.querySelector('#th-3').value);
          const g4 = Number(form.querySelector('#th-4').value);
          if (!(g1 > g2 && g2 > g3 && g3 > g4 && g4 > 0 && g1 <= 100)) {
            showToast('Schwellenwerte müssen streng absteigend sein (z. B. 90 > 80 > 65 > 50).', 'critical');
            return;
          }
          parsedThresholds = { grade1: g1, grade2: g2, grade3: g3, grade4: g4 };
        }

        if (subject.mode === 'weighted') {
          const cats = readCategoryEditorRows(form.querySelector('#edit-rule-cats'), subject.categories);
          if (cats.length === 0) {
            showToast('Mindestens eine gültige Kategorie erforderlich.', 'critical');
            return;
          }
          subject.categories = cats;
          if (parsedThresholds) subject.thresholds = parsedThresholds;
          subject.description = cats.map(function (c) {
            return c.weight + ' % ' + c.name + (c.planned ? ' (geplant: ' + c.planned + ')' : '');
          }).join(' · ');
        } else if (subject.mode === 'percentage') {
          subject.thresholds = parsedThresholds;
        } else if (subject.mode === 'combo') {
          subject.parts.forEach(function (part) {
            const pName = form.querySelector('[data-part-name="' + part.id + '"]').value.trim();
            const pWeight = Number(form.querySelector('[data-part-weight="' + part.id + '"]').value);
            const pCats = readCategoryEditorRows(form.querySelector('[data-part-cats="' + part.id + '"]'), part.categories);
            if (pName) part.name = pName;
            if (!Number.isNaN(pWeight) && pWeight > 0) part.weight = pWeight;
            if (pCats.length > 0) part.categories = pCats;
          });
          if (parsedThresholds) subject.thresholds = parsedThresholds;
          subject.description = 'Kombi-Fach: ' + subject.parts.map(function (p) { return p.name; }).join(' + ');
        } else if (subject.mode === 'fixed') {
          subject.defaultGrade = Number(form.querySelector('#edit-fixed-default').value) || 1;
        }

        subject.code = newCode;
        subject.name = newName;
        persist();
        closeModal();
        render();
        showToast('Regeln für ' + subject.code + ' gespeichert.', 'good');
      });
    });
  }

  // =========================================================================
  // MODAL: AUF STANDARDWERTE ZURÜCKSETZEN
  // =========================================================================

  function openResetConfirmModal() {
    const html =
      '<p style="margin:0 0 12px;color:var(--text-secondary)">Möchtest du wirklich alle gespeicherten Noten, Termine und benutzerdefinierten Fächer löschen und die <strong>16 vorkonfigurierten HTL-Fächer</strong> wiederherstellen?</p>' +
      '<p style="margin:0;font-size:0.82rem;color:var(--text-muted)">Tipp: Nutze vorher den Button „JSON-Export (Backup)“, um deine Daten zu sichern.</p>' +
      '<div class="modal-footer">' +
        '<button type="button" class="btn btn-ghost" data-close-modal>Abbrechen</button>' +
        '<button type="button" class="btn btn-danger" id="btn-confirm-reset">Ja, zurücksetzen</button>' +
      '</div>';

    openModal('Auf Standardwerte zurücksetzen', html, function (bodyEl) {
      bodyEl.querySelector('[data-close-modal]').addEventListener('click', closeModal);
      bodyEl.querySelector('#btn-confirm-reset').addEventListener('click', function () {
        state = Storage.resetToDefaults();
        closeModal();
        navigateTo('dashboard');
        showToast('Alle Daten auf Standardwerte zurückgesetzt.', 'good');
      });
    });
  }

  // =========================================================================
  // Globale Event-Listener & Initialisierung
  // =========================================================================

  function bindGlobalEvents() {
    // Navigation buttons (Desktop + Mobile)
    document.querySelectorAll('[data-nav]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        navigateTo(btn.getAttribute('data-nav'));
      });
    });

    // Global toolbar actions
    document.querySelectorAll('[data-action="toggle-theme"]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        applyTheme(currentTheme === 'dark' ? 'light' : 'dark');
      });
    });

    document.querySelectorAll('[data-action="export-json"]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        Storage.exportToJson(state);
        showToast('JSON-Backup wurde heruntergeladen.', 'good');
      });
    });

    const importInput = document.getElementById('json-import-input');
    document.querySelectorAll('[data-action="import-json"]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        if (importInput) {
          importInput.value = '';
          importInput.click();
        }
      });
    });

    if (importInput) {
      importInput.addEventListener('change', function () {
        const file = importInput.files && importInput.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = function () {
          try {
            state = Storage.importFromJsonText(String(reader.result));
            updateSidebarBadges();
            navigateTo('dashboard');
            showToast('Backup erfolgreich importiert (' + state.subjects.length + ' Fächer).', 'good');
          } catch (err) {
            showToast('Import fehlgeschlagen: ' + (err.message || 'Ungültige JSON-Datei.'), 'critical');
          }
        };
        reader.readAsText(file);
      });
    }

    document.querySelectorAll('[data-action="reset-defaults"]').forEach(function (btn) {
      btn.addEventListener('click', openResetConfirmModal);
    });

    // Modal schließen
    const closeBtn = document.getElementById('modal-close-btn');
    if (closeBtn) closeBtn.addEventListener('click', closeModal);

    const backdrop = document.getElementById('modal-backdrop');
    if (backdrop) {
      backdrop.addEventListener('click', function (e) {
        if (e.target === backdrop) closeModal();
      });
    }

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        closeModal();
      }
    });
  }

  function init() {
    state = Storage.loadState();
    applyTheme(Storage.loadTheme());
    bindGlobalEvents();
    updateSidebarBadges();
    render();
  }

  document.addEventListener('DOMContentLoaded', init);
})(window);
