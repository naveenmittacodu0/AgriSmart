type ApiConfiguration =
  | { status: 'configured'; baseUrl: string }
  | { status: 'missing' | 'invalid'; baseUrl: null };

function readApiConfiguration(value: string | undefined): ApiConfiguration {
  const raw = value?.trim();
  if (!raw) return { status: 'missing', baseUrl: null };

  try {
    const url = new URL(raw);
    if (
      (url.protocol === 'http:' || url.protocol === 'https:') &&
      url.hostname &&
      !url.username &&
      !url.password &&
      !url.search &&
      !url.hash
    ) {
      return { status: 'configured', baseUrl: url.href.replace(/\/+$/, '') };
    }
  } catch {
    return { status: 'invalid', baseUrl: null };
  }

  return { status: 'invalid', baseUrl: null };
}

// Expo inlines public variables referenced with literal dot notation.
export const apiConfiguration = readApiConfiguration(process.env.EXPO_PUBLIC_API_BASE_URL);
