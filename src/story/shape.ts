/** What can be wrong with a story or a change, in words that whoever sent it can act on. */
export class Refused extends Error {}

/** The small part of JSON Schema used here. The same description is shown to an assistant and checked. */
export interface Shape {
  type: 'object' | 'array' | 'string' | 'number' | 'integer' | 'boolean';
  description?: string;
  properties?: Record<string, Shape>;
  required?: readonly string[];
  additionalProperties?: false;
  items?: Shape;
  minItems?: number;
  maxItems?: number;
  minLength?: number;
  maxLength?: number;
  minimum?: number;
  maximum?: number;
  enum?: readonly string[];
}

/** An object that takes only these fields, so that a misspelt one is noticed. */
export const fields = (properties: Record<string, Shape>, required: readonly string[] = []): Shape => ({
  type: 'object',
  properties,
  ...(required.length > 0 && { required }),
  additionalProperties: false,
});

const isType: Record<Shape['type'], (value: unknown) => boolean> = {
  object: (value) => typeof value === 'object' && value !== null && !Array.isArray(value),
  array: Array.isArray,
  string: (value) => typeof value === 'string',
  number: Number.isFinite,
  integer: Number.isSafeInteger,
  boolean: (value) => typeof value === 'boolean',
};

/** Refuses anything that does not have this shape, and says where and why. */
export function checkShape(value: unknown, shape: Shape, where: string): void {
  const refuse = (why: string): never => {
    throw new Refused(`${where} ${why}`);
  };
  if (!isType[shape.type](value)) refuse(`must be of type ${shape.type}.`);
  if (typeof value === 'string') {
    if (shape.minLength && value.trim().length < shape.minLength) refuse('must not be empty.');
    if (shape.maxLength && value.length > shape.maxLength) {
      refuse(`is too long: ${value.length} characters, and at most ${shape.maxLength} fit.`);
    }
    if (shape.enum && !shape.enum.includes(value)) refuse(`must be one of: ${shape.enum.join(', ')}.`);
  } else if (typeof value === 'number') {
    if (shape.minimum !== undefined && value < shape.minimum) refuse(`must be at least ${shape.minimum}.`);
    if (shape.maximum !== undefined && value > shape.maximum) refuse(`must be at most ${shape.maximum}.`);
  } else if (Array.isArray(value)) {
    if (shape.minItems && value.length < shape.minItems) refuse(`needs at least ${shape.minItems}.`);
    if (shape.maxItems && value.length > shape.maxItems) {
      refuse(`has too many: ${value.length}, and at most ${shape.maxItems} fit in one call.`);
    }
    value.forEach((item, index) => checkShape(item, shape.items!, `${where}[${index}]`));
  } else if (shape.properties) {
    const given = value as Record<string, unknown>;
    const { properties } = shape;
    for (const name of shape.required ?? []) {
      if (!Object.hasOwn(given, name)) refuse(`needs "${name}".`);
    }
    for (const [name, inner] of Object.entries(given)) {
      // Only the beginning of a name nobody knows: it may be of any length.
      if (!Object.hasOwn(properties, name)) {
        refuse(`has an unknown field "${name.slice(0, 40)}". Known: ${Object.keys(properties).join(', ')}.`);
      }
      checkShape(inner, properties[name]!, `${where}.${name}`);
    }
  }
}
