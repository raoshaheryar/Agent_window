const remembered = new Set<string>();

const ENV_KEYS = [
  'MUSAVIRPRO_API_URL',
  'MUSAVIRPRO_USERNAME',
  'MUSAVIRPRO_PASSWORD',
  'GIB_USERNAME',
  'GIB_PASSWORD',
  'TAXPAYER_WS_NAME',
  'TAXPAYER_WS_USERNAME',
  'TAXPAYER_WS_PASSWORD',
  'AGENTDESK_BASE_URL',
  'AGENTDESK_API_HOST',
  'AGENTDESK_EMAIL',
  'AGENTDESK_PASSWORD',
  'AUTOMATION_OTP',
];

export function rememberSensitive(value: string | undefined): void {
  const trimmed = value?.trim() ?? '';
  if (trimmed.length >= 3) remembered.add(trimmed);
}

export function redactSensitive(value: string): string {
  const secrets = [...ENV_KEYS.map((key) => process.env[key]), ...remembered]
    .map((item) => item?.trim() ?? '')
    .filter((item) => item.length >= 3)
    .sort((left, right) => right.length - left.length);
  let safe = value;
  for (const secret of secrets) safe = safe.split(secret).join('[redacted]');
  return safe.replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[redacted]');
}
