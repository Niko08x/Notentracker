/**
 * Vorkonfigurierte Fächer und Gewichtungsregeln für eine österreichische HTL.
 * Alle Regeln können zur Laufzeit vom Benutzer angepasst oder erweitert werden.
 */
(function (global) {
  'use strict';

  const STORAGE_VERSION = 1;

  const DEFAULT_NSCS_THRESHOLDS = {
    grade1: 90,
    grade2: 80,
    grade3: 65,
    grade4: 50
  };

  const SYMBOL_OPTIONS = [
    { symbol: '+', label: 'Sehr gut (+)', grade: 1, percentEquivalent: 95, tone: 'good' },
    { symbol: '+o', label: 'Gut (+o)', grade: 2, percentEquivalent: 85, tone: 'good' },
    { symbol: 'o', label: 'Mittel (o)', grade: 3, percentEquivalent: 72, tone: 'medium' },
    { symbol: 'o-', label: 'Genügend (o-)', grade: 4, percentEquivalent: 57, tone: 'critical' },
    { symbol: '-', label: 'Minus (-)', grade: 5, percentEquivalent: 35, tone: 'critical' }
  ];

  const ALL_GRADE_TYPES = [
    'PLF',
    'SA',
    'Test',
    'SMÜ',
    'HÜ',
    'Protokoll',
    'Mitarbeit',
    'Referat',
    'Minipräsentation',
    'Projektnote'
  ];

  const EVENT_TYPES = [
    { id: 'PLF', label: 'PLF', category: 'exam' },
    { id: 'SA', label: 'Schularbeit', category: 'exam' },
    { id: 'Test', label: 'Test', category: 'exam' },
    { id: 'Protokoll', label: 'Protokoll-Abgabe', category: 'task' },
    { id: 'Referat', label: 'Referat / Präsentation', category: 'exam' },
    { id: 'Projekt', label: 'Projekt-Abgabe', category: 'task' },
    { id: 'HÜ', label: 'Hausübung', category: 'task' },
    { id: 'Todo', label: 'To-Do / Sonstiges', category: 'task' }
  ];

  function createDefaultSubjects() {
    return [
      {
        id: 'pos',
        code: 'POS',
        name: 'Programmieren & Software Engineering',
        mode: 'weighted',
        description: '80 % PLF (geplant: 4 PLFs) · 20 % Hausübungen',
        categories: [
          {
            id: 'plf',
            name: 'PLF',
            weight: 80,
            planned: 4,
            types: ['PLF']
          },
          {
            id: 'hue',
            name: 'Hausübungen (HÜ)',
            weight: 20,
            planned: null,
            types: ['HÜ']
          }
        ],
        entries: []
      },
      {
        id: 'robotik',
        code: 'ROB',
        name: 'Robotik',
        mode: 'weighted',
        description: '60 % PLF (geplant: 4 PLFs) · 40 % Mitarbeit & Protokolle',
        categories: [
          {
            id: 'plf',
            name: 'PLF',
            weight: 60,
            planned: 4,
            types: ['PLF']
          },
          {
            id: 'mitarbeit_protokolle',
            name: 'Mitarbeit & Protokolle',
            weight: 40,
            planned: null,
            types: ['Mitarbeit', 'Protokoll']
          }
        ],
        entries: []
      },
      {
        id: 'syp',
        code: 'SYP',
        name: 'Systemplanung & Projektentwicklung',
        mode: 'weighted',
        description: '60 % Projektnote (Jahresende) · 40 % Tests',
        categories: [
          {
            id: 'projekt',
            name: 'Projektnote',
            weight: 60,
            planned: 1,
            pendingNotice: 'Projektnote ausständig',
            types: ['Projektnote']
          },
          {
            id: 'tests',
            name: 'Tests',
            weight: 40,
            planned: null,
            types: ['Test', 'PLF', 'SMÜ']
          }
        ],
        entries: []
      },
      {
        id: 'am',
        code: 'AM',
        name: 'Mathematik (AM)',
        mode: 'weighted',
        description: '70 % Schularbeiten & Tests (2–4 SA) · 30 % Mitarbeit',
        categories: [
          {
            id: 'sa_tests',
            name: 'Schularbeiten & Tests',
            weight: 70,
            planned: 4,
            plannedLabel: '2–4 SA',
            types: ['SA', 'Test', 'SMÜ']
          },
          {
            id: 'mitarbeit',
            name: 'Mitarbeit',
            weight: 30,
            planned: null,
            types: ['Mitarbeit', 'HÜ']
          }
        ],
        entries: []
      },
      {
        id: 'nscs',
        code: 'NSCS',
        name: 'Netzwerksysteme & Cyber Security',
        mode: 'percentage',
        description: '100 % Protokolle (Prozentbewertung 0–100 %)',
        thresholds: Object.assign({}, DEFAULT_NSCS_THRESHOLDS),
        entries: []
      },
      {
        id: 'e',
        code: 'E',
        name: 'Englisch (E)',
        mode: 'weighted',
        description: '50 % Schularbeiten (2 SA) · 20 % Tests · 30 % Mitarbeit & Minipräsentationen',
        categories: [
          {
            id: 'sa',
            name: 'Schularbeiten',
            weight: 50,
            planned: 2,
            types: ['SA']
          },
          {
            id: 'tests',
            name: 'Tests',
            weight: 20,
            planned: null,
            types: ['Test', 'SMÜ']
          },
          {
            id: 'mitarbeit',
            name: 'Mitarbeit & Minipräsentationen',
            weight: 30,
            planned: null,
            types: ['Mitarbeit', 'Minipräsentation', 'Referat']
          }
        ],
        entries: []
      },
      {
        id: 'd',
        code: 'D',
        name: 'Deutsch (D)',
        mode: 'weighted',
        description: '50 % Schularbeiten (2 SA) · 50 % Mitarbeit & Tests (Tests stärker gewichtbar)',
        categories: [
          {
            id: 'sa',
            name: 'Schularbeiten',
            weight: 50,
            planned: 2,
            types: ['SA']
          },
          {
            id: 'mitarbeit_tests',
            name: 'Mitarbeit & Tests',
            weight: 50,
            planned: null,
            supportsEntryWeight: true,
            defaultTypeWeights: {
              Test: 2,
              SMÜ: 1.5,
              Referat: 1.5,
              Mitarbeit: 1
            },
            types: ['Mitarbeit', 'Test', 'SMÜ', 'Referat']
          }
        ],
        entries: []
      },
      {
        id: 'bwm',
        code: 'BWM',
        name: 'Betriebswirtschaft & Management',
        mode: 'weighted',
        description: '70 % Tests · 30 % Mitarbeit',
        categories: [
          {
            id: 'tests',
            name: 'Tests',
            weight: 70,
            planned: null,
            types: ['Test', 'SMÜ']
          },
          {
            id: 'mitarbeit',
            name: 'Mitarbeit',
            weight: 30,
            planned: null,
            types: ['Mitarbeit', 'Referat', 'HÜ']
          }
        ],
        entries: []
      },
      {
        id: 'wmc',
        code: 'WMC',
        name: 'Web & Mobile Computing',
        mode: 'weighted',
        description: '70 % PLF (geplant: 4 PLFs) · 30 % Hausübungen',
        categories: [
          {
            id: 'plf',
            name: 'PLF',
            weight: 70,
            planned: 4,
            types: ['PLF']
          },
          {
            id: 'hue',
            name: 'Hausübungen (HÜ)',
            weight: 30,
            planned: null,
            types: ['HÜ']
          }
        ],
        entries: []
      },
      {
        id: 'dbi',
        code: 'DBI',
        name: 'Datenbanken & Informationssysteme',
        mode: 'weighted',
        description: '70 % PLF (geplant: 4 PLFs) · 30 % HÜ & Mitarbeit',
        categories: [
          {
            id: 'plf',
            name: 'PLF',
            weight: 70,
            planned: 4,
            types: ['PLF']
          },
          {
            id: 'hue_mitarbeit',
            name: 'HÜ & Mitarbeit',
            weight: 30,
            planned: null,
            types: ['HÜ', 'Mitarbeit']
          }
        ],
        entries: []
      },
      {
        id: 'dsai',
        code: 'DSAI',
        name: 'Data Science & Artificial Intelligence',
        mode: 'weighted',
        description: '70 % PLF (geplant: 4 PLFs) · 30 % HÜ & Mitarbeit',
        categories: [
          {
            id: 'plf',
            name: 'PLF',
            weight: 70,
            planned: 4,
            types: ['PLF']
          },
          {
            id: 'hue_mitarbeit',
            name: 'HÜ & Mitarbeit',
            weight: 30,
            planned: null,
            types: ['HÜ', 'Mitarbeit']
          }
        ],
        entries: []
      },
      {
        id: 'ggp',
        code: 'GGP',
        name: 'Geographie & Geschichte',
        mode: 'combo',
        description: 'Kombi-Fach: Geographie + Geschichte (je 2 Tests/HJ & Mitarbeit)',
        parts: [
          {
            id: 'geo',
            code: 'GEO',
            name: 'Geographie',
            weight: 50,
            categories: [
              {
                id: 'tests',
                name: 'Tests',
                weight: 70,
                planned: 4,
                plannedLabel: '2 pro HJ',
                types: ['Test', 'SMÜ']
              },
              {
                id: 'mitarbeit',
                name: 'Mitarbeit',
                weight: 30,
                planned: null,
                types: ['Mitarbeit', 'Referat']
              }
            ]
          },
          {
            id: 'geschichte',
            code: 'GES',
            name: 'Geschichte',
            weight: 50,
            categories: [
              {
                id: 'tests',
                name: 'Tests',
                weight: 70,
                planned: 4,
                plannedLabel: '2 pro HJ',
                types: ['Test', 'SMÜ']
              },
              {
                id: 'mitarbeit',
                name: 'Mitarbeit',
                weight: 30,
                planned: null,
                types: ['Mitarbeit', 'Referat']
              }
            ]
          }
        ],
        entries: []
      },
      {
        id: 'nw2',
        code: 'NW2',
        name: 'Physik & Chemie',
        mode: 'combo',
        description: 'Kombi-Fach: Physik + Chemie (je 2 Tests/HJ & Mitarbeit)',
        parts: [
          {
            id: 'physik',
            code: 'PH',
            name: 'Physik',
            weight: 50,
            categories: [
              {
                id: 'tests',
                name: 'Tests',
                weight: 70,
                planned: 4,
                plannedLabel: '2 pro HJ',
                types: ['Test', 'SMÜ', 'Protokoll']
              },
              {
                id: 'mitarbeit',
                name: 'Mitarbeit',
                weight: 30,
                planned: null,
                types: ['Mitarbeit', 'Referat']
              }
            ]
          },
          {
            id: 'chemie',
            code: 'CH',
            name: 'Chemie',
            weight: 50,
            categories: [
              {
                id: 'tests',
                name: 'Tests',
                weight: 70,
                planned: 4,
                plannedLabel: '2 pro HJ',
                types: ['Test', 'SMÜ', 'Protokoll']
              },
              {
                id: 'mitarbeit',
                name: 'Mitarbeit',
                weight: 30,
                planned: null,
                types: ['Mitarbeit', 'Referat']
              }
            ]
          }
        ],
        entries: []
      },
      {
        id: 'rk',
        code: 'RK',
        name: 'Religion (RK)',
        mode: 'fixed',
        description: 'Standardmäßig fix auf Note 1 (manuell überschreibbar)',
        defaultGrade: 1,
        overrideGrade: null,
        note: '',
        entries: []
      },
      {
        id: 'bsp',
        code: 'BSP',
        name: 'Bewegung und Sport (Turnen / BSP)',
        mode: 'fixed',
        description: 'Standardmäßig fix auf Note 1 (manuell überschreibbar)',
        defaultGrade: 1,
        overrideGrade: null,
        note: '',
        entries: []
      },
      {
        id: 'gd',
        code: 'GD',
        name: 'Gegenstand / Freifach (GD)',
        mode: 'choice',
        description: 'Wunschnote / Selbstwahl (1–5 direkt wählbar)',
        selectedGrade: null,
        note: '',
        entries: []
      }
    ];
  }

  const DEPRI_QUOTES = [
    '„Es ist erst Wochenanfang und das Schuljahr fühlt sich an wie vier Jahre.“',
    '„Ein Vierer ist auch ein Einser, wenn man alle Ansprüche aufgegeben hat.“',
    '„49 % sind fast 50 %. Leider interessiert das den Notenschlüssel nicht.“',
    '„Die nächste PLF kommt bestimmt — und sie hat kein Mitleid.“',
    '„Schlaf ist ein Freifach, das an dieser HTL nicht angeboten wird.“',
    '„Wiederholungsprüfung im September — immerhin ist das Klassenzimmer leer.“',
    '„Hoffnung ist kein gültiges Bewertungskriterium laut LBVO.“',
    '„Montag 07:45 Uhr, Regen am Fenster, zwei unangekündigte Tests.“',
    '„Ein Fetzen kommt selten allein.“',
    '„Der Schnitt sinkt schneller als die Motivation nach den Ferien.“',
    '„Vier gewinnt — außer es fehlen 0,5 Punkte auf den Vierer.“',
    '„Zwei Jahre noch. Oder drei, wenn der Fünfer-Zähler weiter steigt.“'
  ];

  function createDefaultState() {
    return {
      version: STORAGE_VERSION,
      updatedAt: new Date().toISOString(),
      subjects: createDefaultSubjects(),
      events: [],
      manualFives: 0
    };
  }

  const exported = {
    STORAGE_VERSION,
    DEFAULT_NSCS_THRESHOLDS,
    SYMBOL_OPTIONS,
    ALL_GRADE_TYPES,
    EVENT_TYPES,
    DEPRI_QUOTES,
    createDefaultSubjects,
    createDefaultState
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  } else {
    global.HTLDefaults = exported;
  }
})(typeof window !== 'undefined' ? window : globalThis);
