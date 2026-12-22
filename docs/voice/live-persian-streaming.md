# Continuous Persian voice chat

## Architecture

- The dedicated voice-chat mode uses Deepgram Flux STT multilingual v1.5: model flux-general-multi-v1.5 on the v2/listen WebSocket endpoint.
- Persian and English are supplied as language hints (fa, en), allowing common Persian/English code-switching.
- The browser AudioWorklet converts microphone input to 16 kHz mono linear16 PCM and sends 80 ms frames, the chunk size Deepgram recommends for Flux.
- One WebSocket remains open for the entire voice session, preserving Flux v1.5 cross-turn context.
- Flux TurnInfo Update events refresh the live transcript; StartOfTurn interrupts active local TTS and cancels an in-progress Mass Diamond chat response; EndOfTurn submits the final transcript to the existing ai-chat flow. A manual stop sends ForceEndTurn and waits briefly for the final transcript before closing the stream.
- The microphone remains active while tiny-ava speaks, so the user can barge in. Browser echo cancellation and noise suppression are enabled; headphones are recommended to reduce speaker echo and false interruptions.
- The existing local tiny-ava TTS remains the output voice. No user voice cloning is included.
- The regular microphone dictation path remains separate and authenticated. It records the full utterance and uses server-side Whisper auto-language detection plus conservative Persian correction; browser-vendor SpeechRecognition is not invoked implicitly.
- Optional live preview can send independent five-second chunks to Whisper, and the branch marks these requests as preview-only so they skip the correction LLM. It is gated off by default with `VITE_TRANSCRIBE_PREVIEW_SAFE`; enable it only after the deployed `transcribe` Edge Function understands `preview=true`. The current production function is v279, so keep the flag unset until the updated function is explicitly deployed. The final full recording remains authoritative and receives the normal correction pass.

## Endpoint and regional limitation

- Flux STT v1.5 multilingual is currently available on Deepgram's global endpoint (api.deepgram.com). The versioned v1.5 model is not yet available on EU, IN, or AU regional endpoints.
- The Edge Function defaults to global and rejects a non-global DEEPGRAM_REGION rather than silently sending audio outside a requested region.
- If EU-only data residency is mandatory, do not enable this Flux v1.5 path yet. Wait for regional v1.5 availability or choose a separate region-compatible model with its different turn-detection behavior.
- This limitation is disclosed in the in-app consent dialog.

## Required configuration

1. Create a Deepgram project and API key with permission to grant temporary tokens (Member or higher).
2. In Supabase Dashboard → Edge Functions → Secrets, add DEEPGRAM_API_KEY. Keep the key out of GitHub and frontend environment variables.
3. Leave DEEPGRAM_REGION unset or set it to global. Any regional value currently returns a safe 503.
4. Deploy supabase/functions/deepgram-token/index.ts as deepgram-token with JWT verification enabled (verify_jwt=true).
5. Verify the function returns a short-lived token only to authenticated users.
6. Test the voice chat from the Netlify Deploy Preview over HTTPS.

Deepgram advertises free signup credits; eligibility and remaining credit are account-specific. The integration does not add a payment method or authorize paid usage. If billing is enabled on the provider account, charges may apply after free credits are exhausted. Set a strict provider-side spend limit before enabling this for anyone beyond testing.

## Consent, privacy, and cost controls

- The voice-chat button presents a consent notice before the first Deepgram connection.
- The notice explains that audio is streamed continuously, including while the assistant speaks, and that Flux v1.5 currently uses the global endpoint.
- Consent is stored locally and can be revoked in the voice-chat UI. The provider path is not started before consent.
- No permanent Deepgram API key is sent to the browser. The browser receives only a short-lived token for the WebSocket handshake.
- Each voice session is capped at ten minutes. The microphone is released when the session ends or the user stops it.
- Token grants are throttled to six per user per ten minutes per warm Edge Function instance. This is an abuse guard, not a durable global quota; instances can restart or scale independently.
- Add a durable shared usage quota and provider-side spend limit before public rollout.
- Do not claim that Deepgram audio is never retained; retention depends on the provider account and its current terms/settings.

## Latency and limitations

- Flux STT provides model-native StartOfTurn and EndOfTurn events. Deepgram reports approximately 260 ms p50 end-of-turn detection at defaults; this is a provider metric, not a guaranteed Mass Diamond end-to-end response time.
- The current implementation uses confirmed EndOfTurn only, with eot_threshold=0.7 and eot_timeout_ms=4000. The fallback Whisper voice-chat mode ends a turn after 1.8 seconds of measured silence. A manual stop sends ForceEndTurn and waits up to three seconds for the final transcript before closing the live stream.
- EagerEndOfTurn is intentionally disabled: the existing ai-chat endpoint charges message quota and persists a completed exchange before the client confirms the speculative turn. Aborting on TurnResumed cannot undo those server-side effects, so enabling eager mode would risk duplicate or orphaned history and quota consumption. Re-enable it only after a server-side prepare/commit flow stores drafts without quota or history writes and commits exactly once after EndOfTurn.
- The microphone stays open during TTS and StartOfTurn cancels the current streamed response. A live connection failure switches to the authenticated Whisper fallback. Echo can still cause false interruptions on speakerphone; headphones are recommended.
- The first Persian TTS playback downloads approximately 46.5 MB of local model assets (cached afterward), plus the ONNX runtime. AI generation and local speech synthesis add latency; measure each stage on real Android devices.
- The token Edge Function has been deployed with JWT verification; the UI remains on a draft PR. Real authenticated microphone, end-of-turn, interruption, and TTS tests are still required before release.

## Verification checklist

- [ ] Set the Supabase secret and deploy the function with JWT verification enabled.
- [ ] Confirm an unauthenticated request is rejected.
- [ ] Confirm a missing secret returns a safe 503 without leaking provider details.
- [ ] Test Persian speech in Android Chrome and Firefox.
- [ ] Test Persian/English code-switching, names, numbers, and short replies across several turns.
- [ ] Verify the same WebSocket remains open across turns and the microphone remains active during TTS.
- [ ] Speak while the assistant is talking; verify StartOfTurn stops TTS and cancels the current answer without duplicate messages.
- [ ] Test manual stop during speech and verify ForceEndTurn returns the final words before closing.
- [ ] Simulate a live WebSocket disconnect and verify the authenticated Whisper fallback starts without losing the chat session.
- [ ] Test speakerphone echo and headphones.
- [ ] Measure time-to-interim, EndOfTurn, first AI token, and first audio playback separately.
- [ ] Confirm provider-side usage/spend limits before enabling public use.

## Persian voice cloning research (2026-12-21)

Voice cloning is intentionally not wired into the app yet.

- Audio8-Persian-TTS is Apache-2.0 and demonstrates Persian zero-shot voice cloning, but it is a 0.6B-parameter model. Its published workflow uses a CUDA GPU; the repository reports a 3.32/5 naturalness score and somewhat robotic prosody. The example uses a clean 5–10 second reference clip plus its exact transcript. It is a possible free-Colab prototype, not a validated on-device Android runtime or reliable production service: https://github.com/ard9/Audio8-Persian-TTS
- Pocket-TTS Farsi v2 is a smaller 109.5M-parameter CPU model with short-prompt cloning, but its model license is CC-BY-NC-4.0 (non-commercial). It also requires a separate Persian phonemizer; it must not be added to a commercial Mass Diamond build without a different license: https://huggingface.co/mehdi-hf/pocket-tts-farsi-v2
- ParsVoice XTTS-v2 supports Persian zero-shot cloning from a short reference clip, but its model card states the inherited Coqui Public Model License restricts commercial use: https://huggingface.co/MohammadJRanjbar/ParsVoice-XTTS
- Current tiny-ava remains the local output voice. It is small and fast, but does not clone the user's voice.

Do not collect or upload a voice sample yet. The future enrollment flow should use the selected model's exact sample requirements (Audio8's current example: 5–10 seconds plus exact transcript), and only after compatible runtime, licensing, private storage, explicit consent, and deletion workflow are implemented.
