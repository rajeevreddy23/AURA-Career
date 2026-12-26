/** Run: npm run test:voice. Providers are stubbed: this checks routing and identity, not how the audio sounds. */
import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';
import { detectScriptLanguage, resolveSpeechLang, splitSentences, completeSentences, speechText } from '../src/lib/voice/language';
import { PREVIEW_TEXT, VOICE_LANGS, VOICE_PROFILES, resolveVoiceName } from '../src/lib/voice/config';
import { TEACHERS } from '../src/lib/ai/teachers';

async function main() {
  // detection, including code-switching
  assert.equal(detectScriptLanguage('A hash map stores key and value pairs.'), null);
  assert.equal(detectScriptLanguage('హాష్ మ్యాప్ అనేది key value జతలను నిల్వ చేస్తుంది'), 'te');
  assert.equal(detectScriptLanguage('ஹாஷ் மேப் என்பது ஒரு data structure ஆகும்'), 'ta');
  assert.equal(detectScriptLanguage('हैश मैप एक data structure है'), 'hi');
  assert.equal(resolveSpeechLang('This line is in English.', { appLang: 'te' }), 'en');
  assert.equal(resolveSpeechLang('ఇది తెలుగు.', { appLang: 'en' }), 'te');
  // never read a script with a voice that cannot read it, even with detection off
  assert.equal(resolveSpeechLang('यह हिन्दी है।', { appLang: 'en', autoDetect: false }), 'hi');
  assert.equal(resolveSpeechLang('Bonjour tout le monde.', { appLang: 'fr' }), 'fr');
  assert.equal(resolveSpeechLang('42', { appLang: 'en', override: 'ta' }), 'ta');

  assert.equal(splitSentences('यह पहला वाक्य काफी लंबा है। यह दूसरा वाक्य भी लंबा है।').length, 2);
  assert.equal(splitSentences('Use a key, e.g. a name, to look things up. Then read the value back.').length, 2);
  const long = 'word '.repeat(200);
  assert.ok(splitSentences(long).every(s => s.text.length <= 300));
  assert.deepEqual(completeSentences('The first sentence is done. The second is still'), ['The first sentence is done.']);
  assert.deepEqual(completeSentences('Version 3.'), []); // may be the middle of "3.11"
  assert.equal(speechText('Lookup is **$O(1)$** on average 🎯'), 'Lookup is O of 1 on average');

  // identities
  assert.equal(new Set(TEACHERS.map(t => VOICE_PROFILES[t.id].voice)).size, 5);
  assert.equal(resolveVoiceName('coach', 'Kore'), 'Charon'); // a female voice is refused for a male teacher

  // route: 5 teachers x 4 languages through each provider, with the network stubbed
  const calls: Array<{ url: string; body: any; headers: any }> = [];
  let failing: string[] = [];
  globalThis.fetch = (async (url: any, init: any) => {
    const u = String(url); calls.push({ url: u, body: JSON.parse(init.body), headers: init.headers });
    if (failing.some(f => u.includes(f))) return new Response('no', { status: 500 });
    if (u.includes('texttospeech')) return Response.json({ audioContent: 'QUJD' });
    return Response.json({ steps: [{ type: 'model_output', content: [{ type: 'audio', data: 'QUJD', mime_type: 'audio/wav' }] }] });
  }) as typeof fetch;
  const { POST } = await import('../src/app/api/teacher-voice/route');
  let ip = 0;
  const ask = async (body: object) => {
    const res = await POST(new NextRequest('http://x/api/teacher-voice', { method: 'POST', body: JSON.stringify(body), headers: { 'x-forwarded-for': `10.0.0.${ip++ % 200}` } }));
    return { status: res.status, data: await res.json() };
  };

  process.env.GOOGLE_TTS_API_KEY = 'test'; process.env.GEMINI_API_KEY = 'test';
  for (const provider of ['google', 'gemini']) {
    process.env.TTS_PROVIDERS = provider;
    for (const t of TEACHERS) for (const lang of VOICE_LANGS) {
      const { status, data } = await ask({ teacherId: t.id, lang, text: PREVIEW_TEXT[lang](t.name) });
      assert.equal(status, 200); assert.equal(data.lang, lang); assert.equal(data.voice, VOICE_PROFILES[t.id].voice);
      const sent = calls[calls.length - 1];
      if (provider === 'google') assert.equal(sent.body.voice.name, `${lang}-IN-Chirp3-HD-${data.voice}`);
      else assert.equal(sent.body.generation_config.speech_config[0].voice, data.voice);
      assert.ok(!sent.url.includes('key='), 'API key must not be in the URL');
    }
  }
  // caching
  process.env.TTS_PROVIDERS = 'google';
  const before = calls.length;
  await ask({ teacherId: 'coach', lang: 'en', text: 'Cache me please.' });
  assert.equal((await ask({ teacherId: 'coach', lang: 'en', text: 'Cache me please.' })).data.cached, true);
  assert.equal(calls.length, before + 1);
  // failover, then total failure
  process.env.TTS_PROVIDERS = 'google,gemini'; failing = ['texttospeech'];
  assert.equal((await ask({ teacherId: 'expert', lang: 'te', text: 'ఒక పరీక్ష.' })).data.provider, 'gemini');
  failing = ['texttospeech', 'generativelanguage'];
  const down = await ask({ teacherId: 'expert', lang: 'ta', text: 'ஒரு சோதனை.' });
  assert.equal(down.status, 503); assert.equal(down.data.lang, 'ta');
  // Kokoro is English only, so it can never answer a Telugu request
  process.env.TTS_PROVIDERS = 'kokoro'; process.env.KOKORO_TTS_URL = 'http://kokoro.test';
  assert.equal((await ask({ teacherId: 'coach', lang: 'te', text: 'పరీక్ష.' })).data.configured, false);
  assert.equal((await ask({ teacherId: 'coach', lang: 'xx', text: 'hello' })).status, 400);
  console.log('voice tests passed');
}
main().catch(e => { console.error(e); process.exit(1); });
