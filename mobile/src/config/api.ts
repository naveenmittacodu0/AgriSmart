type ApiConfiguration =
  | { status: 'configured'; baseUrl: string }
  | { status: 'missing' | 'invalid'; baseUrl: null };

export function readApiConfiguration(value: string | undefined): ApiConfiguration {
  const raw = value?.trim();
  if (!raw) return { status: 'missing', baseUrl: null };

  // React Native's URL implementation does not fully validate the authority.
  const match = /^(https?):\/\/([a-z\d.-]+)(?::(\d{1,5}))?(\/[a-z\d/_.~%-]*)?$/i.exec(raw);
  if (!match) return { status: 'invalid', baseUrl: null };

  const [, scheme, hostname, port, path = ''] = match;
  const labels = hostname.split('.');
  const validHost = /^\d+$/.test(labels[labels.length - 1])
    ? labels.length === 4 && labels.every((label) => /^(0|[1-9]\d{0,2})$/.test(label) && Number(label) <= 255)
    : hostname.length <= 253 && labels.every((label) => /^[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?$/i.test(label));
  if (!validHost || (port && (Number(port) < 1 || Number(port) > 65535)) || /%(?![\da-f]{2})/i.test(path)) {
    return { status: 'invalid', baseUrl: null };
  }
  const authority = port ? `${hostname.toLowerCase()}:${Number(port)}` : hostname.toLowerCase();
  return { status: 'configured', baseUrl: `${scheme.toLowerCase()}://${authority}${path.replace(/\/+$/, '')}` };
}

// Expo inlines public variables referenced with literal dot notation.
export const apiConfiguration = readApiConfiguration(process.env.EXPO_PUBLIC_API_BASE_URL);
