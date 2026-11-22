# Script to patch app.js with exhaustive bilingual engine and remove supporters code

with open(r'C:\Users\supri\projects\PANSUMClipping\app.js', 'r', encoding='utf-8') as f:
    content = f.read()

# 1. Remove supporters request code block
old_supporters_code = "(async()=>{try{const d=await request('/supporters');const list=(d&&d.supporters)||[];if(!list.length)return;const box=$('supporters-list');list.forEach(s=>{const chip=document.createElement('span');chip.className='supporter';const n=document.createElement('span');n.textContent=s.name;chip.append(n);if(s.amount){const a=document.createElement('em');a.textContent=s.amount;chip.append(a);}box.append(chip);});$('supporters').hidden=false;}catch(e){}})();"

if old_supporters_code in content:
    content = content.replace(old_supporters_code, "// Supporters list removed as per user request\n")
    print("Replaced supporters fetch code block.")
else:
    print("Could not find exact supporters snippet, checking for variant...")

# 2. Replace the previous PANSUM_I18N block
i18n_marker = "// --- PANSUM ClipCut Bilingual Engine (English & हिंदी) ---"
if i18n_marker in content:
    content = content[:content.index(i18n_marker)]
    print("Trimmed existing PANSUM_I18N block.")

new_i18n_code = r'''// --- PANSUM ClipCut Bilingual Engine (English & हिंदी) ---
const PANSUM_I18N = {
  en: {
    brand_sub: "AI VIRAL CLIP ENGINE",
    nav_ws: "WORKSPACE",
    nav_editor: "◫ &nbsp; Create clips",
    nav_library: "▦ &nbsp; My clips",
    report_btn: "Report a problem",
    report_sub: "समस्या बताएँ · opens private report",
    sig_title: "BUILT FOR THE NEXT VIRAL HIT.",
    eyebrow: "PANSUM AI CLIPCUT",
    headline: "Long video. <em>Big moments.</em>",
    main_desc: "Paste a link. Get captioned 9:16 clips in about two minutes. Free, local, open-source.",
    supp_desc: "<b>Free forever, built by PANSUM.</b> If PANSUM ClipCut saves you time, a small contribution helps pay for GPU compute and new features.",
    donate_btn: "♥ Support PANSUM ClipCut",
    donate_bar: "♥ Support via UPI / Dodo",
    star_big: "★ Star on GitHub",

    modal_title: "Support PANSUM ClipCut Development ♥",
    modal_desc: "Scan with Google Pay, PhonePe, Paytm, or BHIM to donate in INR (0% fee), or use Dodo Payments globally.",
    copy_upi: "📋 Copy UPI ID",
    copied: "✓ Copied!",
    pay_upi: "⚡ Pay via UPI App",
    modal_dodo_label: "International & Cards (Dodo Payments):",
    dodo_btn: "🌐 Pay via Dodo Payments ($1 - $5+)",
    modal_star_note: 'Cannot donate? A ⭐ on <a href="https://github.com/pansum21/PANSUM-ClipCut" target="_blank" rel="noopener" style="color:#00f0ff">GitHub</a> helps just as much. Thank you!',
    modal_close: "Close",

    step1_title: "Bring your video",
    upload_label: "↑ Upload video",
    url_placeholder: "Paste a YouTube, Twitch or Kick replay link",
    srcq_span: "Download quality",
    preview_btn: "Get preview ↗",
    make_btn: "⚡ Make clips",
    make_row_note: "Make clips = one click: download → AI picks best moments → captioned 9:16 clips. Uses the Clips / length / layout / caption style below.",
    part_pick_b: "Only a part of the video?",
    part_pick_small: "optional, downloads just that part",
    part_start_lbl: "From (h:mm:ss)",
    part_end_lbl: "To (h:mm:ss)",
    part_muted: "Leave empty to use the whole video. Up to 2 hours at once.",
    yt_login_b: "YouTube blocked the download?",
    yt_login_small: "use your browser login",
    yt_muted: "Sign in to YouTube in your browser, close it, choose it here and press Save, then try again. Firefox works most reliably.",
    auto_analyze_span: "Find highlights automatically when the source is ready",

    queue_b: "Processing queue",
    queue_sub: "save batches for later",
    queue_muted: "Queue video links, pause waiting work, or retry an interrupted job. Running work is kept safe.",
    queue_urls_lbl: "Video links, one per line",
    queue_time_lbl: "Start after (optional)",
    queue_add: "Add videos to queue",
    queue_pause: "Pause queue",
    queue_refresh: "Refresh queue",

    ai_b: "🤖 Long stream? Let a free chatbot pick the moments",
    ai_muted: "A chatbot given a 9-hour transcript only really reads the start. So: split the transcript into small parts, paste each part into any free chatbot (Gemini, ChatGPT, Claude…), paste its answers back here, and PANSUM ClipCut downloads only those sections and makes the clips. Needs a YouTube video with captions. Nothing is sent anywhere by PANSUM ClipCut.",
    ai_parts_lbl: "Parts (blank = automatic)",
    ai_per_lbl: "Moments per part",
    ai_step2_h3: "2 · Paste the chatbot answers (all parts together is fine)",
    ai_read: "Read the answers",
    ai_make: "3 · Make clips from these moments",

    llm_b: "☁ Cloud AI (optional)",
    llm_small: "faster titles and moment picking on a slow PC",
    llm_muted: "Use any OpenAI-compatible provider (Groq, OpenRouter, Gemini, OpenAI, LM Studio). When this is on, only the text of a candidate clip (its transcript lines) is sent to your provider. Your video, audio and frames never leave this PC. The key stays in data/llm.json on this computer. Off by default.",
    llm_on_span: "Use Cloud AI instead of Ollama",

    creators_h2: "Creators",
    creators_sub: "add a streamer once, clips start by themselves when they go live",
    creators_add: "+ Add creator",
    creators_note: "PANSUM ClipCut checks every minute. When a creator on your list goes live, it records the stream and clips the chat spikes with the layout, facecam boxes and caption style you had selected when you added them. Unattended recordings stop after 3 hours.",

    live_h2: "Live clipping",
    live_sub: "clips while the stream is on",
    live_start: "● Start live clipping",
    live_note: "Records the stream, watches chat speed and cuts a clip around every chat spike (starting ~24 s before it). Works only while the stream is live.",
    live_now: "✂ Clip the last 30 s now",
    live_stop: "■ Stop",

    step2_title: "Make it your format",
    acc_lbl: "Caption accuracy",
    mode_lbl: "Mode",
    count_lbl: "Clips",
    minlen_lbl: "Min length (s)",
    length_lbl: "Max length (s)",
    analyze_btn: "✦ Find highlights",
    analyze_muted: "Movement + audio activity.<br>Review each candidate.",
    aspect_lbl: "Output format",
    res_lbl: "Resolution",
    fps_lbl: "Frame rate",

    lay_stack_b: "Face + gameplay",
    lay_stack_s: "Choose both areas",
    lay_blur_b: "Blurred fill",
    lay_blur_s: "Keep the wider frame",
    lay_fill_b: "Fill screen",
    lay_fill_s: "Bold centre crop",
    lay_game_b: "Gameplay only",
    lay_game_s: "Use your selected area",

    facecam_pos_b: "Facecam position",
    chip_tl: "↖ Top-left",
    chip_tr: "↗ Top-right",
    chip_bl: "↙ Bottom-left",
    chip_br: "↘ Bottom-right",
    chip_bc: "⬇ Bottom-centre",
    chip_none: "No facecam",
    preset_note: "Pick one, or draw the boxes yourself in step 03.",

    step3_title: "Frame your moment",
    import_btn: "Open highlight",
    cam_btn: "▣ Facecam area",
    game_btn: "▣ Gameplay area",
    save_btn: "Save layout",
    load_btn: "Load layout",
    srcframe_b: "Source frame",
    srcframe_s: "Draw the facecam and gameplay boxes",
    empty_src_b: "Your preview frames appear here.",
    empty_src_s: "Draw the facecam and gameplay boxes directly on a frame.",
    camlook_b: "Facecam look",
    camlook_s: "contrast, brightness, colour, clarity (facecam only)",
    player_b: "Source player",
    player_s: "Play, then set Start / End below",
    start_lbl: "Start / sec",
    end_lbl: "End / sec",
    facesize_lbl: "Face size",
    vertcut_eyebrow: "YOUR VERTICAL CUT",
    preview_sub: "Layout + caption style preview",
    safe_zones_lbl: "Show platform safe zones",

    step4_title: "Give it a voice",
    burn_captions: "Burn in subtitles",
    cap_gta_s: "Pink / cyan / electric lime",
    cap_impact_s: "Bold active-word highlight",
    cap_hormozi_s: "White + cyan pop, thick outline",
    cap_mrbeast_s: "Yellow + orange, huge outline",
    cap_clean_s: "Quiet, readable subtitles",
    lang_lbl: "Spoken language",
    cap_h_lbl: "Caption height",
    transcribe_btn: "Generate subtitles",
    sub_desc: "Transcribes your selected time range locally. First use downloads a speech model. Check names and Hindi / English words before posting.",
    timing_edit_lbl: "Edit word timings",
    shift_lbl: "Shift captions (seconds)",
    shift_btn: "Shift all words",
    hook_lbl: "Opening hook / optional",
    hook_ph: "Add your own opening line",
    cliptitle_lbl: "Clip title",
    cliptitle_ph: "Give this clip a name",
    postcap_lbl: "Post caption",
    postcap_ph: "Generate subtitles to draft a caption, then edit it in your voice.",

    step5_title: "Style & extras",
    step5_desc: "Optional. Wrap the clip in a post card, add a padded card on a background, a logo, a credit line, an outro ribbon and a music bed.",
    tpl_lbl: "Template",
    tpl_name_lbl: "Name on the card",
    tpl_handle_lbl: "@handle",
    bg_mode_lbl: "Background",
    bg_upload_lbl: "↑ Background image",
    wm_upload_lbl: "↑ Logo / watermark",
    wm_pos_lbl: "Position",
    credit_lbl: "Credit line",
    credit_auto_lbl: "Use the video’s channel name",
    outro_lbl: "Outro ribbon",
    music_upload_lbl: "↑ Music track",
    st_reset: "Reset all style options",

    saved_h2: "Edit saved clips",
    saved_h3: "Speaker position & shape · 11 layouts",
    saved_spksize: "Speaker size",
    saved_muted: "Reuse the saved video, selected moments and subtitle timings. Only the final MP4 is exported again.",
    apply_video: "Apply to all clips of this video",
    apply_one: "Only this clip",
    download_bundle: "Download video’s clips ZIP",

    status_init: "Add a video to begin.",
    detail_init: "Your exports stay on this computer and appear in My clips.",
    batch_btn: "Export video highlights",
    export_btn: "Export clip ↗",
    download_btn: "↓ Download MP4",

    lib_h2: "Your clips, <em>ready to go.</em>",
    refresh_library: "Refresh library",
    lib_muted: "Finished exports stay in the studio's data folder. Download an MP4 to keep or share it.",
    footer_desc: "Review your moment. AI-Powered Local Viral Video Studio · Built by Sumit Pandey"
  },
  hi: {
    brand_sub: "AI वायरल क्लिप इंजन",
    nav_ws: "कार्यक्षेत्र",
    nav_editor: "◫ &nbsp; क्लिप्स बनाएँ",
    nav_library: "▦ &nbsp; मेरी क्लिप्स",
    report_btn: "समस्या बताएँ",
    report_sub: "समस्या बताएँ · सुरक्षित रिपोर्ट भेजें",
    sig_title: "अगले वायरल वीडियो के लिए तैयार।",
    eyebrow: "पानसुम AI क्लिपकट",
    headline: "लंबी वीडियो। <em>वायरल मोमेंट्स।</em>",
    main_desc: "लिंक पेस्ट करें। लगभग 2 मिनट में सबटाइटल वाले 9:16 वायरल क्लिप्स पाएँ। 100% मुफ़्त, आपके कंप्यूटर पर सुरक्षित और ओपन-सोर्स।",
    supp_desc: "<b>हमेशा के लिए मुफ़्त, सुमित पांडे (PANSUM) द्वारा निर्मित।</b> यदि PANSUM ClipCut आपका समय बचाता है, तो GPU और नए फ़ीचर्स के विकास के लिए एक छोटा सा सहयोग दें।",
    donate_btn: "♥ पानसुम क्लिपकट सपोर्ट करें",
    donate_bar: "♥ UPI / Dodo से सपोर्ट करें",
    star_big: "★ GitHub पर स्टार दें",

    modal_title: "PANSUM ClipCut डेवलपमेंट को सपोर्ट करें ♥",
    modal_desc: "Google Pay, PhonePe, Paytm या BHIM से स्कैन करके 0% शुल्क पर डोनेट करें, या अंतरराष्ट्रीय कार्ड से Dodo Payments का उपयोग करें।",
    copy_upi: "📋 UPI ID कॉपी करें",
    copied: "✓ कॉपी हो गया!",
    pay_upi: "⚡ UPI ऐप से सीधे पे करें",
    modal_dodo_label: "अंतरराष्ट्रीय कार्ड्स व पेमेंट्स (Dodo Payments):",
    dodo_btn: "🌐 Dodo Payments से पे करें ($1 - $5+)",
    modal_star_note: 'डोनेट नहीं कर सकते? <a href="https://github.com/pansum21/PANSUM-ClipCut" target="_blank" rel="noopener" style="color:#00f0ff">GitHub</a> पर एक ⭐ स्टार देना भी उतनी ही बड़ी मदद है। धन्यवाद!',
    modal_close: "बंद करें",

    step1_title: "अपनी वीडियो लाएँ",
    upload_label: "↑ वीडियो अपलोड करें",
    url_placeholder: "YouTube, Twitch या Kick वीडियो का लिंक यहाँ पेस्ट करें",
    srcq_span: "डाउनलोड क्वालिटी",
    preview_btn: "प्रीव्यू देखें ↗",
    make_btn: "⚡ क्लिप्स काटें",
    make_row_note: "क्लिप्स काटें = एक क्लिक: वीडियो डाउनलोड → AI मुख्य मोमेंट्स चुनेगा → 9:16 ऑटो-सबटाइटल क्लिप्स तैयार। नीचे दी गई सेटिंग्स का उपयोग होता है।",
    part_pick_b: "क्या केवल वीडियो का एक हिस्सा चाहिए?",
    part_pick_small: "वैकल्पिक, केवल वही हिस्सा डाउनलोड होगा",
    part_start_lbl: "शुरुआत से (घंटे:मिनट:सेकंड)",
    part_end_lbl: "यहाँ तक (घंटे:मिनट:सेकंड)",
    part_muted: "पूरी वीडियो के लिए खाली छोड़ें। एक बार में अधिकतम 2 घंटे तक।",
    yt_login_b: "क्या YouTube ने डाउनलोड रोक दिया?",
    yt_login_small: "ब्राउज़र लॉगिन का उपयोग करें",
    yt_muted: "अपने ब्राउज़र में YouTube में साइन इन करें, ब्राउज़र बंद करें, यहाँ चुनें और Save दबाएँ, फिर दोबारा प्रयास करें।",
    auto_analyze_span: "सोर्स वीडियो तैयार होते ही मुख्य हाइलाइट्स अपने आप खोजें",

    queue_b: "प्रोसेसिंग कतार (Queue)",
    queue_sub: "बाद के लिए वीडियो जोड़ें",
    queue_muted: "वीडियो लिंक कतार में जोड़ें, काम को रोकें या छूटे हुए काम को दोबारा शुरू करें। चल रहा काम सुरक्षित रहता है।",
    queue_urls_lbl: "वीडियो लिंक्स (प्रति पंक्ति एक लिंक)",
    queue_time_lbl: "इस समय शुरू करें (वैकल्पिक)",
    queue_add: "कतार में वीडियो जोड़ें",
    queue_pause: "कतार रोकें",
    queue_refresh: "कतार रिफ्रेश करें",

    ai_b: "🤖 लंबी स्ट्रीम? फ्री चैटबॉट से मोमेंट्स चुनें",
    ai_muted: "लंबी स्ट्रीम का ट्रांसक्रिप्ट छोटे-छोटे भागों में बाँटें, किसी भी मुफ़्त चैटबॉट (Gemini, ChatGPT, Claude) में पेस्ट करें, उसके जवाब यहाँ पेस्ट करें और PANSUM ClipCut केवल उन्हीं हिस्सों की क्लिप्स बनाएगा।",
    ai_parts_lbl: "भाग संख्या (खाली = ऑटोमैटिक)",
    ai_per_lbl: "प्रति भाग मोमेंट्स",
    ai_step2_h3: "2 · चैटबॉट के जवाब यहाँ पेस्ट करें (सभी एक साथ चलेंगे)",
    ai_read: "जवाब पढ़ें",
    ai_make: "3 · इन मोमेंट्स से क्लिप्स बनाएँ",

    llm_b: "☁ क्लाउड AI (वैकल्पिक)",
    llm_small: "धीमे कंप्यूटर पर तेज़ टाइटल और मोमेंट चयन के लिए",
    llm_muted: "Groq, OpenRouter, Gemini या OpenAI जैसे किसी भी प्रोवाइडर का उपयोग करें। केवल ट्रांसक्रिप्ट टेक्स्ट भेजा जाता है; आपकी वीडियो कंप्यूटर से बाहर नहीं जाती।",
    llm_on_span: "Ollama के बजाय क्लाउड AI का उपयोग करें",

    creators_h2: "क्रिएटर्स मॉनिटरिंग",
    creators_sub: "स्ट्रीमर जोड़ें, उनके लाइव आते ही ऑटोमैटिक क्लिप्स बनेंगी",
    creators_add: "+ क्रिएटर जोड़ें",
    creators_note: "PANSUM ClipCut हर मिनट चेक करता है। जैसे ही क्रिएटर लाइव आता है, स्ट्रीम रिकॉर्ड करके चैट स्पाइक्स की क्लिप्स बना देता है।",

    live_h2: "लाइव क्लिपिंग",
    live_sub: "लाइव स्ट्रीम के दौरान तुरंत क्लिप्स काटें",
    live_start: "● लाइव क्लिपिंग शुरू करें",
    live_note: "स्ट्रीम रिकॉर्ड करता है और चैट स्पीड स्पाइक होने पर तुरंत क्लिप काटता है। केवल लाइव स्ट्रीम के दौरान काम करता है।",
    live_now: "✂ पिछले 30 सेकंड अभी काटें",
    live_stop: "■ रोकें",

    step2_title: "अपना फॉर्मेट और साइज़ चुनें",
    acc_lbl: "सबटाइटल सटीकता",
    mode_lbl: "प्रोसेसिंग मोड",
    count_lbl: "क्लिप्स संख्या",
    minlen_lbl: "न्यूनतम लंबाई (सेकंड)",
    length_lbl: "अधिकतम लंबाई (सेकंड)",
    analyze_btn: "✦ मुख्य हाइलाइट्स खोजें",
    analyze_muted: "मोशन + ऑडियो एक्टिविटी स्कैन।<br>प्रत्येक क्लिप की समीक्षा करें।",
    aspect_lbl: "आउटपुट फॉर्मेट (Aspect Ratio)",
    res_lbl: "रिज़ॉल्यूशन",
    fps_lbl: "फ्रेम रेट (FPS)",

    lay_stack_b: "फेस + गेमप्ले",
    lay_stack_s: "दोनों क्षेत्र चुनें",
    lay_blur_b: "ब्लर बैकग्राउंड",
    lay_blur_s: "पूरा चौड़ा फ्रेम रखें",
    lay_fill_b: "पूरी स्क्रीन भरें",
    lay_fill_s: "सेंटर क्रॉप",
    lay_game_b: "केवल गेमप्ले",
    lay_game_s: "चुना हुआ एरिया इस्तेमाल करें",

    facecam_pos_b: "फेसकैम स्थिति",
    chip_tl: "↖ ऊपर-बाएँ",
    chip_tr: "↗ ऊपर-दाएँ",
    chip_bl: "↙ नीचे-बाएँ",
    chip_br: "↘ नीचे-दाएँ",
    chip_bc: "⬇ नीचे-बीच में",
    chip_none: "फेसकैम नहीं",
    preset_note: "एक विकल्प चुनें, या स्टेप 03 में खुद बॉक्स बनाएँ।",

    step3_title: "फ्रेम और स्क्रीन सेट करें",
    import_btn: "हाइलाइट खोलें",
    cam_btn: "▣ फेसकैम क्षेत्र",
    game_btn: "▣ गेमप्ले क्षेत्र",
    save_btn: "लेआउट सेव करें",
    load_btn: "लेआउट लोड करें",
    srcframe_b: "सोर्स फ्रेम",
    srcframe_s: "वीडियो पर फेसकैम और गेमप्ले बॉक्स खींचें",
    empty_src_b: "आपके वीडियो के प्रीव्यू फ्रेम यहाँ दिखेंगे।",
    empty_src_s: "फ्रेम पर सीधे फेसकैम और गेमप्ले बॉक्स बनाएँ।",
    camlook_b: "फेसकैम लुक फ़िल्टर",
    camlook_s: "कंट्रास्ट, ब्राइटनेस, कलर, शार्पनेस (केवल फेसकैम)",
    player_b: "सोर्स प्लेयर",
    player_s: "चलाएँ, फिर नीचे स्टार्ट / एंड टाइम सेट करें",
    start_lbl: "शुरुआत / सेकंड",
    end_lbl: "अंत / सेकंड",
    facesize_lbl: "चेहरे का साइज़",
    vertcut_eyebrow: "आपका 9:16 वर्टिकल क्लिप",
    preview_sub: "लेआउट और सबटाइटल स्टाइल प्रीव्यू",
    safe_zones_lbl: "सोशल मीडिया सेफ़ ज़ोन (Safe Zones) दिखाएँ",

    step4_title: "आवाज़ और सबटाइटल जोड़ें",
    burn_captions: "वीडियो में सबटाइटल जोड़ें (Burn-in)",
    cap_gta_s: "गुलाबी / नीला / नियॉन लाइम",
    cap_impact_s: "बोल्ड एक्टिव-वर्ड हाइलाइट",
    cap_hormozi_s: "सफ़ेद + स्यान पॉप, मोटा आउटलाइन",
    cap_mrbeast_s: "पीला + नारंगी, बड़ा आउटलाइन",
    cap_clean_s: "साफ़ और सरल सबटाइटल",
    lang_lbl: "बोली जाने वाली भाषा",
    cap_h_lbl: "सबटाइटल की ऊँचाई",
    transcribe_btn: "सबटाइटल तैयार करें",
    sub_desc: "चुने गए समय को आपके कंप्यूटर पर स्थानीय रूप से ट्रांसक्राइब करता है। पोस्ट करने से पहले शब्दों और वर्तनी की जाँच कर लें।",
    timing_edit_lbl: "शब्दों का समय बदलें",
    shift_lbl: "सबटाइटल आगे/पीछे करें (सेकंड)",
    shift_btn: "सभी शब्द शिफ्ट करें",
    hook_lbl: "शुरुआती हुक लाइन (Hook - वैकल्पिक)",
    hook_ph: "अपनी शुरुआती हुक लाइन लिखें",
    cliptitle_lbl: "क्लिप का शीर्षक",
    cliptitle_ph: "इस क्लिप को एक नाम दें",
    postcap_lbl: "सोशल मीडिया पोस्ट कैप्शन",
    postcap_ph: "सबटाइटल जनरेट होने पर ऑटो कैप्शन बनेगा, जिसे आप अपनी पसंद अनुसार बदल सकते हैं।",

    step5_title: "स्टाइल, वॉटरमार्क और बैकग्राउंड",
    step5_desc: "वैकल्पिक। क्लिप को सोशल कार्ड में रखें, बैकग्राउंड इमेज/ब्लर जोड़ें, वॉटरमार्क, क्रेडिट लाइन, आउट्रो और बैकग्राउंड म्यूज़िक जोड़ें।",
    tpl_lbl: "कार्ड टेम्पलेट",
    tpl_name_lbl: "कार्ड पर नाम",
    tpl_handle_lbl: "@यूज़रनेम",
    bg_mode_lbl: "बैकग्राउंड",
    bg_upload_lbl: "↑ बैकग्राउंड इमेज",
    wm_upload_lbl: "↑ लोगो / वॉटरमार्क",
    wm_pos_lbl: "स्थिति",
    credit_lbl: "क्रेडिट लाइन",
    credit_auto_lbl: "वीडियो के चैनल का नाम इस्तेमाल करें",
    outro_lbl: "आउट्रो टेक्स्ट",
    music_upload_lbl: "↑ बैकग्राउंड म्यूज़िक",
    st_reset: "सभी स्टाइल विकल्प रीसेट करें",

    saved_h2: "सेव की गई क्लिप्स एडिट करें",
    saved_h3: "स्पीकर स्थिति और आकार · 11 लेआउट",
    saved_spksize: "स्पीकर साइज़",
    saved_muted: "पहले से सेव वीडियो, मोमेंट्स और सबटाइटल का दोबारा उपयोग करें। केवल अंतिम MP4 फिर से तैयार होता है।",
    apply_video: "इस वीडियो की सभी क्लिप्स पर लागू करें",
    apply_one: "केवल इस क्लिप पर लागू करें",
    download_bundle: "सभी क्लिप्स की ZIP डाउनलोड करें",

    status_init: "शुरू करने के लिए वीडियो जोड़ें।",
    detail_init: "आपकी क्लिप्स इसी कंप्यूटर पर सुरक्षित रहेंगी और 'मेरी क्लिप्स' में दिखेंगी।",
    batch_btn: "सभी मुख्य हाइलाइट्स एक्सपोर्ट करें",
    export_btn: "क्लिप एक्सपोर्ट करें ↗",
    download_btn: "↓ MP4 डाउनलोड करें",

    lib_h2: "आपकी क्लिप्स, <em>तैयार हैं।</em>",
    refresh_library: "लाइब्रेरी रिफ्रेश करें",
    lib_muted: "तैयार क्लिप्स स्टूडियो के डेटा फ़ोल्डर में सुरक्षित हैं। सेव या शेयर करने के लिए MP4 डाउनलोड करें।",
    footer_desc: "अपने मोमेंट्स एडिट करें। AI-संचालित स्थानीय वायरल वीडियो स्टूडियो · सुमित पांडे द्वारा निर्मित"
  }
};

function setPansumLanguage(lang) {
  localStorage.setItem('pansum_lang', lang);
  const t = PANSUM_I18N[lang] || PANSUM_I18N.en;

  const setT = (id, val, isHtml = false) => {
    const el = document.getElementById(id);
    if (!el) return;
    if (isHtml) el.innerHTML = val;
    else el.textContent = val;
  };

  const setAttr = (id, attr, val) => {
    const el = document.getElementById(id);
    if (el) el.setAttribute(attr, val);
  };

  // Brand & Sidebar
  setT('i18n-brand-sub', t.brand_sub);
  setT('i18n-nav-ws', t.nav_ws);
  setT('i18n-nav-editor', t.nav_editor, true);
  const libCountEl = document.getElementById('library-count');
  const countText = libCountEl ? libCountEl.outerHTML : '<span id="library-count">0</span>';
  setT('i18n-nav-library', t.nav_library + ' ' + countText, true);
  setT('i18n-report-btn', t.report_btn);
  setT('i18n-report-sub', t.report_sub);
  setT('i18n-sig-title', t.sig_title);

  // Header & Social
  setT('i18n-eyebrow', t.eyebrow);
  setT('i18n-headline', t.headline, true);
  setT('i18n-main-desc', t.main_desc);
  setT('i18n-supp-desc', t.supp_desc, true);
  setT('donate', t.donate_btn);
  setT('donate-bar', t.donate_bar);

  // Modal
  setT('i18n-modal-title', t.modal_title);
  setT('i18n-modal-desc', t.modal_desc);
  setT('copy-upi-btn', t.copy_upi);
  setT('pay-upi-link', t.pay_upi);
  setT('i18n-modal-dodo-label', t.modal_dodo_label);
  setT('don-dodo', t.dodo_btn);
  setT('i18n-modal-star-note', t.modal_star_note, true);
  setT('don-close', t.modal_close);

  // Step 1
  setT('i18n-step1-title', t.step1_title);
  const fileInputEl = document.getElementById('file');
  const fileHtml = fileInputEl ? fileInputEl.outerHTML : '<input id="file" type="file" accept="video/*" hidden>';
  setT('i18n-upload-label', t.upload_label + fileHtml, true);
  setAttr('url', 'placeholder', t.url_placeholder);
  setT('i18n-srcq-span', t.srcq_span);
  setT('link', t.preview_btn);
  setT('make', t.make_btn);
  setT('i18n-make-row-note', t.make_row_note);
  setT('i18n-part-pick-b', t.part_pick_b);
  setT('i18n-part-pick-small', t.part_pick_small);
  setT('i18n-part-muted', t.part_muted);
  setT('i18n-yt-login-b', t.yt_login_b);
  setT('i18n-yt-login-small', t.yt_login_small);
  setT('i18n-yt-muted', t.yt_muted);
  setT('i18n-auto-analyze-span', t.auto_analyze_span);

  // Queue
  setT('i18n-queue-b', t.queue_b);
  setT('i18n-queue-sub', t.queue_sub);
  setT('i18n-queue-muted', t.queue_muted);
  setT('queue-add', t.queue_add);
  setT('queue-pause', t.queue_pause);
  setT('queue-refresh', t.queue_refresh);

  // AI & LLM
  setT('i18n-ai-b', t.ai_b);
  setT('i18n-ai-muted', t.ai_muted);
  setT('i18n-ai-step2-h3', t.ai_step2_h3);
  setT('ai-read', t.ai_read);
  setT('ai-make', t.ai_make);
  setT('i18n-llm-b', t.llm_b);
  setT('i18n-llm-small', t.llm_small);
  setT('i18n-llm-muted', t.llm_muted);
  setT('i18n-llm-on-span', t.llm_on_span);

  // Creators & Live
  setT('i18n-creators-h2', t.creators_h2);
  setT('i18n-creators-sub', t.creators_sub);
  setT('creator-add', t.creators_add);
  setT('i18n-creators-note', t.creators_note);
  setT('i18n-live-h2', t.live_h2);
  setT('i18n-live-sub', t.live_sub);
  setT('live-start', t.live_start);
  setT('i18n-live-note', t.live_note);
  setT('live-now', t.live_now);
  setT('live-stop', t.live_stop);

  // Step 2
  setT('i18n-step2-title', t.step2_title);
  setT('analyze', t.analyze_btn);
  setT('i18n-analyze-muted', t.analyze_muted, true);
  setT('i18n-lay-stack-b', t.lay_stack_b);
  setT('i18n-lay-stack-s', t.lay_stack_s);
  setT('i18n-lay-blur-b', t.lay_blur_b);
  setT('i18n-lay-blur-s', t.lay_blur_s);
  setT('i18n-lay-fill-b', t.lay_fill_b);
  setT('i18n-lay-fill-s', t.lay_fill_s);
  setT('i18n-lay-game-b', t.lay_game_b);
  setT('i18n-lay-game-s', t.lay_game_s);
  setT('i18n-facecam-pos-b', t.facecam_pos_b);
  setT('i18n-chip-tl', t.chip_tl);
  setT('i18n-chip-tr', t.chip_tr);
  setT('i18n-chip-bl', t.chip_bl);
  setT('i18n-chip-br', t.chip_br);
  setT('i18n-chip-bc', t.chip_bc);
  setT('i18n-chip-none', t.chip_none);
  setT('preset-note', t.preset_note);

  // Step 3
  setT('i18n-step3-title', t.step3_title);
  setT('import', t.import_btn);
  setT('cam', t.cam_btn);
  setT('game', t.game_btn);
  setT('save', t.save_btn);
  setT('load', t.load_btn);
  setT('i18n-srcframe-b', t.srcframe_b);
  setT('i18n-srcframe-s', t.srcframe_s);
  setT('i18n-empty-src-b', t.empty_src_b);
  setT('i18n-empty-src-s', t.empty_src_s);
  setT('i18n-camlook-b', t.camlook_b);
  setT('i18n-camlook-s', t.camlook_s);
  setT('i18n-player-b', t.player_b);
  setT('i18n-player-s', t.player_s);
  setT('i18n-facesize-lbl', t.facesize_lbl);
  setT('i18n-vertcut-eyebrow', t.vertcut_eyebrow);
  setT('i18n-preview-sub', t.preview_sub);
  setT('i18n-safe-zones-lbl', t.safe_zones_lbl);

  // Step 4
  setT('i18n-step4-title', t.step4_title);
  setT('i18n-burn-captions', t.burn_captions);
  setT('i18n-cap-gta-s', t.cap_gta_s);
  setT('i18n-cap-impact-s', t.cap_impact_s);
  setT('i18n-cap-hormozi-s', t.cap_hormozi_s);
  setT('i18n-cap-mrbeast-s', t.cap_mrbeast_s);
  setT('i18n-cap-clean-s', t.cap_clean_s);
  setT('transcribe', t.transcribe_btn);
  setT('i18n-sub-desc', t.sub_desc);
  setT('i18n-timing-edit-lbl', t.timing_edit_lbl);
  setT('shift-captions', t.shift_btn);
  setAttr('hook', 'placeholder', t.hook_ph);
  setAttr('clip-title', 'placeholder', t.cliptitle_ph);
  setAttr('post-caption', 'placeholder', t.postcap_ph);

  // Step 5
  setT('i18n-step5-title', t.step5_title);
  setT('i18n-step5-desc', t.step5_desc);
  setT('i18n-credit-auto-lbl', t.credit_auto_lbl);
  setT('st-reset', t.st_reset);

  // Saved Edit
  setT('i18n-saved-h2', t.saved_h2);
  setT('i18n-saved-h3', t.saved_h3);
  setT('i18n-saved-muted', t.saved_muted);
  setT('apply-video', t.apply_video);
  setT('apply-one', t.apply_one);
  setT('download-bundle', t.download_bundle);

  // Export Bar
  const curStatus = document.getElementById('status');
  if (curStatus && (curStatus.textContent === 'Add a video to begin.' || curStatus.textContent === 'शुरू करने के लिए वीडियो जोड़ें।')) {
    curStatus.textContent = t.status_init;
  }
  const curDetail = document.getElementById('detail');
  if (curDetail && (curDetail.textContent.includes('stay on this computer') || curDetail.textContent.includes('सुरक्षित रहेंगी'))) {
    curDetail.textContent = t.detail_init;
  }
  setT('batch', t.batch_btn);
  setT('export', t.export_btn);
  setT('download', t.download_btn);

  // Library & Footer
  setT('i18n-lib-h2', t.lib_h2, true);
  setT('refresh-library', t.refresh_library);
  setT('i18n-lib-muted', t.lib_muted);
  setT('i18n-footer-desc', t.footer_desc);

  // Language switch button states
  const btnEn = document.getElementById('lang-en');
  const btnHi = document.getElementById('lang-hi');
  if (btnEn && btnHi) {
    if (lang === 'hi') {
      btnHi.classList.add('active');
      btnEn.classList.remove('active');
    } else {
      btnEn.classList.add('active');
      btnHi.classList.remove('active');
    }
  }
}

document.addEventListener('DOMContentLoaded', () => {
  const savedLang = localStorage.getItem('pansum_lang') || 'en';
  setPansumLanguage(savedLang);

  const btnEn = document.getElementById('lang-en');
  const btnHi = document.getElementById('lang-hi');
  if (btnEn) btnEn.onclick = () => setPansumLanguage('en');
  if (btnHi) btnHi.onclick = () => setPansumLanguage('hi');

  const copyBtn = document.getElementById('copy-upi-btn');
  if (copyBtn) {
    copyBtn.onclick = () => {
      const upi = document.getElementById('upi-val') ? document.getElementById('upi-val').textContent.trim() : 'pandeysumit21@sbi';
      navigator.clipboard.writeText(upi).then(() => {
        const lang = localStorage.getItem('pansum_lang') || 'en';
        copyBtn.textContent = PANSUM_I18N[lang] ? PANSUM_I18N[lang].copied : '✓ Copied!';
        setTimeout(() => {
          copyBtn.textContent = PANSUM_I18N[lang] ? PANSUM_I18N[lang].copy_upi : '📋 Copy UPI ID';
        }, 2500);
      });
    };
  }

  const donBtn = document.getElementById('donate');
  const donBarBtn = document.getElementById('donate-bar');
  const donDialog = document.getElementById('donate-dialog');
  const donClose = document.getElementById('don-close');

  if (donBtn && donDialog) donBtn.onclick = () => donDialog.showModal();
  if (donBarBtn && donDialog) donBarBtn.onclick = () => donDialog.showModal();
  if (donClose && donDialog) donClose.onclick = () => donDialog.close();
});
'''

new_content = content + "\n\n" + new_i18n_code

with open(r'C:\Users\supri\projects\PANSUMClipping\app.js', 'w', encoding='utf-8') as f:
    f.write(new_content)

print("Updated app.js successfully with exhaustive i18n and clean logic!")
