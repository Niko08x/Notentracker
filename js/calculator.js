/**
 * Berechnungs-Engine für den HTL Notentracker.
 * Unterstützt gewichtete Fächer (mit anteiliger Hochrechnung), Prozentfächer (NSCS),
 * Kombi-Fächer (GGP, NW2), fixierte Fächer (RK, BSP) und Wunschnoten-Fächer (GD).
 */
(function (global) {
  'use strict';

  function roundTo(value, decimals) {
    if (value === null || value === undefined || Number.isNaN(value)) return null;
    const factor = Math.pow(10, decimals);
    return Math.round((value + Number.EPSILON) * factor) / factor;
  }

  function formatGrade(value, decimals) {
    if (value === null || value === undefined || Number.isNaN(value)) return '—';
    const d = decimals !== undefined ? decimals : 2;
    return Number(value).toFixed(d).replace('.', ',');
  }

  function formatPercent(value, decimals) {
    if (value === null || value === undefined || Number.isNaN(value)) return '—';
    const d = decimals !== undefined ? decimals : 1;
    return Number(value).toFixed(d).replace('.', ',') + ' %';
  }

  /**
   * Farbcodierung laut Spezifikation:
   * Grün: 1.0–2.4 (< 2.5)
   * Gelb/Orange: 2.5–3.9 (>= 2.5 und < 4.0)
   * Rot: ab 4.0 (>= 4.0)
   */
  function getGradeTone(grade) {
    if (grade === null || grade === undefined || Number.isNaN(grade)) return 'neutral';
    const rounded1 = roundTo(grade, 1);
    if (rounded1 <= 2.4) return 'good';
    if (rounded1 < 4.0) return 'medium';
    return 'critical';
  }

  /**
   * Rundung auf österreichische Zeugnisnote (1–5).
   */
  function toCertificateGrade(value) {
    if (value === null || value === undefined || Number.isNaN(value)) return null;
    return Math.min(5, Math.max(1, Math.round(value)));
  }

  /**
   * Prozentwert (0–100 %) in österreichische Note (1–5) anhand anpassbarer Schwellenwerte umrechnen.
   */
  function percentToGrade(percent, thresholds) {
    if (percent === null || percent === undefined || Number.isNaN(percent)) return null;
    const t = thresholds || { grade1: 90, grade2: 80, grade3: 65, grade4: 50 };
    if (percent >= Number(t.grade1)) return 1;
    if (percent >= Number(t.grade2)) return 2;
    if (percent >= Number(t.grade3)) return 3;
    if (percent >= Number(t.grade4)) return 4;
    return 5;
  }

  /**
   * Rechnet eine Note (1–5) anhand der Schwellenwerte in einen repräsentativen Prozentwert um
   * (z. B. wenn in NSCS im Note- oder +/- Modus eingetragen wird).
   */
  function gradeToPercent(grade, thresholds) {
    if (grade === null || grade === undefined || Number.isNaN(Number(grade))) return null;
    const t = thresholds || { grade1: 90, grade2: 80, grade3: 65, grade4: 50 };
    const g1 = Number(t.grade1);
    const g2 = Number(t.grade2);
    const g3 = Number(t.grade3);
    const g4 = Number(t.grade4);
    const rounded = toCertificateGrade(Number(grade));
    if (rounded === 1) return roundTo((100 + g1) / 2, 1);
    if (rounded === 2) return roundTo((g1 + g2) / 2, 1);
    if (rounded === 3) return roundTo((g2 + g3) / 2, 1);
    if (rounded === 4) return roundTo((g3 + g4) / 2, 1);
    return roundTo(Math.max(0, g4 - 15), 1);
  }

  /**
   * Ermittelt die effektive Note eines Eintrags (unterstützt Note 1–5, Prozent % und + / o / -).
   */
  function resolveEntryGrade(entry, thresholds) {
    if (!entry) return null;
    if (entry.inputMode === 'percent' && typeof entry.percent === 'number' && !Number.isNaN(entry.percent)) {
      return percentToGrade(entry.percent, thresholds);
    }
    if (typeof entry.grade === 'number' && !Number.isNaN(entry.grade)) {
      return entry.grade;
    }
    if (typeof entry.percent === 'number' && !Number.isNaN(entry.percent)) {
      return percentToGrade(entry.percent, thresholds);
    }
    return null;
  }

  /**
   * Berechnet gewichtete Kategorien mit anteiliger Hochrechnung auf 100 %,
   * falls einzelne Kategorien noch keine Einträge enthalten.
   */
  function calculateWeightedCategories(categories, entries, thresholds) {
    const safeCategories = Array.isArray(categories) ? categories : [];
    const safeEntries = Array.isArray(entries) ? entries : [];

    const breakdown = safeCategories.map(function (cat) {
      const catEntries = safeEntries.filter(function (e) {
        return e.categoryId === cat.id && resolveEntryGrade(e, thresholds) !== null;
      });

      let avg = null;
      let totalEntryWeight = 0;
      if (catEntries.length > 0) {
        let weightedSum = 0;
        catEntries.forEach(function (e) {
          const ew = typeof e.weight === 'number' && e.weight > 0 ? e.weight : 1;
          const effGrade = resolveEntryGrade(e, thresholds);
          weightedSum += effGrade * ew;
          totalEntryWeight += ew;
        });
        avg = totalEntryWeight > 0 ? weightedSum / totalEntryWeight : null;
      }

      return {
        id: cat.id,
        name: cat.name,
        configuredWeight: Number(cat.weight) || 0,
        effectiveWeight: 0,
        planned: cat.planned || null,
        plannedLabel: cat.plannedLabel || null,
        pendingNotice: cat.pendingNotice || null,
        count: catEntries.length,
        average: avg,
        hasEntries: catEntries.length > 0,
        supportsEntryWeight: Boolean(cat.supportsEntryWeight)
      };
    });

    const activeCategories = breakdown.filter(function (b) {
      return b.hasEntries && b.configuredWeight > 0;
    });

    const totalActiveWeight = activeCategories.reduce(function (sum, b) {
      return sum + b.configuredWeight;
    }, 0);

    const totalConfiguredWeight = breakdown.reduce(function (sum, b) {
      return sum + b.configuredWeight;
    }, 0);

    let overallAverage = null;
    if (activeCategories.length > 0 && totalActiveWeight > 0) {
      let weightedTotal = 0;
      activeCategories.forEach(function (b) {
        b.effectiveWeight = (b.configuredWeight / totalActiveWeight) * 100;
        weightedTotal += b.average * (b.configuredWeight / totalActiveWeight);
      });
      overallAverage = weightedTotal;
    }

    const isScaled =
      activeCategories.length > 0 &&
      activeCategories.length < breakdown.filter(function (b) { return b.configuredWeight > 0; }).length;

    const pendingNotices = breakdown
      .filter(function (b) {
        return !b.hasEntries && b.pendingNotice;
      })
      .map(function (b) {
        return b.pendingNotice;
      });

    // Lesbare Formel-Zeichenkette generieren
    let formulaText = '';
    if (activeCategories.length > 0) {
      const parts = activeCategories.map(function (b) {
        const weightLabel = isScaled
          ? roundTo(b.effectiveWeight, 1) + ' %'
          : roundTo(b.configuredWeight, 1) + ' %';
        return b.name + ': ' + formatGrade(b.average, 2) + ' (' + weightLabel + ')';
      });
      formulaText = parts.join(' + ') + ' = ' + formatGrade(overallAverage, 2);
    }

    return {
      average: overallAverage,
      breakdown: breakdown,
      isScaled: isScaled,
      totalConfiguredWeight: totalConfiguredWeight,
      totalActiveWeight: totalActiveWeight,
      pendingNotices: pendingNotices,
      formulaText: formulaText,
      entryCount: safeEntries.length
    };
  }

  /**
   * Berechnet das vollständige Ergebnisobjekt für ein einzelnes Fach.
   */
  function calculateSubject(subject) {
    if (!subject) {
      return {
        grade: null,
        certificateGrade: null,
        tone: 'neutral',
        mode: 'weighted',
        entryCount: 0,
        pendingNotices: [],
        formulaText: ''
      };
    }

    const entries = Array.isArray(subject.entries) ? subject.entries : [];

    if (subject.mode === 'fixed') {
      const isOverridden =
        subject.overrideGrade !== null &&
        subject.overrideGrade !== undefined &&
        !Number.isNaN(Number(subject.overrideGrade));
      const value = isOverridden ? Number(subject.overrideGrade) : Number(subject.defaultGrade || 1);
      return {
        mode: 'fixed',
        grade: value,
        certificateGrade: toCertificateGrade(value),
        tone: getGradeTone(value),
        isOverridden: isOverridden,
        defaultGrade: Number(subject.defaultGrade || 1),
        badgeText: isOverridden
          ? 'Manuell überschrieben (Standard: ' + (subject.defaultGrade || 1) + ')'
          : 'Fixiert / Standard: ' + (subject.defaultGrade || 1),
        entryCount: entries.length,
        pendingNotices: [],
        formulaText: isOverridden
          ? 'Manuell gesetzt auf Note ' + value
          : 'Standardmäßig fixiert auf Note ' + (subject.defaultGrade || 1)
      };
    }

    if (subject.mode === 'choice') {
      const hasChoice =
        subject.selectedGrade !== null &&
        subject.selectedGrade !== undefined &&
        !Number.isNaN(Number(subject.selectedGrade));
      const value = hasChoice ? Number(subject.selectedGrade) : null;
      return {
        mode: 'choice',
        grade: value,
        certificateGrade: toCertificateGrade(value),
        tone: getGradeTone(value),
        badgeText: 'Wunschnote / Selbstwahl',
        entryCount: hasChoice ? 1 : 0,
        pendingNotices: [],
        formulaText: hasChoice
          ? 'Gewählte Wunschnote: ' + value
          : 'Noch keine Wunschnote ausgewählt'
      };
    }

    if (subject.mode === 'percentage') {
      const validEntries = entries.filter(function (e) {
        return typeof e.percent === 'number' && !Number.isNaN(e.percent);
      });
      let avgPercent = null;
      if (validEntries.length > 0) {
        const sum = validEntries.reduce(function (acc, e) {
          return acc + e.percent;
        }, 0);
        avgPercent = sum / validEntries.length;
      }
      const grade = avgPercent !== null ? percentToGrade(avgPercent, subject.thresholds) : null;
      return {
        mode: 'percentage',
        grade: grade,
        certificateGrade: grade,
        averagePercent: avgPercent,
        tone: getGradeTone(grade),
        thresholds: subject.thresholds,
        entryCount: validEntries.length,
        pendingNotices: [],
        formulaText:
          avgPercent !== null
            ? 'Protokoll-Schnitt: ' + formatPercent(avgPercent, 1) + ' → Note ' + grade
            : 'Noch keine Protokolle eingetragen'
      };
    }

    if (subject.mode === 'combo') {
      const parts = Array.isArray(subject.parts) ? subject.parts : [];
      const partResults = parts.map(function (part) {
        const partEntries = entries.filter(function (e) {
          return e.partId === part.id;
        });
        const calc = calculateWeightedCategories(part.categories, partEntries, subject.thresholds);
        return {
          id: part.id,
          code: part.code,
          name: part.name,
          configuredWeight: Number(part.weight) || 50,
          effectiveWeight: 0,
          average: calc.average,
          tone: getGradeTone(calc.average),
          breakdown: calc.breakdown,
          isScaled: calc.isScaled,
          formulaText: calc.formulaText,
          entryCount: partEntries.length
        };
      });

      const activeParts = partResults.filter(function (p) {
        return p.average !== null && p.configuredWeight > 0;
      });
      const totalActivePartWeight = activeParts.reduce(function (sum, p) {
        return sum + p.configuredWeight;
      }, 0);

      let combinedGrade = null;
      if (activeParts.length > 0 && totalActivePartWeight > 0) {
        let weightedSum = 0;
        activeParts.forEach(function (p) {
          p.effectiveWeight = (p.configuredWeight / totalActivePartWeight) * 100;
          weightedSum += p.average * (p.configuredWeight / totalActivePartWeight);
        });
        combinedGrade = weightedSum;
      }

      const isPartScaled = activeParts.length > 0 && activeParts.length < partResults.length;
      const formulaParts = activeParts.map(function (p) {
        const w = isPartScaled ? roundTo(p.effectiveWeight, 1) : roundTo(p.configuredWeight, 1);
        return p.name + ': ' + formatGrade(p.average, 2) + ' (' + w + ' %)';
      });
      const pendingNotices = [];
      if (isPartScaled) {
        const missing = partResults
          .filter(function (p) {
            return p.average === null;
          })
          .map(function (p) {
            return p.name;
          });
        if (missing.length > 0) {
          pendingNotices.push(missing.join(', ') + ' noch ohne Eintrag');
        }
      }

      return {
        mode: 'combo',
        grade: combinedGrade,
        certificateGrade: toCertificateGrade(combinedGrade),
        tone: getGradeTone(combinedGrade),
        parts: partResults,
        isScaled: isPartScaled,
        entryCount: entries.length,
        pendingNotices: pendingNotices,
        formulaText:
          combinedGrade !== null
            ? formulaParts.join(' + ') + ' = ' + formatGrade(combinedGrade, 2)
            : 'Noch keine Noten eingetragen'
      };
    }

    // Standard: 'weighted'
    const res = calculateWeightedCategories(subject.categories, entries, subject.thresholds);
    return {
      mode: 'weighted',
      grade: res.average,
      certificateGrade: toCertificateGrade(res.average),
      tone: getGradeTone(res.average),
      breakdown: res.breakdown,
      isScaled: res.isScaled,
      totalConfiguredWeight: res.totalConfiguredWeight,
      pendingNotices: res.pendingNotices,
      formulaText: res.formulaText || 'Noch keine Noten eingetragen',
      entryCount: res.entryCount
    };
  }

  /**
   * Chronologischer Verlauf für das Liniendiagramm:
   * Berechnet nach jedem chronologischen Eintrag den bis dahin gültigen gewichteten Durchschnitt.
   */
  function buildSubjectHistory(subject) {
    if (!subject || !Array.isArray(subject.entries) || subject.entries.length === 0) {
      return [];
    }

    const sorted = subject.entries
      .slice()
      .sort(function (a, b) {
        const da = a.date || '';
        const db = b.date || '';
        if (da !== db) return da.localeCompare(db);
        return (a.createdAt || '').localeCompare(b.createdAt || '');
      });

    const history = [];
    for (let i = 0; i < sorted.length; i++) {
      const subset = sorted.slice(0, i + 1);
      const clone = Object.assign({}, subject, { entries: subset });
      const calc = calculateSubject(clone);
      const entry = sorted[i];

      if (subject.mode === 'percentage') {
        history.push({
          entry: entry,
          date: entry.date,
          label: entry.topic || entry.type || 'Protokoll',
          value: entry.percent,
          runningAverage: roundTo(calc.averagePercent, 1),
          resultingGrade: calc.grade
        });
      } else {
        history.push({
          entry: entry,
          date: entry.date,
          label: entry.topic || entry.type || 'Eintrag',
          partId: entry.partId || null,
          value: resolveEntryGrade(entry, subject.thresholds),
          runningAverage: roundTo(calc.grade, 2)
        });
      }
    }
    return history;
  }

  /**
   * Gesamtdurchschnitt & österreichischer Erfolgsstatus über alle Fächer.
   */
  function calculateOverallSummary(subjects) {
    const safeSubjects = Array.isArray(subjects) ? subjects : [];
    const results = safeSubjects.map(function (s) {
      return {
        subject: s,
        calc: calculateSubject(s)
      };
    });

    const graded = results.filter(function (r) {
      return r.calc.grade !== null && !Number.isNaN(r.calc.grade);
    });

    const totalEntries = safeSubjects.reduce(function (sum, s) {
      return sum + (Array.isArray(s.entries) ? s.entries.length : 0);
    }, 0);

    if (graded.length === 0) {
      return {
        exactAverage: null,
        certificateAverage: null,
        tone: 'neutral',
        gradedCount: 0,
        totalSubjects: safeSubjects.length,
        totalEntries: totalEntries,
        statusLabel: 'Noch keine Noten',
        statusTone: 'neutral'
      };
    }

    const exactSum = graded.reduce(function (sum, r) {
      return sum + r.calc.grade;
    }, 0);
    const certGrades = graded.map(function (r) {
      return r.calc.certificateGrade;
    });
    const certSum = certGrades.reduce(function (sum, g) {
      return sum + g;
    }, 0);

    const exactAverage = exactSum / graded.length;
    const certificateAverage = certSum / graded.length;

    const hasFive = certGrades.some(function (g) { return g >= 5; });
    const hasFour = certGrades.some(function (g) { return g >= 4; });
    const hasThree = certGrades.some(function (g) { return g >= 3; });

    let statusLabel = 'Bestanden';
    let statusTone = 'good';
    if (hasFive) {
      statusLabel = 'Nicht genügend (5)';
      statusTone = 'critical';
    } else if (certificateAverage <= 1.5 && !hasThree) {
      statusLabel = 'Ausgezeichneter Erfolg';
      statusTone = 'good';
    } else if (certificateAverage <= 2.0 && !hasFour) {
      statusLabel = 'Guter Erfolg';
      statusTone = 'good';
    } else if (exactAverage >= 3.5 || hasFour) {
      statusLabel = 'Achtung / Ausbaufähig';
      statusTone = 'medium';
    }

    return {
      exactAverage: exactAverage,
      certificateAverage: certificateAverage,
      tone: getGradeTone(exactAverage),
      gradedCount: graded.length,
      totalSubjects: safeSubjects.length,
      totalEntries: totalEntries,
      statusLabel: statusLabel,
      statusTone: statusTone
    };
  }

  const exported = {
    roundTo,
    formatGrade,
    formatPercent,
    getGradeTone,
    toCertificateGrade,
    percentToGrade,
    gradeToPercent,
    resolveEntryGrade,
    calculateWeightedCategories,
    calculateSubject,
    buildSubjectHistory,
    calculateOverallSummary
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  } else {
    global.HTLCalculator = exported;
  }
})(typeof window !== 'undefined' ? window : globalThis);
