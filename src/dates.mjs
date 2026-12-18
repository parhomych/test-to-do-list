const DATE_KEY = /^(\d{4})-(\d{2})-(\d{2})$/;

export function parseDateKey(value) {
  const match = typeof value === 'string' && DATE_KEY.exec(value);
  if (!match) throw new RangeError('Date key must use YYYY-MM-DD.');
  const [, yearText, monthText, dayText] = match;
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  if (year < 1 || month < 1 || month > 12 || day < 1) {
    throw new RangeError('Date key is outside the supported calendar.');
  }
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  if (day > daysInMonth) throw new RangeError('Date key is not a real date.');
  return { year, month, day };
}

export function formatDateKey(year, month, day) {
  const values = [year, month, day].map(Number);
  if (!values.every(Number.isInteger)) throw new RangeError('Date components must be integers.');
  const key = `${String(values[0]).padStart(4, '0')}-${String(values[1]).padStart(2, '0')}-${String(values[2]).padStart(2, '0')}`;
  parseDateKey(key);
  return key;
}

export function getLocalDateKey(now = new Date()) {
  return formatDateKey(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

export function addDays(dateKey, amount) {
  const { year, month, day } = parseDateKey(dateKey);
  if (!Number.isSafeInteger(amount)) throw new RangeError('Day offset must be a safe integer.');
  const civil = new Date(0);
  civil.setUTCHours(0, 0, 0, 0);
  civil.setUTCFullYear(year, month - 1, day + amount);
  if (civil.getUTCFullYear() < 1 || civil.getUTCFullYear() > 9999) {
    throw new RangeError('Date is outside the supported range.');
  }
  return formatDateKey(civil.getUTCFullYear(), civil.getUTCMonth() + 1, civil.getUTCDate());
}

export function formatDateLabel(dateKey) {
  const { year, month, day } = parseDateKey(dateKey);
  const date = new Date(0);
  date.setUTCHours(0, 0, 0, 0);
  date.setUTCFullYear(year, month - 1, day);
  return new Intl.DateTimeFormat('ru-RU', {
    day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
  }).format(date).replace(/ г\.?$/, ' г.');
}
