# Live Persian voice input

## Architecture

- The voice-chat mode streams 16 kHz mono PCM from an AudioWorklet to Deepgram Nova-3 over a browser WebSocket.
- Persian is requested explicitly with language=fa; partial results update the existing voice UI.
- Deepgram credentials never enter the browser bundle. The browser requests a 60-second temporary token from the authenticated Supabase Edge Function deepgram-token.
- The Supabase Edge Function requires JWT verification (verify_jwt=true) and reads DEEPGRAM_API_KEY only from Supabase Function Secrets.
- Once a final utterance is received, the existing Mass Diamond ai-chat flow generates the answer and the existing local tiny-ava TTS speaks it.
- The regular microphone button remains on the existing transcription path. Only the dedicated voice-chat mode uses Deepgram.

## Required configuration

1. Create a Deepgram project and API key with permission to grant temporary tokens (Member or higher).
2. In Supabase Dashboard → Edge Functions → Secrets, add DEEPGRAM_API_KEY. Never put this value in GitHub or frontend environment variables.
3. Optionally set DEEPGRAM_REGION to global (default), us, eu, au, or in. For European processing, choose eu.
4. Deploy supabase/functions/deepgram-token/index.ts as deepgram-token with JWT verification enabled.
5. Verify the function returns a short-lived token and the configured regional WebSocket base only to an authenticated user.
6. Test the voice chat from the Netlify Deploy Preview over HTTPS.

Deepgram currently advertises free signup credits; eligibility and remaining credit are account-specific. The integration does not add a payment method or authorize paid usage. If billing is enabled on the provider account, charges may apply after free credits are exhausted. Set a strict provider-side usage/spend limit before enabling this for anyone beyond testing. If no credit remains and billing is not enabled, transcription will stop.

## Consent and privacy

- The voice-chat button presents a consent notice before the first Deepgram connection.
- The notice explains that microphone audio is streamed to an external provider and that provider privacy/retention terms apply.
- Consent is stored locally so the user is not prompted on every turn. The provider path is not started before consent.
- No permanent Deepgram API key is sent to the browser. The browser receives only a short-lived token for the WebSocket handshake.
- Each listening turn is capped at three minutes. The microphone is released after the utterance is finalized or the user stops the turn.
- The token endpoint applies a per-user in-memory limit of 60 token grants per 10 minutes, reusing the existing rate-limit helper. This is a warm-instance abuse guard, not a hard global quota: server instances can restart or scale independently.
- The app must not claim that Deepgram audio is never retained; retention depends on the provider account and its current terms/settings.

## Latency and limitations

- Streaming recognition produces interim text while the user is speaking; endpointing is configured for 450 ms, with a 900 ms utterance-end window.
- This removes the five-second audio-chunk wait from the dedicated voice-chat path. It does not guarantee that the complete AI response begins within 2–3 seconds: network, model generation, and local speech synthesis add latency.
- This remains turn-based: the microphone is released while the answer is spoken and starts again after TTS finishes. Barge-in/full-duplex is not implemented here.
- This is speech-to-text only. User voice cloning is not included; tiny-ava remains the existing local output voice.
- The path requires a configured Deepgram account/key and network access. The old microphone flow remains available separately.

## Verification checklist

- [ ] Set the Supabase secret and deploy the function with JWT verification enabled.
- [ ] Confirm an unauthenticated request is rejected.
- [ ] Confirm a missing secret returns a safe 503 without leaking provider details.
- [ ] Test Persian speech in Chrome Android and Firefox Android.
- [ ] Test short pauses, continuous speech, numbers, names, and Persian/English code-switching.
- [ ] Verify the final transcript is not duplicated and that the microphone is released after each turn.
- [ ] Measure time-to-first-interim, end-of-turn detection, AI first-token, and first audio playback separately.
- [ ] Confirm the provider account cannot incur unexpected paid usage before enabling production use.
- [ ] Add a durable shared quota/usage ledger before public rollout; the in-memory token limiter is not sufficient as the only cost control.

## Persian voice cloning research (2026-12-21)

Voice cloning is intentionally not wired into the app yet.

- Audio8-Persian-TTS is Apache-2.0 and demonstrates Persian zero-shot voice cloning, but it is a 0.6B-parameter model. Its published workflow uses a CUDA GPU; the repository reports a 3.32/5 naturalness score and somewhat robotic prosody. The example uses a clean 5–10 second reference clip plus its exact transcript. It is a possible free-Colab prototype, not a validated on-device Android runtime or reliable production service: https://github.com/ard9/Audio8-Persian-TTS
- Pocket-TTS Farsi v2 is a smaller 109.5M-parameter CPU model with short-prompt cloning, but its model license is CC-BY-NC-4.0 (non-commercial). It also requires a separate Persian phonemizer; it must not be added to a commercial Mass Diamond build without a different license: https://huggingface.co/mehdi-hf/pocket-tts-farsi-v2
- ParsVoice XTTS-v2 supports Persian zero-shot cloning from a short reference clip, but its model card states the inherited Coqui Public Model License restricts commercial use: https://huggingface.co/MohammadJRanjbar/ParsVoice-XTTS
- Current tiny-ava remains the local output voice. It is small and fast, but does not clone the user's voice.

Do not collect or upload a voice sample yet. The future enrollment flow should use the selected model's exact sample requirements (Audio8's current example: 5–10 seconds plus exact transcript), and only after compatible runtime, licensing, private storage, explicit consent, and deletion workflow are implemented. The future enrollment flow should capture only the sample length required by the selected model, store it privately, allow replacement/deletion, and never expose the raw sample in public chat history.
