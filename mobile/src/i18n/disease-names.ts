import { cropDisplayName } from './crop-names.ts';

type Language = 'en' | 'te' | 'hi';
type Name = { en: string; te?: string; hi?: string };

const cropNames: Readonly<Record<string, Name>> = {
  blueberry: { en: 'Blueberry', te: 'బ్లూబెర్రీ', hi: 'ब्लूबेरी' },
  'cherry (including sour)': { en: 'Cherry (including sour cherry)', te: 'చెర్రీ (పుల్లని చెర్రీతో సహా)', hi: 'चेरी (खट्टी चेरी सहित)' },
  'corn (maize)': { en: 'Maize', te: 'మొక్కజొన్న', hi: 'मक्का' },
  grape: { en: 'Grape', te: 'ద్రాక్ష', hi: 'अंगूर' },
  peach: { en: 'Peach', te: 'పీచ్', hi: 'आड़ू' },
  'pepper, bell': { en: 'Bell pepper', te: 'క్యాప్సికం', hi: 'शिमला मिर्च' },
  potato: { en: 'Potato', te: 'బంగాళాదుంప', hi: 'आलू' },
  raspberry: { en: 'Raspberry', te: 'రాస్ప్‌బెర్రీ', hi: 'रसभरी' },
  soybean: { en: 'Soybean', te: 'సోయాబీన్', hi: 'सोयाबीन' },
  squash: { en: 'Squash' },
  strawberry: { en: 'Strawberry', te: 'స్ట్రాబెర్రీ', hi: 'स्ट्रॉबेरी' },
  tomato: { en: 'Tomato', te: 'టమాటా', hi: 'टमाटर' },
};

const diseaseNames: Readonly<Record<string, Name>> = {
  'apple scab': { en: 'Apple scab', te: 'ఆపిల్ స్కాబ్', hi: 'सेब की स्कैब बीमारी' },
  'black rot': { en: 'Black rot', te: 'నల్ల కుళ్లు', hi: 'काला सड़न रोग' },
  'cedar apple rust': { en: 'Cedar apple rust' },
  healthy: { en: 'Healthy class', te: 'ఆరోగ్యకరమైన వర్గం', hi: 'स्वस्थ श्रेणी' },
  'powdery mildew': { en: 'Powdery mildew', te: 'బూడిద తెగులు', hi: 'चूर्णिल आसिता' },
  'cercospora leaf spot gray leaf spot': { en: 'Cercospora leaf spot (gray leaf spot)' },
  'common rust': { en: 'Common rust', te: 'సాధారణ తుప్పు తెగులు', hi: 'सामान्य रतुआ' },
  'northern leaf blight': { en: 'Northern leaf blight' },
  'esca (black measles)': { en: 'Esca (black measles)' },
  'leaf blight (isariopsis leaf spot)': { en: 'Leaf blight (Isariopsis leaf spot)' },
  'haunglongbing (citrus greening)': { en: 'Huanglongbing (citrus greening)' },
  'bacterial spot': { en: 'Bacterial spot', te: 'బ్యాక్టీరియా మచ్చలు', hi: 'जीवाणु धब्बा रोग' },
  'early blight': { en: 'Early blight', te: 'తొలి ఆకు మాడు తెగులు', hi: 'अगेती झुलसा' },
  'late blight': { en: 'Late blight', te: 'మలి ఆకు మాడు తెగులు', hi: 'पछेती झुलसा' },
  'leaf scorch': { en: 'Leaf scorch' },
  'leaf mold': { en: 'Leaf mold', te: 'ఆకు బూజు', hi: 'पत्ती की फफूंदी' },
  'septoria leaf spot': { en: 'Septoria leaf spot' },
  'spider mites two-spotted spider mite': { en: 'Two-spotted spider mite' },
  'target spot': { en: 'Target spot' },
  'tomato yellow leaf curl virus': { en: 'Tomato yellow leaf curl virus', te: 'టమాటా పసుపు ఆకు ముడత వైరస్', hi: 'टमाटर पीली पत्ती मोड़क विषाणु' },
  'tomato mosaic virus': { en: 'Tomato mosaic virus', te: 'టమాటా మొజాయిక్ వైరస్', hi: 'टमाटर मोज़ेक विषाणु' },
};

function words(value: string) {
  return value.replace(/_/g, ' ').trim().replace(/\s+/g, ' ');
}

function lookup(names: Readonly<Record<string, Name>>, key: string, language: Language) {
  const name = Object.hasOwn(names, key) ? names[key] : undefined;
  return name?.[language] ?? name?.en;
}

export function diseaseDisplayName(identifier: string, language: Language) {
  const separator = identifier.indexOf('___');
  const disease = words(separator < 0 ? identifier : identifier.slice(separator + 3));
  const display = lookup(diseaseNames, disease.toLowerCase(), language) ?? (disease || identifier);
  if (separator <= 0 || !disease) return { crop: null, disease: display };

  const crop = words(identifier.slice(0, separator));
  const key = crop.toLowerCase();
  const knownCrop = cropDisplayName(key, language);
  return { crop: lookup(cropNames, key, language) ?? (knownCrop === key ? crop : knownCrop), disease: display };
}
