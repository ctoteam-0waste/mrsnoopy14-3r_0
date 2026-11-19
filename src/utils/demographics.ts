// Gender values the backend accepts on PATCH /users/profile. Sent exactly as
// written (case, hyphen, spaces); anything else is rejected with a 400.
export const GENDER_OPTIONS = ['Male', 'Female', 'Non-binary', 'Prefer to self-describe', 'Prefer not to say', 'Other'];

// The backend stores "Select Later" (or nothing) until the user picks one.
export const NOT_SPECIFIED = 'Not Specified';
export const savedChoice = (value?: string | null): string =>
  value && value !== 'Select Later' ? value : NOT_SPECIFIED;
