export function requireFields(body, fields) {
  const missing = fields.filter((field) => {
    const value = body?.[field];
    return typeof value !== 'string' || !value.trim();
  });
  if (missing.length) {
    const error = new Error(`Missing required fields: ${missing.join(', ')}`);
    error.status = 400;
    throw error;
  }
}

export function asPositiveInteger(value, fallback) {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}
