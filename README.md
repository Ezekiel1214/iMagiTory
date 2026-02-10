<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://github.com/user-attachments/assets/0aa67016-6eaf-458a-adb2-6e31a0763ed6" />
</div>

# iMagiTory

A React + TypeScript app that turns children’s drawings into scripts, stories, storyboard frames, and narrated audio using Gemini.

## Run locally

**Prerequisites**
- Node.js 18+

1. Install dependencies:
   ```bash
   npm install
   ```
2. Set your Gemini API key as `API_KEY` (for example in `.env.local`):
   ```bash
   API_KEY=your_key_here
   ```
3. Start the dev server:
   ```bash
   npm run dev
   ```

## Key implementation rules

- SDK: `@google/genai` (do not use legacy `GoogleGenerativeAI`).
- API key source: `process.env.API_KEY`.
- Audio: TTS PCM decoding is handled client-side with custom decoding helpers.

## Project handover

See [PROJECT_HANDOVER.md](./PROJECT_HANDOVER.md) for architecture, feature flows, model configuration, known limits, and future guardrails.
