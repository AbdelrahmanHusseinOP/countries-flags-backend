/** Shapes of the nodes as stored in Neo4j. Used as codegen mappers for the GraphQL types. */
export interface CountryRecord {
  code: string;
  name: string;
  native: string;
  capital: string | null;
  emoji: string;
  currency: string | null;
  phone: string;
}

export interface ContinentRecord {
  code: string;
  name: string;
}

export interface LanguageRecord {
  code: string;
  name: string;
}

type NodeProperties = Record<string, unknown>;

function stringProperty(properties: NodeProperties, key: string): string {
  const value = properties[key];
  if (typeof value !== 'string') {
    throw new TypeError(`Expected string property "${key}"`);
  }
  return value;
}

function optionalStringProperty(properties: NodeProperties, key: string): string | null {
  const value = properties[key];
  return typeof value === 'string' ? value : null;
}

export function toCountryRecord(properties: NodeProperties): CountryRecord {
  return {
    code: stringProperty(properties, 'code'),
    name: stringProperty(properties, 'name'),
    native: stringProperty(properties, 'native'),
    capital: optionalStringProperty(properties, 'capital'),
    emoji: stringProperty(properties, 'emoji'),
    currency: optionalStringProperty(properties, 'currency'),
    phone: stringProperty(properties, 'phone'),
  };
}

export function toContinentRecord(properties: NodeProperties): ContinentRecord {
  return { code: stringProperty(properties, 'code'), name: stringProperty(properties, 'name') };
}

export function toLanguageRecord(properties: NodeProperties): LanguageRecord {
  return { code: stringProperty(properties, 'code'), name: stringProperty(properties, 'name') };
}
