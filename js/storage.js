/**
 * Datenspeicherung über localStorage sowie JSON-Export, JSON-Import und Reset.
 */
(function (global) {
  'use strict';

  const STORAGE_KEY = 'htl_notentracker_state_v1';
  const THEME_KEY = 'htl_notentracker_theme';

  function loadState() {
    try {
      const raw = global.localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        const fresh = global.HTLDefaults.createDefaultState();
        saveState(fresh);
        return fresh;
      }
      const parsed = JSON.parse(raw);
      return sanitizeState(parsed);
    } catch (err) {
      console.warn('Fehler beim Laden aus localStorage, verwende Standardwerte:', err);
      return global.HTLDefaults.createDefaultState();
    }
  }

  function saveState(state) {
    try {
      const payload = Object.assign({}, state, {
        version: global.HTLDefaults.STORAGE_VERSION,
        updatedAt: new Date().toISOString()
      });
      global.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
      return true;
    } catch (err) {
      console.error('Speichern in localStorage fehlgeschlagen:', err);
      return false;
    }
  }

  function sanitizeState(candidate) {
    if (!candidate || typeof candidate !== 'object' || !Array.isArray(candidate.subjects)) {
      throw new Error('Ungültiges Backup-Format: Fächerliste fehlt.');
    }

    const validModes = ['weighted', 'percentage', 'combo', 'fixed', 'choice'];
    const subjects = candidate.subjects
      .filter(function (s) {
        return s && typeof s === 'object' && typeof s.id === 'string' && typeof s.name === 'string';
      })
      .map(function (s) {
        const mode = validModes.includes(s.mode) ? s.mode : 'weighted';
        const base = {
          id: String(s.id).trim(),
          code: String(s.code || s.name.slice(0, 4)).trim().toUpperCase(),
          name: String(s.name).trim(),
          mode: mode,
          description: typeof s.description === 'string' ? s.description : '',
          entries: Array.isArray(s.entries) ? s.entries.map(sanitizeEntry) : []
        };

        if (mode === 'weighted') {
          base.categories = Array.isArray(s.categories) && s.categories.length > 0
            ? s.categories.map(sanitizeCategory)
            : [{ id: 'allgemein', name: 'Leistungen', weight: 100, planned: null, types: ['Test', 'PLF', 'Mitarbeit'] }];
          if (s.thresholds && typeof s.thresholds === 'object') {
            base.thresholds = {
              grade1: Number(s.thresholds.grade1) || 90,
              grade2: Number(s.thresholds.grade2) || 80,
              grade3: Number(s.thresholds.grade3) || 65,
              grade4: Number(s.thresholds.grade4) || 50
            };
          }
        } else if (mode === 'percentage') {
          const t = s.thresholds || global.HTLDefaults.DEFAULT_NSCS_THRESHOLDS;
          base.thresholds = {
            grade1: Number(t.grade1) || 90,
            grade2: Number(t.grade2) || 80,
            grade3: Number(t.grade3) || 65,
            grade4: Number(t.grade4) || 50
          };
        } else if (mode === 'combo') {
          base.parts = Array.isArray(s.parts) && s.parts.length > 0
            ? s.parts.map(function (p) {
                return {
                  id: String(p.id),
                  code: String(p.code || p.name.slice(0, 3)).toUpperCase(),
                  name: String(p.name),
                  weight: Number(p.weight) || 50,
                  categories: Array.isArray(p.categories) && p.categories.length > 0
                    ? p.categories.map(sanitizeCategory)
                    : [{ id: 'tests', name: 'Tests', weight: 70, planned: 4, types: ['Test'] },
                       { id: 'mitarbeit', name: 'Mitarbeit', weight: 30, planned: null, types: ['Mitarbeit'] }]
                };
              })
            : [];
          if (s.thresholds && typeof s.thresholds === 'object') {
            base.thresholds = {
              grade1: Number(s.thresholds.grade1) || 90,
              grade2: Number(s.thresholds.grade2) || 80,
              grade3: Number(s.thresholds.grade3) || 65,
              grade4: Number(s.thresholds.grade4) || 50
            };
          }
        } else if (mode === 'fixed') {
          base.defaultGrade = Number(s.defaultGrade) || 1;
          base.overrideGrade = s.overrideGrade !== null && s.overrideGrade !== undefined && s.overrideGrade !== ''
            ? Number(s.overrideGrade)
            : null;
          base.note = typeof s.note === 'string' ? s.note : '';
        } else if (mode === 'choice') {
          base.selectedGrade = s.selectedGrade !== null && s.selectedGrade !== undefined && s.selectedGrade !== ''
            ? Number(s.selectedGrade)
            : null;
          base.note = typeof s.note === 'string' ? s.note : '';
        }

        return base;
      });

    if (subjects.length === 0) {
      throw new Error('Ungültiges Backup: Keine gültigen Fächer gefunden.');
    }

    const events = Array.isArray(candidate.events)
      ? candidate.events
          .filter(function (ev) {
            return ev && typeof ev === 'object' && typeof ev.title === 'string';
          })
          .map(function (ev) {
            return {
              id: String(ev.id || generateId('ev')),
              title: String(ev.title).trim(),
              type: String(ev.type || 'Todo'),
              subjectId: ev.subjectId ? String(ev.subjectId) : '',
              date: typeof ev.date === 'string' ? ev.date : '',
              time: typeof ev.time === 'string' ? ev.time : '',
              note: typeof ev.note === 'string' ? ev.note : '',
              done: Boolean(ev.done),
              createdAt: ev.createdAt || new Date().toISOString()
            };
          })
      : [];

    const manualFives =
      candidate.manualFives !== undefined && candidate.manualFives !== null && !Number.isNaN(Number(candidate.manualFives))
        ? Math.max(0, Math.floor(Number(candidate.manualFives)))
        : 0;

    return {
      version: global.HTLDefaults.STORAGE_VERSION,
      updatedAt: candidate.updatedAt || new Date().toISOString(),
      subjects: subjects,
      events: events,
      manualFives: manualFives
    };
  }

  function sanitizeCategory(cat) {
    return {
      id: String(cat.id || generateId('cat')),
      name: String(cat.name || 'Kategorie'),
      weight: Number(cat.weight) || 0,
      planned: cat.planned !== null && cat.planned !== undefined && cat.planned !== '' ? Number(cat.planned) : null,
      plannedLabel: cat.plannedLabel || null,
      pendingNotice: cat.pendingNotice || null,
      supportsEntryWeight: Boolean(cat.supportsEntryWeight),
      defaultTypeWeights: cat.defaultTypeWeights && typeof cat.defaultTypeWeights === 'object'
        ? cat.defaultTypeWeights
        : null,
      types: Array.isArray(cat.types) && cat.types.length > 0 ? cat.types.map(String) : ['Test']
    };
  }

  function sanitizeEntry(entry) {
    const validInputModes = ['grade', 'percent', 'symbol'];
    const clean = {
      id: String(entry.id || generateId('ent')),
      date: typeof entry.date === 'string' ? entry.date : '',
      type: String(entry.type || 'Test'),
      topic: typeof entry.topic === 'string' ? entry.topic : '',
      note: typeof entry.note === 'string' ? entry.note : '',
      createdAt: entry.createdAt || new Date().toISOString()
    };
    if (entry.inputMode && validInputModes.includes(entry.inputMode)) {
      clean.inputMode = entry.inputMode;
    }
    if (entry.symbol) clean.symbol = String(entry.symbol);
    if (entry.categoryId) clean.categoryId = String(entry.categoryId);
    if (entry.partId) clean.partId = String(entry.partId);
    if (entry.grade !== undefined && entry.grade !== null && !Number.isNaN(Number(entry.grade))) {
      clean.grade = Number(entry.grade);
    }
    if (entry.percent !== undefined && entry.percent !== null && !Number.isNaN(Number(entry.percent))) {
      clean.percent = Number(entry.percent);
    }
    if (entry.pointsReached !== undefined && entry.pointsReached !== null && !Number.isNaN(Number(entry.pointsReached))) {
      clean.pointsReached = Number(entry.pointsReached);
    }
    if (entry.pointsMax !== undefined && entry.pointsMax !== null && !Number.isNaN(Number(entry.pointsMax))) {
      clean.pointsMax = Number(entry.pointsMax);
    }
    if (entry.weight !== undefined && entry.weight !== null && Number(entry.weight) > 0) {
      clean.weight = Number(entry.weight);
    }
    return clean;
  }

  function exportToJson(state) {
    const data = Object.assign({}, state, {
      exportedAt: new Date().toISOString(),
      app: 'HTL Notentracker'
    });
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const dateStamp = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = 'htl-notentracker-backup-' + dateStamp + '.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () {
      URL.revokeObjectURL(url);
    }, 1000);
  }

  function importFromJsonText(jsonText) {
    const parsed = JSON.parse(jsonText);
    const sanitized = sanitizeState(parsed);
    saveState(sanitized);
    return sanitized;
  }

  function resetToDefaults() {
    const fresh = global.HTLDefaults.createDefaultState();
    saveState(fresh);
    return fresh;
  }

  function loadTheme() {
    try {
      const saved = global.localStorage.getItem(THEME_KEY);
      return saved === 'light' ? 'light' : 'dark';
    } catch (e) {
      return 'dark';
    }
  }

  function saveTheme(theme) {
    try {
      global.localStorage.setItem(THEME_KEY, theme === 'light' ? 'light' : 'dark');
    } catch (e) {
      // Ignorieren, falls localStorage deaktiviert ist
    }
  }

  const RAIN_KEY = 'htl_notentracker_rain';

  function loadRainEnabled() {
    try {
      const saved = global.localStorage.getItem(RAIN_KEY);
      return saved === null ? true : saved === '1';
    } catch (e) {
      return true;
    }
  }

  function saveRainEnabled(enabled) {
    try {
      global.localStorage.setItem(RAIN_KEY, enabled ? '1' : '0');
    } catch (e) {
      // Ignorieren
    }
  }

  function generateId(prefix) {
    return (prefix || 'id') + '_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
  }

  global.HTLStorage = {
    STORAGE_KEY,
    loadState,
    saveState,
    sanitizeState,
    exportToJson,
    importFromJsonText,
    resetToDefaults,
    loadTheme,
    saveTheme,
    loadRainEnabled,
    saveRainEnabled,
    generateId
  };
})(window);
