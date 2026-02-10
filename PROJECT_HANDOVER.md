# iMagiTory — Project Handover

## 1. Project Overview

- **Name:** iMagiTory
- **Description:** A React web app that brings children’s drawings/characters to life. Users upload artwork, add optional context, and use Google Gemini models to generate scripts, stories, storyboard visuals, and narrated audio.
- **Core Stack:**
  - Frontend: React 19 + TypeScript + Vite
  - Styling: Tailwind CSS (light/dark mode aware)
  - AI SDK: `@google/genai`

## 2. System Instructions & Rules

### API Key Management

- The API key is accessed via `process.env.API_KEY`.
- No UI key-entry flow is used.

### SDK Usage

- Use the modern SDK:
  - `import { GoogleGenAI } from "@google/genai";`
  - `const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });`
- Do **not** use legacy `GoogleGenerativeAI` classes.

### Audio Handling

- The TTS flow returns raw PCM audio.
- Decoding is handled client-side via custom base64/byte conversion and `decodeAndBufferAudio`.
- Avoid adding external audio decoding libraries.
- `AudioContext` lifecycle is managed to comply with autoplay policies.

## 3. Functional Features

### A) Image Analysis (Vision)

- User uploads an image via file picker.
- Client converts image to Base64.
- Model: `gemini-2.5-flash`.
- Prompt asks for detailed character/color/expression analysis that becomes “ground truth” for downstream generation.

### B) Script Generation

- **Single Script:** 6s/10s/15s script from image analysis + optional user context.
- **Continuation:** Next chapter based on prior conversation history.
- **Regeneration:** Rewrites a specific script with an instruction to be different.
- Timestamp formatting is enforced (e.g., `[0s]`, `[2s]`).

### C) Story Mode

- **Full Story Generation:** ~400 words from image analysis.
- **User Write Mode:** User can manually author the story.
- **Story Splitting:** JSON-schema mode converts monolithic story text into an array of script segments.

### D) Storyboard Generation (Image Gen)

- Triggered per script via button.
- Parses timestamped script scenes (e.g., `[0s] Scene ...`).
- Model: `gemini-2.5-flash-image`.
- Prompt includes style suffixes like “cute, cinematic, high-quality photograph”.

### E) Text-to-Speech (TTS)

- Triggered by a per-script “Listen” action.
- Model: `gemini-2.5-flash-preview-tts`.
- Voices: Zephyr, Kore, Puck.
- Playback uses Web Audio API with decoded byte content.

## 4. Prompt Logic & Model Configuration

| Feature | Model | Key Config |
| --- | --- | --- |
| Vision / Text | `gemini-2.5-flash` | Standard generation |
| Story Splitting | `gemini-2.5-flash` | `responseMimeType: "application/json"`, `responseSchema: Type.ARRAY` |
| Image Generation | `gemini-2.5-flash-image` | `responseModalities: [Modality.IMAGE]` |
| Audio Generation | `gemini-2.5-flash-preview-tts` | `responseModalities: [Modality.AUDIO]`, `speechConfig` |

### Prompt Highlights

- Script: “Create an engaging [duration]-second video script... Format with timestamps like `[0s]`...”
- Story split: “Output ONLY a JSON array of strings, where each string is a complete script.”

## 5. Current UI/UX State

- Glassmorphism style with Indigo/Purple gradients.
- Keeps Pacifico-styled headers.
- Core state slices include:
  - `scripts`: text/id plus optional storyboard image data
  - `audioState`: currently playing script, loading state, selected voice
- Responsive layout with mobile-optimized spacing and typography.

## 6. Known Limits & Considerations

- `AudioContext` may suspend in some browsers; call `ctx.resume()` on user interaction when needed.
- Storyboard character consistency between scenes is not guaranteed with independent flash-image generations.
- Very long stories may hit token limits in the split-story phase.

## 7. Guardrails for Future Changes

- Do not replace `@google/genai` imports with legacy SDKs.
- Avoid refactoring PCM decode logic unless required.
- Preserve Pacifico + gradient/glass design language for new UI.
- Keep robust empty-input and API-error handling behavior.
