import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';

import { assistantTechnologies } from '../src/api/assistant-technologies.ts';
import * as theme from '../src/constants/theme.ts';
import * as markdown from '../src/features/assistant/markdown.ts';
import { en } from '../src/i18n/en.ts';
import { hi } from '../src/i18n/hi.ts';
import { te } from '../src/i18n/te.ts';

const { parseAnswerMarkdown, plainAnswer, safeAnswerLink } = markdown;

test('formats headings, bold, paragraphs, bullets and original ordered-list numbers', () => {
  const blocks = parseAnswerMarkdown('# Check the plants\n\nLook **under the leaves** first.\n\n- Compare plants.\n7) Check nearby rows.');
  assert.deepEqual(blocks.map(({ kind }) => kind), ['heading', 'paragraph', 'item', 'item']);
  assert.deepEqual(blocks[1].content.filter(({ bold }) => bold).map(({ text }) => text), ['under the leaves']);
  assert.deepEqual(blocks.filter(({ kind }) => kind === 'item').map(({ marker }) => marker), ['•', '7)']);
  assert.equal(plainAnswer(blocks),
    'Check the plants\n\nLook under the leaves first.\n\n• Compare plants.\n\n7) Check nearby rows.');
});

test('preserves escaped punctuation, local characters and paragraph breaks', () => {
  const blocks = parseAnswerMarkdown('## నేలను పరిశీలించండి\n\n**తేమ**ను చూడండి.\n\n## मिट्टी की जाँच\n\n\\* निशान रखें।');
  assert.equal(plainAnswer(blocks), 'నేలను పరిశీలించండి\n\nతేమను చూడండి.\n\nमिट्टी की जाँच\n\n* निशान रखें।');
});

test('restricts interactive links to HTTPS web destinations without credentials', () => {
  for (const valid of ['https://example.org', 'https://extension.example.org/advice_(soil)#check', 'https://example.org:443/?q=pH']) {
    assert.equal(safeAnswerLink(valid), valid);
  }
  for (const unsafe of [
    'javascript:alert(1)', 'data:text/html,x', 'file:///test', 'intent://launch', 'mailto:notice@example.org',
    'http://example.org', '//example.org', 'https://127.0.0.1/', 'https://user:password@example.org',
    'https://example.org\\@another.example', 'https://exa mple.org/', 'https://example.org/%0Aunsafe',
    'https://example.org:65536/x', 'https://example.org/\u202exyz',
  ]) {
    assert.equal(safeAnswerLink(unsafe), null, unsafe);
  }
  const blocks = parseAnswerMarkdown('Read **[Soil guide](https://example.org/advice_(soil))** or [this](javascript:alert(1)).');
  const parts = blocks[0].content;
  assert.deepEqual(parts.filter(({ href }) => href).map(({ text, href, bold }) => ({ text, href, bold })),
    [{ text: 'Soil guide', href: 'https://example.org/advice_(soil)', bold: true }]);
  assert.equal(plainAnswer(blocks), 'Read Soil guide (https://example.org/advice_(soil)) or this.');
});

test('keeps HTML inert and strips tags, comments and executable blocks from display and copy', () => {
  const blocks = parseAnswerMarkdown('<b>Observe first.</b>\n<script src=x>hidden()</script>\n'
    + '<STYLE>body {display:none}</STYLE><!-- secret -->\n<img src=x onerror=alert(1)>\n**Keep this warning.**');
  assert.equal(plainAnswer(blocks), 'Observe first.\n\nKeep this warning.');
});

test('stacks table fields without losing headers, empty cells or a following warning', () => {
  const blocks = parseAnswerMarkdown('| Check | Observation | Caution |\n| :--- | ---: | --- |\n'
    + '| Leaf | **Spots \\| edges** | |\n| Root | तने के पास देखें | స్థానిక సలహా |\n\n**Ask before treating.**');
  assert.deepEqual(blocks.map(({ kind }) => kind), ['tableRow', 'tableRow', 'paragraph']);
  assert.equal(plainAnswer(blocks), 'Check: Leaf\nObservation: Spots | edges\nCaution\n\n'
    + 'Check: Root\nObservation: तने के पास देखें\nCaution: స్థానిక సలహా\n\nAsk before treating.');
  assert.equal(plainAnswer(parseAnswerMarkdown('Crop | Notes\n--- | ---\nMissing columns\n\nKeep this warning.')),
    'Crop | Notes\n--- | ---\nMissing columns\n\nKeep this warning.');
});

function loadComponent(path, mocks) {
  const require = createRequire(import.meta.url);
  const source = readFileSync(new URL(path, import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } });
  const exports = {};
  new Function('exports', 'require', outputText)(exports, (id) => mocks[id] ?? require(id));
  return exports;
}

function renderMessage(answer, translations = en) {
  const clicks = {};
  const opened = [];
  const clipboard = [];
  const mocks = {
    'expo-clipboard': { setStringAsync: async (...args) => { clipboard.push(args); return true; } },
    'react-native': {
      View: ({ children }) => createElement('div', null, children),
      Text: ({ children, accessibilityRole, accessibilityLabel, onPress, style }) => {
        if (accessibilityRole === 'link') {
          clicks.link = onPress;
          return createElement('span', { role: 'link', 'aria-label': accessibilityLabel }, children);
        }
        const strong = (Array.isArray(style) ? style : [style]).some((part) => part?.fontWeight === '700');
        return createElement(accessibilityRole === 'header' ? 'h2' : strong ? 'strong' : 'span', null, children);
      },
      StyleSheet: { create: (styles) => styles },
      Linking: { openURL: async (url) => { opened.push(url); } },
    },
    '@/api/assistant': { assistantErrorMessage: () => null },
    '@/components/status-card': {},
    '@/components/ui': { ActionButton: ({ label, onPress }) => {
      clicks[label] = onPress;
      return createElement('button', null, label);
    } },
    '@/constants/theme': theme,
    '@/i18n/language': { useLanguage: () => ({ t: (key) => translations[key] }) },
    './markdown': markdown,
  };
  mocks['./answer-content'] = loadComponent('../src/features/assistant/answer-content.tsx', mocks);
  const { AssistantMessage } = loadComponent('../src/features/assistant/message.tsx', mocks);
  const response = { success: true, answer, model: 'openai/gpt-oss-120b', provider: 'Groq' };
  const html = renderToStaticMarkup(createElement(AssistantMessage, {
    turn: { id: 1, state: 'answered', question: 'Check the field', response }, cancel: () => {}, waiting: false,
  }));
  return { html, clicks, clipboard, opened };
}

test('renders branded native answers with formatting and links and keeps provider attribution out of the bubble', () => {
  const answer = '## ముఖ్యమైనది\n\n**तुरंत.** [Unsafe](javascript:alert(1)) [Extension](https://example.org/soil)'
    + '\n\n<script>alert(5)</script>\n| Check | Important |\n| --- | --- |\n| Soil | Keep the warning |';
  for (const translations of [en, te, hi]) {
    const { html, clicks, opened } = renderMessage(answer, translations);
    assert.match(html, /AgriSmart AI Assistant/);
    assert.doesNotMatch(html, /gpt-oss|groq|whisper/i);
    assert.ok(html.includes('<h2><span>ముఖ్యమైనది'));
    assert.ok(html.includes('<strong>तुरंत।</strong>') || html.includes('<strong>तुरंत.</strong>'));
    assert.ok(html.includes('Keep the warning'));
    assert.doesNotMatch(html, /<table|<script|javascript:|alert\(5\)/i);
    assert.equal((html.match(/role="link"/g) ?? []).length, 1);
    clicks.link();
    assert.deepEqual(opened, ['https://example.org/soil']);
  }
});

test('shows demo and latest reported technologies under localized Profile About', () => {
  const container = ({ children }) => createElement('div', null, children);
  function renderProfile(dictionary) {
    const { default: Profile } = loadComponent('../src/app/profile.tsx', {
      'expo-constants': { default: {} },
      'expo-router': { useLocalSearchParams: () => ({}) },
      'react-native': { View: container, Text: container, StyleSheet: { create: (styles) => styles } },
      '@/api/assistant-technologies': { assistantTechnologies },
      '@/components/backend-connection': { BackendConnection: () => null },
      '@/components/icon': {},
      '@/components/screen': { Screen: container },
      '@/components/status-card': {},
      '@/components/ui': {
        PageHeading: () => null,
        SectionTitle: ({ children }) => createElement('h2', null, children),
        FeatureRow: ({ title, description, status }) => createElement('div', null, title, ' ', description, ' ', status),
      },
      '@/constants/theme': theme,
      '@/i18n/language': { languageOptions: [], useLanguage: () => ({ t: (key) => dictionary[key] }) },
    });
    return renderToStaticMarkup(createElement(Profile));
  }
  const defaults = renderProfile(en);
  assert.match(defaults, /openai\/gpt-oss-120b · GroqCloud/);
  assert.match(defaults, /whisper-large-v3-turbo · GroqCloud/);
  assert.ok(defaults.includes(en.aiDemoSetup));

  assistantTechnologies.report('answers', { model: 'openai/gpt-oss-20b', provider: 'Groq' });
  assistantTechnologies.report('transcription', { model: 'whisper-large-v3', provider: 'Groq' });
  for (const dictionary of [en, te, hi]) {
    const html = renderProfile(dictionary);
    assert.ok(html.indexOf(dictionary.about) < html.indexOf(dictionary.aiTechnologies));
    assert.ok(html.includes(dictionary.aiReported));
    assert.ok(html.includes(dictionary.aiDeviceSpeech));
    assert.match(html, /openai\/gpt-oss-20b · GroqCloud/);
    assert.match(html, /whisper-large-v3 · GroqCloud/);
    assert.doesNotMatch(html, /gpt-oss-120b|whisper-large-v3-turbo/);
  }
});

test('invokes the existing clipboard with readable text, safe link targets and all warnings', async () => {
  const { clicks, clipboard } = renderMessage('### Soil check\n\n- **Look first.**\n\n'
    + 'See [Extension](https://example.org) or [ignore](file:///x).\n\n**Avoid treatment without a diagnosis.**');
  clicks[en.assistantCopy]();
  await Promise.resolve();
  assert.deepEqual(clipboard, [[
    'Soil check\n\n• Look first.\n\nSee Extension (https://example.org) or ignore.\n\nAvoid treatment without a diagnosis.',
    { android: { isSensitive: true } },
  ]]);
});
