# Script to update index.html with clean modern glassmorphic layout, no supporters clutter, and comprehensive i18n hooks

html_content = '''<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="color-scheme" content="dark">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>PANSUM ClipCut · AI Viral Clip Engine</title>
  <link rel="stylesheet" href="/assets/style.css?v=20261122-r7">
</head>
<body>

<aside class="sidebar">
  <a class="brand" href="/">
    <div class="brand-icon">P↗</div>
    <div>PANSUM CLIPCUT<small id="i18n-brand-sub">AI VIRAL CLIP ENGINE</small></div>
  </a>
  <div class="nav-label" id="i18n-nav-ws">WORKSPACE</div>
  <button class="nav active" data-view="editor" id="i18n-nav-editor">◫ &nbsp; Create clips</button>
  <button class="nav" data-view="library" id="i18n-nav-library">▦ &nbsp; My clips <span id="library-count">0</span></button>
  <button class="side-report" id="report-side" type="button">⚑ <span id="i18n-report-btn">Report a problem</span><small id="i18n-report-sub">समस्या बताएँ · opens private report</small></button>
  
  <div class="signature">
    <span id="i18n-sig-title">BUILT FOR THE NEXT VIRAL HIT.</span>
    <small>by <a href="https://www.instagram.com/PANDEY_SUMIT21/" target="_blank" rel="noopener" style="color:inherit">Sumit Pandey (PANSUM)</a> · <a href="https://github.com/pansum21/PANSUM-ClipCut" target="_blank" rel="noopener" style="color:inherit">open-source</a></small>
  </div>
</aside>

<main>
  <header>
    <div class="eyebrow" id="i18n-eyebrow">PANSUM AI CLIPCUT</div>
    <div class="top">
      <h1 id="i18n-headline">Long video. <em>Big moments.</em></h1>
      <span class="social">
        <div class="lang-switch">
          <button id="lang-en" type="button" class="active">EN</button>
          <button id="lang-hi" type="button">हिंदी</button>
        </div>
        <a class="gh" href="https://github.com/pansum21/PANSUM-ClipCut" target="_blank" rel="noopener">★ Star on GitHub · pansum21</a>
        <a class="ig" href="https://www.instagram.com/PANDEY_SUMIT21/" target="_blank" rel="noopener">Follow @PANDEY_SUMIT21</a>
        <button class="don" id="donate">♥ Support PANSUM ClipCut</button>
      </span>
      <dialog id="donate-dialog">
        <b id="i18n-modal-title" style="font-size:18px;color:#00f0ff;display:block;margin-bottom:6px;">Support PANSUM ClipCut Development ♥</b>
        <p id="i18n-modal-desc" style="font-size:13px;color:#cbd5e1;margin-bottom:14px;">Scan with Google Pay, PhonePe, Paytm, or BHIM to donate in INR (0% fee), or use Dodo Payments globally.</p>
        
        <div style="background:#fff;padding:10px;border-radius:10px;display:inline-block;margin-bottom:12px;box-shadow:0 4px 15px rgba(0,0,0,0.5);">
          <img id="don-qr" src="/assets/pansum_upi_qr.jpg" alt="PANSUM UPI QR" style="width:210px;height:auto;display:block;border-radius:6px;">
        </div>
        
        <div style="margin-bottom:12px;">
          <div style="font-size:12px;color:#94a3b8;margin-bottom:6px;">UPI ID: <span id="upi-val" style="font-family:monospace;color:#38bdf8;font-weight:bold;font-size:13px;">pandeysumit21@sbi</span></div>
          <div style="display:flex;gap:8px;justify-content:center;margin-top:6px;">
            <button id="copy-upi-btn" type="button" style="background:#1e293b;border:1px solid #38bdf8;color:#38bdf8;padding:6px 14px;border-radius:6px;cursor:pointer;font-size:12px;font-weight:bold;">📋 Copy UPI ID</button>
            <a id="pay-upi-link" href="upi://pay?pa=pandeysumit21@sbi&pn=SUMIT%20KUMAR%20PANDEY&cu=INR" style="background:#0284c7;color:#fff;padding:6px 14px;border-radius:6px;text-decoration:none;font-size:12px;font-weight:bold;display:inline-flex;align-items:center;">⚡ Pay via UPI App</a>
          </div>
        </div>
        
        <div style="border-top:1px solid #1e293b;padding-top:12px;margin-top:10px;">
          <div id="i18n-modal-dodo-label" style="font-size:11px;color:#94a3b8;margin-bottom:6px;">International & Cards (Dodo Payments):</div>
          <a id="don-dodo" href="https://dodo.pe/pansum-clipper" target="_blank" rel="noopener" style="display:block;background:linear-gradient(135deg,#a855f7,#ec4899);color:#fff;padding:8px 16px;border-radius:6px;text-decoration:none;font-weight:bold;font-size:13px;">🌐 Pay via Dodo Payments ($1 - $5+)</a>
        </div>
        
        <p class="muted" id="i18n-modal-star-note" style="margin-top:12px;font-size:11px;">Cannot donate? A ⭐ on <a href="https://github.com/pansum21/PANSUM-ClipCut" target="_blank" rel="noopener" style="color:#00f0ff">GitHub</a> helps just as much. Thank you!</p>
        <button id="don-close" type="button" style="margin-top:8px;background:#334155;color:#e2e8f0;border:none;padding:6px 20px;border-radius:6px;cursor:pointer;">Close</button>
      </dialog>
    </div>
    <p id="i18n-main-desc">Paste a link. Get captioned 9:16 clips in about two minutes. Free, local, open-source.</p>
    <div class="support-bar" id="support-bar">
      <span id="i18n-supp-desc"><b>Free forever, built by PANSUM.</b> If PANSUM ClipCut saves you time, a small contribution helps pay for GPU compute and new features.</span>
      <span class="support-actions">
        <button class="don-big" id="donate-bar" type="button">♥ Support via UPI / Dodo</button>
        <a class="star-big" href="https://github.com/pansum21/PANSUM-ClipCut" target="_blank" rel="noopener">★ Star on GitHub</a>
      </span>
    </div>
  </header>

  <div class="readiness" id="readiness" role="status" aria-label="System check"></div>

  <section id="editor-view">
    <!-- STEP 01 -->
    <section class="panel import-panel">
      <div class="section-head">
        <h2><span class="step">01</span> <span id="i18n-step1-title">Bring your video</span></h2>
        <label class="upload" id="i18n-upload-label">↑ Upload video<input id="file" type="file" accept="video/*" hidden></label>
      </div>
      <div class="url-row">
        <input id="url" type="url" placeholder="Paste a YouTube, Twitch or Kick replay link">
        <label class="srcq-inline" id="i18n-srcq-label" title="How sharp the video downloaded from YouTube is. 1080p is the default; choose 4K for the sharpest source.">
          <span id="i18n-srcq-span">Download quality</span>
          <select id="srcq">
            <option value="1080" selected>1080p (default)</option>
            <option value="2160">4K (slower, big file)</option>
            <option value="1440">1440p</option>
            <option value="720">720p (fastest)</option>
            <option value="480">480p (saves data)</option>
            <option value="360">360p (lowest data)</option>
          </select>
        </label>
        <button class="primary" id="link">Get preview ↗</button>
        <button class="primary make" id="make">⚡ Make clips</button>
      </div>
      <div class="make-row">
        <span class="muted" id="i18n-make-row-note">Make clips = one click: download → AI picks best moments → captioned 9:16 clips. Uses the Clips / length / layout / caption style below.</span>
      </div>
      <div id="make-results" hidden>
        <div class="progress-track"><div id="make-progress"></div></div>
        <b id="make-status"></b>
        <div id="make-grid" class="make-grid"></div>
      </div>
      <details class="lite" id="part-pick">
        <summary><b id="i18n-part-pick-b">Only a part of the video?</b> <small id="i18n-part-pick-small">optional, downloads just that part</small></summary>
        <div class="controls">
          <label id="i18n-part-start-lbl">From (h:mm:ss)<input id="part-start" type="text" placeholder="0:00:00" inputmode="numeric"></label>
          <label id="i18n-part-end-lbl">To (h:mm:ss)<input id="part-end" type="text" placeholder="0:30:00" inputmode="numeric"></label>
        </div>
        <p class="muted" id="i18n-part-muted">Leave empty to use the whole video. Up to 2 hours at once.</p>
      </details>
      <details class="lite" id="yt-login">
        <summary><b id="i18n-yt-login-b">YouTube blocked the download?</b> <small id="i18n-yt-login-small">use your browser login</small></summary>
        <p class="muted" id="i18n-yt-muted">Sign in to YouTube in your browser, close it, choose it here and press Save, then try again. Firefox works most reliably.</p>
        <div class="controls">
          <label id="i18n-yt-browser-lbl">Browser
            <select id="yt-browser">
              <option value="">Off</option>
              <option value="firefox">Firefox</option>
              <option value="edge">Edge</option>
              <option value="chrome">Chrome</option>
              <option value="brave">Brave</option>
              <option value="opera">Opera</option>
              <option value="vivaldi">Vivaldi</option>
            </select>
          </label>
          <button class="secondary" id="yt-save" type="button">Save</button>
          <span class="muted" id="yt-note"></span>
        </div>
      </details>
      <div class="import-note" id="link-status" role="status">Frames arrive first. Select your areas while the full source downloads.</div>
      <div id="range-pick" class="range-pick" hidden>
        <b id="range-title">Long video</b>
        <p class="muted" id="range-text"></p>
        <div class="controls">
          <label>From (h:mm:ss)<input id="range-start" type="text" value="0:00:00" inputmode="numeric"></label>
          <label>To (h:mm:ss)<input id="range-end" type="text" value="0:30:00" inputmode="numeric"></label>
          <button class="primary" id="range-go">Import this part ↗</button>
        </div>
      </div>
      <div class="progress-track" hidden id="progress-wrap"><div id="progress"></div></div>
      <div id="frames" class="frames"></div>
      <label class="toggle" style="margin-top:12px">
        <input id="auto-analyze" type="checkbox" checked> <span id="i18n-auto-analyze-span">Find highlights automatically when the source is ready</span>
      </label>
    </section>

    <!-- PROCESSING QUEUE -->
    <details class="panel" id="queue-panel">
      <summary><b id="i18n-queue-b">Processing queue</b> · <span id="i18n-queue-sub">save batches for later</span></summary>
      <p class="muted" id="i18n-queue-muted">Queue video links, pause waiting work, or retry an interrupted job. Running work is kept safe.</p>
      <label id="i18n-queue-urls-lbl">Video links, one per line
        <textarea id="queue-urls" rows="3" placeholder="https://www.youtube.com/watch?v=..."></textarea>
      </label>
      <div class="controls">
        <label id="i18n-queue-time-lbl">Start after (optional)<input id="queue-time" type="datetime-local"></label>
        <button class="secondary" id="queue-add">Add videos to queue</button>
        <button id="queue-pause">Pause queue</button>
        <button id="queue-refresh">Refresh queue</button>
      </div>
      <div id="queue-list"></div>
    </details>

    <!-- AI TRANSCRIPT PANEL -->
    <details class="panel" id="ai-panel">
      <summary><b id="i18n-ai-b">🤖 Long stream? Let a free chatbot pick the moments</b> <span class="pill">NEW</span></summary>
      <p class="muted" id="i18n-ai-muted">A chatbot given a 9-hour transcript only really reads the start. So: split the transcript into small parts, paste each part into any free chatbot (Gemini, ChatGPT, Claude…), paste its answers back here, and PANSUM ClipCut downloads only those sections and makes the clips. Needs a YouTube video with captions. Nothing is sent anywhere by PANSUM ClipCut.</p>
      <div class="url-row">
        <input id="ai-url" type="text" placeholder="YouTube video link (a finished stream or video)">
        <button class="primary" id="ai-split">1 · Split into parts</button>
      </div>
      <div class="controls">
        <label id="i18n-ai-parts-lbl">Parts (blank = automatic)<input id="ai-parts" type="number" min="1" max="40" placeholder="auto"></label>
        <label id="i18n-ai-per-lbl">Moments per part<input id="ai-per" type="number" min="1" max="10" value="3"></label>
      </div>
      <div class="muted" id="ai-status"></div>
      <div id="ai-list"></div>
      <h3 style="margin-top:16px" id="i18n-ai-step2-h3">2 · Paste the chatbot answers (all parts together is fine)</h3>
      <textarea id="ai-answers" rows="6" placeholder='[{"start":"00:12:30","end":"00:13:10","title":"Plane crash","hook":"bhai plane gir gaya"}] … or lines like 12:30-13:10 Plane crash'></textarea>
      <div class="controls">
        <button class="secondary" id="ai-read">Read the answers</button>
        <button class="primary" id="ai-make" disabled>3 · Make clips from these moments</button>
      </div>
      <div id="ai-moments"></div>
    </details>

    <!-- CLOUD LLM PANEL -->
    <details class="panel" id="llm-panel">
      <summary><b id="i18n-llm-b">☁ Cloud AI (optional)</b> <span class="pill">NEW</span> <small id="i18n-llm-small">faster titles and moment picking on a slow PC</small></summary>
      <p class="muted" id="i18n-llm-muted">Use any OpenAI-compatible provider (Groq, OpenRouter, Gemini, OpenAI, LM Studio). When this is on, only the <b>text</b> of a candidate clip (its transcript lines) is sent to your provider. Your video, audio and frames never leave this PC. The key stays in <code>data/llm.json</code> on this computer. Off by default.</p>
      <div class="controls">
        <label>Provider<select id="llm-preset"><option value="">Custom</option></select></label>
        <label>Address<input id="llm-url" type="text" placeholder="https://api.groq.com/openai/v1"></label>
        <label>Model<input id="llm-model" type="text" placeholder="llama-3.3-70b-versatile"></label>
        <label>API key<input id="llm-key" type="password" autocomplete="off" placeholder="paste key (kept hidden)"></label>
      </div>
      <div class="controls">
        <label class="check"><input id="llm-on" type="checkbox"> <span id="i18n-llm-on-span">Use Cloud AI instead of Ollama</span></label>
        <button class="primary" id="llm-save" type="button">Save</button>
        <button class="secondary" id="llm-test" type="button">Test connection</button>
        <button class="secondary" id="llm-forget" type="button">Forget key</button>
        <span class="muted" id="llm-note"></span>
      </div>
    </details>

    <!-- CREATORS PANEL -->
    <section class="panel creators-panel">
      <div class="section-head">
        <h2>👥 <span id="i18n-creators-h2">Creators</span> <span class="pill">NEW</span></h2>
        <span class="muted" id="i18n-creators-sub">add a streamer once, clips start by themselves when they go live</span>
      </div>
      <div class="url-row">
        <input id="creator-url" type="text" placeholder="Twitch name (kaicenat) or Twitch / YouTube channel link (youtube.com/@name)">
        <button class="primary" id="creator-add">+ Add creator</button>
      </div>
      <div class="import-note" id="i18n-creators-note">PANSUM ClipCut checks every minute. When a creator on your list goes live, it records the stream and clips the chat spikes with the layout, facecam boxes and caption style you had selected when you added them. Unattended recordings stop after 3 hours.</div>
      <div id="creator-note" class="muted"></div>
      <div id="creator-list"></div>
    </section>

    <!-- LIVE CLIPPING PANEL -->
    <section class="panel live-panel">
      <div class="section-head">
        <h2>⚡ <span id="i18n-live-h2">Live clipping</span> <span class="pill">NEW</span></h2>
        <span class="muted" id="i18n-live-sub">clips while the stream is on</span>
      </div>
      <div class="url-row">
        <input id="live-url" type="text" placeholder="Twitch channel link or YouTube Live link">
        <button class="primary" id="live-start">● Start live clipping</button>
      </div>
      <div class="import-note" id="i18n-live-note">Records the stream, watches chat speed and cuts a clip around every chat spike (starting ~24 s before it). Works only while the stream is live.</div>
      <div id="live-box" hidden>
        <div class="live-stats" id="live-stats"></div>
        <div class="live-actions">
          <button class="secondary" id="live-now">✂ Clip the last 30 s now</button>
          <button class="secondary" id="live-stop">■ Stop</button>
        </div>
        <div id="live-grid" class="make-grid"></div>
      </div>
    </section>

    <!-- STEP 02 -->
    <section class="panel">
      <div class="section-head">
        <h2><span class="step">02</span> <span id="i18n-step2-title">Make it your format</span></h2>
        <span class="muted">9:16 · 1080 × 1920</span>
      </div>
      <div class="controls">
        <label id="i18n-acc-lbl">Caption accuracy
          <select id="accurate">
            <option value="fast" selected>YouTube captions (default)</option>
            <option value="best">Best Hindi: large-v3 (slow)</option>
          </select>
        </label>
        <label id="i18n-mode-lbl">Mode
          <select id="mode">
            <option value="fast">⚡ Fast (~2-3 min)</option>
            <option value="deep">🔬 Deep (slower, smarter)</option>
          </select>
        </label>
        <label id="i18n-count-lbl">Clips<input id="count" type="number" min="1" max="12" value="4"></label>
        <label id="i18n-minlen-lbl">Min length (s)<input id="minlen" type="number" min="5" max="120" value="30"></label>
        <label id="i18n-length-lbl">Max length (s)<input id="length" type="number" min="10" max="180" value="60"></label>
        <button class="secondary" id="analyze">✦ Find highlights</button>
        <span class="muted" id="i18n-analyze-muted">Movement + audio activity.<br>Review each candidate.</span>
      </div>
      <div class="controls output-controls">
        <label id="i18n-aspect-lbl">Output format
          <select id="aspect">
            <option value="vertical">9:16 · Shorts / Reels</option>
            <option value="square">1:1 · Square</option>
            <option value="portrait">4:5 · Feed</option>
            <option value="threefour">3:4 · Portrait</option>
            <option value="landscape">16:9 · YouTube</option>
          </select>
        </label>
        <label id="i18n-res-lbl">Resolution
          <select id="resolution">
            <option value="720">720</option>
            <option value="1080" selected>1080</option>
            <option value="2160">2160 · 4K</option>
          </select>
        </label>
        <label id="i18n-fps-lbl">Frame rate
          <select id="fps">
            <option value="0">Keep original</option>
            <option value="24">24 fps</option>
            <option value="30">30 fps</option>
            <option value="60">60 fps</option>
          </select>
        </label>
      </div>
      <div class="layout-grid" id="layouts">
        <button class="choice active" data-layout="stack">
          <span class="mini stack-mini"><i></i><i></i></span>
          <b id="i18n-lay-stack-b">Face + gameplay</b>
          <small id="i18n-lay-stack-s">Choose both areas</small>
        </button>
        <button class="choice" data-layout="blur">
          <span class="mini blur-mini"><i></i></span>
          <b id="i18n-lay-blur-b">Blurred fill</b>
          <small id="i18n-lay-blur-s">Keep the wider frame</small>
        </button>
        <button class="choice" data-layout="fill">
          <span class="mini fill-mini"><i></i></span>
          <b id="i18n-lay-fill-b">Fill screen</b>
          <small id="i18n-lay-fill-s">Bold centre crop</small>
        </button>
        <button class="choice" data-layout="game">
          <span class="mini game-mini"><i></i></span>
          <b id="i18n-lay-game-b">Gameplay only</b>
          <small id="i18n-lay-game-s">Use your selected area</small>
        </button>
      </div>
      <div class="preset-row">
        <b id="i18n-facecam-pos-b">Facecam position</b>
        <button class="chip" data-preset="tl" id="i18n-chip-tl">↖ Top-left</button>
        <button class="chip" data-preset="tr" id="i18n-chip-tr">↗ Top-right</button>
        <button class="chip" data-preset="bl" id="i18n-chip-bl">↙ Bottom-left</button>
        <button class="chip" data-preset="br" id="i18n-chip-br">↘ Bottom-right</button>
        <button class="chip" data-preset="bc" id="i18n-chip-bc">⬇ Bottom-centre</button>
        <button class="chip" data-preset="none" id="i18n-chip-none">No facecam</button>
        <span class="muted" id="preset-note">Pick one, or draw the boxes yourself in step 03.</span>
      </div>
    </section>

    <!-- STEP 03 -->
    <section class="panel">
      <div class="section-head">
        <h2><span class="step">03</span> <span id="i18n-step3-title">Frame your moment</span></h2>
        <span class="pill" id="source-mode">NO SOURCE YET</span>
      </div>
      <div class="candidate-row">
        <select id="recent"><option>No highlights yet</option></select>
        <button id="import">Open highlight</button>
      </div>
      <div class="workspace">
        <div class="source-side">
          <div class="toolbar">
            <button id="cam" class="active">▣ Facecam area</button>
            <button id="game">▣ Gameplay area</button>
            <button id="save">Save layout</button>
            <button id="load">Load layout</button>
          </div>
          <div class="side-head">
            <b id="i18n-srcframe-b">Source frame</b>
            <small id="i18n-srcframe-s">Draw the facecam and gameplay boxes</small>
          </div>
          <div class="canvas-wrap">
            <canvas id="source" width="960" height="540"></canvas>
            <div id="empty-source">
              <span id="i18n-empty-src-b">Your preview frames appear here.</span>
              <small id="i18n-empty-src-s">Draw the facecam and gameplay boxes directly on a frame.</small>
            </div>
          </div>
          <details class="cam-look" id="cam-look">
            <summary><b id="i18n-camlook-b">Facecam look</b> <small id="i18n-camlook-s">contrast, brightness, colour, clarity (facecam only)</small></summary>
            <div class="controls">
              <label>Contrast <output id="cam-contrast-o">1.00</output><input id="cam-contrast" type="range" min="0.5" max="2" step="0.05" value="1"></label>
              <label>Brightness <output id="cam-brightness-o">0.00</output><input id="cam-brightness" type="range" min="-0.3" max="0.3" step="0.02" value="0"></label>
              <label>Colour <output id="cam-saturation-o">1.00</output><input id="cam-saturation" type="range" min="0" max="2" step="0.05" value="1"></label>
              <label>Clarity <output id="cam-clarity-o">0.00</output><input id="cam-clarity" type="range" min="0" max="1.5" step="0.05" value="0"></label>
              <button class="secondary" id="cam-reset" type="button">Reset</button>
            </div>
          </details>
          <div class="player-card">
            <div class="player-head">
              <b id="i18n-player-b">Source player</b>
              <small id="i18n-player-s">Play, then set Start / End below</small>
            </div>
            <video id="video" controls preload="metadata"></video>
            <div class="range-row">
              <label id="i18n-start-lbl">Start / sec<input id="start" type="number" value="0" min="0" step=".1"></label>
              <label id="i18n-end-lbl">End / sec<input id="end" type="number" value="30" min="0" step=".1"></label>
              <label id="height-control"><span id="i18n-facesize-lbl">Face size</span> <span id="height-value">32%</span><input id="top" type="range" min="20" max="50" value="32"></label>
            </div>
          </div>
        </div>
        <aside class="preview-side">
          <div class="eyebrow" id="i18n-vertcut-eyebrow">YOUR VERTICAL CUT</div>
          <canvas id="preview" width="540" height="960"></canvas>
          <small id="i18n-preview-sub">Layout + caption style preview</small>
          <label class="toggle"><input id="safe-zones" type="checkbox"> <span id="i18n-safe-zones-lbl">Show platform safe zones</span></label>
        </aside>
      </div>
    </section>

    <!-- STEP 04 -->
    <section class="panel">
      <div class="section-head">
        <h2><span class="step">04</span> <span id="i18n-step4-title">Give it a voice</span></h2>
        <label class="toggle"><input id="captions" type="checkbox" checked> <span id="i18n-burn-captions">Burn in subtitles</span></label>
      </div>
      <div class="caption-styles">
        <button class="caption-choice active gta" data-style="gta"><span>THIS IS <strong>WILD</strong></span><b>GTA Neon</b><small id="i18n-cap-gta-s">Pink / cyan / electric lime</small></button>
        <button class="caption-choice bold" data-style="bold"><span>THIS IS <strong>WILD</strong></span><b>Impact</b><small id="i18n-cap-impact-s">Bold active-word highlight</small></button>
        <button class="caption-choice hormozi" data-style="hormozi"><span>THIS IS <strong style="color:#00ffff">WILD</strong></span><b>Hormozi</b><small id="i18n-cap-hormozi-s">White + cyan pop, thick outline</small></button>
        <button class="caption-choice mrbeast" data-style="mrbeast"><span style="color:#ffff00">THIS IS <strong style="color:#ff6600">WILD</strong></span><b>MrBeast</b><small id="i18n-cap-mrbeast-s">Yellow + orange, huge outline</small></button>
        <button class="caption-choice clean" data-style="clean"><span>This is wild.</span><b>Clean</b><small id="i18n-cap-clean-s">Quiet, readable subtitles</small></button>
      </div>
      <div class="controls">
        <label id="i18n-lang-lbl">Spoken language
          <select id="language">
            <option value="">Auto (Hindi → Hinglish)</option>
            <option value="hinglish">Hinglish (Hindi in English letters)</option>
            <option value="hi">हिंदी (Devanagari)</option>
            <option value="en">English</option>
            <optgroup label="More languages">
              <option value="ur">Urdu · اردو</option>
              <option value="bn">Bengali · বাংলা</option>
              <option value="ta">Tamil · தமிழ்</option>
              <option value="te">Telugu · తెలుగు</option>
              <option value="mr">Marathi · मराठी</option>
              <option value="gu">Gujarati · ગુજરાતી</option>
              <option value="kn">Kannada · ಕನ್ನಡ</option>
              <option value="ml">Malayalam · മലയാളം</option>
              <option value="pa">Punjabi · ਪੰਜਾਬੀ</option>
              <option value="ne">Nepali · नेपाली</option>
              <option value="ar">Arabic · العربية</option>
              <option value="ru">Russian · Русский</option>
              <option value="es">Spanish · Español</option>
              <option value="fr">French · Français</option>
              <option value="de">German · Deutsch</option>
              <option value="ja">Japanese · 日本語</option>
            </optgroup>
          </select>
        </label>
        <label id="i18n-cap-h-lbl">Caption height<input id="caption-y" type="range" min="500" max="1750" value="1450"></label>
        <button id="transcribe" class="secondary">Generate subtitles</button>
      </div>
      <p class="muted" id="i18n-sub-desc">Transcribes your selected time range locally. First use downloads a speech model. Check names and Hindi / English words before posting.</p>
      <label class="toggle"><input id="timing-editor" type="checkbox"> <span id="i18n-timing-edit-lbl">Edit word timings</span></label>
      <div class="controls">
        <label id="i18n-shift-lbl">Shift captions (seconds)<input id="caption-shift" type="number" step="0.1" value="0.5"></label>
        <button id="shift-captions">Shift all words</button>
      </div>
      <div id="words" class="word-editor"></div>
      <div class="copy-grid">
        <label id="i18n-hook-lbl">Opening hook / optional<input id="hook" placeholder="Add your own opening line" maxlength="65"></label>
        <label id="i18n-cliptitle-lbl">Clip title<input id="clip-title" placeholder="Give this clip a name"></label>
      </div>
      <label id="i18n-postcap-lbl">Post caption<textarea id="post-caption" rows="2" placeholder="Generate subtitles to draft a caption, then edit it in your voice."></textarea></label>
    </section>

    <!-- STEP 05 -->
    <section class="panel" id="style-panel">
      <div class="section-head">
        <h2><span class="step">05</span> <span id="i18n-step5-title">Style &amp; extras</span></h2>
        <span class="pill">NEW</span>
      </div>
      <p class="muted" id="i18n-step5-desc">Optional. Wrap the clip in a post card, add a padded card on a background, a logo, a credit line, an outro ribbon and a music bed.</p>
      <div class="controls">
        <label id="i18n-tpl-lbl">Template
          <select id="st-template">
            <option value="none">None (use the layout above)</option>
            <option value="x_light">X post · light</option>
            <option value="x_dark">X post · dark</option>
            <option value="tiktok_hook">TikTok hook</option>
            <option value="breaking_news">Breaking news</option>
          </select>
        </label>
        <label id="i18n-tpl-name-lbl">Name on the card<input id="st-tpl-name" type="text" maxlength="28" placeholder="Your Name"></label>
        <label id="i18n-tpl-handle-lbl">@handle<input id="st-tpl-handle" type="text" maxlength="28" placeholder="yourhandle"></label>
      </div>
      <div class="controls">
        <label id="i18n-bg-mode-lbl">Background
          <select id="st-bg-mode">
            <option value="none">None</option>
            <option value="blur">Blurred copy</option>
            <option value="color">Colour</option>
            <option value="gradient">Gradient</option>
            <option value="image">My image</option>
          </select>
        </label>
        <label>Colour<input id="st-bg-color" type="color" value="#0b0912"></label>
        <label>Colour 2<input id="st-bg-color2" type="color" value="#ff4ba5"></label>
        <label><span>Padding <output id="st-padding-o">0</output>%</span><input id="st-padding" type="range" min="0" max="25" value="0"></label>
        <label><span>Rounded corners <output id="st-radius-o">0</output></span><input id="st-radius" type="range" min="0" max="80" value="0"></label>
        <label class="upload" id="i18n-bg-upload-lbl">↑ Background image<input id="st-bg-file" type="file" accept="image/*" hidden></label>
      </div>
      <div class="controls">
        <label class="upload" id="i18n-wm-upload-lbl">↑ Logo / watermark<input id="st-wm-file" type="file" accept="image/*" hidden></label>
        <label id="i18n-wm-pos-lbl">Position
          <select id="st-wm-pos">
            <option value="tr">Top-right</option>
            <option value="tl">Top-left</option>
            <option value="br">Bottom-right</option>
            <option value="bl">Bottom-left</option>
          </select>
        </label>
        <label><span>Size <output id="st-wm-size-o">16</output>%</span><input id="st-wm-size" type="range" min="5" max="40" value="16"></label>
        <label><span>Opacity <output id="st-wm-op-o">85</output>%</span><input id="st-wm-opacity" type="range" min="10" max="100" value="85"></label>
      </div>
      <div class="controls">
        <label id="i18n-credit-lbl">Credit line<input id="st-credit" type="text" maxlength="60" placeholder="Clip: Channel name"></label>
        <label class="check"><input id="st-credit-auto" type="checkbox"> <span id="i18n-credit-auto-lbl">Use the video’s channel name</span></label>
        <label id="i18n-outro-lbl">Outro ribbon<input id="st-outro" type="text" maxlength="40" placeholder="FOLLOW @yourhandle"></label>
      </div>
      <div class="controls">
        <label class="upload" id="i18n-music-upload-lbl">↑ Music track<input id="st-music-file" type="file" accept="audio/*" hidden></label>
        <label><span>Volume <output id="st-mv-o">15</output>%</span><input id="st-music-vol" type="range" min="0" max="100" value="15"></label>
        <button class="secondary" id="st-reset">Reset all style options</button>
      </div>
    </section>

    <!-- SAVED EDIT SECTION -->
    <section class="panel" id="saved-edit" hidden>
      <h2 id="i18n-saved-h2">Edit saved clips</h2>
      <h3 style="margin-top:18px" id="i18n-saved-h3">Speaker position &amp; shape · 11 layouts</h3>
      <div id="edit-layouts" class="layout-grid"></div>
      <label id="i18n-saved-spksize">Speaker size<input id="edit-top" type="range" min="20" max="50" value="32"></label>
      <p class="muted" id="i18n-saved-muted">Reuse the saved video, selected moments and subtitle timings. Only the final MP4 is exported again.</p>
      <div class="controls" style="margin-top:14px">
        <button class="primary" id="apply-video">Apply to all clips of this video</button>
        <button class="secondary" id="apply-one">Only this clip</button>
        <button id="download-bundle">Download video’s clips ZIP</button>
        <a id="bundle-link" hidden download>Download ZIP</a>
      </div>
    </section>

    <!-- EXPORT BAR -->
    <section class="export-bar">
      <div>
        <b id="status" role="status">Add a video to begin.</b>
        <p id="detail">Your exports stay on this computer and appear in My clips.</p>
      </div>
      <button id="batch">Export video highlights</button>
      <button class="primary" id="export">Export clip ↗</button>
      <a id="download" class="download" hidden download="pansum-clipcut.mp4">↓ Download MP4</a>
      <a id="srt" hidden>↓ Subtitles SRT</a>
      <a id="vtt" hidden>↓ WebVTT</a>
    </section>
  </section>

  <!-- LIBRARY VIEW -->
  <section id="library-view" hidden>
    <section class="library-heading">
      <h2 id="i18n-lib-h2">Your clips, <em>ready to go.</em></h2>
      <button id="refresh-library">Refresh library</button>
    </section>
    <p class="muted" id="i18n-lib-muted">Finished exports stay in the studio's data folder. Download an MP4 to keep or share it.</p>
    <div id="library" class="library-grid"></div>
  </section>

  <footer>
    PANSUM CLIPCUT STUDIO <span id="i18n-footer-desc">Review your moment. AI-Powered Local Viral Video Studio · Built by Sumit Pandey</span>
  </footer>
</main>

<script src="/assets/app.js?v=20261122-r7"></script>
<script src="/assets/extras.js?v=20261122-r7"></script>
<script src="/assets/transcripts.js?v=20261122-r7"></script>
<script src="/assets/vision.js?v=20261122-r7"></script>
<script src="/assets/report.js?v=20261122-r7"></script>
</body>
</html>
'''

with open(r'C:\Users\supri\projects\PANSUMClipping\index.html', 'w', encoding='utf-8') as f:
    f.write(html_content)

print("Updated index.html successfully!")
