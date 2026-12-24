// Dates of birth travel as plain calendar dates, "YYYY-MM-DD". They are never turned
// into local times, which could move them by a day.

export const MIN_AGE = 18;
export const MAX_AGE = 100;

export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

// Today in India, the same day the backend uses to work out the age.
export const todayInIndia = () => new Date(Date.now() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10);

// The API sends "2007-03-14T00:00:00.000Z"; keep the date part.
export const savedDob = (value: unknown): string =>
  typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10) : '';

// Whole-number age, going up on the birthday itself.
export const ageFromDob = (dob: string, today = todayInIndia()): number => {
  const years = Number(today.slice(0, 4)) - Number(dob.slice(0, 4));
  return today.slice(5) >= dob.slice(5) ? years : years - 1;
};

// Why a chosen date can't be saved, or '' when it is fine.
export const dobError = (dob: string): string => {
  if (!dob) return '';
  if (dob > todayInIndia()) return 'Date of birth cannot be in the future';
  const age = ageFromDob(dob);
  if (age < MIN_AGE) return `You must be ${MIN_AGE} or older to use KarmaVerse`;
  if (age > MAX_AGE) return 'Please check your year of birth';
  return '';
};

export const isValidDob = (dob: string): boolean => !!dob && !dobError(dob);

// "2007-03-14" -> "14 Mar 2007"
export const formatDob = (dob: string): string => {
  const [y, m, d] = dob.split('-').map(Number);
  return `${d} ${MONTHS[m - 1].slice(0, 3)} ${y}`;
};

export const daysInMonth = (month: number, year: number): number => new Date(Date.UTC(year, month, 0)).getUTCDate();
