/**
 * Roofwise — city list (v2.7)
 *
 * One public city option per locally hosted K.A.CARE weather profile.
 *   name  English city name (Arabic name lives in i18n.v2.7.mjs → CITY_AR)
 *   id    station id, also the weather file name; kept internal, never shown
 *   lat/lon  station coordinates (latitude sets the default tilt)
 *   data  path of the hourly weather file
 */
export const CITIES = [
  { name: 'Abha', id: 'abha-tvtc', lat: 18.2227, lon: 42.546, data: '/weather/abha-tvtc.json' },
  { name: 'Afif', id: 'afif-tvtc', lat: 23.92118, lon: 42.94815, data: '/weather/afif-tvtc.json' },
  { name: 'Al Aflaj', id: 'layla-tvtc', lat: 22.27948, lon: 46.73319, data: '/weather/layla-tvtc.json' },
  { name: 'Al Ahsa', id: 'al-ahsa-kfu', lat: 25.34616, lon: 49.5956, data: '/weather/al-ahsa-kfu.json' },
  {
    name: 'Al Baha', id: 'al-baha-university', lat: 20.1794, lon: 41.6357,
    data: '/weather/al-baha-university.json',
  },
  {
    name: 'Al Dawadmi', id: 'al-dawadmi-tvtc', lat: 24.5569, lon: 44.47411,
    data: '/weather/al-dawadmi-tvtc.json',
  },
  {
    name: 'Al Farshah', id: 'al-farshah-tq-tvtc', lat: 17.7749, lon: 43.17555,
    data: '/weather/al-farshah-tq-tvtc.json',
  },
  {
    name: 'Al Hanakiyah', id: 'al-hanakiyah-tvtc', lat: 24.85577, lon: 40.536,
    data: '/weather/al-hanakiyah-tvtc.json',
  },
  { name: 'Al Jouf', id: 'al-jouf-tvtc', lat: 29.77634, lon: 40.02318, data: '/weather/al-jouf-tvtc.json' },
  {
    name: 'Al Jubail', id: 'al-jubail-swcc', lat: 26.9042, lon: 49.76274,
    data: '/weather/al-jubail-swcc.json',
  },
  { name: 'Al Khafji', id: 'al-khafji-swcc', lat: 28.48, lon: 48.48, data: '/weather/al-khafji-swcc.json' },
  { name: 'Al Kharj', id: 'al-kharj-sau', lat: 24.14717, lon: 47.26999, data: '/weather/al-kharj-sau.json' },
  {
    name: 'Al Qunfudhah', id: 'al-qunfudhah-tvtc', lat: 19.15197, lon: 41.08111,
    data: '/weather/al-qunfudhah-tvtc.json',
  },
  { name: 'Al Wajh', id: 'al-wajh-tvtc', lat: 26.2561, lon: 36.443, data: '/weather/al-wajh-tvtc.json' },
  { name: 'Arar', id: 'arar-tvtc', lat: 31.028, lon: 40.9056, data: '/weather/arar-tvtc.json' },
  { name: 'Dammam', id: 'dammam-iafu', lat: 26.39497, lon: 50.18872, data: '/weather/dammam-iafu.json' },
  {
    name: 'Dhahran', id: 'al-dhahran-kfupm', lat: 26.30355, lon: 50.14412,
    data: '/weather/al-dhahran-kfupm.json',
  },
  { name: 'Duba', id: 'duba-tvtc', lat: 27.34103, lon: 35.72295, data: '/weather/duba-tvtc.json' },
  { name: 'Farasan', id: 'farasan-swcc', lat: 16.6921, lon: 42.09877, data: '/weather/farasan-swcc.json' },
  {
    name: 'Hada Al-Sham', id: 'hada-al-sham-kau', lat: 21.80117, lon: 39.72854,
    data: '/weather/hada-al-sham-kau.json',
  },
  {
    name: 'Hafar Al Batin', id: 'hafar-al-batin-tvtc', lat: 28.33202, lon: 45.95708,
    data: '/weather/hafar-al-batin-tvtc.json',
  },
  { name: 'Hail', id: 'hail-tvtc', lat: 27.39, lon: 41.42, data: '/weather/hail-tvtc.json' },
  { name: 'Haql', id: 'hagl-swcc', lat: 29.28997, lon: 34.93002, data: '/weather/hagl-swcc.json' },
  {
    name: 'Jazan', id: 'jazan-university', lat: 16.96035, lon: 42.54586,
    data: '/weather/jazan-university.json',
  },
  { name: 'Jeddah', id: 'jeddah-kau', lat: 21.49604, lon: 39.24492, data: '/weather/jeddah-kau.json' },
  {
    name: 'Madinah', id: 'madinah-taibah-university', lat: 24.4846, lon: 39.5418,
    data: '/weather/madinah-taibah-university.json',
  },
  {
    name: 'Majmaah', id: 'majmaah-university', lat: 25.8594, lon: 45.4187,
    data: '/weather/majmaah-university.json',
  },
  { name: 'Makkah', id: 'makkah-uqu', lat: 21.331, lon: 39.949, data: '/weather/makkah-uqu.json' },
  {
    name: 'Najran', id: 'najran-university', lat: 17.63228, lon: 44.53735,
    data: '/weather/najran-university.json',
  },
  {
    name: 'Qassim', id: 'qassim-university', lat: 26.34668, lon: 43.76645,
    data: '/weather/qassim-university.json',
  },
  { name: 'Rania', id: 'rania-tvtc', lat: 21.21501, lon: 42.84853, data: '/weather/rania-tvtc.json' },
  { name: 'Riyadh', id: 'riyadh-ksu', lat: 24.72359, lon: 46.61639, data: '/weather/riyadh-ksu.json' },
  {
    name: 'Shaqra', id: 'shaqra-university', lat: 25.17279, lon: 45.14198,
    data: '/weather/shaqra-university.json',
  },
  {
    name: 'Sharurah', id: 'sharurah-tvtc', lat: 17.47586, lon: 47.08618,
    data: '/weather/sharurah-tvtc.json',
  },
  {
    name: 'Tabuk', id: 'tabuk-university', lat: 28.38284, lon: 36.48397,
    data: '/weather/tabuk-university.json',
  },
  {
    name: 'Taif', id: 'taif-university', lat: 21.43278, lon: 40.49173,
    data: '/weather/taif-university.json',
  },
  { name: 'Tayma', id: 'timaa-tvtc', lat: 27.61727, lon: 38.5252, data: '/weather/timaa-tvtc.json' },
  { name: 'Thuwal', id: 'thuwal-kaust', lat: 22.3065, lon: 39.10701, data: '/weather/thuwal-kaust.json' },
  { name: 'Umluj', id: 'umluj-swcc', lat: 25.00411, lon: 37.27382, data: '/weather/umluj-swcc.json' },
  { name: 'Usfan', id: 'osfan-kau', lat: 21.89252, lon: 39.2539, data: '/weather/osfan-kau.json' },
  {
    name: 'Wadi Addawasir', id: 'wadi-addawasir-tvtc', lat: 20.43008, lon: 44.89433,
    data: '/weather/wadi-addawasir-tvtc.json',
  },
  { name: 'Yanbu', id: 'yanbu-rcjy', lat: 23.9865, lon: 38.2046, data: '/weather/yanbu-rcjy.json' },
];
