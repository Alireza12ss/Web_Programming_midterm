const searchEndpoint = 'https://geocoding-api.open-meteo.com/v1/search';
const forecastEndpoint = 'https://api.open-meteo.com/v1/forecast';
const cacheDuration = 30 * 60 * 1000;
const numberFormat = new Intl.NumberFormat('fa-IR', { maximumFractionDigits: 1 });
const weekdayFormat = new Intl.DateTimeFormat('fa-IR', { weekday: 'long', timeZone: 'UTC' });

const form = document.querySelector('#search-form');
const cityInput = document.querySelector('#city-input');
const searchButton = document.querySelector('#search-button');
const message = document.querySelector('#message');
const results = document.querySelector('#results');
const recent = document.querySelector('#recent');
const recentButtons = document.querySelector('#recent-buttons');
const weather = document.querySelector('#weather');
const unitButton = document.querySelector('#unit-button');

const weatherGroups = [
  [[0], 'صاف', '☀️'],
  [[1, 2], 'کمی ابری', '⛅'],
  [[3], 'ابری', '☁️'],
  [[45, 48], 'مه', '🌫️'],
  [[51, 53, 55, 56, 57], 'نم‌نم باران', '🌦️'],
  [[61, 63, 65, 66, 67], 'باران', '🌧️'],
  [[71, 73, 75, 77], 'برف', '❄️'],
  [[80, 81, 82], 'رگبار باران', '🌧️'],
  [[85, 86], 'رگبار برف', '🌨️'],
  [[95, 96, 99], 'رعدوبرق', '⛈️'],
];

let recentCities = readStorage('weather:recent') ?? [];
let unit = readStorage('weather:unit') === 'F' ? 'F' : 'C';
let displayedWeather;

// Use the same weather labels and icons for all cards.
function conditionFor(code) {
  const group = weatherGroups.find(([codes]) => codes.includes(code));
  return group ? group.slice(1) : ['نامشخص', '❔'];
}

// Return an empty value if storage cannot be read.
function readStorage(key) {
  try {
    return JSON.parse(localStorage.getItem(key));
  } catch {
    return null;
  }
}

// Keep the app working if storage is blocked.
function writeStorage(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    return;
  }
}

// Use the city coordinates as the cache key.
function cityKey(city) {
  return `${city.latitude},${city.longitude}`;
}

// Leave out parts of the city name that are missing.
function cityLabel(city) {
  return [city.name, city.admin1, city.country].filter(Boolean).join('، ');
}

// Get JSON and check for HTTP errors.
async function fetchJson(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return await response.json();
}

// Disable search and city buttons while loading.
function setLoading(loading, text) {
  searchButton.disabled = loading;
  for (const button of document.querySelectorAll('#results button, #recent-buttons button')) {
    button.disabled = loading;
  }
  message.textContent = text;
}

// Make a button that loads the weather for this city.
function cityButton(city, label) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = label;
  button.addEventListener('click', () => showCityWeather(city));
  return button;
}

// Show buttons for recently viewed cities.
function renderRecent() {
  recentButtons.replaceChildren();
  for (const city of recentCities) {
    recentButtons.append(cityButton(city, cityLabel(city)));
  }
  recent.hidden = recentCities.length === 0;
}

// Keep the last five different cities.
function rememberCity(city) {
  const otherCities = recentCities.filter(item => cityKey(item) !== cityKey(city));
  recentCities = [city, ...otherCities].slice(0, 5);
  writeStorage('weather:recent', recentCities);
  renderRecent();
}

// Convert the temperature to the selected unit.
function temperature(value) {
  if (value == null) return '—';
  const converted = unit === 'F' ? value * 9 / 5 + 32 : value;
  return `${numberFormat.format(converted)} °${unit}`;
}

// Show a dash when a value is missing.
function measurement(value, suffix) {
  return value == null ? '—' : `${numberFormat.format(value)} ${suffix}`;
}

// Use the same index to get all values for one day.
function renderForecast(daily) {
  const days = document.querySelector('#forecast-days');
  days.replaceChildren();
  daily.time.forEach((date, index) => {
    const [label, icon] = conditionFor(daily.weather_code[index]);
    const card = document.createElement('article');
    card.className = 'day-card';
    const title = document.createElement('h3');
    title.textContent = index === 0 ? 'امروز' : weekdayFormat.format(new Date(date));
    const symbol = document.createElement('span');
    symbol.className = 'day-icon';
    symbol.textContent = icon;
    symbol.setAttribute('role', 'img');
    symbol.setAttribute('aria-label', label);
    symbol.title = label;
    card.append(title, symbol);

    const lines = [
      ['بیشینه', temperature(daily.temperature_2m_max[index])],
      ['کمینه', temperature(daily.temperature_2m_min[index])],
      ['بارش', measurement(daily.precipitation_probability_max[index], '٪')],
    ];
    for (const [name, value] of lines) {
      const line = document.createElement('p');
      const number = document.createElement('bdi');
      number.textContent = value;
      line.append(name + ' ', number);
      card.append(line);
    }
    days.append(card);
  });
}

// Show the current weather and the weekly forecast.
function renderWeather() {
  const { city, entry, source } = displayedWeather;
  const { current, daily } = entry.data;
  const [label, icon] = conditionFor(current.weather_code);
  document.querySelector('#city-name').textContent = [city.name, city.country].filter(Boolean).join('، ');
  document.querySelector('#condition').textContent = label;
  document.querySelector('#current-icon').textContent = current.is_day === 0 && current.weather_code === 0 ? '🌙' : icon;
  document.querySelector('#current-temp').textContent = temperature(current.temperature_2m);
  document.querySelector('#feels-like').textContent = temperature(current.apparent_temperature);
  document.querySelector('#humidity').textContent = measurement(current.relative_humidity_2m, '٪');
  document.querySelector('#wind').textContent = measurement(current.wind_speed_10m, 'کیلومتر بر ساعت');
  document.querySelector('#current-card').classList.toggle('night', current.is_day === 0);
  unitButton.textContent = unit === 'C' ? 'نمایش به فارنهایت' : 'نمایش به سلسیوس';

  const sourceLine = document.querySelector('#data-source');
  const age = Math.floor((Date.now() - entry.savedAt) / 60000);
  sourceLine.hidden = source === '';
  sourceLine.textContent = source === '' ? '' : `${source}، دریافت‌شده ${numberFormat.format(age)} دقیقه پیش`;
  renderForecast(daily);
  weather.hidden = false;
}

// Use old data if the new request fails.
async function showCityWeather(city) {
  setLoading(true, 'در حال دریافت وضعیت هوا…');
  results.hidden = true;
  weather.hidden = true;
  const key = 'weather:forecast:' + cityKey(city);
  let entry = readStorage(key);
  let source = 'حافظهٔ موقت';
  let status = '';

  try {
    if (!entry || Date.now() - entry.savedAt >= cacheDuration) {
      const params = new URLSearchParams({
        latitude: city.latitude,
        longitude: city.longitude,
        current: 'temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,weather_code,is_day',
        daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max',
        timezone: 'auto',
        forecast_days: '7',
      });
      try {
        const data = await fetchJson(`${forecastEndpoint}?${params}`);
        entry = { data, savedAt: Date.now() };
        writeStorage(key, entry);
        source = '';
      } catch {
        if (!entry) throw new Error('No cached forecast');
        source = 'دادهٔ قدیمی';
        status = 'دریافت وضعیت تازه ممکن نبود.';
      }
    }
    displayedWeather = { city, entry, source };
    renderWeather();
    rememberCity(city);
  } catch {
    status = 'دریافت وضعیت هوا ممکن نبود. دوباره تلاش کنید.';
  } finally {
    setLoading(false, status);
  }
}

// Handle the search button and the Enter key.
form.addEventListener('submit', async event => {
  event.preventDefault();
  if (searchButton.disabled) return;
  const name = cityInput.value.trim();
  results.replaceChildren();
  results.hidden = true;
  if (!name) {
    message.textContent = 'نام شهر را وارد کنید.';
    cityInput.focus();
    return;
  }

  weather.hidden = true;
  setLoading(true, 'در حال جست‌وجوی شهر…');
  let status = '';
  try {
    const params = new URLSearchParams({ name, count: '5', language: 'fa' });
    const data = await fetchJson(`${searchEndpoint}?${params}`);
    const cities = data.results ?? [];
    if (cities.length === 0) {
      status = 'شهری با این نام پیدا نشد.';
    } else if (cities.length === 1) {
      await showCityWeather(cities[0]);
      status = message.textContent;
    } else {
      for (const city of cities) {
        const item = document.createElement('li');
        item.append(cityButton(city, cityLabel(city)));
        results.append(item);
      }
      results.hidden = false;
      status = 'شهر موردنظر را انتخاب کنید.';
    }
  } catch {
    status = 'جست‌وجوی شهر ممکن نبود. اتصال اینترنت را بررسی کنید.';
  } finally {
    setLoading(false, status);
  }
});

// Save the selected unit and update the display.
unitButton.addEventListener('click', () => {
  unit = unit === 'C' ? 'F' : 'C';
  writeStorage('weather:unit', unit);
  renderWeather();
});

renderRecent();
