import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useContext, useEffect, useRef, useState } from 'react';
import type { PropsWithChildren } from 'react';

import { en } from './en';
import type { TranslationKey } from './en';
import { hi } from './hi';
import { te } from './te';

export const languageOptions = [
  { code: 'en', label: 'English' },
  { code: 'te', label: 'తెలుగు' },
  { code: 'hi', label: 'हिन्दी' },
] as const;

type Language = (typeof languageOptions)[number]['code'];

const dictionaries: Record<Language, Partial<Record<TranslationKey, string>>> = { en, te, hi };
const storageKey = '@agrismart/language';

type LanguageSettings = {
  language: Language;
  ready: boolean;
  error: 'read' | 'write' | null;
  selectLanguage: (language: Language) => void;
  t: (key: TranslationKey) => string;
};

const LanguageContext = createContext<LanguageSettings | null>(null);

export function LanguageProvider({ children }: PropsWithChildren) {
  const [language, setLanguage] = useState<Language>('en');
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<LanguageSettings['error']>(null);
  const latestWrite = useRef<Promise<void>>(Promise.resolve());

  useEffect(() => {
    let mounted = true;
    AsyncStorage.getItem(storageKey).then(
      (value) => {
        if (!mounted) return;
        const saved = languageOptions.find(({ code }) => code === value);
        if (saved) setLanguage(saved.code);
        setReady(true);
      },
      () => {
        if (!mounted) return;
        setError('read');
        setReady(true);
      },
    );
    return () => {
      mounted = false;
    };
  }, []);

  function selectLanguage(next: Language) {
    if (!ready) return;
    setLanguage(next);
    setError(null);

    // Save rapid taps in order so reopening restores the last selection.
    const write = latestWrite.current.then(() => AsyncStorage.setItem(storageKey, next));
    const handled = write.catch(() => {
      if (latestWrite.current === handled) setError('write');
    });
    latestWrite.current = handled;
  }

  function t(key: TranslationKey) {
    return dictionaries[language][key] ?? en[key];
  }

  return (
    <LanguageContext.Provider value={{ language, ready, error, selectLanguage, t }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  const settings = useContext(LanguageContext);
  if (!settings) throw new Error('LanguageProvider is required');
  return settings;
}
