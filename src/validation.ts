import type { FieldError } from './errors.js';
import type { CountryProperties } from './repositories/country-repository.js';

export const COUNTRY_CODE_PATTERN = /^[A-Z]{2}$/;
export const CONTINENT_CODE_PATTERN = /^[A-Z]{2}$/;
export const LANGUAGE_CODE_PATTERN = /^[a-z]{2,3}$/;
/** One or more 1-4 digit calling codes, comma-separated, without "+". */
export const PHONE_PATTERN = /^\d{1,4}(,\d{1,4})*$/;
/** One or more ISO 4217 codes, comma-separated. */
export const CURRENCY_PATTERN = /^[A-Z]{3}(,[A-Z]{3})*$/;

export const LIMITS = {
  name: 100,
  native: 100,
  capital: 100,
  emoji: 16,
  phone: 64,
  currency: 64,
  languages: 30,
  filterName: 100,
} as const;

export const normalizeCountryCode = (code: string): string => code.trim().toUpperCase();
export const normalizeContinentCode = (code: string): string => code.trim().toUpperCase();
export const normalizeLanguageCode = (code: string): string => code.trim().toLowerCase();

type TextField = 'name' | 'native' | 'capital' | 'emoji';

function checkText(field: TextField, value: string, errors: FieldError[]): string {
  const trimmed = value.trim();
  if (!trimmed) {
    errors.push({ field, message: `${field} must not be empty` });
  } else if ([...trimmed].length > LIMITS[field]) {
    errors.push({ field, message: `${field} must be at most ${LIMITS[field]} characters` });
  }
  return trimmed;
}

function checkPattern(
  field: 'phone' | 'currency',
  value: string,
  pattern: RegExp,
  description: string,
  errors: FieldError[],
): string {
  const trimmed = value.trim();
  if (trimmed.length > LIMITS[field] || !pattern.test(trimmed)) {
    errors.push({ field, message: `${field} must be ${description}` });
  }
  return trimmed;
}

const checkPhone = (value: string, errors: FieldError[]) =>
  checkPattern(
    'phone',
    value,
    PHONE_PATTERN,
    'comma-separated calling codes, e.g. 1809,1829',
    errors,
  );

const checkCurrency = (value: string, errors: FieldError[]) =>
  checkPattern(
    'currency',
    value,
    CURRENCY_PATTERN,
    'comma-separated ISO 4217 codes, e.g. USD,USN',
    errors,
  );

function checkContinentCode(value: string, errors: FieldError[]): string {
  const code = normalizeContinentCode(value);
  if (!CONTINENT_CODE_PATTERN.test(code)) {
    errors.push({ field: 'continentCode', message: 'continentCode must be two letters, e.g. EU' });
  }
  return code;
}

function checkLanguageCodes(values: readonly string[], errors: FieldError[]): string[] {
  const codes = [...new Set(values.map(normalizeLanguageCode))];
  if (codes.length > LIMITS.languages) {
    errors.push({
      field: 'languageCodes',
      message: `languageCodes must have at most ${LIMITS.languages} entries`,
    });
  }
  const invalid = codes.filter((code) => !LANGUAGE_CODE_PATTERN.test(code));
  if (invalid.length) {
    errors.push({
      field: 'languageCodes',
      message: `Invalid language codes: ${invalid.join(', ')}`,
    });
  }
  return codes;
}

export interface CreateCountryValues {
  country: CountryProperties;
  continentCode: string;
  languageCodes: string[];
}

export interface CreateCountryRaw {
  code: string;
  name: string;
  native: string;
  capital?: string | null;
  emoji: string;
  currency?: string | null;
  phone: string;
  continentCode: string;
  languageCodes: readonly string[];
}

export type ValidationResult<T> = { ok: true; value: T } | { ok: false; errors: FieldError[] };

/** Empty optional strings are stored as null, so "no capital" has exactly one representation. */
function optional(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

export function validateCreateCountry(
  input: CreateCountryRaw,
): ValidationResult<CreateCountryValues> {
  const errors: FieldError[] = [];

  const code = normalizeCountryCode(input.code);
  if (!COUNTRY_CODE_PATTERN.test(code)) {
    errors.push({ field: 'code', message: 'code must be two letters, e.g. DE' });
  }

  const capital = optional(input.capital);
  const currency = optional(input.currency);

  const country: CountryProperties = {
    code,
    name: checkText('name', input.name, errors),
    native: checkText('native', input.native, errors),
    capital: capital === null ? null : checkText('capital', capital, errors),
    emoji: checkText('emoji', input.emoji, errors),
    currency: currency === null ? null : checkCurrency(currency, errors),
    phone: checkPhone(input.phone, errors),
  };

  const continentCode = checkContinentCode(input.continentCode, errors);
  const languageCodes = checkLanguageCodes(input.languageCodes, errors);

  return errors.length
    ? { ok: false, errors }
    : { ok: true, value: { country, continentCode, languageCodes } };
}

export interface UpdateCountryRaw {
  name?: string | null;
  native?: string | null;
  capital?: string | null;
  emoji?: string | null;
  currency?: string | null;
  phone?: string | null;
  continentCode?: string | null;
  languageCodes?: readonly string[] | null;
}

export interface UpdateCountryValues {
  /** Only the provided fields. A null value clears the property. */
  changes: Partial<Omit<CountryProperties, 'code'>>;
  continentCode?: string;
  languageCodes?: string[];
}

const REQUIRED_UPDATE_FIELDS = [
  'name',
  'native',
  'emoji',
  'phone',
  'continentCode',
  'languageCodes',
] as const;

/**
 * Omitted (undefined) means "leave unchanged". null means "clear", which only nullable fields
 * (capital, currency) accept.
 */
export function validateUpdateCountry(
  input: UpdateCountryRaw,
): ValidationResult<UpdateCountryValues> {
  const errors: FieldError[] = [];

  for (const field of REQUIRED_UPDATE_FIELDS) {
    if (input[field] === null) {
      errors.push({ field, message: `${field} cannot be null; omit it to keep the current value` });
    }
  }

  const changes: UpdateCountryValues['changes'] = {};
  if (typeof input.name === 'string') changes.name = checkText('name', input.name, errors);
  if (typeof input.native === 'string') changes.native = checkText('native', input.native, errors);
  if (typeof input.emoji === 'string') changes.emoji = checkText('emoji', input.emoji, errors);
  if (typeof input.phone === 'string') changes.phone = checkPhone(input.phone, errors);
  if (input.capital !== undefined) {
    const capital = optional(input.capital);
    changes.capital = capital === null ? null : checkText('capital', capital, errors);
  }
  if (input.currency !== undefined) {
    const currency = optional(input.currency);
    changes.currency = currency === null ? null : checkCurrency(currency, errors);
  }

  const value: UpdateCountryValues = { changes };
  if (typeof input.continentCode === 'string') {
    value.continentCode = checkContinentCode(input.continentCode, errors);
  }
  if (Array.isArray(input.languageCodes)) {
    value.languageCodes = checkLanguageCodes(input.languageCodes, errors);
  }

  return errors.length ? { ok: false, errors } : { ok: true, value };
}

export function validateCountryFilterName(name: string | null | undefined): string | null {
  const trimmed = name?.trim();
  return trimmed ? trimmed.slice(0, LIMITS.filterName) : null;
}
