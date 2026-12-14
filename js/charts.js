/**
 * Chart.js Wrapper für den zeitlichen Noten- und Prozentverlauf.
 * Passt sich automatisch an Dark- und Light-Mode an.
 */
(function (global) {
  'use strict';

  let activeChart = null;

  function destroyChart() {
    if (activeChart) {
      activeChart.destroy();
      activeChart = null;
    }
  }

  function readCssVar(name, fallback) {
    const styles = getComputedStyle(document.documentElement);
    const value = styles.getPropertyValue(name);
    return value ? value.trim() : fallback;
  }

  function formatShortDate(isoDate) {
    if (!isoDate) return '';
    const parts = isoDate.split('-');
    if (parts.length !== 3) return isoDate;
    return parts[2] + '.' + parts[1] + '.';
  }

  function renderSubjectChart(canvasEl, subject, history) {
    destroyChart();
    if (!canvasEl || !subject || !Array.isArray(history) || history.length === 0) {
      return;
    }
    if (typeof global.Chart === 'undefined') {
      const parent = canvasEl.parentElement;
      if (parent) {
        parent.innerHTML =
          '<div class="chart-empty"><span>Chart.js konnte nicht geladen werden (Offline-Modus). Alle Notenberechnungen funktionieren weiterhin vollständig.</span></div>';
      }
      return;
    }

    const isPercentage = subject.mode === 'percentage';
    const isCombo = subject.mode === 'combo';

    const textColor = readCssVar('--text-secondary', '#8a9199');
    const gridColor = readCssVar('--border-subtle', 'rgba(210,218,226,0.07)');
    const accentColor = readCssVar('--accent', '#738594');
    const goodColor = readCssVar('--tone-good', '#587d6b');
    const mediumColor = readCssVar('--tone-medium', '#9e7d47');
    const criticalColor = readCssVar('--tone-critical', '#b54545');
    const surfaceColor = readCssVar('--bg-elevated', '#1b1d20');
    const titleColor = readCssVar('--text-primary', '#d2d6db');

    const labels = history.map(function (h, idx) {
      const dateStr = formatShortDate(h.date);
      return dateStr ? dateStr : '#' + (idx + 1);
    });

    const values = history.map(function (h) {
      return h.value;
    });
    const runningAvg = history.map(function (h) {
      return h.runningAverage;
    });

    // Punktfarben je nach Note bzw. Kombi-Teilfach
    const pointColors = history.map(function (h) {
      if (isPercentage) {
        const g = global.HTLCalculator.percentToGrade(h.value, subject.thresholds);
        const tone = global.HTLCalculator.getGradeTone(g);
        if (tone === 'good') return goodColor;
        if (tone === 'medium') return mediumColor;
        return criticalColor;
      }
      if (isCombo && subject.parts && subject.parts.length >= 2) {
        return h.partId === subject.parts[0].id ? accentColor : mediumColor;
      }
      const tone = global.HTLCalculator.getGradeTone(h.value);
      if (tone === 'good') return goodColor;
      if (tone === 'medium') return mediumColor;
      return criticalColor;
    });

    const datasets = [
      {
        label: isPercentage ? 'Protokoll (%)' : 'Einzelnote',
        data: values,
        borderColor: 'rgba(130, 140, 150, 0.36)',
        borderDash: [5, 5],
        borderWidth: 1.5,
        pointBackgroundColor: pointColors,
        pointBorderColor: surfaceColor,
        pointBorderWidth: 2,
        pointRadius: 5.5,
        pointHoverRadius: 7.5,
        tension: 0.15,
        fill: false
      },
      {
        label: isPercentage ? 'Durchschnitt (%)' : 'Verlauf Gesamtschnitt',
        data: runningAvg,
        borderColor: accentColor,
        backgroundColor: 'rgba(115, 133, 148, 0.12)',
        borderWidth: 2.5,
        pointBackgroundColor: accentColor,
        pointBorderColor: surfaceColor,
        pointBorderWidth: 1.5,
        pointRadius: 3.5,
        pointHoverRadius: 6,
        tension: 0.25,
        fill: isPercentage ? 'origin' : false
      }
    ];

    // Bei NSCS: 50 %-Bestehensgrenze als Orientierungslinie anzeigen
    if (isPercentage && subject.thresholds) {
      const passLine = Number(subject.thresholds.grade4 || 50);
      datasets.push({
        label: 'Überlebensgrenze (' + passLine + ' %)',
        data: labels.map(function () {
          return passLine;
        }),
        borderColor: 'rgba(181, 69, 69, 0.62)',
        borderDash: [3, 4],
        borderWidth: 1.25,
        pointRadius: 0,
        pointHoverRadius: 0,
        fill: false
      });
    }

    const ctx = canvasEl.getContext('2d');
    activeChart = new global.Chart(ctx, {
      type: 'line',
      data: {
        labels: labels,
        datasets: datasets
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        layout: {
          padding: {
            top: 8,
            right: 12,
            bottom: 4,
            left: 4
          }
        },
        interaction: {
          mode: 'index',
          intersect: false
        },
        plugins: {
          legend: {
            position: 'top',
            align: 'end',
            labels: {
              color: textColor,
              usePointStyle: true,
              boxWidth: 8,
              boxHeight: 8,
              padding: 16,
              font: {
                family: "'Plus Jakarta Sans', system-ui, sans-serif",
                size: 12,
                weight: '500'
              }
            }
          },
          tooltip: {
            backgroundColor: surfaceColor,
            titleColor: titleColor,
            bodyColor: textColor,
            borderColor: gridColor,
            borderWidth: 1,
            padding: 12,
            cornerRadius: 8,
            displayColors: true,
            callbacks: {
              title: function (items) {
                if (!items.length) return '';
                const h = history[items[0].dataIndex];
                const d = formatShortDate(h.date);
                const partInfo =
                  isCombo && h.partId && subject.parts
                    ? ' · ' + (subject.parts.find(function (p) { return p.id === h.partId; }) || { name: '' }).name
                    : '';
                return (d ? d + ' — ' : '') + h.label + partInfo;
              },
              label: function (item) {
                const val = item.parsed.y;
                const h = history[item.dataIndex];
                const ent = h && h.entry ? h.entry : null;
                if (isPercentage) {
                  let extra = '';
                  if (item.datasetIndex === 0 && ent && ent.inputMode === 'symbol' && ent.symbol) {
                    extra = ' (' + ent.symbol + ')';
                  }
                  return ' ' + item.dataset.label + ': ' + Number(val).toFixed(1).replace('.', ',') + ' %' + extra;
                }
                let detail = '';
                if (item.datasetIndex === 0 && ent) {
                  if (ent.inputMode === 'percent' && typeof ent.percent === 'number') {
                    detail = ' (' + Number(ent.percent).toFixed(1).replace('.', ',') + ' %)';
                  } else if (ent.inputMode === 'symbol' && ent.symbol) {
                    detail = ' (' + ent.symbol + ')';
                  }
                }
                return ' ' + item.dataset.label + ': ' + Number(val).toFixed(2).replace('.', ',') + detail;
              }
            }
          }
        },
        scales: {
          x: {
            ticks: {
              color: textColor,
              padding: 8,
              font: {
                family: "'JetBrains Mono', monospace",
                size: 11
              }
            },
            grid: {
              color: gridColor,
              drawTicks: false
            },
            border: {
              display: false
            }
          },
          y: isPercentage
            ? {
                min: 0,
                max: 100,
                ticks: {
                  stepSize: 20,
                  color: textColor,
                  padding: 8,
                  callback: function (v) {
                    return v + ' %';
                  },
                  font: {
                    family: "'JetBrains Mono', monospace",
                    size: 11
                  }
                },
                grid: {
                  color: gridColor
                },
                border: {
                  display: false
                }
              }
            : {
                reverse: true,
                min: 1,
                max: 5,
                ticks: {
                  stepSize: 1,
                  color: textColor,
                  padding: 8,
                  callback: function (v) {
                    return 'Note ' + v;
                  },
                  font: {
                    family: "'JetBrains Mono', monospace",
                    size: 11
                  }
                },
                grid: {
                  color: gridColor
                },
                border: {
                  display: false
                }
              }
        }
      }
    });
  }

  global.HTLCharts = {
    renderSubjectChart,
    destroyChart
  };
})(window);
