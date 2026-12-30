type CropDisplayNames = { en: string; te?: string; hi?: string };

const names: Readonly<Record<string, CropDisplayNames>> = {
  apple: { en: 'Apple', te: 'ఆపిల్', hi: 'सेब' },
  banana: { en: 'Banana', te: 'అరటి', hi: 'केला' },
  blackgram: { en: 'Black gram', te: 'మినుములు', hi: 'उड़द' },
  chickpea: { en: 'Chickpea', te: 'శనగలు', hi: 'चना' },
  coconut: { en: 'Coconut', te: 'కొబ్బరి', hi: 'नारियल' },
  coffee: { en: 'Coffee', te: 'కాఫీ', hi: 'कॉफ़ी' },
  cotton: { en: 'Cotton', te: 'పత్తి', hi: 'कपास' },
  grapes: { en: 'Grapes', te: 'ద్రాక్ష', hi: 'अंगूर' },
  jute: { en: 'Jute', te: 'జనపనార', hi: 'जूट' },
  kidneybeans: { en: 'Kidney beans', te: 'రాజ్మా', hi: 'राजमा' },
  lentil: { en: 'Lentil', te: 'మసూర్ పప్పు', hi: 'मसूर' },
  maize: { en: 'Maize', te: 'మొక్కజొన్న', hi: 'मक्का' },
  mango: { en: 'Mango', te: 'మామిడి', hi: 'आम' },
  mothbeans: { en: 'Moth beans', te: 'మట్కీ', hi: 'मोठ' },
  mungbean: { en: 'Mung bean', te: 'పెసలు', hi: 'मूँग' },
  muskmelon: { en: 'Muskmelon', te: 'ఖర్బూజా', hi: 'खरबूजा' },
  orange: { en: 'Orange', te: 'నారింజ', hi: 'संतरा' },
  papaya: { en: 'Papaya', te: 'బొప్పాయి', hi: 'पपीता' },
  pigeonpeas: { en: 'Pigeon peas', te: 'కందులు', hi: 'अरहर' },
  pomegranate: { en: 'Pomegranate', te: 'దానిమ్మ', hi: 'अनार' },
  rice: { en: 'Rice', te: 'వరి', hi: 'धान' },
  watermelon: { en: 'Watermelon', te: 'పుచ్చకాయ', hi: 'तरबूज' },
};

export const cropIdentifiers = Object.keys(names);

export function cropDisplayName(identifier: string, language: keyof CropDisplayNames) {
  const crop = Object.hasOwn(names, identifier) ? names[identifier] : undefined;
  return crop?.[language] ?? crop?.en ?? identifier;
}
