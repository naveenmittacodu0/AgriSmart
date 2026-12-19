# AgriSmart Web and Android Design System

The web interface uses the same nature-inspired visual language intended for the future native Android app. Apply these semantic tokens in React Native rather than copying browser CSS.

## Color tokens

| Token | Value | Use |
|---|---|---|
| Forest | `#063B27` | Desktop navigation, dark panels |
| Forest soft | `#0D4B31` | Dark hover and supporting surfaces |
| Primary green | `#138A43` | Primary actions and active navigation |
| Leaf green | `#63B84B` | Highlights, progress and decorative detail |
| Soft green | `#E8F5E9` | Selected states and low emphasis surfaces |
| Warm background | `#F5F7F2` | Main app canvas |
| White | `#FFFFFF` | Cards and form surfaces |
| Primary text | `#18251D` | Headings and body text |
| Secondary text | `#748078` | Supporting text and labels |
| Border | `#E5EBE4` | Card and control outlines |

## Typography

Use system UI sans-serif fonts. Use clear medium/semibold headings, readable regular body text, and compact uppercase labels sparingly. Keep web heading tracking slightly tight; in React Native map to `fontWeight` and native system fonts.

## Spacing and shape

Use a 4 px base spacing rhythm. Typical gaps: 8, 12, 16, 24, 32 px. Large cards use 24 px radius; panels use 16–18 px; controls use 10–12 px. Keep touch targets at least 44 px high.

## Elevation and imagery

Use quiet, diffuse green-gray shadows and thin green-gray borders. The hero illustration is local at `web/src/assets/farm-hero.svg`; feature cards use distinct botanical, leaf, nutrient, water, and data icon illustrations. Avoid external image URLs and fake weather/impact statistics. Crop/yield data shown in the UI must come from the API.

## Components

- Buttons: forest/primary green fill for the main action, white text, 10–12 px corners, visible keyboard/focus state.
- Cards: white surface, subtle border, quiet shadow, restrained hover lift on desktop only.
- Forms: explicit labels, 43–44 px controls, green focus ring, clear loading and error states.
- Navigation: forest desktop rail; compact five-item bottom navigation on mobile, with the full menu available from the mobile drawer.
- Assistant: persistent floating action button and conversation panel, positioned above mobile bottom navigation. Keep message state mounted when minimized.
- Advisory output: show the actual API response and its limitations; never turn illustrative heuristics into prescriptions.

## Responsive behavior

- Desktop: fixed 260 px navigation rail, spacious content, two-column dashboard lead and five-column service cards.
- Tablet: narrower rail, collapsed side note, adaptive two/three-column service grid.
- Mobile: slide-in navigation drawer, single-column hero and panels, five-item bottom navigation, floating assistant above it, and one-column service forms.

## Native Android mapping

Use React Native `View`, `Text`, `Pressable`, `TextInput`, `ScrollView`/`FlatList`, and `Image`; retain the API contracts and avoid WebView. Use safe-area insets, native navigation, camera/gallery picker integration, and the same semantic colors, touch sizes, card radii, active states, and loading/error behavior.
