const $=id=>document.getElementById(id),v=$('video'),c=$('source'),ctx=c.getContext('2d'),pc=$('preview').getContext('2d');
let id=null,still=null,sourceW=0,sourceH=0,sourceDuration=0,mode='cam',layout='stack',style='gta',drag=null,highlights=[],words=null,wordRange='',pendingImport=null,importToken=0,selectedTime=0;
let rectEdited=false,layoutClicked=false,layoutSpecs={},editingClip=null,layoutLoadSerial=0,savedRange=null;
let rect={cam:{x:0,y:0,w:.25,h:.3},game:{x:.25,y:0,w:.75,h:1}};
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const status=t=>$('status').textContent=t;
const _qsApi=new URLSearchParams(location.search).get('api');if(_qsApi)try{localStorage.setItem('clipcut_api_base',_qsApi.replace(/\/+$/,''));}catch(_){}
const DEFAULT_CLOUD_API=/^(localhost|127\.0\.0\.1)$/i.test(location.hostname)?'':'https://clipcut-engine.onrender.com';
const apiUrl=p=>{if(!p||/^https?:\/\//i.test(p))return p;const base=(window.CLIPCUT_API_BASE||localStorage.getItem('clipcut_api_base')||DEFAULT_CLOUD_API).replace(/\/+$/,'');return base?base+p:p;};
window._clipcutApiUrl=apiUrl;
window.apiUrl=apiUrl;
// Free cloud hosts sleep the engine after a few idle minutes and need ~40s to boot again.
// We wake it silently as soon as the page loads and retry quietly below, so a cold start
// never shows a "waking up" message and usually finishes before the user clicks anything.
const COLD_START_BUDGET_MS=150000,COLD_RETRY_MS=3000;
const isColdStatus=s=>s===502||s===503||s===504;
let engineWarm=null;
function warmEngine(){
  if(engineWarm||!DEFAULT_CLOUD_API)return engineWarm;
  const started=Date.now();
  engineWarm=(async()=>{
    while(Date.now()-started<COLD_START_BUDGET_MS){
      try{
        const probe=await fetch(apiUrl('/healthz'),{cache:'no-store'});
        if(probe.ok&&(probe.headers.get('content-type')||'').includes('json')){
          const info=await probe.json().catch(()=>null);
          if(!info||info.ok!==false)return true;
        }
      }catch(_){}
      await sleep(COLD_RETRY_MS);
    }
    return false;
  })();
  return engineWarm;
}
if(DEFAULT_CLOUD_API)warmEngine();
async function request(path,body){const opts=body===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)};let response;const started=Date.now();for(;;){try{response=await fetch(apiUrl(path),opts);}catch(e){if(DEFAULT_CLOUD_API&&Date.now()-started<COLD_START_BUDGET_MS){await sleep(COLD_RETRY_MS);continue;}throw Error('Cannot reach the ClipCut Studio engine. Start app.py locally or check your internet connection.');}if(DEFAULT_CLOUD_API&&isColdStatus(response.status)&&Date.now()-started<COLD_START_BUDGET_MS){await sleep(COLD_RETRY_MS);continue;}break;}const ct=(response.headers.get('content-type')||'').toLowerCase();if(!ct.includes('application/json')){throw Error('STATIC_PREVIEW_MODE: The cloud engine did not answer. Wait a moment and retry.');}const data=await response.json();if(!response.ok)throw Error(data.detail||'Request failed');return data;}
function signature(){return [id,Number($('start').value),Number($('end').value),$('language').value].join(':');}
function clearWords(){words=null;wordRange='';$('words').replaceChildren();}
function setRange(start,end){$('start').value=start;$('end').value=end;clearWords();}
function setSource(j,seek=0){editingClip=null;$('saved-edit').hidden=true;id=j.id;sourceW=j.w;sourceH=j.h;sourceDuration=j.duration;still=null;v.onloadeddata=()=>{if(seek>0&&seek<v.duration)v.currentTime=seek;};v.src=apiUrl('/media/'+id);c.width=j.w;c.height=j.h;$('empty-source').hidden=true;$('source-mode').textContent='SOURCE READY';}
async function requireSource(){if(pendingImport&&!id){status('Source is downloading. Your layout is saved; this step will continue when ready.');await pendingImport;}if(!id)throw Error('Add a video link or upload a file first.');}
function showFrame(frame,meta,button){const image=new Image();image.onload=()=>{still=image;sourceW=image.naturalWidth;sourceH=image.naturalHeight;c.width=sourceW;c.height=sourceH;sourceDuration=meta.duration;selectedTime=frame.time;$('empty-source').hidden=true;$('source-mode').textContent=frame.kind.includes('storyboard')?'EARLY FRAME · LOW RES':'PREVIEW FRAME';v.pause();document.querySelectorAll('.frame-btn').forEach(b=>b.classList.remove('active'));button.classList.add('active');};image.src=apiUrl(frame.url);}
function addFrames(frames,meta){const current=$('frames').children.length;frames.slice(current).forEach((frame,index)=>{const button=document.createElement('button');button.className='frame-btn';const image=document.createElement('img');image.src=apiUrl(frame.url);image.alt='Source frame at '+frame.time+' seconds';const label=document.createElement('small');label.textContent=frame.time+'s';button.append(image,label);button.onclick=()=>showFrame(frame,meta,button);$('frames').append(button);if(current===0&&index===0&&!id){showFrame(frame,meta,button);if(Number($('end').value)>meta.duration)$('end').value=meta.duration;}});}
const hms=t=>{const p=String(t).trim().split(':').map(Number);if(!p.length||p.length>3||p.some(x=>!isFinite(x)||x<0))return NaN;return p.reduce((a,x)=>a*60+x,0);};
const fmt=s=>{s=Math.round(s);return Math.floor(s/3600)+':'+String(Math.floor(s%3600/60)).padStart(2,'0')+':'+String(s%60).padStart(2,'0');};

function updatePreviewCard(prefix, info) {
  const card = document.getElementById(prefix + '-preview-card');
  if (!card) return;
  const thumb = document.getElementById(prefix + '-preview-thumb');
  const vid = document.getElementById(prefix + '-preview-vid');
  const iframe = document.getElementById(prefix + '-preview-iframe');
  const playBtn = document.getElementById(prefix + '-preview-play');
  const dur = document.getElementById(prefix + '-preview-dur');
  const badge = document.getElementById(prefix + '-preview-badge');
  const title = document.getElementById(prefix + '-preview-title');
  const author = document.getElementById(prefix + '-preview-author');
  const meta = document.getElementById(prefix + '-preview-meta');

  card.style.display = 'block';
  const isHi = (localStorage.getItem('pansum_lang') === 'hi' || document.documentElement.lang === 'hi');

  if (info.loading) {
    if (thumb) { thumb.src = '/assets/clipcut_logo.png'; thumb.style.display = 'block'; }
    if (vid) { vid.style.display = 'none'; vid.pause(); }
    if (iframe) { iframe.style.display = 'none'; iframe.src = ''; }
    if (playBtn) playBtn.style.display = 'none';
    if (dur) { dur.textContent = '⏳ ...'; dur.style.background = 'rgba(0,0,0,0.85)'; }
    if (badge) {
      badge.textContent = isHi ? '⏳ वीडियो लोड हो रहा है...' : '⏳ Loading Video Info...';
      badge.parentElement.style.background = '#fef3c7';
      badge.parentElement.style.color = '#b45309';
      badge.parentElement.style.borderColor = '#fde68a';
    }
    if (title) title.textContent = isHi ? 'वीडियो स्ट्रीम और विवरण प्राप्त किए जा रहे हैं...' : 'Fetching video stream & metadata...';
    if (author) author.textContent = isHi ? 'कनेक्ट हो रहा है...' : 'Connecting...';
    if (meta) meta.textContent = isHi ? 'कृपया प्रतीक्षा करें' : 'Please wait';
    return;
  }

  if (info.error) {
    if (iframe) { iframe.style.display = 'none'; iframe.src = ''; }
    if (playBtn) playBtn.style.display = 'none';
    if (badge) {
      badge.textContent = isHi ? '⚠ लोड नहीं हो सका' : '⚠ Could not load info';
      badge.parentElement.style.background = '#fee2e2';
      badge.parentElement.style.color = '#b91c1c';
      badge.parentElement.style.borderColor = '#fca5a5';
    }
    if (title) title.textContent = info.error;
    return;
  }

  if (info.videoUrl) {
    if (vid) { vid.src = info.videoUrl; vid.style.display = 'block'; }
    if (iframe) { iframe.style.display = 'none'; iframe.src = ''; }
    if (thumb) thumb.style.display = 'none';
    if (playBtn) playBtn.style.display = 'none';
  } else {
    if (vid) { vid.style.display = 'none'; vid.pause(); }
    if (iframe) { iframe.style.display = 'none'; iframe.src = ''; }
    if (thumb) {
      thumb.src = info.thumbnail || '/assets/clipcut_logo.png';
      thumb.style.display = 'block';
    }
    if (playBtn) {
      if (info.embed_url) {
        playBtn.style.display = 'inline-flex';
        playBtn.onclick = () => {
          if (iframe) {
            const sep = info.embed_url.includes('?') ? '&' : '?';
            iframe.src = info.embed_url + (info.embed_url.includes('autoplay=') ? '' : sep + 'autoplay=1');
            iframe.style.display = 'block';
          }
          if (thumb) thumb.style.display = 'none';
          playBtn.style.display = 'none';
        };
      } else {
        playBtn.style.display = 'none';
      }
    }
  }

  if (dur) {
    dur.textContent = info.is_live ? '🔴 LIVE' : (info.duration_formatted || (info.duration ? fmt(info.duration) : '–:–'));
    dur.style.background = info.is_live ? '#dc2626' : 'rgba(0,0,0,0.85)';
  }
  if (badge) {
    const defaultBadge = info.is_live
      ? (isHi ? '🔴 लाइव स्ट्रीम प्रीव्यू तैयार है' : '🔴 Live Stream Preview Ready')
      : (isHi ? 'वीडियो तैयार है' : 'Video Loaded & Ready');
    badge.textContent = info.badge || defaultBadge;
    badge.parentElement.style.background = info.is_live ? '#fee2e2' : '#dcfce7';
    badge.parentElement.style.color = info.is_live ? '#b91c1c' : '#15803d';
    badge.parentElement.style.borderColor = info.is_live ? '#fca5a5' : '#bbf7d0';
  }
  if (title) title.textContent = info.title || (isHi ? 'वीडियो फ़ाइल' : 'Untitled Video');
  if (author) author.textContent = info.uploader || info.author || (isHi ? 'सोर्स वीडियो' : 'Video Source');
  if (meta) meta.textContent = info.meta || (info.view_count ? Number(info.view_count).toLocaleString() + (isHi ? ' व्यूज़' : ' views') : (isHi ? 'फुल एचडी · तैयार' : 'Full HD · Ready'));
}

function attachAutoFetch(inputId, prefix, onReadyCallback) {
  const input = document.getElementById(inputId);
  if (!input) return;
  let timer = null;
  let lastVal = '';
  let loadedVal = '';

  const doFetch = async (force = false) => {
    const val = input.value.trim();
    if (!val || (!force && val === lastVal)) return;
    if (!val.startsWith('http://') && !val.startsWith('https://')) return;
    lastVal = val;
    updatePreviewCard(prefix, { loading: true });
    try {
      const info = await request('/downloader/info', { url: val });
      loadedVal = val;
      const isHi = (localStorage.getItem('pansum_lang') === 'hi' || document.documentElement.lang === 'hi');
      updatePreviewCard(prefix, {
        thumbnail: info.thumbnail,
        embed_url: info.embed_url,
        is_live: info.is_live,
        duration: info.duration,
        duration_formatted: info.duration_formatted,
        title: info.title,
        uploader: info.uploader || 'Creator / Channel',
        view_count: info.view_count,
        badge: info.is_live
          ? (isHi ? '🔴 लाइव स्ट्रीम प्रीव्यू सक्रिय' : '🔴 Live Stream Preview Active')
          : (isHi ? 'वीडियो लोड हो गई और तैयार है' : 'Video Loaded & Ready')
      });
      if (onReadyCallback) onReadyCallback(info);
    } catch (e) {
      loadedVal = '';
      updatePreviewCard(prefix, { error: e.message });
    }
  };

  input._ensurePreviewLoaded = async () => {
    const val = input.value.trim();
    if (val && loadedVal !== val) await doFetch(true);
  };
  input.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(() => doFetch(false), 500);
  });
  input.addEventListener('paste', () => {
    clearTimeout(timer);
    timer = setTimeout(() => doFetch(false), 100);
  });
  input.addEventListener('change', () => doFetch(false));
}
$('range-go').onclick=()=>{const a=hms($('range-start').value),b=hms($('range-end').value);if(!(b>a)){$('range-text').textContent='End must be later than start (use h:mm:ss).';return;}$('link').onclick(null,{start:a,end:b});};
$('link').onclick=async(_e,range)=>{
 const url=$('url').value.trim();if(!url){status('Paste a video link first.');return;}$('range-pick').hidden=true;
 if(!range&&$('part-end').value.trim()){const a=hms($('part-start').value),b=hms($('part-end').value);if(!(b>a)){$('link-status').textContent='Part: To must be later than From (h:mm:ss).';return;}range={start:a,end:b};}
 const flow=$('clip-flow-status');if(flow){flow.style.display='block';$('clip-flow-text').textContent='⏳ Reading video stream and getting early preview frames…';$('clip-flow-bar').style.width='5%';$('clip-flow-pct').textContent='5%';}
 const token=++importToken;id=null;still=null;clearWords();$('frames').replaceChildren();$('link').disabled=true;$('progress-wrap').hidden=false;$('progress').style.width='2%';$('link-status').textContent='Getting early source frames…';
 const operation=(async()=>{const {job}=await request('/link',{url,source_height:Number(($('srcq')||{}).value)||1080,...(range||{})});let completed=false;
  for(;;){const s=await request('/status/'+job);if(token!==importToken)return;if(s.preview_frames)addFrames(s.preview_frames,s.preview_meta);
   const pct=s.status==='done'?100:Math.min(95,Math.round((s.progress||.05)*100));
   if(flow){$('clip-flow-text').textContent=s.status==='done'?'✓ Video source ready! Framing & preview active.':(s.message||s.stage||'Importing video stream…');$('clip-flow-bar').style.width=pct+'%';$('clip-flow-pct').textContent=pct+'%';}
   $('link-status').textContent=s.status==='done'?'Source ready. Your selected areas are preserved.':(s.message||s.stage||'Importing source');$('progress').style.width=pct+'%';
   if(s.status==='error')throw Error(s.error);
   if(s.status==='needs_range'){$('range-pick').hidden=false;$('range-title').textContent='This video is '+fmt(s.duration_total)+' long';$('range-text').textContent='Downloading all of it would be huge. Choose the part you need (up to '+fmt(s.max_range)+'); only that part is downloaded.';$('range-end').value=fmt(Math.min(s.duration_total,1800));$('link-status').textContent='Pick the part of this long video to import.';status('Long video: pick the part to import.');$('progress-wrap').hidden=true;if(flow){$('clip-flow-text').textContent='Long video: choose time range below.';$('clip-flow-pct').textContent='–';}return;}
   if(s.status==='done'&&!completed){completed=true;setSource(s,selectedTime);if(!Number($('end').value)||Number($('end').value)>s.duration)$('end').value=Math.min(30,s.duration);$('link-status').textContent='Source ready. Your selected areas are preserved.';status('Source ready. Scroll to Step 02 & 03 for framing.');const st3=$('step-03');if(st3)st3.scrollIntoView({behavior:'smooth'});}
   if(completed&&(s.preview_status!=='loading'||s.preview_frames?.length>=4))break;
   await sleep(700);
  }
 })();pendingImport=operation;
 try{await operation;}catch(e){if(String(e.message).includes('STATIC_PREVIEW_MODE')){const uEl=$('url');if(uEl&&uEl._ensurePreviewLoaded)await uEl._ensurePreviewLoaded();const msg='Live Preview active! Start local ClipCut Studio (http://127.0.0.1:8770) to import frames & export MP4 clips.';$('link-status').textContent=msg;status(msg);if(flow){$('clip-flow-text').textContent='✓ '+msg;$('clip-flow-bar').style.width='100%';$('clip-flow-pct').textContent='Preview';}$('progress-wrap').hidden=true;}else{$('link-status').textContent=e.message;status(e.message);if(flow){$('clip-flow-text').textContent='⚠ '+e.message;$('clip-flow-pct').textContent='Error';}}}finally{if(token===importToken){pendingImport=null;$('link').disabled=false;}}
 if(token===importToken&&id&&$('auto-analyze').checked&&!$('analyze').disabled)await $('analyze').onclick();
};
function uploadFallback(fileObj){
  return (async()=>{
    status('Streaming is unavailable on this engine — uploading the classic way…');
    const form=new FormData();
    form.append('file',fileObj);
    const response=await fetch(apiUrl('/upload'),{method:'POST',body:form});
    let j=null;try{j=await response.json();}catch(_){}
    if(!response.ok||!j||!j.id)throw Error((j&&j.detail)||('Upload failed ('+response.status+').'));
    return j;
  })();
}
function uploadProgress(sent,total,resumed){
  const pct=total?Math.min(100,Math.round(sent/total*100)):0;
  const mb=(sent/1048576).toFixed(0)+' / '+(total/1048576).toFixed(0)+' MB';
  status((resumed?'Resuming upload ':'Uploading ')+mb+' · '+pct+'%');
  const bar=$('progress');if(bar)bar.style.width=pct+'%';
  const flowBar=$('clip-flow-bar');
  if(flowBar){flowBar.style.width=Math.max(5,pct)+'%';const ft=$('clip-flow-text');if(ft)ft.textContent=(resumed?'↻ Resuming':'⬆ Uploading')+' source · '+mb+' · '+pct+'%';const fp=$('clip-flow-pct');if(fp)fp.textContent=pct+'%';}
}
function uploadChunk(fileObj,uploadId,offset){
  return new Promise((resolve,reject)=>{
    const xhr=new XMLHttpRequest();
    const query='?name='+encodeURIComponent(fileObj.name)+'&offset='+offset+'&total='+fileObj.size+(uploadId?'&id='+uploadId:'');
    xhr.open('POST',apiUrl('/upload/stream')+query);
    xhr.setRequestHeader('Content-Type','application/octet-stream');
    xhr.upload.onprogress=e=>{if(e.lengthComputable)uploadProgress(offset+e.loaded,fileObj.size,offset>0);};
    xhr.onload=()=>{
      let j=null;try{j=JSON.parse(xhr.responseText);}catch(_){}
      if(xhr.status>=200&&xhr.status<300&&j&&j.id&&!j.partial)return resolve(j);
      const error=Error((j&&(j.detail&&j.detail.detail||j.detail))||('The upload stopped at '+Math.round((offset+(j&&j.bytes||0))/fileObj.size*100)+'%.'));
      error.status=xhr.status;error.unsupported=[404,405,501].includes(xhr.status);
      if(j&&j.detail&&typeof j.detail.offset==='number')error.serverBytes=j.detail.offset;
      else if(j&&typeof j.bytes==='number')error.serverBytes=j.bytes;
      reject(error);
    };
    xhr.onerror=()=>reject(Object.assign(Error('The connection dropped during the upload.'),{status:0}));
    xhr.onabort=()=>reject(Error('Upload cancelled.'));
    xhr.send(offset?fileObj.slice(offset):fileObj);
  });
}
async function uploadServerBytes(uploadId){
  try{const r=await fetch(apiUrl('/upload/state/'+uploadId));if(!r.ok)return null;const j=await r.json();return typeof j.bytes==='number'?j.bytes:null;}catch(_){return null;}
}
async function uploadFile(fileObj){
  // One id for the whole file: if the Wi-Fi drops, the next request continues where the disk ended.
  const uploadId=(crypto.randomUUID?crypto.randomUUID():String(Date.now())+Math.random().toString(16).slice(2)).replace(/[^a-z0-9]/gi,'');
  let offset=0;
  for(let attempt=1;attempt<=5;attempt++){
    try{return await uploadChunk(fileObj,uploadId,offset);}
    catch(e){
      if(e.unsupported)return uploadFallback(fileObj);
      if(e.message==='Upload cancelled.'||attempt===5||!fileObj.size)throw e;
      const serverBytes=typeof e.serverBytes==='number'?e.serverBytes:await uploadServerBytes(uploadId);
      if(typeof serverBytes==='number'&&serverBytes<=fileObj.size)offset=serverBytes;
      if(offset>=fileObj.size)continue;      // everything arrived; the next try just finalises
      status('Upload interrupted at '+Math.round(offset/fileObj.size*100)+'% — resuming (attempt '+attempt+')');
      await new Promise(r=>setTimeout(r,1200*attempt));
    }
  }
  throw Error('The upload kept dropping. Try again on a steadier connection.');
}
const handleFileChange=async()=>{
  const f=$('file');
  if(!f||!f.files||!f.files[0])return;
  const fileObj = f.files[0];
  updatePreviewCard('editor', { loading: true });
  try{
    ++importToken;
    pendingImport=null;
    id=null;
    still=null;
    $('link').disabled=false;
    $('frames').replaceChildren();
    status('Uploading source…');
    const j=await uploadFile(fileObj);
    $('url').value='';
    setSource(j);
    setRange(0,Math.min(30,j.duration));
    $('link-status').textContent='File ready';
    status('Draw the facecam and gameplay areas.');
    updatePreviewCard('editor', {
      videoUrl: apiUrl('/media/' + j.id),
      duration: j.duration,
      duration_formatted: fmt(j.duration),
      title: fileObj.name,
      uploader: 'Uploaded Local MP4',
      meta: (j.width || 1920) + '×' + (j.height || 1080) + ' · ' + (j.duration || 0).toFixed(0) + 's',
      badge: 'Video Uploaded & Ready'
    });
  }catch(e){
    status(e.message);
    updatePreviewCard('editor', { error: e.message });
  }
};
if($('file'))$('file').onchange=handleFileChange;
function showHighlights(jobs){highlights=jobs.flatMap(job=>(job.clips||[]).map(clip=>({...clip,job:job.job||job.id,video:job.title})));highlights=highlights.filter(h=>Number.isFinite(h.start)&&Number.isFinite(h.end));const select=$('recent');select.replaceChildren();if(!highlights.length){const option=document.createElement('option');option.textContent='No highlights yet — add a video and Find highlights';select.append(option);}highlights.forEach((h,index)=>{const option=document.createElement('option');option.value=index;option.textContent=h.start.toFixed(1)+'–'+h.end.toFixed(1)+'s · '+h.title+(h.score!==undefined?' · activity '+h.score:'');select.append(option);});}
async function openHighlight(){const h=highlights[Number($('recent').value)];if(!h)return;const j=await request('/highlight-source',{job:h.job});setSource(j,h.start);setRange(h.start,h.end);status('Moment loaded. Review the source and selected areas.');}
$('import').onclick=()=>openHighlight().catch(e=>status(e.message));
$('analyze').onclick=async()=>{const button=$('analyze');button.disabled=true;try{if(!id&&!pendingImport&&$('url').value.trim()){await $('link').onclick();}await requireSource();status('Finding activity highlights locally…');const {job}=await request('/analyze',{id,url:undefined,source_height:Number(($('srcq')||{}).value)||1080,count:Number($('count').value),length:Number($('length').value),min_len:Number($('minlen').value)});for(;;){const s=await request('/analysis/'+job);status((s.stage||s.status)+' · '+Math.round((s.progress||0)*100)+'%');if(s.status==='error')throw Error(s.error);if(s.status==='done'){showHighlights([s]);await openHighlight();status('Highlights ready. Choose a moment, review it and export.');break;}await sleep(900);}}catch(e){status(e.message);}finally{button.disabled=false;}};
['cam','game'].forEach(k=>$(k).onclick=()=>{mode=k;['cam','game'].forEach(x=>$(x).classList.toggle('active',x===k));});
function point(e){const b=c.getBoundingClientRect();return{x:Math.max(0,Math.min(1,(e.clientX-b.left)/b.width)),y:Math.max(0,Math.min(1,(e.clientY-b.top)/b.height))};}
c.onpointerdown=e=>{if(!still&&v.readyState<2&&!(typeof sampleDemoImg!=='undefined'&&sampleDemoImg.complete))return;drag=point(e);c.setPointerCapture(e.pointerId);};c.onpointermove=e=>{if(!drag)return;rectEdited=true;const p=point(e);rect[mode]={x:Math.min(p.x,drag.x),y:Math.min(p.y,drag.y),w:Math.max(.01,Math.abs(p.x-drag.x)),h:Math.max(.01,Math.abs(p.y-drag.y))};};c.onpointerup=()=>drag=null;c.onpointercancel=()=>drag=null;
$('save').onclick=()=>{localStorage.setItem('ajay-crop',JSON.stringify({rect,top:$('top').value,layout}));status('Layout saved in this browser.');};$('load').onclick=()=>{try{const j=JSON.parse(localStorage.getItem('ajay-crop')||'null');if(j){rect=j.rect;rectEdited=true;$('top').value=j.top;setLayout(j.layout||'stack');status('Saved layout loaded.');}else status('No saved layout yet.');}catch(e){status('Saved layout could not be read.');}};
function setLayout(value){layout=value;if($('edit-top')&&$('top'))$('edit-top').value=$('top').value;document.querySelectorAll('[data-layout]').forEach(b=>b.classList.toggle('active',b.dataset.layout===layout));if($('height-control'))$('height-control').hidden=['blur','fill','game'].includes(layout);}
document.querySelectorAll('[data-layout]').forEach(b=>b.onclick=()=>{layoutClicked=true;setLayout(b.dataset.layout);});document.querySelectorAll('[data-style]').forEach(b=>b.onclick=()=>{style=b.dataset.style;document.querySelectorAll('[data-style]').forEach(x=>x.classList.toggle('active',x===b));});
v.onplay=()=>still=null;v.ontimeupdate=()=>{const end=Number($('end').value);if(end>Number($('start').value)&&v.currentTime>end&&end<v.duration)v.pause();};
['start','end','language'].forEach(key=>$(key).addEventListener('change',()=>{clearWords();if(key==='start'&&id)v.currentTime=Math.max(0,Math.min(v.duration||Infinity,Number($('start').value)));}));
function cover(source,r,x,y,w,h){const sw=r.w*sourceW,sh=r.h*sourceH,ratio=Math.max(w/sw,h/sh),cw=w/ratio,ch=h/ratio;pc.drawImage(source,r.x*sourceW+(sw-cw)/2,r.y*sourceH+(sh-ch)/2,cw,ch,x,y,w,h);}
const sampleDemoImg=new Image();sampleDemoImg.src='/assets/mock_sample.jpg';
function captionPreview(){
  if(!$('captions')?.checked)return;
  const langVal=$('language')?.value||'';
  let line=langVal==='hi'?'यह पल कमाल का है!':(langVal===''||langVal==='hinglish'?'YEH MOMENT WILD HAI!':'WATCH WHAT HAPPENS NEXT!');
  const customDraft=$('post-caption')?.value?.trim();
  if(words&&wordRange===signature()&&words.length){
    const time=Math.max(0,v.currentTime-Number($('start').value));
    let index=words.findIndex(w=>time>=w.start&&time<=w.end);
    if(index<0)index=0;
    line=words.slice(Math.floor(index/3)*3,Math.floor(index/3)*3+3).map(w=>w.text).join(' ');
  } else if (customDraft) {
    line=customDraft.split(/\s+/).slice(0,5).join(' ');
  }
  const spec=layoutSpecs[layout];
  if(!spec)return;
  const scale=pc.canvas.width/spec.width;
  const fs=(style==='clean'?46:style==='mrbeast'?64:style==='hormozi'?62:60)*Math.min(spec.width/1080,spec.height/1920)*scale;
  pc.save();
  pc.textAlign='center';
  pc.textBaseline='middle';
  pc.font='800 '+fs+'px "Plus Jakarta Sans", Arial, sans-serif';
  const max=pc.canvas.width*.88;
  while(pc.measureText(line).width>max){
    const size=parseFloat(pc.font.match(/(\d+(?:\.\d+)?)px/)[1]);
    pc.font='800 '+Math.max(10,size-1)+'px "Plus Jakarta Sans", Arial, sans-serif';
    if(size<=10)break;
  }
  const position=Number($('caption-y').value)===1450?spec.caption_y:Number($('caption-y').value)/1920*spec.height;
  const py=position*scale;
  const textW=Math.min(max,pc.measureText(line).width);
  const padX=16*scale,padY=10*scale,boxH=fs*1.28+padY;
  pc.fillStyle='rgba(15, 23, 42, 0.82)';
  pc.beginPath();
  if(pc.roundRect)pc.roundRect(pc.canvas.width/2-(textW/2+padX),py-boxH/2,textW+padX*2,boxH,12*scale);
  else pc.rect(pc.canvas.width/2-(textW/2+padX),py-boxH/2,textW+padX*2,boxH);
  pc.fill();
  if(style==='gta') pc.fillStyle='#22d3ee';
  else if(style==='bold') pc.fillStyle='#4ade80';
  else if(style==='hormozi') pc.fillStyle='#ffffff';
  else if(style==='mrbeast') pc.fillStyle='#facc15';
  else pc.fillStyle='#ffffff';
  pc.shadowBlur=4;pc.shadowColor='rgba(0,0,0,0.6)';
  pc.fillText(line,pc.canvas.width/2,py);
  pc.restore();
}
function hookPreview(){const text=$('hook').value.trim();if(!text||($('hook-enabled')&&!$('hook-enabled').checked))return;const spec=layoutSpecs[layout];if(!spec)return;const duration=Number($('hook-duration')?.value||8);if(!still&&v.readyState>=2&&v.currentTime-Number($('start').value)>duration)return;const factor=pc.canvas.width/spec.width,scale=Math.min(spec.width/1080,spec.height/1920);let raw=text.slice(0,60).toUpperCase(),lines=[],line='';const width=Math.max(12,Math.floor(spec.width/(82*scale*.6)));for(const word of raw.split(/\s+/)){if(line&&(line+' '+word).length>width){lines.push(line);line=word;}else line+=(line?' ':'')+word;}if(line)lines.push(line);lines=lines.slice(0,3);const size=Math.round((lines.length===1?78:lines.length===2?72:66)*scale)*factor,pad=Math.max(8,Math.round(26*scale))*factor,lh=Math.round(size*1.22);pc.save();pc.font='900 '+size+'px Arial';pc.textAlign='center';pc.textBaseline='top';const boxW=Math.min(pc.canvas.width*.94,Math.max(...lines.map(t=>pc.measureText(t).width))+pad*2),boxH=lh*lines.length+pad*2,y=Math.max(pad,Math.min(spec.hook_y*factor,pc.canvas.height-boxH-pad));if($('hook-background')?.checked!==false){pc.fillStyle='rgba(0,0,0,.88)';pc.fillRect((pc.canvas.width-boxW)/2,y,boxW,boxH);}pc.fillStyle='white';pc.strokeStyle='black';pc.lineWidth=2*factor;lines.forEach((value,i)=>{pc.strokeText(value,pc.canvas.width/2,y+pad+i*lh);pc.fillText(value,pc.canvas.width/2,y+pad+i*lh);});pc.restore();}
function paint(){
  const realSrc=still||(v.readyState>=2?v:null);
  const isDemo=!realSrc&&sampleDemoImg.complete&&sampleDemoImg.naturalWidth>0;
  const source=realSrc||(isDemo?sampleDemoImg:null);
  if(source){
    if(isDemo){
      sourceW=sampleDemoImg.naturalWidth;sourceH=sampleDemoImg.naturalHeight;
      if(c.width!==sourceW||c.height!==sourceH){c.width=sourceW;c.height=sourceH;}
      if($('empty-source'))$('empty-source').hidden=true;
    } else if(!still){sourceW=v.videoWidth;sourceH=v.videoHeight;}
    if(sourceW&&sourceH){
      ctx.drawImage(source,0,0,c.width,c.height);
      [['cam','#ff4ba5','FACECAM'],['game','#58e8f7','GAMEPLAY']].forEach(([k,col,lbl])=>{
        const r=rect[k];
        const rx=r.x*c.width,ry=r.y*c.height,rw=r.w*c.width,rh=r.h*c.height;
        ctx.strokeStyle=col;ctx.lineWidth=Math.max(2,c.width/260);ctx.strokeRect(rx,ry,rw,rh);
        ctx.fillStyle=col;ctx.fillRect(rx,ry,Math.min(rw,82),18);
        ctx.fillStyle='#090d16';ctx.font='800 10px sans-serif';ctx.fillText(lbl,rx+5,ry+13);
      });
      pc.clearRect(0,0,pc.canvas.width,pc.canvas.height);
      drawNativeLayout(source);
      captionPreview();
      hookPreview();
    }
  }
  if($('height-value')&&$('top'))$('height-value').textContent=$('top').value+'%';
  requestAnimationFrame(paint);
}
paint();
function collectWords(){if(words&&wordRange===signature()){const duration=Number($('end').value)-Number($('start').value);if(words.some(w=>!Number.isFinite(w.start)||!Number.isFinite(w.end)||w.start<0||w.end<=w.start||w.end>duration+.1))throw Error('Check edited subtitle start/end times before exporting.');return words;}return null;}
function renderWords(){const editor=$('words');editor.replaceChildren();const timing=$('timing-editor')?.checked;editor.classList.toggle('timing',timing);for(const word of words||[]){const input=document.createElement('input');input.value=word.text;input.title=word.start.toFixed(2)+'–'+word.end.toFixed(2)+'s';input.oninput=()=>word.text=input.value;if(!timing){editor.append(input);continue;}const row=document.createElement('div');row.className='word-timing';row.append(input);for(const key of ['start','end']){const field=document.createElement('input');field.type='number';field.step='.01';field.min='0';field.value=Math.round(word[key]*1000)/1000;field.setAttribute('aria-label',key+' '+word.text);field.onchange=()=>{word[key]=Number(field.value);field.setAttribute('aria-invalid',String(!Number.isFinite(word[key])||word.start<0||word.end<=word.start));};row.append(field);}const merge=document.createElement('button');merge.textContent='Merge next';const index=words.indexOf(word);merge.disabled=index===words.length-1;merge.onclick=()=>{const next=words[index+1];words.splice(index,2,{start:Math.min(word.start,next.start),end:Math.max(word.end,next.end),text:word.text+' '+next.text});renderWords();};const split=document.createElement('button');split.textContent='Split words';split.onclick=()=>{const tokens=word.text.trim().split(/\s+/);if(tokens.length<2){status('Type two or more words in this row to split it.');return;}const total=tokens.reduce((n,t)=>n+t.length+1,0);let time=word.start;const parts=tokens.map(t=>{const start=time;time+=(word.end-word.start)*(t.length+1)/total;return{start,end:time,text:t};});words.splice(index,1,...parts);renderWords();status('Words split with estimated within-cue timings; review them before applying.');};row.append(merge,split);editor.append(row);}}
async function generateSubtitles(){await requireSource();status('Starting local subtitles…');const range=signature();const {job}=await request('/transcribe',{id,start:Number($('start').value),end:Number($('end').value),language:$('language').value});for(;;){const s=await request('/status/'+job);status(s.message||s.status);if(s.status==='error')throw Error(s.error);if(s.status==='done'){if(signature()!==range)throw Error('Selected range changed. Generate subtitles for the current range.');words=s.words;wordRange=range;renderWords();const text=words.map(w=>w.text).join(' ');if(!$('clip-title').value)$('clip-title').value=text.split(/\s+/).slice(0,9).join(' ');if(!$('post-caption').value)$('post-caption').value=text.slice(0,220)+(text.length>220?'…':'')+'\n\n#Gaming #Clips';status(words.length?'Subtitles ready. Edit any word before exporting.':'No speech detected in this range.');return;}await sleep(1100);}}
$('transcribe').onclick=async()=>{$('transcribe').disabled=true;try{await generateSubtitles();}catch(e){status(e.message);}finally{$('transcribe').disabled=false;}};
function exportSettings(source,start,end){const b={id:source,...rect,layout,aspect:$('aspect')?$('aspect').value:'vertical',resolution:$('resolution')?Number($('resolution').value):1080,fps:$('fps')?Number($('fps').value):0,punch_zoom:$('punch-zoom')?$('punch-zoom').checked:false,top:$('top')?Number($('top').value)/100:0.32,start:Number(start||0),end:Number(end||30),captions:$('captions')?$('captions').checked:true,caption_style:style||'gta',caption_y:$('caption-y')?Number($('caption-y').value):1450,language:$('language')?$('language').value:'',hook:$('hook')?$('hook').value:'',title:$('clip-title')?$('clip-title').value:'',post_caption:$('post-caption')?$('post-caption').value:''};if(source===id&&start===Number($('start')?.value||0)&&end===Number($('end')?.value||30)){const edited=collectWords();if(edited!==null)b.words=edited;}return b;}
async function runExport(body,prefix=''){const {job}=await request('/export',body);for(;;){const s=await request('/status/'+job);status(prefix+(s.message||'Rendering…'));if(s.status==='error')throw Error(s.error);if(s.status==='done')return s;await sleep(1000);}}
function showDownload(s){$('vtt').hidden=!s.srt;if(s.srt)$('vtt').href=apiUrl('/text/'+s.file+'/vtt');$('download').href=apiUrl('/media/'+s.file);$('download').hidden=false;$('srt').hidden=!s.srt;if(s.srt)$('srt').href=apiUrl(s.srt);}
$('export').onclick=async()=>{const button=$('export');button.disabled=true;if($('download'))$('download').hidden=true;if($('srt'))$('srt').hidden=true;try{await requireSource();const s=await runExport(exportSettings(id,Number($('start')?.value||0),Number($('end')?.value||30)));showDownload(s);status('Ready · '+s.meta.w+' × '+s.meta.h+' · '+s.encoder+' · '+s.caption_words+' caption words');window.ClipCutDrive?.maybeAutoUpload?.({id:s.file,title:$('clip-title')?.value||'ClipCut clip',downloadUrl:apiUrl('/media/'+s.file),duration:s.meta?.duration,layout,aspect:$('aspect')?.value});await refreshLibrary();}catch(e){status(e.message);}finally{button.disabled=false;}};
$('batch').onclick=async()=>{const button=$('batch');button.disabled=true;$('export').disabled=true;try{await requireSource();const selected=highlights[Number($('recent').value)];if(!selected)throw Error('Find highlights first.');const candidates=highlights.filter(h=>h.job===selected.job);const source=await request('/highlight-source',{job:selected.job});for(let i=0;i<candidates.length;i++){const h=candidates[i],body=exportSettings(source.id,h.start,h.end);body.title=($('clip-title').value||'Highlight')+' '+(i+1);const s=await runExport(body,'Clip '+(i+1)+' / '+candidates.length+' · ');showDownload(s);window.ClipCutDrive?.maybeAutoUpload?.({id:s.file,title:body.title,downloadUrl:apiUrl('/media/'+s.file),duration:s.meta?.duration,layout,aspect:body.aspect});await refreshLibrary();}status(candidates.length+' clips exported. Open My clips to preview and download.');}catch(e){status(e.message);}finally{button.disabled=false;$('export').disabled=false;}};
// Library with many clips: only fetch a video's metadata once it scrolls near the screen.
const lazyObserver=('IntersectionObserver' in window)?new IntersectionObserver(es=>es.forEach(e=>{if(e.isIntersecting){e.target.preload='metadata';e.target.load();lazyObserver.unobserve(e.target);}}),{rootMargin:'400px'}):null;
function ratingMessage(result){return 'Saved · '+result.ratings+' different moment'+(result.ratings===1?'':'s')+' · '+(result.message||(result.fitted?'Preferences updated.':'Rate at least eight different moments.'));}
function appendVisualReview(parent,review){if(!review?.frames?.length)return;const details=document.createElement('details'),title=document.createElement('summary');title.textContent='AI frame observations';details.append(title);const grid=document.createElement('div');grid.className='vision-grid';review.frames.forEach((frame,index)=>{const figure=document.createElement('figure'),image=document.createElement('img'),caption=document.createElement('figcaption');image.loading='lazy';if(/^\/vision\/frame\/[a-f0-9]{64}\/[012]$/.test(frame.image||''))image.src=apiUrl(frame.image);image.alt='Scene sample '+(index+1);caption.textContent=frame.description;figure.append(image,caption);grid.append(figure);});details.append(grid);parent.append(details);}
function lazyVideo(v){if(lazyObserver){v.preload='none';lazyObserver.observe(v);}else v.preload='metadata';}
let cloudRetentionHours=48,cloudBackupApi=false,cloudAutoBackup=null;
fetch(apiUrl('/cloud/status')).then(r=>r.ok?r.json():null).then(j=>{if(!j)return;if(Number(j.retention_hours)>0){cloudRetentionHours=Number(j.retention_hours);tickClipTimers();}if(j.backup){cloudBackupApi=true;cloudAutoBackup=j.backup.enabled?j.backup:null;showBackupNote();}}).catch(()=>{});
function showBackupNote(){const el=$('backup-note');if(!el)return;const b=cloudAutoBackup,btn=$('cloud-list'),retry=$('retry-backup'),prune=$('prune-backup');if(btn)btn.hidden=!b;if(retry)retry.hidden=!(b&&b.failed);if(prune)prune.hidden=!b;el.hidden=!b;if(!b)return;el.style.color=b.failed?'#b91c1c':(b.quota_full?'#b45309':'');const fmtGB=g=>g<1?Math.round(g*1024)+' MB':g+' GB';const space=b.used_gb!==undefined?(' · '+fmtGB(b.used_gb)+' of '+b.quota_gb+' GB bucket used'):'';el.textContent=b.failed?('⚠ Cloud backup failed for '+b.failed+' clip(s): '+(b.last_error||'unknown error')+' — open Restore from cloud to retry.'):(b.quota_full?('⚠ Bucket quota reached ('+fmtGB(b.used_gb)+' of '+b.quota_gb+' GB) — delete old clips in Backblaze or raise BACKUP_S3_QUOTA_GB.'):('☁ Auto-backup on ('+(b.provider||'bucket')+') · '+b.uploaded+' clip(s) copied off-site'+(b.pending?' · '+b.pending+' waiting':'')+space));}
function refreshBackupStatus(){fetch(apiUrl('/cloud/status')).then(r=>r.ok?r.json():null).then(j=>{if(!j||!j.backup)return;cloudBackupApi=true;cloudAutoBackup=j.backup.enabled?j.backup:null;showBackupNote();}).catch(()=>{});}
async function loadCloudClips(){const host=$('cloud-restore');if(!host)return;host.hidden=false;host.replaceChildren();status('Reading cloud backups…');try{const r=await request('/library/cloud');const items=r.items||[];if(!items.length){host.textContent='No clips in the bucket yet.';return;}items.forEach(it=>{const card=document.createElement('article');card.className='clip-card';const t=document.createElement('h3');t.textContent=it.title||('Clip '+it.id);const meta=document.createElement('p');meta.textContent=[it.local?'also on this server':'only in the bucket',it.bytes?(it.bytes/1048576).toFixed(1)+' MB':'',it.at?new Date(it.at*1000).toLocaleDateString():''].filter(Boolean).join(' · ');const btn=document.createElement('button');btn.className='capsule-link dl-btn';btn.type='button';btn.textContent=it.local?'Restore again':'⬇ Restore to library';btn.onclick=async()=>{btn.disabled=true;const old=btn.textContent;btn.textContent='Restoring…';try{await request('/library/restore',{id:it.id});status('Restored '+it.id+' into My clips.');await refreshLibrary();btn.textContent='Restored ✓';}catch(e){btn.disabled=false;btn.textContent=old;status(e.message);}};card.append(t,meta,btn);host.append(card);});status(items.length+' cloud backup(s) found.');}catch(e){host.textContent=/404/.test(e.message)?'Cloud restore needs the newest engine build — deploy the latest commit on Render first.':e.message;}}
const fmtEta=s=>s>=60?(Math.floor(s/60)+'m '+String(Math.round(s%60)).padStart(2,'0')+'s'):(Math.round(s)+'s');
function formatRemaining(sec){const s=Math.max(0,Math.floor(sec));const h=Math.floor(s/3600),m=Math.floor((s%3600)/60),r=s%60;return `${h}h ${String(m).padStart(2,'0')}m ${String(r).padStart(2,'0')}s`;}
function tickClipTimers(){const now=Date.now()/1000;document.querySelectorAll('.clip-ttl-timer[data-expires]').forEach(el=>{const exp=Number(el.dataset.expires)||0;const rem=exp-now;el.textContent=rem>0?('⏳ Auto-deletes in '+formatRemaining(rem)):'⏳ Expiring soon (cleanup pending)';});}
setInterval(()=>{if(!document.hidden&&document.querySelector('.clip-ttl-timer'))tickClipTimers();},1000);
async function refreshLibrary(){refreshBackupStatus();const clips=await request('/library');$('library-count').textContent=clips.length;const _bk=$('backup-library');if(_bk){_bk.href=apiUrl('/library/backup');_bk.hidden=!(cloudBackupApi&&clips.length);_bk.title='One ZIP with every MP4, SRT and a manifest';}const host=$('library');host.replaceChildren();if(!clips.length){const empty=document.createElement('div');empty.className='empty-library';empty.textContent='Your first clip belongs here. Export a moment to start your library.';host.append(empty);}for(const clip of clips){const card=document.createElement('article');card.className='clip-card';const video=document.createElement('video');video.src=apiUrl('/media/'+clip.id);video.controls=true;lazyVideo(video);const title=document.createElement('h3');title.textContent=clip.title;const meta=document.createElement('p');meta.textContent=(clip.meta.duration||0).toFixed(1)+' seconds · '+(clip.settings.layout||'stack')+' · '+new Date(clip.created*1000).toLocaleDateString();const timer=document.createElement('span');timer.className='clip-ttl-timer';timer.dataset.expires=String((Number(clip.created)||Date.now()/1000)+cloudRetentionHours*3600);const links=document.createElement('div');links.className='card-links';const download=document.createElement('a');download.className='capsule-link dl-btn';download.href=apiUrl('/media/'+clip.id);download.download='pansum-clipcut-'+clip.id+'.mp4';download.textContent='↓ MP4';links.append(download);if(clip.srt){const sub=document.createElement('a');sub.className='capsule-link srt-btn';sub.href=apiUrl('/text/'+clip.id+'/srt');sub.textContent='↓ SRT';links.append(sub);}const cover=document.createElement('a');cover.className='capsule-link cover-btn';cover.href=apiUrl('/cover/'+clip.id);cover.target='_blank';cover.rel='noopener';cover.textContent='🖼 Cover';links.append(cover);const edit=document.createElement('button');edit.className='capsule-link edit-btn';edit.type='button';edit.textContent='✏ Edit clip';edit.onclick=()=>openSavedClip(clip.id).catch(e=>status(e.message));links.append(edit);const drvBtn=document.createElement('button');drvBtn.className='capsule-link dl-btn';drvBtn.type='button';const inDrive=window.ClipCutDrive?.hasClip?.(clip.id);drvBtn.textContent=inDrive?'✓ In My Drive':'☁ Save to Drive';drvBtn.onclick=async()=>{drvBtn.disabled=true;const prev=drvBtn.textContent;drvBtn.textContent='Uploading…';try{if(!window.ClipCutDrive)throw Error('Google Drive integration loading…');if(!window.ClipCutDrive.isConnected())await window.ClipCutDrive.signIn();await window.ClipCutDrive.saveClipToDrive({id:clip.id,title:clip.title,downloadUrl:apiUrl('/media/'+clip.id),duration:clip.meta?.duration,layout:clip.settings?.layout,aspect:clip.settings?.aspect});drvBtn.textContent='✓ In My Drive';}catch(e){drvBtn.disabled=false;drvBtn.textContent=prev;status(e.message);}};links.append(drvBtn);const bkBadge=document.createElement('small');if(clip.backup_error){bkBadge.className='clip-backup-err';bkBadge.textContent='⚠ Cloud backup failed';bkBadge.title=String(clip.backup_error);}else if(clip.backed_up){bkBadge.className='clip-backup-ok';bkBadge.textContent='☁ Backed up';}card.append(video,title,meta,timer);if(bkBadge.textContent)card.append(bkBadge);card.append(links);appendVisualReview(card,clip.settings.visual_review);if(clip.settings.features)liveStars(card,clip.id);host.append(card);}tickClipTimers();}
document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>{document.querySelectorAll('[data-view]').forEach(x=>x.classList.toggle('active',x===b));const v=b.dataset.view;if($('home-view'))$('home-view').hidden=v!=='home';if($('editor-view'))$('editor-view').hidden=v!=='editor';if($('normal-view'))$('normal-view').hidden=v!=='normal';if($('upload-view'))$('upload-view').hidden=v!=='upload';if($('downloader-view'))$('downloader-view').hidden=v!=='downloader';if($('library-view'))$('library-view').hidden=v!=='library';if($('guide-view'))$('guide-view').hidden=v!=='guide';if($('autopost-view'))$('autopost-view').hidden=v!=='autopost';document.getElementById('dusk-top-links')?.classList.remove('open');document.getElementById('dusk-mobile-nav-btn')?.setAttribute('aria-expanded','false');if(v==='library'){refreshLibrary().catch(e=>status(e.message));window.ClipCutDrive?.refreshGallery?.();}window.scrollTo({top:0,behavior:'smooth'});});$('refresh-library').onclick=()=>refreshLibrary().catch(e=>status(e.message));if($('cloud-list'))$('cloud-list').onclick=()=>loadCloudClips().catch(e=>status(e.message));if($('retry-backup'))$('retry-backup').onclick=async()=>{const btn=$('retry-backup');btn.disabled=true;const old=btn.textContent;btn.textContent='Retrying…';try{const r=await request('/cloud/retry',{});status(r.queued?('Retrying '+r.queued+' clip(s)…'):(r.reason||'Nothing to retry.'));if(r.queued)setTimeout(()=>{refreshBackupStatus();refreshLibrary().catch(()=>{});},6000);}catch(e){if(/404/.test(e.message))status('Retry needs the newest engine build — deploy the latest commit on Render.');else status(e.message);}finally{setTimeout(()=>{btn.disabled=false;btn.textContent=old;},4000);}};
if($('prune-backup'))$('prune-backup').onclick=async()=>{const btn=$('prune-backup');btn.disabled=true;const old=btn.textContent;btn.textContent='Pruning…';try{const r=await request('/cloud/prune',{});status(r.reason?r.reason:(r.removed?('Pruned '+r.removed+' old off-site cop'+(r.removed===1?'y':'ies')+'.'):'Nothing to prune — every off-site copy is inside the keep window.'));refreshBackupStatus();if(!$('cloud-restore')?.hidden)await loadCloudClips();}catch(e){status(/404/.test(e.message)?'Pruning needs the newest engine build — deploy the latest commit on Render.':e.message);}finally{btn.disabled=false;btn.textContent=old;}};
document.querySelectorAll('.step-link').forEach(link=>{link.onclick=(e)=>{e.preventDefault();const edBtn=document.querySelector('[data-view="editor"]');if(edBtn&&!edBtn.classList.contains('active'))edBtn.click();const targetId=link.dataset.step;const targetEl=document.getElementById(targetId);if(targetEl){targetEl.scrollIntoView({behavior:'smooth',block:'start'});document.querySelectorAll('.step-link').forEach(x=>x.classList.toggle('active',x===link));}};});
window.addEventListener('scroll',()=>{const steps=['step-01','step-02','step-03','step-04','style-panel'];const cur=steps.find(id=>{const el=document.getElementById(id);if(!el)return false;const r=el.getBoundingClientRect();return r.top<=240&&r.bottom>240;});if(cur){document.querySelectorAll('.step-link').forEach(l=>l.classList.toggle('active',l.dataset.step===cur));}},{passive:true});
request('/highlights').then(showHighlights).catch(e=>{if(!String(e.message).includes('STATIC_PREVIEW_MODE'))status(e.message);});refreshLibrary().catch(e=>{if(!String(e.message).includes('STATIC_PREVIEW_MODE'))status(e.message);});

$('make').onclick=async()=>{const url=$('url').value.trim();if(!url&&!id){status('Paste a video link or upload a file first.');return;}
 const b=$('make');b.disabled=true;$('make-results').hidden=false;$('make-results').querySelector('.star-ask')?.remove();$('make-grid').replaceChildren();$('make-progress').style.width='2%';
 const flow=$('clip-flow-status');if(flow){flow.style.display='block';$('clip-flow-text').textContent='🎬 Starting viral clip engine: fetching stream & AI detecting moments...';$('clip-flow-bar').style.width='5%';$('clip-flow-pct').textContent='5%';}
 try{const {job}=await request('/make',{...(url?{url}:{id}),count:Number($('count').value),mode:$('mode').value,source_height:Number(($('srcq')||{}).value)||1080,accurate:$('accurate').value,min_len:Number($('minlen').value),max_len:Number($('length').value),layout:makeLayout(),aspect:$('aspect').value,resolution:Number($('resolution').value),fps:Number($('fps').value),cam:rect.cam,game:rect.game,top:Number($('top').value)/100,caption_style:style,language:$('language').value==='auto'?'':$('language').value});
  const shown=new Set(),t0=Date.now();
  for(;;){const s=await request('/make/'+job);
   const pct=Math.round((s.progress||0)*100);
   const elapsed=(Date.now()-t0)/1000,eta=pct>=5&&pct<100?Math.round(elapsed*(100-pct)/pct):0;
   $('make-status').textContent=(s.stage||s.status)+' · '+pct+'%'+(eta>8?' · ~'+fmtEta(eta)+' left':'');$('make-progress').style.width=Math.max(2,pct)+'%';
   if(flow){$('clip-flow-text').textContent=(s.stage||s.status);$('clip-flow-bar').style.width=Math.max(5,pct)+'%';$('clip-flow-pct').textContent=pct+'%';}
   (s.clips||[]).forEach(c=>{if(shown.has(c.file))return;shown.add(c.file);const d=document.createElement('div');d.className='mk';d.dataset.file=c.file;
    if(c.error){d.textContent='Failed: '+c.error.slice(0,120);}else{const vid=document.createElement('video');vid.src=apiUrl('/media/'+c.file);vid.controls=true;vid.preload='metadata';const t=document.createElement('b');t.textContent=c.title;const m=document.createElement('small');m.textContent=Math.round(c.start)+'–'+Math.round(c.end)+'s · score '+c.score+(c.hook?' · "'+c.hook+'"':'');const a=document.createElement('a');a.href=apiUrl('/media/'+c.file);a.download='pansum-clipcut-'+c.file+'.mp4';a.textContent='Download MP4';const rs=document.createElement('small');rs.textContent=c.reason||'';const vb=document.createElement('div');vb.className='viral';const ax=c.axes||{};const fmt=v=>v==null?'–':v;vb.title='Viral score heuristic';vb.innerHTML='<b>🔥 Viral '+(c.viral??'–')+'</b><span>Energy '+fmt(ax.energy)+'</span><span>Action '+fmt(ax.action)+'</span><span>Words '+fmt(ax.words)+'</span><span>AI '+fmt(ax.ai)+'</span>';const stars=document.createElement('div');stars.className='stars';stars.title='Rate this clip';
    for(let n=1;n<=5;n++){const sb=document.createElement('button');sb.textContent='★';sb.setAttribute('aria-label','Rate '+n+' star'+(n===1?'':'s'));sb.onclick=async()=>{try{const r=await request('/feedback',{file:c.file,rating:n});[...stars.children].forEach((x,i)=>x.classList.toggle('on',i<n));fb.textContent=ratingMessage(r);}catch(e){fb.textContent=e.message;}};stars.append(sb);}
    const fb=document.createElement('small');fb.className='fb';fb.textContent='Rate this clip ↑';const edit=document.createElement('button');edit.textContent='Edit clip';edit.onclick=()=>openSavedClip(d.dataset.file).catch(e=>status(e.message));d.append(vid,t,vb,m,rs,a,edit,stars,fb);}
    appendVisualReview(d,c.visual_review);$('make-grid').append(d);});
   if(s.status==='error')throw Error(s.error);if(s.status==='done'){if(!(s.clips||[]).length){$('make-status').textContent=s.stage||'No moments matched. Broaden your filters and try again.';break;}(s.clips||[]).forEach(c=>{if(c.file&&!c.error)window.ClipCutDrive?.maybeAutoUpload?.({id:c.file,title:c.title||'ClipCut AI clip',downloadUrl:apiUrl('/media/'+c.file),duration:(c.end-c.start),layout:makeLayout(),aspect:$('aspect')?.value});});$('make-status').textContent='Done · '+(s.clips||[]).length+' clips ready (divided into 4 columns) · also saved in My clips';if(flow){$('clip-flow-text').textContent='✓ Clips generated! See them below in 4 parts or in My clips.';$('clip-flow-pct').textContent='100%';}refreshLibrary().catch(()=>{});break;}
   await sleep(1000);}}catch(e){$('make-status').textContent=e.message;if(flow){$('clip-flow-text').textContent='⚠ '+e.message;$('clip-flow-pct').textContent='Error';}}finally{b.disabled=false;}};

const PRESETS={tl:{cam:{x:0,y:0,w:.24,h:.32},game:{x:.24,y:0,w:.76,h:1}},tr:{cam:{x:.76,y:0,w:.24,h:.32},game:{x:0,y:0,w:.76,h:1}},
 bl:{cam:{x:0,y:.68,w:.24,h:.32},game:{x:.24,y:0,w:.76,h:1}},br:{cam:{x:.76,y:.68,w:.24,h:.32},game:{x:0,y:0,w:.76,h:1}},bc:{cam:{x:.37,y:.68,w:.26,h:.32},game:{x:0,y:0,w:1,h:.68}}};
let preset=null;
function applyPreset(k,save=true){preset=k;document.querySelectorAll('[data-preset]').forEach(b=>b.classList.toggle('on',b.dataset.preset===k));
 if(k==='none'){$('preset-note').textContent='Blurred full frame, no separate facecam.';document.querySelector('[data-layout=blur]')?.click();}
 else{rectEdited=true;rect={cam:{...PRESETS[k].cam},game:{...PRESETS[k].game}};$('preset-note').textContent='Preset set. Fine-tune by drawing in step 03 if your cam sits a bit differently.';if(['blur','fill','game'].includes(layout))document.querySelector('[data-layout=stack]')?.click();}
 if(save)try{localStorage.setItem('clipcut-preset',k);}catch(e){}}
document.querySelectorAll('[data-preset]').forEach(b=>b.onclick=()=>applyPreset(b.dataset.preset));
try{const k=localStorage.getItem('clipcut-preset');if(k)applyPreset(k,false);}catch(e){}

// Make clips uses what the user set up: preset or drawn boxes -> that layout; else the layout they clicked; else blurred full frame.
function makeLayout(){return (layoutClicked||rectEdited)?layout:'blur';}

const PANSUM_LAYOUT_I18N = {
  stack: { hi_name: 'फेस + गेमप्ले', hi_desc: 'कैमरा ऊपर, गेमप्ले नीचे', en_name: 'Face + gameplay', en_desc: 'Camera above the action' },
  bottom: { hi_name: 'गेमप्ले + फेस (बॉटम)', hi_desc: 'गेमप्ले ऊपर, कैमरा नीचे', en_name: 'Gameplay + face', en_desc: 'Camera below the action' },
  blur: { hi_name: 'ब्लर बैकग्राउंड', hi_desc: 'पूरा फ्रेम रखें · ब्लर बैकग्राउंड', en_name: 'Blurred fill', en_desc: 'Keep the complete source' },
  fill: { hi_name: 'पूरी स्क्रीन भरें', hi_desc: 'बोल्ड सेंटर क्रॉप · फुल फ्रेम', en_name: 'Fill screen', en_desc: 'Full-frame centre crop' },
  game: { hi_name: 'केवल गेमप्ले', hi_desc: 'सिर्फ चुना हुआ गेमप्ले एरिया', en_name: 'Gameplay only', en_desc: 'Use your selected game area' },
  pip_tl: { hi_name: 'कैमरा ऊपर-बाएँ', hi_desc: 'फ्लोटिंग फेसकैम ऊपर-बाएँ', en_name: 'Camera top-left', en_desc: 'Floating selected facecam' },
  pip_tr: { hi_name: 'कैमरा ऊपर-दाएँ', hi_desc: 'फ्लोटिंग फेसकैम ऊपर-दाएँ', en_name: 'Camera top-right', en_desc: 'Floating selected facecam' },
  pip_bl: { hi_name: 'कैमरा नीचे-बाएँ', hi_desc: 'फ्लोटिंग फेसकैम नीचे-बाएँ', en_name: 'Camera bottom-left', en_desc: 'Floating selected facecam' },
  pip_br: { hi_name: 'कैमरा नीचे-दाएँ', hi_desc: 'फ्लोटिंग फेसकैम नीचे-दाएँ', en_name: 'Camera bottom-right', en_desc: 'Floating selected facecam' },
  circle: { hi_name: 'सर्कल कैमरा (ऊपर-मध्य)', hi_desc: 'गेमप्ले के ऊपर गोल फेसकैम', en_name: 'Circle camera', en_desc: 'Round facecam above gameplay' },
  side: { hi_name: 'साइड बाय साइड', hi_desc: 'बाएँ कैमरा, दाएँ गेमप्ले कॉलम', en_name: 'Side by side', en_desc: 'Camera and gameplay columns' }
};

function buildStaticLayoutEntries(topFrac, aspectKey){
  const dims={vertical:[1080,1920],square:[1080,1080],portrait:[1080,1350],threefour:[1080,1440],landscape:[1920,1080]};
  const [W,H]=dims[aspectKey]||[1080,1920];
  const f=Math.max(0.2,Math.min(0.5,topFrac||0.32));
  const topH=Math.round(H*f),botH=H-topH,sideW=Math.round(W*f);
  const w=Math.min(Math.round(W*f),Math.round(H*0.45)),size=Math.round(w*0.9),margin=Math.round(W*36/1080);
  const topY=Math.round(72*H/1920),botY=H-size-Math.round(180*H/1920);
  const layersMap={
    stack:{mode:'layers',layers:[{source:'game',x:0,y:topH,w:W,h:botH},{source:'cam',x:0,y:0,w:W,h:topH}]},
    bottom:{mode:'layers',layers:[{source:'game',x:0,y:0,w:W,h:botH},{source:'cam',x:0,y:botH,w:W,h:topH}]},
    blur:{mode:'blur',layers:[]},
    fill:{mode:'layers',layers:[{source:'full',x:0,y:0,w:W,h:H}]},
    game:{mode:'layers',layers:[{source:'game',x:0,y:0,w:W,h:H}]},
    pip_tl:{mode:'layers',layers:[{source:'game',x:0,y:0,w:W,h:H},{source:'cam',x:margin,y:topY,w:w,h:size}]},
    pip_tr:{mode:'layers',layers:[{source:'game',x:0,y:0,w:W,h:H},{source:'cam',x:W-w-margin,y:topY,w:w,h:size}]},
    pip_bl:{mode:'layers',layers:[{source:'game',x:0,y:0,w:W,h:H},{source:'cam',x:margin,y:botY,w:w,h:size}]},
    pip_br:{mode:'layers',layers:[{source:'game',x:0,y:0,w:W,h:H},{source:'cam',x:W-w-margin,y:botY,w:w,h:size}]},
    circle:{mode:'layers',layers:[{source:'game',x:0,y:0,w:W,h:H},{source:'cam',x:Math.round((W-w)/2),y:topY,w:w,h:w,circle:true}]},
    side:{mode:'layers',layers:[{source:'game',x:sideW,y:0,w:W-sideW,h:H},{source:'cam',x:0,y:0,w:sideW,h:H}]}
  };
  return Object.entries(PANSUM_LAYOUT_I18N).map(([id,v])=>{
    const geom=layersMap[id]||{mode:'layers',layers:[{source:'full',x:0,y:0,w:W,h:H}]};
    return {id,name:v.en_name,description:v.en_desc,width:W,height:H,caption_y:Math.round(H*0.76),hook_y:Math.round(H*0.14),mode:geom.mode,layers:geom.layers};
  });
}

async function loadNativeLayouts(){
 const serial=++layoutLoadSerial;
 const topFrac=Number($('top').value)/100;
 const aspectKey=$('aspect').value;
 let entries;
 try {
   entries=await request('/layouts?top='+topFrac+'&aspect='+aspectKey+'&resolution='+$('resolution').value);
 } catch(e) {
   if(!String(e.message).includes('STATIC_PREVIEW_MODE')) throw e;
   entries=buildStaticLayoutEntries(topFrac, aspectKey);
 }
 if(serial!==layoutLoadSerial)return;pc.canvas.width=540;pc.canvas.height=Math.round(540*entries[0].height/entries[0].width);
 layoutSpecs=Object.fromEntries(entries.map(x=>[x.id,x]));
 for(const host of [$('layouts'),$('edit-layouts')].filter(Boolean)){host.replaceChildren();
 for(const entry of entries){const button=document.createElement('button');button.className='choice';button.dataset.layout=entry.id;
 const icon=document.createElement('span');icon.className='mini native-layout-mini';icon.style.width=(52*entry.width/entry.height)+'px';icon.setAttribute('aria-hidden','true');
 if(entry.mode==='blur'){const backdrop=document.createElement('i');backdrop.className='layout-backdrop';const inset=document.createElement('i');inset.className='layout-inset';icon.append(backdrop,inset);}
 else for(const layer of entry.layers){const shape=document.createElement('i');shape.className='layout-'+layer.source+(layer.circle?' layout-circle':'');Object.assign(shape.style,{left:(layer.x/entry.width*100)+'%',top:(layer.y/entry.height*100)+'%',width:(layer.w/entry.width*100)+'%',height:(layer.h/entry.height*100)+'%'});icon.append(shape);}
 const info=document.createElement('div');info.className='choice-info';
 const name=document.createElement('b');const desc=document.createElement('small');
 const lang=(localStorage.getItem('pansum_lang')||'en');
 const tLayout=PANSUM_LAYOUT_I18N[entry.id];
 name.textContent=(lang==='hi'&&tLayout?tLayout.hi_name:(tLayout?tLayout.en_name:entry.name));
 desc.textContent=(lang==='hi'&&tLayout?tLayout.hi_desc:(tLayout?tLayout.en_desc:entry.description));
 info.append(name,desc);
 button.append(icon,info);button.onclick=()=>{layoutClicked=true;setLayout(entry.id);};host.append(button);}}
 setLayout(layout);
}
function drawNativeLayout(source){
 const spec=layoutSpecs[layout];if(!spec)return;const pw=pc.canvas.width,ph=pc.canvas.height,sx=pw/spec.width,sy=ph/spec.height;
 if(spec.mode==='blur'){pc.save();pc.filter='blur(16px)';cover(source,{x:0,y:0,w:1,h:1},-15,-15,pw+30,ph+30);pc.restore();const ratio=Math.min(pw/sourceW,ph/sourceH),w=sourceW*ratio,h=sourceH*ratio;pc.drawImage(source,0,0,sourceW,sourceH,(pw-w)/2,(ph-h)/2,w,h);}
 else{pc.fillStyle='#000';pc.fillRect(0,0,pw,ph);for(const layer of spec.layers){pc.save();if(layer.circle){pc.beginPath();pc.arc((layer.x+layer.w/2)*sx,(layer.y+layer.h/2)*sy,Math.min(layer.w*sx,layer.h*sy)/2,0,Math.PI*2);pc.clip();}pc.filter=layer.source==='cam'?camFilter():'none';cover(source,layer.source==='full'?{x:0,y:0,w:1,h:1}:rect[layer.source],layer.x*sx,layer.y*sy,layer.w*sx,layer.h*sy);pc.filter='none';pc.restore();}}
 if($('safe-zones')?.checked){pc.save();pc.fillStyle='#ff4ba52b';pc.fillRect(0,0,pw,ph*.05);pc.fillRect(0,ph*.875,pw,ph*.125);pc.fillRect(pw*.87,ph*.26,pw*.13,ph*.615);pc.restore();}
}
$('aspect').addEventListener('change',()=>loadNativeLayouts().catch(()=>{}));
$('top').addEventListener('input',()=>loadNativeLayouts().catch(e=>status(e.message)));
loadNativeLayouts().catch(e=>status(e.message));

async function openSavedClip(file){
 const saved=await request('/clips/'+file+'/edit'),s=saved.settings;
 if(saved.file&&saved.file!==file){swapEditedCards([{previous:file,file:saved.file}]);file=saved.file;}
 document.querySelector('[data-view=editor]').click();
 setSource(saved.source,Number(s.start));setRange(s.start,s.end);savedRange={start:Number(s.start),end:Number(s.end)};rect={cam:{...s.cam},game:{...s.game}};rectEdited=true;layoutClicked=true;
 $('aspect').value=s.aspect||'vertical';$('resolution').value=s.resolution||1080;$('fps').value=s.fps||0;$('top').value=Math.round((s.top||.32)*100);$('edit-top').value=$('top').value;await loadNativeLayouts();setLayout(s.layout||'stack');
 style=s.caption_style||'gta';document.querySelectorAll('[data-style]').forEach(b=>b.classList.toggle('active',b.dataset.style===style));
 $('language').value=s.language||'';$('captions').checked=s.captions!==false;$('caption-y').value=s.caption_y||1450;
 $('hook').value=s.hook||'';$('clip-title').value=s.title||'';$('post-caption').value=s.post_caption||'';
 words=s.words||[];wordRange=signature();renderWords();editingClip=file;$('saved-edit').hidden=false;const n=Number(saved.video_clips)||1;$('apply-video').textContent=n>1?'Apply to all '+n+' clips of this video':'Apply to this clip';$('apply-one').hidden=n<=1;
 status(n>1?'Saved clip loaded. Your change will apply to all '+n+' clips of this video (each keeps its own words and title).':'Saved clip loaded. Change framing or captions; saved source and words are reused.');
}
function swapEditedCards(edited){
 for(const e of edited||[]){const olds=[e.previous,...(e.was||[])];const card=[...document.querySelectorAll('.mk')].find(x=>olds.includes(x.dataset.file));if(!card)continue;
  card.dataset.file=e.file;const v=card.querySelector('video');if(v){v.src=apiUrl('/media/'+e.file);v.load();}
  const dl=card.querySelector('a[download]');if(dl){dl.href=apiUrl('/media/'+e.file);dl.download='clipcut-'+e.file+'.mp4';}
  const t=card.querySelector('b');if(t&&e.title&&!t.parentElement.classList.contains('viral'))t.textContent=e.title;}
}
async function applySavedEdit(scope){
 if(!editingClip)throw Error('Open Edit clip from My clips first.');
 const settings=exportSettings(id,Number($('start').value),Number($('end').value));
 const changes={};for(const k of ['layout','aspect','resolution','fps','top','cam','game','caption_style','caption_y','captions','hook','title','post_caption'])changes[k]=settings[k];
 const body={file:editingClip,scope,changes};const edited=collectWords();if(edited!==null)body.words=edited;
 const tStart=Number($('start').value),tEnd=Number($('end').value);
 if(savedRange&&(Math.abs(tStart-savedRange.start)>.01||Math.abs(tEnd-savedRange.end)>.01)){
  if(scope!=='one')throw Error('Trimming works on one clip at a time. Press "Only this clip".');
  if(!(tEnd-tStart>=3))throw Error('A clip must be at least 3 seconds long.');
  body.trim={start:tStart,end:tEnd};}
 $('apply-one').disabled=true;$('apply-video').disabled=true;
 try{const {job,clips}=await request('/clips/reedit',body);status('Updating '+clips+' saved clip(s) — no download, AI picking or transcription.');
 for(;;){const result=await request('/status/'+job);status(result.stage||result.status);if(result.status==='error')throw Error(result.error);if(result.status==='done'){swapEditedCards(result.clips);if(result.clips?.length){const changed=result.clips.find(c=>c.previous===editingClip)||result.clips[0];editingClip=changed.file;savedRange={start:Number($('start').value),end:Number($('end').value)};showDownload({file:changed.file,srt:changed.srt});}await refreshLibrary();status(clips+' clip(s) updated in '+result.elapsed_seconds+'s. Source, moments and subtitles reused.');break;}await sleep(500);}}
 finally{$('apply-one').disabled=false;$('apply-video').disabled=false;}
}
$('apply-one').onclick=()=>applySavedEdit('one').catch(e=>status(e.message));
$('apply-video').onclick=()=>applySavedEdit('video').catch(e=>status(e.message));

$('edit-top').addEventListener('input',()=>{$('top').value=$('edit-top').value;loadNativeLayouts().catch(e=>status(e.message));});

// ClipCut Studio Donate & Support Dialog Wiring:
(async()=>{
  try {
    const donBtn = document.getElementById('donate');
    const donBar = document.getElementById('donate-bar');
    const donDialog = document.getElementById('donate-dialog');
    const donClose = document.getElementById('don-close');
    const copyBtn = document.getElementById('copy-upi-btn');
    const supportBar = document.getElementById('support-bar');
    
    if (donBtn) donBtn.hidden = false;
    if (supportBar) supportBar.hidden = false;
    
    const openModal = () => { if (donDialog) donDialog.showModal(); };
    if (donBtn) donBtn.onclick = openModal;
    if (donBar) donBar.onclick = openModal;
    if (donClose) donClose.onclick = () => { if (donDialog) donDialog.close(); };
    
    if (copyBtn) {
      copyBtn.onclick = () => {
        navigator.clipboard.writeText('pandeysumit21@sbi').then(() => {
          copyBtn.textContent = '✓ Copied!';
          setTimeout(() => { copyBtn.textContent = '📋 Copy UPI ID'; }, 2000);
        });
      };
    }
  } catch(e) { console.error('Donate init error:', e); }
})();

// ---- Live clipping (record + chat spikes + backdated clips)
let liveId=null,liveTimer=null;const liveShown=new Set();
function liveStars(d,file){const stars=document.createElement('div');stars.className='stars';const fb=document.createElement('small');fb.className='fb';fb.textContent='Rate this clip ↑';
 for(let n=1;n<=5;n++){const sb=document.createElement('button');sb.textContent='★';sb.setAttribute('aria-label','Rate '+n+' star'+(n===1?'':'s'));sb.onclick=async()=>{try{const r=await request('/feedback',{file,rating:n});[...stars.children].forEach((x,i)=>x.classList.toggle('on',i<n));fb.textContent=ratingMessage(r);}catch(e){fb.textContent=e.message;}};stars.append(sb);}
 d.append(stars,fb);}
function liveCard(c){const d=document.createElement('div');d.className='mk';d.dataset.file=c.file;
 if(c.error){d.textContent='Clip failed: '+c.error;return d;}
 const vid=document.createElement('video');vid.src=apiUrl('/media/'+c.file);vid.controls=true;vid.preload='metadata';
 const t=document.createElement('b');t.textContent=c.title;
 const ax=c.axes||{},f=v=>v==null?'–':v;const vb=document.createElement('div');vb.className='viral';vb.innerHTML='<b>🔥 Viral '+(c.viral??'–')+'</b><span>Chat '+f(ax.chat)+'</span><span>Energy '+f(ax.energy)+'</span><span>Words '+f(ax.words)+'</span><span>AI '+f(ax.ai)+'</span>';
 const m=document.createElement('small');m.textContent=(c.why||'')+(c.hook?' · "'+c.hook+'"':'');
 const a=document.createElement('a');a.href=apiUrl('/media/'+c.file);a.download='clipcut-live-'+c.file+'.mp4';a.textContent='Download MP4';
 const edit=document.createElement('button');edit.textContent='Edit clip';edit.onclick=()=>openSavedClip(d.dataset.file).catch(e=>status(e.message));
 d.append(vid,t,vb,m,a,edit);liveStars(d,c.file);return d;}
function liveStatus(s){const mm=String(Math.floor((s.elapsed||0)/60)).padStart(2,'0')+':'+String((s.elapsed||0)%60).padStart(2,'0');
 if(s.status==='error')return '⚠ '+(s.error||'Could not start');
 if(s.status==='starting')return s.stage;
 if(s.status==='recording')return '● Recording '+mm+' · chat '+s.chat_now+' msgs/10 s (normal '+s.baseline+') · chat '+s.chat+' · spikes '+s.spikes+' · clips '+s.clips.length+(s.pending?' · cutting '+s.pending+'…':'');
 return s.stage+' · clips '+s.clips.length;}
async function livePoll(){if(!liveId)return;try{const s=await request('/live/'+liveId);$('live-stats').textContent=liveStatus(s);
 s.clips.forEach((c,i)=>{if(liveShown.has(i))return;liveShown.add(i);$('live-grid').prepend(liveCard(c));if(c.file&&!c.error)window.ClipCutDrive?.maybeAutoUpload?.({id:c.file,title:c.title||'Live ClipCut clip',downloadUrl:apiUrl('/media/'+c.file),duration:c.duration||30,layout:makeLayout(),aspect:$('aspect')?.value});});
 if(['stopped','ended','error'].includes(s.status)){clearInterval(liveTimer);liveTimer=null;$('live-start').disabled=false;}}catch(e){$('live-stats').textContent=e.message;clearInterval(liveTimer);$('live-start').disabled=false;}}
$('live-start').onclick=async()=>{const url=$('live-url').value.trim();if(!url){$('live-stats').textContent='Paste a Twitch or YouTube Live link first.';$('live-box').hidden=false;return;}
 $('live-start').disabled=true;$('live-box').hidden=false;$('live-grid').replaceChildren();liveShown.clear();$('live-stats').textContent='Starting the recorder…';
 try{const r=await request('/live/start',{url,layout:makeLayout(),aspect:$('aspect').value,resolution:Number($('resolution').value),fps:Number($('fps').value),cam:rect.cam,game:rect.game,top:Number($('top').value)/100,caption_style:style,language:$('language').value});liveId=r.live;liveTimer=setInterval(livePoll,2000);livePoll();}
 catch(e){$('live-stats').textContent='⚠ '+e.message;$('live-start').disabled=false;if(/already running/.test(e.message)){try{const r=await request('/live-active');if(r.live){liveId=r.live;$('live-start').disabled=true;liveTimer=setInterval(livePoll,2000);livePoll();}}catch(_){}}}};
$('live-now').onclick=async()=>{if(!liveId)return;try{await request('/live/'+liveId+'/clip-now',{});$('live-stats').textContent='Cutting the last 30 s…';}catch(e){$('live-stats').textContent='⚠ '+e.message;}};
$('live-stop').onclick=async()=>{if(!liveId)return;try{await request('/live/'+liveId+'/stop',{});}catch(e){}livePoll();};

// Re-attach to a live session that is already running (after a page reload) so Stop always works.
(async()=>{try{const r=await request('/live-active');if(r.live){liveId=r.live;$('live-box').hidden=false;$('live-start').disabled=true;liveTimer=setInterval(livePoll,2000);livePoll();}}catch(e){}})();

// ---- Creators: a list of streamers that ClipCut watches and clips automatically when they go live.
const creatorOpts=()=>({layout:makeLayout(),aspect:$('aspect').value,resolution:Number($('resolution').value),fps:Number($('fps').value),cam:rect.cam,game:rect.game,top:Number($('top').value)/100,caption_style:style,language:$('language').value});
let creatorSig='';const creatorFeedOpen=new Set();
function attachLive(id){if(liveId===id)return;liveId=id;liveShown.clear();$('live-grid').replaceChildren();$('live-box').hidden=false;$('live-start').disabled=true;clearInterval(liveTimer);liveTimer=setInterval(livePoll,2000);livePoll();}
function agoText(t){if(!t)return 'never';const m=Math.round((Date.now()/1000-t)/60);return m<1?'just now':m<60?m+' min ago':Math.round(m/60)+' h ago';}
function miniCard(clip){const d=document.createElement('div');d.className='mk';d.dataset.file=clip.id;
 const v=document.createElement('video');v.src=apiUrl('/media/'+clip.id);v.controls=true;lazyVideo(v);
 const t=document.createElement('b');t.textContent=clip.title;const m=document.createElement('small');m.textContent=(clip.meta.duration||0).toFixed(0)+' s · '+new Date(clip.created*1000).toLocaleString();
 const a=document.createElement('a');a.href=apiUrl('/media/'+clip.id);a.download='clipcut-'+clip.id+'.mp4';a.textContent='Download MP4';
 const e=document.createElement('button');e.textContent='Edit clip';e.onclick=()=>openSavedClip(d.dataset.file).catch(x=>status(x.message));
 d.append(v,t,m,a,e);return d;}
async function fillCreatorFeed(id,grid){const lib=await request('/library');grid.replaceChildren();const mine=lib.filter(c=>(c.settings||{}).creator===id);
 if(!mine.length){const p=document.createElement('small');p.textContent='No clips yet. They appear here by themselves while this creator is live.';grid.append(p);return;}
 mine.forEach(c=>grid.append(miniCard(c)));}
function chipFor(c){const s=document.createElement('span');s.className='chip';
 if(c.status==='recording'){s.classList.add('recording');s.textContent='● Recording & clipping';}
 else if(c.status==='live'&&c.paused_until){s.classList.add('wait');s.textContent='LIVE · paused for '+Math.max(1,Math.round((c.paused_until-Date.now()/1000)/60))+' min (switch Auto off and on to resume now)';}
 else if(c.status==='live'&&c.waiting){s.classList.add('live');s.textContent='LIVE · waiting for the current stream to finish';}
 else if(c.status==='live'){s.classList.add('live');s.textContent=c.auto?'LIVE · starting…':'LIVE now (auto is off)';}
 else if(c.status==='unknown'){s.textContent='Checking…';}
 else{s.textContent='Offline · checked '+agoText(c.checked);}
 return s;}
async function loadCreators(force){
 const r=await request('/creators');
 const sig=JSON.stringify(r.creators.map(c=>[c.id,c.status,c.auto,c.clips,c.waiting,c.session,!!c.paused_until,Math.floor((c.checked||0)/30)]));
 const act=await request('/live-active').catch(()=>({}));if(act.live&&!liveId)attachLive(act.live);
 if(!force&&sig===creatorSig)return;creatorSig=sig;
 const host=$('creator-list');host.replaceChildren();
 if(!r.creators.length){const p=document.createElement('p');p.className='muted';p.textContent='No creators yet. Add a streamer above and ClipCut will clip them whenever they go live.';host.append(p);return;}
 for(const c of r.creators){
  const row=document.createElement('div');row.className='creator-row';
  const top=document.createElement('div');top.className='creator-top';
  const nm=document.createElement('b');nm.textContent=c.name;const pl=document.createElement('span');pl.className='plat';pl.textContent=c.platform;
  const lab=document.createElement('label');const cb=document.createElement('input');cb.type='checkbox';cb.checked=!!c.auto;
  cb.onchange=()=>request('/creators/'+c.id+'/auto',{auto:cb.checked}).then(()=>loadCreators(true)).catch(e=>status(e.message));
  lab.append(cb,document.createTextNode('Auto-clip when live'));top.append(nm,pl,chipFor(c),lab);
  const acts=document.createElement('div');acts.className='creator-actions';
  const mk=(txt,fn)=>{const b=document.createElement('button');b.className='secondary';b.textContent=txt;b.onclick=()=>fn(b).catch(e=>{$('creator-note').textContent='⚠ '+e.message;});acts.append(b);return b;};
  mk('Check now',async b=>{b.disabled=true;$('creator-note').textContent='Checking '+c.name+'…';const x=await request('/creators/'+c.id+'/check',{});$('creator-note').textContent=c.name+(x.live?' is live right now.':' is not live right now.');await loadCreators(true);});
  mk('Use my current layout',async()=>{await request('/creators/'+c.id+'/layout',creatorOpts());$('creator-note').textContent='Saved your current layout, facecam boxes and caption style for '+c.name+'.';});
  if(c.session)mk('Open live view',async()=>{attachLive(c.session);$('live-box').scrollIntoView({behavior:'smooth'});});
  mk('Remove',async()=>{if(!confirm('Remove '+c.name+' from your list? Their clips stay in My clips.'))return;await request('/creators/'+c.id+'/remove',{});await loadCreators(true);});
  const det=document.createElement('details');det.className='creator-feed';const sm=document.createElement('summary');sm.textContent='Clips from '+c.name+' ('+c.clips+')';const grid=document.createElement('div');grid.className='make-grid';
  det.append(sm,grid);det.open=creatorFeedOpen.has(c.id);if(det.open)fillCreatorFeed(c.id,grid).catch(()=>{});
  det.ontoggle=()=>{if(det.open){creatorFeedOpen.add(c.id);fillCreatorFeed(c.id,grid).catch(()=>{});}else creatorFeedOpen.delete(c.id);};
  row.append(top,acts,det);host.append(row);}
}
$('creator-add').onclick=async()=>{const url=$('creator-url').value.trim();if(!url){$('creator-note').textContent='Type a Twitch name or paste a channel link first.';return;}
 try{await request('/creators',{url,...creatorOpts()});$('creator-url').value='';$('creator-note').textContent='Added. Checking if they are live…';await loadCreators(true);}catch(e){$('creator-note').textContent='⚠ '+e.message;}};
loadCreators(true).catch(()=>{});setInterval(()=>{if(!document.hidden)loadCreators().catch(()=>{});},8000);

$('download-bundle').onclick=async()=>{try{if(!editingClip)throw Error('Open a saved clip first.');status('Preparing this video’s saved clips — no rendering.');const result=await request('/bundles',{file:editingClip,scope:'video'});const link=$('bundle-link');link.href=apiUrl(result.download);link.hidden=false;link.textContent='Download '+result.clips+' clips + subtitles ZIP';status('Bundle ready. Original MP4s, subtitles and post copy are included.');}catch(e){status(e.message);}};

let queuePaused=false;
async function refreshQueue(){const result=await request('/queue');queuePaused=result.paused;$('queue-pause').textContent=queuePaused?'Resume queue':'Pause queue';const host=$('queue-list');host.replaceChildren();for(const row of result.jobs){const card=document.createElement('div');card.className='queue-item';const title=document.createElement('b');title.textContent=row.kind+' · '+(row.payload.url||row.payload.id||'Saved clip');const detail=document.createElement('small');detail.textContent=row.status+(row.result.stage?' · '+row.result.stage:'')+(row.result.error?' · '+row.result.error:'');card.append(title,detail);if(['error','interrupted','canceled'].includes(row.status)){const button=document.createElement('button');button.textContent='Retry';button.onclick=async()=>{await request('/queue/'+row.id+'/retry',{});refreshQueue();};card.append(button);}if(row.status==='queued'){const button=document.createElement('button');button.textContent='Cancel waiting job';button.onclick=async()=>{await request('/queue/'+row.id+'/cancel',{});refreshQueue();};card.append(button);}host.append(card);}}
$('queue-add').onclick=async()=>{try{const urls=$('queue-urls').value.split(/\n/).map(x=>x.trim()).filter(Boolean);if(!urls.length)throw Error('Paste at least one video link.');for(const url of urls){await request('/queue',{kind:'make',not_before:$('queue-time').value?new Date($('queue-time').value).getTime()/1000:0,payload:{url,count:Number($('count').value),mode:$('mode').value,source_height:Number(($('srcq')||{}).value)||1080,accurate:$('accurate').value,min_len:Number($('minlen').value),max_len:Number($('length').value),...creatorOpts()}});}status(urls.length+' video(s) saved to the local processing queue.');await refreshQueue();}catch(e){status(e.message);}};
$('queue-pause').onclick=async()=>{try{await request('/queue/pause',{paused:!queuePaused});await refreshQueue();}catch(e){status(e.message);}};
$('queue-refresh').onclick=()=>refreshQueue().catch(e=>status(e.message));
$('queue-panel').addEventListener('toggle',()=>{if($('queue-panel').open)refreshQueue().catch(e=>status(e.message));});
setInterval(()=>{if($('queue-panel').open)refreshQueue().catch(()=>{});},2000);

for(const key of ['aspect','resolution'])$(key).addEventListener('change',()=>loadNativeLayouts().catch(e=>status(e.message)));

$('timing-editor').onchange=renderWords;
$('shift-captions').onclick=()=>{try{const current=collectWords();if(!current?.length)throw Error('Generate or import subtitles first.');const offset=Number($('caption-shift').value);if(!Number.isFinite(offset))throw Error('Choose a valid shift.');const shifted=current.map(w=>({...w,start:w.start+offset,end:w.end+offset}));const duration=Number($('end').value)-Number($('start').value);if(shifted.some(w=>w.start<0||w.end>duration+.1))throw Error('That shift places words outside the clip. Choose a smaller shift.');words=shifted;renderWords();status('Subtitle times shifted by '+offset+' seconds. Apply or export to update the video.');}catch(e){status(e.message);}};

fetch(apiUrl('/healthz')).then(r=>r.json()).then(h=>{if(h&&h.ffmpeg===false){const m='FFmpeg is not installed on this computer, so clips cannot be made. Re-run ClipCut-Setup.bat (it installs FFmpeg), or install it with: winget install Gyan.FFmpeg';status(m);const n=document.getElementById("link-status");if(n)n.textContent=m;}}).catch(()=>{});

['report-side'].forEach(i=>{const b=document.getElementById(i);if(b)b.onclick=()=>{const r=document.getElementById('rp-btn');if(r)r.click();else status('Report tool is still loading, try again in a moment.');};});

// Supporters list removed as per user request


// In-app update: checks GitHub once, offers one click, and can update by itself when nothing is running.
(async()=>{
 const bar=$('update-bar');if(!bar)return;
 let timer=null;
 const waitBack=async()=>{for(let i=0;i<120;i++){await new Promise(r=>setTimeout(r,2500));try{const h=await fetch(apiUrl('/healthz'));if(h.ok){location.reload();return;}}catch(e){}}$('update-text').textContent='The app did not come back. Start ClipCut again from the desktop shortcut.';};
 const run=async()=>{clearInterval(timer);$('update-now').disabled=true;$('update-cancel').hidden=true;$('update-text').textContent='Updating... keep this window open. The page reloads by itself.';
  try{await request('/update/apply',{});}catch(e){$('update-text').textContent=e.message;$('update-now').disabled=false;return;}
  for(let i=0;i<400;i++){await new Promise(r=>setTimeout(r,1500));try{const s=await (await fetch(apiUrl('/update/status'))).json();if(s.error){$('update-text').textContent='Update failed: '+s.error;$('update-now').disabled=false;return;}if(s.stage)$('update-text').textContent=s.stage;}catch(e){break;}}
  waitBack();};
 try{
  const s=await request('/update/status');
  if(!s.available)return;
  bar.hidden=false;
  $('update-text').innerHTML='<b>A new version of ClipCut is ready.</b> It has the latest fixes and features.';
  $('update-now').onclick=run;
  $('update-auto').checked=localStorage.getItem('nc_auto_update')!=='0';
  $('update-auto').onchange=()=>localStorage.setItem('nc_auto_update',$('update-auto').checked?'1':'0');
  if($('update-auto').checked&&!s.busy){let n=8;$('update-cancel').hidden=false;
   $('update-cancel').onclick=()=>{clearInterval(timer);$('update-cancel').hidden=true;$('update-auto').checked=false;localStorage.setItem('nc_auto_update','0');$('update-text').innerHTML='<b>A new version of ClipCut is ready.</b> Press Update now when you are ready.';};
   timer=setInterval(()=>{n--;$('update-text').innerHTML='<b>Updating ClipCut in '+n+' s</b> (new fixes and features).';if(n<=0)run();},1000);}
 }catch(e){}
})();

function camFilter(){const g=k=>Number(document.getElementById('cam-'+k)?.value);const c=g('contrast')||1,b=g('brightness')||0,s=isNaN(g('saturation'))?1:g('saturation'),k=g('clarity')||0;return `contrast(${c}) brightness(${1+b}) saturate(${s})`+(k>0.05?` contrast(${1+k*0.12})`:'');}
['contrast','brightness','saturation','clarity'].forEach(k=>{const el=document.getElementById('cam-'+k);if(!el)return;const out=document.getElementById('cam-'+k+'-o');const show=()=>{if(out)out.textContent=Number(el.value).toFixed(2);};el.addEventListener('input',()=>{show();if(typeof paint==='function')paint();});show();});
const camReset=document.getElementById('cam-reset');if(camReset)camReset.onclick=()=>{const d={contrast:1,brightness:0,saturation:1,clarity:0};for(const k in d){const el=document.getElementById('cam-'+k);if(el){el.value=d[k];el.dispatchEvent(new Event('input'));}}};

(async()=>{try{const s=await request('/ytdl/settings');if($('yt-browser'))$('yt-browser').value=s.cookies_browser||'';}catch(e){}
 if($('yt-save'))$('yt-save').onclick=async()=>{try{await request('/ytdl/settings',{cookies_browser:$('yt-browser').value});$('yt-note').textContent='Saved. Press Get preview again.';}catch(e){$('yt-note').textContent=e.message;}};
 const watch=new MutationObserver(()=>{const t=($('link-status').textContent||'')+' '+($('status')?.textContent||'');if(/bot check|not a bot/i.test(t)&&$('yt-login'))$('yt-login').open=true;});
 if($('link-status'))watch.observe($('link-status'),{childList:true,characterData:true,subtree:true});
})();

// "Cover image" link next to every MP4 download link (cards, library, live clips).
(()=>{const add=a=>{try{const m=(a.getAttribute('href')||'').match(/\/media\/([A-Za-z0-9]+)$/);if(!m||!/MP4/.test(a.textContent||'')||a.dataset.cover||a.parentElement?.querySelector('.cover-btn'))return;a.dataset.cover='1';const c=document.createElement('a');c.href=apiUrl('/cover/'+m[1]);c.download='clipcut-cover-'+m[1]+'.jpg';c.textContent='Cover image';c.className=a.className;c.style.marginLeft='10px';a.after(c);}catch(e){}};
 const scan=r=>{if(r.nodeType!==1)return;if(r.tagName==='A')add(r);r.querySelectorAll&&r.querySelectorAll('a[href*="/media/"]').forEach(add);};
 new MutationObserver(ms=>ms.forEach(m=>m.addedNodes.forEach(scan))).observe(document.body,{childList:true,subtree:true});scan(document.body);})();

// System check line: FFmpeg, encoder, YouTube runtime, AI model, disk. A red item explains the fix when clicked.
(async()=>{try{const r=await request('/readiness');const box=$('readiness');if(!box)return;box.replaceChildren();
 r.items.forEach(i=>{const s=document.createElement('span');s.className='rd '+(i.ok?'ok':'bad');const l=document.createElement('span');l.textContent=i.label;const b=document.createElement('b');b.textContent=(i.ok?'\u2713 ':'\u26A0 ')+i.detail;s.append(l,b);s.title=i.ok?i.detail:i.fix;if(!i.ok)s.onclick=()=>{status(i.label+': '+i.fix);};box.append(s);});
}catch(e){}})();

// Cloud AI panel (optional OpenAI-compatible provider)
(async()=>{const q=id=>document.getElementById(id);if(!q('llm-panel'))return;let presets={};
 const note=t=>{q('llm-note').textContent=t;};
 const load=async()=>{try{const s=await request('/llm/settings');presets=s.presets||{};const sel=q('llm-preset');if(sel.options.length<=1)Object.entries(presets).forEach(([k,v])=>{const o=document.createElement('option');o.value=k;o.textContent=v.label;sel.append(o);});
  q('llm-url').value=s.base_url||'';q('llm-model').value=s.model||'';q('llm-on').checked=!!s.enabled;q('llm-key').placeholder=s.has_key?'key saved (leave empty to keep it)':'paste key (kept hidden)';
  if(s.enabled)q('llm-panel').open=true;note(s.ready?'Ready: '+s.model:(s.enabled?'Not complete: address, model and key are needed.':'Off'));}catch(e){}};
 q('llm-preset').onchange=()=>{const p=presets[q('llm-preset').value];if(p){q('llm-url').value=p.base_url;q('llm-model').value=p.model;}};
 q('llm-save').onclick=async()=>{try{await request('/llm/settings',{enabled:q('llm-on').checked,base_url:q('llm-url').value,model:q('llm-model').value,api_key:q('llm-key').value});q('llm-key').value='';await load();}catch(e){note(e.message);}};
 q('llm-test').onclick=async()=>{note('Testing...');try{await request('/llm/settings',{enabled:q('llm-on').checked,base_url:q('llm-url').value,model:q('llm-model').value,api_key:q('llm-key').value});q('llm-key').value='';const r=await request('/llm/test',{});await load();note(r.ok?('Works: '+r.model+' answered in '+r.ms+' ms'):('Failed: '+r.error));}catch(e){note(e.message);}};
 q('llm-forget').onclick=async()=>{try{await request('/llm/forget-key',{});await load();note('Key removed from this computer.');}catch(e){note(e.message);}};
 load();})();




// --- ClipCut Studio Bilingual Engine (English & हिंदी) ---
const PANSUM_I18N = {
  en: {
    brand_sub: "AI VIRAL CLIP ENGINE",
    nav_ws: "WORKSPACE",
    nav_home: "🏠 Home",
    nav_editor: "🎮 Stream Clipping",
    nav_normal: "🔗 Your Video Clipping Downloader",
    nav_upload: "📤 Upload Your Video",
    nav_downloader: "📥 Link Downloader",
    nav_autopost: "⏰ Auto Post Scheduler",
    nav_library: "▦ My Clips",
    nav_guide: "📖 Studio Guide",
    tools_kicker: "ALL STUDIO TOOLS · 1-CLICK LAUNCH",
    tools_heading: "Pick a tool and start in seconds",
    tools_sub: "Every ClipCut tool in one place — no hidden menus required.",
    ft_editor_b: "Stream Clipping",
    ft_editor_p: "Turn YouTube, Twitch & Live streams into 9:16, 1:1, 4:5 or 16:9 viral clips with auto-facecam & captions.",
    ft_normal_b: "Your Video Clipping",
    ft_normal_p: "Paste any video URL to slice equal Part 1, Part 2 reels or AI viral moments automatically.",
    ft_upload_b: "Upload Your Video",
    ft_upload_p: "Pick a video file from your device and trim it into clean, subtitled vertical or square shorts.",
    ft_dl_b: "Link Downloader",
    ft_dl_p: "Download full videos or trimmed HD MP4 & 320 kbps MP3 audio from YouTube, Twitch or Insta.",
    ft_trim_b: "Video Trimmer",
    ft_trim_p: "Cut exact Start → End (Hour, Min, Sec) blocks from any video link or uploaded MP4 file cleanly.",
    ft_ap_b: "Auto Post Scheduler",
    ft_ap_p: "Schedule clips to publish automatically on YouTube, Instagram, Facebook, Threads & Pinterest.",
    ft_lib_b: "My Clips & Drive",
    ft_lib_p: "Watch your exported shorts, download MP4s, check timers & view your synced Google Drive clips.",
    ft_guide_b: "Studio Guide",
    ft_guide_p: "Simple 1-2-3 walkthrough explaining every clipping tool, format and setup step clearly.",
    hero_cta_title: "⚡ Explore Studio Tools ↓",
    hero_cta_sub: "Pick any of our 7 free tools below — streams, links, uploads, downloader & auto-post",
    ft_go_1: "🎮 Open Stream Clipper <i>→</i>",
    ft_go_2: "🔗 Clip a Link <i>→</i>",
    ft_go_3: "📤 Upload &amp; Clip <i>→</i>",
    ft_go_4: "📥 Open Downloader <i>→</i>",
    ft_go_8: "✂️ Open Video Trimmer <i>→</i>",
    ft_go_5: "⏰ Open Auto-Post <i>→</i>",
    ft_go_6: "▦ Open My Clips <i>→</i>",
    ft_go_7: "📖 Read Full Guide <i>→</i>",
    back_overview: "← Back to Overview",
    dl_title: "Universal Link Downloader",
    dl_subtitle: "Paste any video link from YouTube, Twitch, Kick, Twitter, Instagram. Download high quality Video (MP4) or crystal-clear Audio (MP3).",
    dl_tab_single: "🔗 Single Link",
    dl_tab_batch: "📋 Batch Multi-Link",
    dl_fetch: "Fetch Video",
    dl_type_lbl: "DOWNLOAD TYPE",
    dl_vid_opt: "Video + Audio (MP4)",
    dl_aud_opt: "Audio Only (MP3)",
    dl_vidq_lbl: "VIDEO RESOLUTION / QUALITY",
    dl_audq_lbl: "AUDIO BITRATE / QUALITY (MP3)",
    dl_start_text: "⬇ Download Media Now",
    nc_title: "Video Link Clipping",
    nc_subtitle: "Paste any YouTube video, movie, podcast, tutorial or vlog link to cut into viral vertical shorts or equal consecutive parts (15s, 30s, 60s, custom).",
    nc_step1: "STEP 1 · PASTE VIDEO LINK (YOUTUBE / MOVIE / PODCAST / VLOG)",
    uv_title: "Your Video Clipping",
    uv_subtitle: "Upload your own video directly from your device (MP4, MOV, MKV, WebM). No link needed — cut into Shorts/Reels, equal parts, or open Facecam + Gameplay Split Studio.",
    nc_slices_title: "⏱ Equal Slices (Sequential Parts)",
    nc_slices_desc: "Splits full video into consecutive parts (Part 1, Part 2, Part 3...). Best for multi-part TikTok/Reels series.",
    nc_viral_title: "🔥 Viral AI Highlights",
    nc_viral_desc: "AI detects high energy moments, speech peaks and funny/exciting hooks. Best for stand-alone shorts.",
    nc_dur_lbl: "SLICE DURATION",
    nc_sub_guide: "💡 <b>Auto Subtitles:</b> Spoken words appear neatly embedded onto the clip so viewers can follow easily even when muted. Pick any colour style below and preview how it looks inside the frame.",
    guide_title: "How Every ClipCut Tool Works · <em>Quick Guide</em>",
    guide_desc: "Pick the exact tool for your job — Live/Gaming Stream links, Normal Video/Movie links, Device MP4 uploads, or Full Downloads.",
    tg_1_desc: "For Twitch, Kick, and YouTube Gaming streams (both recorded replay links and live broadcasts). Auto-splits Facecam + Gameplay (11 layouts), tracks chat spikes, and auto-watches Creators.",
    tg_2_desc: "Paste any normal YouTube link, 1-hour+ movie, podcast, or vlog. Cut fast equal parts (15s/30s/60s) or AI viral highlights from any start timestamp with custom background & clean subtitles.",
    tg_3_desc: "Upload MP4, MOV, or MKV directly from your phone or PC (no URL needed). Add your own background photo & brand logo watermark, cut shorts, or send straight into Facecam Split Studio.",
    tg_4_desc: "Save full MP4 video (up to 4K/1080p/480p) or MP3 audio (320 kbps) from YouTube, Twitch, Kick, and public links, or batch-download multiple URLs together.",
    theme_slate: "Plain Slate",
    theme_white: "Pure White",
    theme_warm: "Warm Neutral",
    theme_dark: "Matte Dark",
    sample_stream_btn: "Try Sample Stream (90s 1080p)",
    bg_lbl: "Theme:",
    substep_1: "Bring video",
    substep_2: "Format",
    substep_3: "Framing",
    substep_4: "Voice & Subs",
    substep_5: "Style & Extras",
    report_btn: "Report a problem",
    report_sub: "Submit feedback or issue report",
    sig_title: "BUILT FOR THE NEXT VIRAL HIT.",
    eyebrow: "CLIPCUT STUDIO · DUSK EDITION",
    headline: "Long streams.<br><em>Viral shorts.</em>",
    main_desc: "Paste a Twitch, Kick, or YouTube link. Auto-split facecam, burn captions, mix Phonk music & save straight to your Google Drive.",

    sc_title_1: "Facecam + Gameplay",
    sc_desc_1: "Auto-splits streamer facecam & 16:9 gameplay into 11 vertical layouts.",
    sc_title_2: "Dynamic Word Pop",
    sc_desc_2: "Animated word-by-word captions in GTA Glow, Hormozi, MrBeast & Hinglish.",
    sc_title_3: "AI Highlights & Phonk",
    sc_desc_3: "Detects chat & voice peaks automatically and layers Lo-Fi or Phonk audio.",
    sc_title_4: "Zero Server Storage",
    sc_desc_4: "Sign in to auto-save & stream your clips directly inside your own Google Drive.",

    supp_desc: "<b>Free forever, built by PANSUM.</b> If ClipCut Studio saves you time, a small contribution helps pay for GPU compute and new features.",
    donate_btn: "♥ Support via UPI / Dodo",
    donate_bar: "♥ Support via UPI / Dodo",
    star_big: "★ Star on GitHub",

    modal_title: "Support ClipCut Studio Development ♥",
    modal_desc: "Scan with Google Pay, PhonePe, Paytm, or BHIM to donate in INR (0% fee), or use Dodo Payments globally.",
    copy_upi: "📋 Copy UPI ID",
    copied: "✓ Copied!",
    pay_upi: "⚡ Pay via UPI App",
    modal_dodo_label: "International & Cards (Dodo Payments):",
    dodo_btn: "🌐 Pay via Dodo Payments ($1 - $5+)",
    modal_star_note: 'Cannot donate? A ⭐ on <a href="https://github.com/pansum21/ClipCut" target="_blank" rel="noopener" style="color:#00f0ff">GitHub</a> helps just as much. Thank you!',
    modal_close: "Close",

    step1_title: "Stream Link & Live Clipping",
    stream_pill: "🎮 Live & Gaming Streams",
    url_placeholder: "Paste YouTube Live replay, Twitch VOD or Kick stream link...",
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
    ai_muted: "A chatbot given a 9-hour transcript only really reads the start. So: split the transcript into small parts, paste each part into any free chatbot (Gemini, ChatGPT, Claude…), paste its answers back here, and ClipCut Studio downloads only those sections and makes the clips. Needs a YouTube video with captions. Nothing is sent anywhere by ClipCut Studio.",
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
    creators_note: "ClipCut Studio checks every minute. When a creator on your list goes live, it records the stream and clips the chat spikes with the layout, facecam boxes and caption style you had selected when you added them. Unattended recordings stop after 3 hours.",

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
    punchzoom_text: "⚡ Punch-Zoom (Auto-Zoom on active moments)",

    lay_stack_b: "Face + gameplay",
    lay_stack_s: "Camera above the action · Choose both areas",
    lay_blur_b: "Blurred fill",
    lay_blur_s: "Keep the wider frame · Blurred background",
    lay_fill_b: "Fill screen",
    lay_fill_s: "Bold centre crop · Full 9:16 vertical",
    lay_game_b: "Gameplay only",
    lay_game_s: "Use your selected area · Clean focus",

    facecam_pos_b: "Facecam position",
    chip_tl: "↖ Top-left",
    chip_tr: "↗ Top-right",
    chip_bl: "↙ Bottom-left",
    chip_br: "↘ Bottom-right",
    chip_bc: "⬇ Bottom-centre",
    chip_none: "No facecam",
    preset_note: "Pick one, or draw the boxes yourself in step 03.",

    step3_title: "Frame your moment",
    s3_split: "⊞ Side-by-Side",
    s3_canvas: "▣ Framing Only",
    s3_player: "▶ Player Only",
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
    nav_home: "🏠 होम",
    nav_editor: "🎮 स्ट्रीम क्लिपिंग",
    nav_normal: "🔗 आपका वीडियो क्लिप डाउनलोडर",
    nav_upload: "📤 अपना वीडियो अपलोड करें",
    nav_downloader: "📥 लिंक डाउनलोडर",
    nav_autopost: "⏰ ऑटो पोस्ट शेड्यूलर",
    nav_library: "▦ मेरे क्लिप्स",
    nav_guide: "📖 स्टूडियो गाइड",
    tools_kicker: "सभी स्टूडियो टूल्स · 1-क्लिक लॉन्च",
    tools_heading: "अपना टूल चुनें और तुरंत शुरू करें",
    tools_sub: "हर ज़रूरी टूल अब सीधे फ्रंट पेज पर — मेनू ढूँढने की ज़रूरत नहीं।",
    ft_editor_b: "स्ट्रीम क्लिपिंग",
    ft_editor_p: "YouTube, Twitch या लाइव स्ट्रीम से ऑटो फेसकैम व कैप्शन के साथ 9:16, 1:1, 4:5 या 16:9 शॉर्ट्स बनाएँ।",
    ft_normal_b: "आपका वीडियो क्लिपिंग",
    ft_normal_p: "किसी भी वीडियो लिंक से Part 1, Part 2 रील्स या AI वायरल क्लिप्स अपने-आप काटें।",
    ft_upload_b: "अपना वीडियो अपलोड करें",
    ft_upload_p: "अपने फोन या कंप्यूटर से वीडियो चुनें और आसान कैप्शन व फॉर्मेट में शॉर्ट्स बनाएँ।",
    ft_dl_b: "लिंक डाउनलोडर",
    ft_dl_p: "YouTube, Twitch या Instagram से पूरा या कटा हुआ HD MP4 और 320k MP3 डाउनलोड करें।",
    ft_trim_b: "वीडियो ट्रिमर (Hr:Min:Sec)",
    ft_trim_p: "किसी भी लिंक या अपलोड वीडियो में Start और End (घंटा:मिनट:सेकंड) से सटीक ट्रिम काटें।",
    ft_ap_b: "ऑटो पोस्ट शेड्यूलर",
    ft_ap_p: "YouTube, Instagram, Facebook, Threads और Pinterest पर तय समय पर ऑटो-पोस्ट सेट करें।",
    ft_lib_b: "मेरे क्लिप्स और ड्राइव",
    ft_lib_p: "अपनी बनी हुई क्लिप्स देखें, डाउनलोड करें, टाइमर चेक करें और Google Drive गैलरी खोलें।",
    ft_guide_b: "स्टूडियो गाइड",
    ft_guide_p: "हर टूल और फॉर्मेट को इस्तेमाल करने का एकदम आसान 1-2-3 तरीका पढ़ें।",
    hero_cta_title: "⚡ सभी स्टूडियो टूल्स देखें ↓",
    hero_cta_sub: "नीचे दिए 7 में से अपना टूल चुनें — स्ट्रीम, लिंक, अपलोड, डाउनलोडर और ऑटो-पोस्ट",
    ft_go_1: "🎮 स्ट्रीम क्लिपर खोलें <i>→</i>",
    ft_go_2: "🔗 लिंक क्लिप करें <i>→</i>",
    ft_go_3: "📤 अपलोड व क्लिप <i>→</i>",
    ft_go_4: "📥 डाउनलोडर खोलें <i>→</i>",
    ft_go_8: "✂️ वीडियो ट्रिमर खोलें <i>→</i>",
    ft_go_5: "⏰ ऑटो-पोस्ट खोलें <i>→</i>",
    ft_go_6: "▦ मेरे क्लिप्स खोलें <i>→</i>",
    ft_go_7: "📖 पूरा गाइड पढ़ें <i>→</i>",
    back_overview: "← ओवरव्यू पर वापस जाएँ",
    dl_title: "यूनिवर्सल लिंक डाउनलोडर",
    dl_subtitle: "YouTube, Twitch, Kick, Twitter, Instagram से कोई भी लिंक डालें। हाई क्वालिटी वीडियो (MP4) या क्रिस्टल-क्लियर ऑडियो (MP3) डाउनलोड करें।",
    dl_tab_single: "🔗 सिंगल लिंक",
    dl_tab_batch: "📋 बैच मल्टी-लिंक",
    dl_fetch: "विवरण देखें",
    dl_type_lbl: "डाउनलोड का प्रकार",
    dl_vid_opt: "वीडियो + ऑडियो (MP4)",
    dl_aud_opt: "केवल ऑडियो (MP3)",
    dl_vidq_lbl: "वीडियो रेजोल्यूशन / क्वालिटी",
    dl_audq_lbl: "ऑडियो बिटरेट / क्वालिटी (MP3)",
    dl_start_text: "⬇ अभी डाउनलोड करें",
    nc_title: "वीडियो लिंक क्लिपिंग",
    nc_subtitle: "किसी भी YouTube वीडियो, मूवी, पॉडकास्ट, ट्यूटोरियल या व्लॉग का लिंक पेस्ट करें और वायरल शॉर्ट्स/रील्स या बराबर भागों में काटें (15s, 30s, 60s, कस्टम)।",
    nc_step1: "STEP 1 · वीडियो लिंक पेस्ट करें (YOUTUBE / मूवी / पॉडकास्ट)",
    uv_title: "अपलोड वीडियो क्लिपिंग",
    uv_subtitle: "अपने फोन या कंप्यूटर से सीधे वीडियो फ़ाइल अपलोड करें (MP4, MOV, MKV, WebM)। किसी लिंक की ज़रूरत नहीं — शॉर्ट्स/रील्स या फेसकैम स्प्लिट स्टूडियो में काटें।",
    nc_slices_title: "⏱ बराबर टुकड़े (लगातार भाग)",
    nc_slices_desc: "पूरी वीडियो को लगातार हिस्सों (Part 1, Part 2, Part 3...) में बाँटता है। मल्टी-पार्ट रील्स व शॉर्ट्स के लिए सर्वोत्तम।",
    nc_viral_title: "🔥 वायरल AI हाइलाइट्स",
    nc_viral_desc: "AI हाई एनर्जी मोमेंट्स, स्पीच पीक्स और रोमांचक हुक्स खुद पहचानता है। स्टैंडअलोन वायरल शॉर्ट्स के लिए सर्वोत्तम।",
    nc_dur_lbl: "हर क्लिप की लंबाई",
    nc_sub_guide: "💡 <b>बर्न सबटाइटल्स (Burned Subtitles):</b> यह टेक्स्ट वीडियो में हमेशा के लिए एम्बेड हो जाता है ताकि बिना आवाज़ के भी आपकी रील पूरी तरह समझ आ सके।<br>✍ <b>स्ट्रोक (Stroke Outline):</b> अक्षरों के चारों तरफ की बोल्ड आउटलाइन बॉर्डर, जो किसी भी बैकग्राउंड पर आपके शब्दों को 100% साफ दिखाती है।",
    theme_slate: "प्लेन स्लेट",
    theme_white: "प्योर व्हाइट",
    theme_warm: "वॉर्म न्यूट्रल",
    theme_dark: "मैट डार्क",
    sample_stream_btn: "सैंपल गेमिंग वीडियो चलाएँ (90s 1080p)",
    bg_lbl: "थीम / बैकग्राउंड:",
    substep_1: "वीडियो लाएँ",
    substep_2: "फॉर्मेट चुनें",
    substep_3: "फ्रेमिंग",
    substep_4: "आवाज़ और सबटाइटल",
    substep_5: "स्टाइल और एक्स्ट्रा",
    report_btn: "समस्या बताएँ",
    report_sub: "फीडबैक या एरर रिपोर्ट भेजें",
    sig_title: "अगले वायरल वीडियो के लिए तैयार।",
    eyebrow: "पानसुम AI क्लिपकट",
    headline: "लंबी वीडियो। <em>वायरल मोमेंट्स।</em>",
    main_desc: "लिंक पेस्ट करें। लगभग 2 मिनट में सबटाइटल वाले 9:16 वायरल क्लिप्स पाएँ। 100% मुफ़्त, आपके कंप्यूटर पर सुरक्षित और ओपन-सोर्स।",

    sc_title_1: "फेसकैम + गेमप्ले स्प्लिट",
    sc_desc_1: "स्ट्रीमर फेसकैम और 16:9 गेमप्ले को ऑटोमैटिक 9:16 वर्टिकल शॉर्ट्स में बाँटता है।",
    sc_title_2: "डायनामिक वर्ड पॉप",
    sc_desc_2: "GTA Glow, Hormozi, MrBeast और Clean स्टाइल्स में वर्ड-बाय-वर्ड एनिमेटेड सबटाइटल।",
    sc_title_3: "AI हाइलाइट डिटेक्शन",
    sc_desc_3: "स्मार्ट मोशन और ऑडियो एक्टिविटी स्कैन करके सबसे वायरल मोमेंट्स खुद चुनता है।",
    sc_title_4: "100% लोकल GPU पॉवर",
    sc_desc_4: "ज़ीरो क्लाउड फीस, नो वॉटरमार्क, पूरी प्राइवेसी और अनलिमिटेड 1080p/4K एक्सपोर्ट्स।",

    supp_desc: "<b>हमेशा के लिए मुफ़्त, सुमित पांडे (PANSUM) द्वारा निर्मित।</b> यदि ClipCut Studio आपका समय बचाता है, तो GPU और नए फ़ीचर्स के विकास के लिए एक छोटा सा सहयोग दें।",
    donate_btn: "♥ UPI / Dodo से सपोर्ट करें",
    donate_bar: "♥ UPI / Dodo से सपोर्ट करें",
    star_big: "★ GitHub पर स्टार दें",

    modal_title: "ClipCut Studio डेवलपमेंट को सपोर्ट करें ♥",
    modal_desc: "Google Pay, PhonePe, Paytm या BHIM से स्कैन करके 0% शुल्क पर डोनेट करें, या अंतरराष्ट्रीय कार्ड से Dodo Payments का उपयोग करें।",
    copy_upi: "📋 UPI ID कॉपी करें",
    copied: "✓ कॉपी हो गया!",
    pay_upi: "⚡ UPI ऐप से सीधे पे करें",
    modal_dodo_label: "अंतरराष्ट्रीय कार्ड्स व पेमेंट्स (Dodo Payments):",
    dodo_btn: "🌐 Dodo Payments से पे करें ($1 - $5+)",
    modal_star_note: 'डोनेट नहीं कर सकते? <a href="https://github.com/pansum21/ClipCut" target="_blank" rel="noopener" style="color:#00f0ff">GitHub</a> पर एक ⭐ स्टार देना भी उतनी ही बड़ी मदद है। धन्यवाद!',
    modal_close: "बंद करें",

    step1_title: "स्ट्रीम लिंक व लाइव क्लिपिंग",
    stream_pill: "🎮 लाइव व गेमिंग स्ट्रीम्स",
    url_placeholder: "YouTube Live रीप्ले, Twitch VOD या Kick स्ट्रीम लिंक पेस्ट करें...",
    guide_title: "हर ClipCut टूल कैसे काम करता है · <em>आसान गाइड</em>",
    guide_desc: "अपनी ज़रूरत के हिसाब से सही टूल चुनें — गेमिंग/लाइव स्ट्रीम लिंक, नॉर्मल वीडियो/मूवी लिंक, डिवाइस वीडियो अपलोड, या फुल डाउनलोड।",
    tg_1_desc: "Twitch, Kick व YouTube गेमिंग स्ट्रीम्स (रिकॉर्डेड रीप्ले या चलती हुई लाइव स्ट्रीम दोनों) के लिए। फेसकैम + गेमप्ले स्प्लिट (11 लेआउट्स) और क्रिएटर्स ऑटो-वॉच के साथ।",
    tg_2_desc: "कोई भी नॉर्मल YouTube लिंक, 1-घंटे की मूवी, पॉडकास्ट या व्लॉग डालें। बराबर टुकड़ों (15s/30s/60s) या AI हाइलाइट्स में कस्टम बैकग्राउंड व साफ सबटाइटल के साथ काटें।",
    tg_3_desc: "फोन या कंप्यूटर से सीधे MP4/MOV/MKV वीडियो अपलोड करें (बिना किसी लिंक के)। अपना बैकग्राउंड फ़ोटो व लोगो वॉटरमार्क जोड़ें, शॉर्ट्स काटें या स्प्लिट स्टूडियो खोलें।",
    tg_4_desc: "YouTube, Twitch, Kick या किसी भी पब्लिक लिंक से पूरी MP4 वीडियो या 320 kbps MP3 ऑडियो एक क्लिक में डाउनलोड करें।",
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
    ai_muted: "लंबी स्ट्रीम का ट्रांसक्रिप्ट छोटे-छोटे भागों में बाँटें, किसी भी मुफ़्त चैटबॉट (Gemini, ChatGPT, Claude) में पेस्ट करें, उसके जवाब यहाँ पेस्ट करें और ClipCut Studio केवल उन्हीं हिस्सों की क्लिप्स बनाएगा।",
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
    creators_note: "ClipCut Studio हर मिनट चेक करता है। जैसे ही क्रिएटर लाइव आता है, स्ट्रीम रिकॉर्ड करके चैट स्पाइक्स की क्लिप्स बना देता है।",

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
    punchzoom_text: "⚡ पंच-ज़ूम (मुख्य एक्शन पर ऑटो-ज़ूम)",

    lay_stack_b: "फेस + गेमप्ले",
    lay_stack_s: "एक्शन के ऊपर कैमरा · दोनों क्षेत्र चुनें",
    lay_blur_b: "ब्लर बैकग्राउंड",
    lay_blur_s: "पूरा चौड़ा फ्रेम रखें · ब्लर बैकग्राउंड",
    lay_fill_b: "पूरी स्क्रीन भरें",
    lay_fill_s: "बोल्ड सेंटर क्रॉप · फुल 9:16 वर्टिकल",
    lay_game_b: "केवल गेमप्ले",
    lay_game_s: "चुना हुआ एरिया इस्तेमाल करें · क्लीन फोकस",

    facecam_pos_b: "फेसकैम स्थिति",
    chip_tl: "↖ ऊपर-बाएँ",
    chip_tr: "↗ ऊपर-दाएँ",
    chip_bl: "↙ नीचे-बाएँ",
    chip_br: "↘ नीचे-दाएँ",
    chip_bc: "⬇ नीचे-बीच में",
    chip_none: "फेसकैम नहीं",
    preset_note: "एक विकल्प चुनें, या स्टेप 03 में खुद बॉक्स बनाएँ।",

    step3_title: "फ्रेम और स्क्रीन सेट करें",
    s3_split: "⊞ दोनों साथ में",
    s3_canvas: "▣ केवल फ्रेमिंग",
    s3_player: "▶ केवल प्लेयर",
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
  document.documentElement.lang = lang;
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
  setT('i18n-nav-home', t.nav_home, true);
  setT('i18n-nav-editor', t.nav_editor, true);
  setT('i18n-nav-normal', t.nav_normal, true);
  setT('i18n-nav-upload', t.nav_upload, true);
  setT('i18n-nav-downloader', t.nav_downloader, true);
  setT('i18n-nav-autopost', t.nav_autopost, true);
  const libCountEl = document.getElementById('library-count');
  const countText = libCountEl ? libCountEl.outerHTML : '<span id="library-count">0</span>';
  setT('i18n-nav-library', t.nav_library + ' ' + countText, true);
  setT('i18n-nav-guide', t.nav_guide, true);
  setT('i18n-report-btn', t.report_btn);
  setT('i18n-report-sub', t.report_sub);
  setT('i18n-report-small', t.report_sub);
  setT('i18n-sig-title', t.sig_title);
  setT('i18n-hero-cta-title', t.hero_cta_title);
  setT('i18n-hero-cta-sub', t.hero_cta_sub);
  setT('i18n-back-overview', t.back_overview);

  // Downloader View
  setT('i18n-dl-title', t.dl_title);
  setT('i18n-dl-subtitle', t.dl_subtitle);
  setT('dl-tab-single', t.dl_tab_single);
  setT('dl-tab-batch', t.dl_tab_batch);
  setT('i18n-dl-fetch', t.dl_fetch);
  setT('i18n-dl-type-lbl', t.dl_type_lbl);
  setT('i18n-dl-vid-opt', t.dl_vid_opt);
  setT('i18n-dl-aud-opt', t.dl_aud_opt);
  setT('i18n-dl-vidq-lbl', t.dl_vidq_lbl);
  setT('i18n-dl-audq-lbl', t.dl_audq_lbl);
  setT('i18n-dl-start-text', t.dl_start_text);
  setT('i18n-sample-stream-btn', t.sample_stream_btn);
  setT('i18n-bg-lbl', t.bg_lbl);

  // Video ClipCut (Normal View) & Upload View
  setT('i18n-nc-title', t.nc_title);
  setT('i18n-nc-subtitle', t.nc_subtitle);
  setT('i18n-nc-step1', t.nc_step1);
  setT('i18n-uv-title', t.uv_title);
  setT('i18n-uv-subtitle', t.uv_subtitle);
  setT('i18n-stream-pill', t.stream_pill);
  setT('nc-mode-interval-title', t.nc_slices_title);
  setT('nc-mode-interval-desc', t.nc_slices_desc);
  setT('nc-mode-viral-title', t.nc_viral_title);
  setT('nc-mode-viral-desc', t.nc_viral_desc);
  setT('nc-dur-lbl', t.nc_dur_lbl);
  setT('i18n-nc-sub-guide', t.nc_sub_guide, true);

  // Background Theme Dropdown options (preserve Dusk Day / Dusk Night options)
  const bgSel = document.getElementById('bg-theme-select');
  if (bgSel) {
    const mapTxt = {
      'plain-slate': t.theme_slate,
      'pure-white': t.theme_white,
      'warm-neutral': t.theme_warm,
      'matte-dark': t.theme_dark,
    };
    Object.entries(mapTxt).forEach(([val, txt]) => {
      const opt = bgSel.querySelector(`option[value="${val}"]`);
      if (opt && txt) opt.textContent = txt;
    });
  }

  // Sub-steps Navigation
  setT('i18n-substep-1', t.substep_1);
  setT('i18n-substep-2', t.substep_2);
  setT('i18n-substep-3', t.substep_3);
  setT('i18n-substep-4', t.substep_4);
  setT('i18n-substep-5', t.substep_5);

  // Header & Social
  setT('i18n-eyebrow', t.eyebrow);
  setT('i18n-headline', t.headline, true);
  setT('i18n-main-desc', t.main_desc);
  setT('i18n-supp-desc', t.supp_desc, true);
  setT('donate', t.donate_btn);
  setT('donate-bar', t.donate_bar);

  // Front-Page Tools Suite
  setT('i18n-tools-kicker', t.tools_kicker);
  setT('i18n-tools-heading', t.tools_heading);
  setT('i18n-tools-sub', t.tools_sub);
  setT('i18n-ft-editor-b', t.ft_editor_b);
  setT('i18n-ft-editor-p', t.ft_editor_p);
  setT('i18n-ft-normal-b', t.ft_normal_b);
  setT('i18n-ft-normal-p', t.ft_normal_p);
  setT('i18n-ft-upload-b', t.ft_upload_b);
  setT('i18n-ft-upload-p', t.ft_upload_p);
  setT('i18n-ft-dl-b', t.ft_dl_b);
  setT('i18n-ft-dl-p', t.ft_dl_p);
  setT('i18n-ft-trim-b', t.ft_trim_b);
  setT('i18n-ft-trim-p', t.ft_trim_p);
  setT('i18n-ft-ap-b', t.ft_ap_b);
  setT('i18n-ft-ap-p', t.ft_ap_p);
  setT('i18n-ft-lib-b', t.ft_lib_b);
  setT('i18n-ft-lib-p', t.ft_lib_p);
  setT('i18n-ft-guide-b', t.ft_guide_b);
  setT('i18n-ft-guide-p', t.ft_guide_p);
  setT('i18n-ft-go-1', t.ft_go_1, true);
  setT('i18n-ft-go-2', t.ft_go_2, true);
  setT('i18n-ft-go-3', t.ft_go_3, true);
  setT('i18n-ft-go-4', t.ft_go_4, true);
  setT('i18n-ft-go-8', t.ft_go_8, true);
  setT('i18n-ft-go-5', t.ft_go_5, true);
  setT('i18n-ft-go-6', t.ft_go_6, true);
  setT('i18n-ft-go-7', t.ft_go_7, true);

  // Showcase Cards
  setT('i18n-sc-title-1', t.sc_title_1);
  setT('i18n-sc-desc-1', t.sc_desc_1);
  setT('i18n-sc-title-2', t.sc_title_2);
  setT('i18n-sc-desc-2', t.sc_desc_2);
  setT('i18n-sc-title-3', t.sc_title_3);
  setT('i18n-sc-desc-3', t.sc_desc_3);
  setT('i18n-sc-title-4', t.sc_title_4);
  setT('i18n-sc-desc-4', t.sc_desc_4);

  // Modal
  setT('i18n-modal-title', t.modal_title);
  setT('i18n-modal-desc', t.modal_desc);
  setT('copy-upi-btn', t.copy_upi);
  setT('pay-upi-link', t.pay_upi);
  setT('i18n-modal-dodo-label', t.modal_dodo_label);
  setT('don-dodo', t.dodo_btn);
  setT('i18n-modal-star-note', t.modal_star_note, true);
  setT('don-close', t.modal_close);

  // Step 1 & Home Tool Guide
  setT('i18n-guide-title', t.guide_title, true);
  setT('i18n-guide-desc', t.guide_desc);
  setT('i18n-tg-1-desc', t.tg_1_desc);
  setT('i18n-tg-2-desc', t.tg_2_desc);
  setT('i18n-tg-3-desc', t.tg_3_desc);
  setT('i18n-tg-4-desc', t.tg_4_desc);
  setT('i18n-step1-title', t.step1_title);
  setT('i18n-upload-label', t.upload_label);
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
  setT('i18n-punchzoom-text', t.punchzoom_text);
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
  setT('s3-btn-split', t.s3_split);
  setT('s3-btn-canvas', t.s3_canvas);
  setT('s3-btn-player', t.s3_player);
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
  const fEl = document.getElementById('file');
  if (fEl) fEl.onchange = handleFileChange;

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

  if (typeof loadNativeLayouts === 'function') {
    loadNativeLayouts().catch(() => {});
  }
}

document.addEventListener('DOMContentLoaded', () => {
  const savedLang = localStorage.getItem('pansum_lang') || 'en';
  setPansumLanguage(savedLang);

  const fEl = document.getElementById('file');
  if (fEl) fEl.onchange = handleFileChange;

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

  // Background Theme Switcher (Dusk Day default + Dusk Night & Classic themes)
  const savedTheme = localStorage.getItem('pansum_bg_theme') || 'dusk-day';
  document.body.className = 'theme-' + savedTheme;

  const bgSelect = document.getElementById('bg-theme-select');
  const bgSelectStudio = document.getElementById('bg-theme-select-studio');
  const mobileNavBtn = document.getElementById('dusk-mobile-nav-btn');
  const topLinksEl = document.getElementById('dusk-top-links');

  const topbarEl = document.querySelector('.dusk-topbar');
  function updatePanelTop() {
    if (!topLinksEl || !topbarEl) return;
    const rect = topbarEl.getBoundingClientRect();
    topLinksEl.style.top = (rect.bottom + 6) + 'px';
  }
  updatePanelTop();
  window.addEventListener('resize', updatePanelTop);
  if (mobileNavBtn && topLinksEl) {
    mobileNavBtn.onclick = (e) => {
      e.stopPropagation();
      updatePanelTop();
      const open = topLinksEl.classList.toggle('open');
      mobileNavBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    };
    document.addEventListener('click', (e) => {
      if (!topLinksEl.classList.contains('open')) return;
      if (topLinksEl.contains(e.target) || mobileNavBtn.contains(e.target)) return;
      topLinksEl.classList.remove('open');
      mobileNavBtn.setAttribute('aria-expanded', 'false');
    });
  }

  function applyTheme(theme) {
    document.body.className = 'theme-' + theme;
    localStorage.setItem('pansum_bg_theme', theme);
    if (bgSelect) bgSelect.value = theme;
    if (bgSelectStudio) bgSelectStudio.value = theme;
  }

  if (bgSelect) {
    bgSelect.value = savedTheme;
    bgSelect.onchange = () => applyTheme(bgSelect.value);
  }
  if (bgSelectStudio) {
    bgSelectStudio.value = savedTheme;
    bgSelectStudio.onchange = () => applyTheme(bgSelectStudio.value);
  }

  // Dusk Interactive Pointer Glow ([data-glow])
  document.addEventListener('pointermove', (ev) => {
    const cards = document.querySelectorAll('[data-glow]');
    for (const el of cards) {
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      if (ev.clientX < r.left - 80 || ev.clientX > r.right + 80 || ev.clientY < r.top - 80 || ev.clientY > r.bottom + 80) continue;
      el.style.setProperty('--glow-x', (ev.clientX - r.left).toFixed(1) + 'px');
      el.style.setProperty('--glow-y', (ev.clientY - r.top).toFixed(1) + 'px');
    }
  }, { passive: true });

  // Dusk 5-Step Interactive Showcase
  const DUSK_STEPS = [
    {
      num: '01', counter: '01 / 05', kicker: 'STEP 01 · SOURCE & LIVE ENGINE',
      title: 'Twitch VOD, Kick, YouTube & Real-Time Live Clipping',
      desc: 'Paste any Twitch VOD, live channel, or YouTube clip. Download full clips or only an exact From → To window in seconds.',
      copy: 'Track live chat hype velocity, watch creators automatically, or grab clean highlights in 1 click without downloading multi-hour recordings manually.',
      chips: ['Twitch / Kick / YT', 'Only a Part Trim', 'Live Clip Last 30s'],
      cta: 'Open Step 01 in Studio →', target: 'step-01',
    },
    {
      num: '02', counter: '02 / 05', kicker: 'STEP 02 · CANVAS & 11 LAYOUTS',
      title: 'Lock 9:16 Vertical, 1440p Lanczos & Smart Split Layouts',
      desc: 'Switch effortlessly across 5 aspect ratios (9:16, 1:1, 4:5, 3:4, 16:9), 1440p/4K scaling, and 11 streamer layouts.',
      copy: 'Choose Face + gameplay, Blurred fill, 4 corner PiP boxes, Circle cam, or Side-by-side—plus AI focus topic & must-mention filtering.',
      chips: ['9:16 · 1:1 · 16:9', '11 Streamer Layouts', '⚡ Punch-Zoom 1.12x'],
      cta: 'Open Step 02 Formats →', target: 'step-02',
    },
    {
      num: '03', counter: '03 / 05', kicker: 'STEP 03 · FACECAM FRAMING',
      title: 'Draw Facecam & Action Boxes + Live Colour Tuning',
      desc: 'Snap purple Facecam and cyan Gameplay crop boxes right over the preview canvas with safe-zone overlays.',
      copy: 'Adjust face height (20–50%), contrast, saturation, brightness & clarity, and jump precisely with I / O / Space shortcuts.',
      chips: ['Auto Facecam Find', 'Platform Safe Zones', 'I / O / Space Keys'],
      cta: 'Open Step 03 Framing →', target: 'step-03',
    },
    {
      num: '04', counter: '04 / 05', kicker: 'STEP 04 · VOICE & SUBTITLES',
      title: 'Burn Animated Neon Captions in 50+ Languages & Hinglish',
      desc: 'Transcribe speech automatically or import SRT/ASS/VTT, customize fonts, and place an editorial Opening Hook.',
      copy: 'Pick GTA Glow, Hormozi Yellow, Bold Green, White & Cyan, or Clean White with 6 animations and automatic Roman Hinglish conversion.',
      chips: ['5 Caption Styles', '6 Word Animations', 'Hinglish Auto-Translit'],
      cta: 'Open Step 04 Captions →', target: 'step-04',
    },
    {
      num: '05', counter: '05 / 05', kicker: 'STEP 05 · EXTRAS & PERSONAL DRIVE',
      title: 'Blurred Cards, Viral Phonk Audio & Direct Google Drive Sync',
      desc: 'Wrap clips in rounded blur/gradient cards with your logo watermark, outro ribbon, background music, and auto Drive upload.',
      copy: 'Mix Phonk, Lo-Fi, or Ambient audio cleanly and auto-save finished MP4s directly into your own Google Drive ClipCut Studio folder.',
      chips: ['Social Templates', 'Phonk / Lo-Fi Mix', '☁ Your Google Drive'],
      cta: 'Open Step 05 Extras →', target: 'style-panel',
    },
  ];
  const duskStepBtns = document.querySelectorAll('[data-dusk-step]');
  if (duskStepBtns.length) {
    const activateDuskStep = (idx) => {
      const s = DUSK_STEPS[idx] || DUSK_STEPS[0];
      duskStepBtns.forEach((b, i) => b.classList.toggle('active', i === idx));
      const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
      set('dusk-stage-kicker', s.kicker);
      set('dusk-stage-counter', s.counter);
      set('dusk-stage-num', s.num);
      set('dusk-stage-title', s.title);
      set('dusk-stage-copy', s.copy);
      set('dusk-step-desc', s.desc);
      const chips = document.getElementById('dusk-stage-chips');
      if (chips) chips.innerHTML = s.chips.map((c) => `<span>${c}</span>`).join('');
      const cta = document.getElementById('dusk-stage-cta');
      if (cta) {
        cta.textContent = s.cta;
        cta.onclick = () => {
          document.querySelector('[data-view="editor"]')?.click();
          setTimeout(() => document.getElementById(s.target)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 120);
        };
      }
    };
    duskStepBtns.forEach((b) => {
      b.onclick = () => activateDuskStep(Number(b.dataset.duskStep || 0));
    });
  }

  // Step 03 View Mode Switcher (Side-by-Side / Framing Only / Player Only)
  const s3Wrap = document.getElementById('source-dual-wrap');
  const s3CanvasBox = document.getElementById('s3-canvas-box');
  const s3PlayerBox = document.getElementById('s3-player-box');
  const s3BtnSplit = document.getElementById('s3-btn-split');
  const s3BtnCanvas = document.getElementById('s3-btn-canvas');
  const s3BtnPlayer = document.getElementById('s3-btn-player');

  function setS3ViewMode(mode) {
    if (!s3Wrap || !s3CanvasBox || !s3PlayerBox) return;
    const buttons = [s3BtnSplit, s3BtnCanvas, s3BtnPlayer];
    buttons.forEach(b => {
      if (b) {
        b.classList.remove('active');
        b.style.background = 'transparent';
        b.style.color = '#475569';
      }
    });

    if (mode === 'split') {
      s3Wrap.classList.add('s3-split');
      s3CanvasBox.style.display = 'block';
      s3PlayerBox.style.display = 'block';
      if (s3BtnSplit) {
        s3BtnSplit.classList.add('active');
        s3BtnSplit.style.background = '#7c3aed';
        s3BtnSplit.style.color = '#fff';
      }
    } else if (mode === 'canvas') {
      s3Wrap.classList.remove('s3-split');
      s3CanvasBox.style.display = 'block';
      s3PlayerBox.style.display = 'none';
      if (s3BtnCanvas) {
        s3BtnCanvas.classList.add('active');
        s3BtnCanvas.style.background = '#7c3aed';
        s3BtnCanvas.style.color = '#fff';
      }
    } else if (mode === 'player') {
      s3Wrap.classList.remove('s3-split');
      s3CanvasBox.style.display = 'none';
      s3PlayerBox.style.display = 'block';
      if (s3BtnPlayer) {
        s3BtnPlayer.classList.add('active');
        s3BtnPlayer.style.background = '#7c3aed';
        s3BtnPlayer.style.color = '#fff';
      }
    }
  }

  if (s3BtnSplit) s3BtnSplit.onclick = () => setS3ViewMode('split');
  if (s3BtnCanvas) s3BtnCanvas.onclick = () => setS3ViewMode('canvas');
  if (s3BtnPlayer) s3BtnPlayer.onclick = () => setS3ViewMode('player');

  attachAutoFetch('url', 'editor');
  attachAutoFetch('live-url', 'live');
  attachAutoFetch('ai-url', 'ai');

  // Stream Clipping Step 01 Unified Tabs (VOD Replay vs Real-Time Live Stream)
  const scTabVod = document.getElementById('sc-tab-vod');
  const scTabLive = document.getElementById('sc-tab-live');
  const scPaneVod = document.getElementById('sc-pane-vod');
  const scPaneLive = document.getElementById('sc-pane-live');
  if (scTabVod && scTabLive && scPaneVod && scPaneLive) {
    scTabVod.onclick = () => {
      scTabVod.classList.add('active');
      scTabLive.classList.remove('active');
      scPaneVod.hidden = false;
      scPaneLive.hidden = true;
    };
    scTabLive.onclick = () => {
      scTabLive.classList.add('active');
      scTabVod.classList.remove('active');
      scPaneLive.hidden = false;
      scPaneVod.hidden = true;
    };
  }

  initDownloader();
  initNormalClipCut();
  initUploadClipCut();

  try {
    const qp = new URLSearchParams(location.search);
    const v = qp.get('view');
    const u = qp.get('url');
    const sid = qp.get('source_id');
    if (v) document.querySelector(`[data-view="${v}"]`)?.click();
    if (u && document.getElementById('url')) document.getElementById('url').value = u;
    if (sid && typeof setSource === 'function') {
      setSource({ id: sid, w: 1280, h: 720, duration: Number(qp.get('dur') || 60) });
    }
  } catch (_) {}
});

// Universal Link Downloader + 2-Block Video Trimmer Logic
let dlCurrentInfo = null;
let dlSelectedMode = 'video';
let dlTrimSourceId = '';

function dlTrimSec(hr, min, sec) {
  if ([hr, min, sec].every(v => v === '' || v === null || v === undefined)) return null;
  const hh = Math.max(0, parseInt(hr, 10) || 0);
  const mm = Math.min(59, Math.max(0, parseInt(min, 10) || 0));
  const ss = Math.min(59, Math.max(0, parseInt(sec, 10) || 0));
  return hh * 3600 + mm * 60 + ss;
}

function initDownloader() {
  const tabSingle = document.getElementById('dl-tab-single');
  const tabTrim = document.getElementById('dl-tab-trim');
  const tabBatch = document.getElementById('dl-tab-batch');
  const singleContainer = document.getElementById('dl-single-container');
  const batchContainer = document.getElementById('dl-batch-container');
  const trimWrap = document.getElementById('dl-trim-wrap');
  const trimDurEl = document.getElementById('dl-trim-duration');
  const optionsCard = document.getElementById('dl-options-card');
  const previewCard = document.getElementById('dl-preview-card');

  const getTrimStart = () => {
    if (!trimWrap || trimWrap.style.display === 'none') return null;
    return dlTrimSec(document.getElementById('dl-trim-sh')?.value, document.getElementById('dl-trim-sm')?.value, document.getElementById('dl-trim-ss')?.value);
  };
  const getTrimEnd = () => {
    if (!trimWrap || trimWrap.style.display === 'none') return null;
    return dlTrimSec(document.getElementById('dl-trim-eh')?.value, document.getElementById('dl-trim-em')?.value, document.getElementById('dl-trim-es')?.value);
  };
  const fmtClk = (sec) => {
    const s = Math.max(0, Number(sec) || 0);
    return `${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  };
  const updateTrimBadge = () => {
    if (!trimDurEl) return;
    const ts = getTrimStart(), te = getTrimEnd();
    if (ts === null || te === null || te <= ts) {
      trimDurEl.textContent = '⚠ Set End Time greater than Start Time';
    } else {
      const diff = te - ts;
      const h = Math.floor(diff / 3600), m = Math.floor((diff % 3600) / 60), s = diff % 60;
      const durTxt = (h ? h + 'h ' : '') + (m ? m + 'm ' : '') + s + 's';
      trimDurEl.textContent = `✂️ Trimmed duration: ${durTxt} (${fmtClk(ts)} → ${fmtClk(te)})`;
    }
  };
  ['dl-trim-sh', 'dl-trim-sm', 'dl-trim-ss', 'dl-trim-eh', 'dl-trim-em', 'dl-trim-es'].forEach((tid) => {
    const el = document.getElementById(tid);
    if (el) el.addEventListener('input', updateTrimBadge);
  });

  if (tabSingle && tabBatch && singleContainer && batchContainer) {
    const setActiveTab = (which) => {
      tabSingle.classList.toggle('active', which === 'single');
      if (tabTrim) tabTrim.classList.toggle('active', which === 'trim');
      tabBatch.classList.toggle('active', which === 'batch');
      singleContainer.style.display = which === 'batch' ? 'none' : 'block';
      batchContainer.style.display = which === 'batch' ? 'block' : 'none';
      if (trimWrap) trimWrap.style.display = which === 'trim' ? 'block' : 'none';
      if (optionsCard && which === 'trim') optionsCard.style.display = 'block';
      if (optionsCard && which === 'single' && !dlCurrentInfo && !dlTrimSourceId) optionsCard.style.display = 'none';
      const stBtn = document.getElementById('dl-start-btn');
      if (stBtn && !stBtn.disabled) {
        stBtn.innerHTML = which === 'trim' ? '<span>✂️ Trim &amp; Download Video</span>' : '<span id="i18n-dl-start-text">⬇ Download Media Now</span>';
      }
      updateTrimBadge();
    };
    tabSingle.onclick = () => setActiveTab('single');
    if (tabTrim) tabTrim.onclick = () => setActiveTab('trim');
    tabBatch.onclick = () => setActiveTab('batch');
  }

  const fetchBtn = document.getElementById('dl-fetch-btn');
  const urlInput = document.getElementById('dl-url-input');
  const statusBanner = document.getElementById('dl-status-banner');
  const modeVidBtn = document.getElementById('dl-mode-video');
  const modeAudBtn = document.getElementById('dl-mode-audio');
  const vidWrap = document.getElementById('dl-video-quality-wrap');
  const audWrap = document.getElementById('dl-audio-quality-wrap');
  const startBtn = document.getElementById('dl-start-btn');
  const progressBox = document.getElementById('dl-progress-box');
  const progressBar = document.getElementById('dl-progress-bar');
  const progressStatus = document.getElementById('dl-progress-status');
  const progressPercent = document.getElementById('dl-progress-percent');
  const readyBox = document.getElementById('dl-ready-box');
  const directLink = document.getElementById('dl-direct-link');
  const sendStudioBtn = document.getElementById('dl-send-studio-btn');
  const fileSizeBadge = document.getElementById('dl-file-size');

  function setDlStatus(msg, isError = false) {
    if (!statusBanner) return;
    if (!msg) { statusBanner.style.display = 'none'; return; }
    statusBanner.style.display = 'block';
    statusBanner.textContent = msg;
    statusBanner.style.background = isError ? '#fef2f2' : '#f0fdf4';
    statusBanner.style.color = isError ? '#991b1b' : '#166534';
    statusBanner.style.border = isError ? '1px solid #fecaca' : '1px solid #bbf7d0';
  }

  const trimFileEl = document.getElementById('dl-trim-file');
  const trimFileBadge = document.getElementById('dl-trim-file-badge');
  const trimClearFile = document.getElementById('dl-trim-clear-file');
  if (trimFileEl) {
    trimFileEl.onchange = async (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      setDlStatus('⏳ Uploading local video for trimming...');
      try {
        const fd = new FormData();
        fd.append('file', f);
        const r = await fetch(apiUrl('/upload'), { method: 'POST', body: fd });
        const data = await r.json().catch(() => ({}));
        if (!r.ok) throw Error(data.detail || 'Upload failed');
        dlTrimSourceId = data.id || '';
        if (trimFileBadge) {
          trimFileBadge.style.display = 'block';
          trimFileBadge.textContent = `✓ Loaded "${f.name}" (${Math.round(data.duration || 0)}s · ${data.w}×${data.h}) ready to trim!`;
        }
        if (trimClearFile) trimClearFile.style.display = 'inline-block';
        if (optionsCard) optionsCard.style.display = 'block';
        setDlStatus('');
      } catch (err) {
        setDlStatus(err.message, true);
      }
    };
  }
  if (trimClearFile) {
    trimClearFile.onclick = () => {
      dlTrimSourceId = '';
      if (trimFileEl) trimFileEl.value = '';
      if (trimFileBadge) trimFileBadge.style.display = 'none';
      trimClearFile.style.display = 'none';
    };
  }

  // High contrast mode buttons (Solid Vibrant Blue vs Solid Vibrant Purple)
  if (modeVidBtn && modeAudBtn) {
    modeVidBtn.onclick = () => {
      dlSelectedMode = 'video';
      modeVidBtn.classList.add('active');
      modeAudBtn.classList.remove('active');
      if (vidWrap) vidWrap.style.display = 'block';
      if (audWrap) audWrap.style.display = 'none';
    };

    modeAudBtn.onclick = () => {
      dlSelectedMode = 'audio';
      modeAudBtn.classList.add('active');
      modeVidBtn.classList.remove('active');
      if (vidWrap) vidWrap.style.display = 'none';
      if (audWrap) audWrap.style.display = 'block';
    };
  }

  if (urlInput) {
    let dlTimer = null;
    let dlLastUrl = '';
    const loadDlInfo = async (force = false) => {
      const url = urlInput.value.trim();
      if (!url || (!url.startsWith('http://') && !url.startsWith('https://'))) return;
      if (!force && url === dlLastUrl) return;
      dlLastUrl = url;
      setDlStatus('⏳ Auto-fetching video metadata...');
      try {
        const info = await request('/downloader/info', { url });
        dlCurrentInfo = info;
        setDlStatus('');
        if (previewCard) previewCard.style.display = 'block';
        if (optionsCard) optionsCard.style.display = 'block';
        if (readyBox) readyBox.style.display = 'none';
        if (progressBox) progressBox.style.display = 'none';

        const thumbEl = document.getElementById('dl-thumb');
        const embedEl = document.getElementById('dl-embed');
        const playBtnEl = document.getElementById('dl-play-btn');
        if (embedEl) { embedEl.style.display = 'none'; embedEl.src = ''; }
        if (thumbEl) {
          thumbEl.src = info.thumbnail || '/assets/clipcut_logo.png';
          thumbEl.style.display = 'block';
        }
        if (playBtnEl) {
          if (info.embed_url) {
            playBtnEl.style.display = 'inline-flex';
            playBtnEl.onclick = () => {
              if (embedEl) {
                const sep = info.embed_url.includes('?') ? '&' : '?';
                embedEl.src = info.embed_url + (info.embed_url.includes('autoplay=') ? '' : sep + 'autoplay=1');
                embedEl.style.display = 'block';
              }
              if (thumbEl) thumbEl.style.display = 'none';
              playBtnEl.style.display = 'none';
            };
          } else {
            playBtnEl.style.display = 'none';
          }
        }
        const durEl = document.getElementById('dl-duration-badge');
        if (durEl) {
          durEl.textContent = info.is_live ? '🔴 LIVE' : (info.duration_formatted || '–');
          durEl.style.background = info.is_live ? '#dc2626' : 'rgba(0,0,0,0.85)';
        }
        const titleEl = document.getElementById('dl-title');
        if (titleEl) titleEl.textContent = info.title || 'Untitled';
        const uploaderEl = document.getElementById('dl-uploader');
        if (uploaderEl) uploaderEl.textContent = info.uploader || 'Creator';
        const viewsEl = document.getElementById('dl-views');
        if (viewsEl) viewsEl.textContent = info.view_count ? Number(info.view_count).toLocaleString() + ' views' : '';

        const vidQualEl = document.getElementById('dl-video-quality');
        if (vidQualEl && info.resolutions && info.resolutions.length) {
          vidQualEl.innerHTML = '<option value="best" selected>🌟 Best Available (Original Quality / 4K / 1080p)</option>' +
            info.resolutions.map(h => `<option value="${h}">${h}p ${h >= 1080 ? 'Full HD' : h >= 720 ? 'HD' : 'SD'}</option>`).join('');
        }
      } catch (e) {
        dlLastUrl = '';
        setDlStatus(e.message, true);
      }
    };
    urlInput.addEventListener('paste', () => { clearTimeout(dlTimer); dlTimer = setTimeout(() => loadDlInfo(false), 120); });
    urlInput.addEventListener('input', () => { clearTimeout(dlTimer); dlTimer = setTimeout(() => loadDlInfo(false), 450); });
    urlInput.addEventListener('change', () => loadDlInfo(false));
    urlInput.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); loadDlInfo(true); } });
  }

  if (startBtn) {
    startBtn.onclick = async () => {
      const url = urlInput ? urlInput.value.trim() : '';
      if (!url && !dlTrimSourceId) { setDlStatus('Paste a link above OR upload a local video in Video Trimmer.', true); return; }
      const ts = getTrimStart();
      const te = getTrimEnd();
      if (trimWrap && trimWrap.style.display !== 'none') {
        if (ts === null || te === null) { setDlStatus('Enter both Start and End time (Hr:Min:Sec).', true); return; }
        if (te <= ts) { setDlStatus('End time must be greater than Start time.', true); return; }
      }
      const qualityEl = dlSelectedMode === 'video' ? document.getElementById('dl-video-quality') : document.getElementById('dl-audio-quality');
      const quality = qualityEl ? qualityEl.value : 'best';

      startBtn.disabled = true;
      startBtn.innerHTML = '<span>⏳ Trimming / Processing Media...</span>';
      startBtn.style.background = 'linear-gradient(135deg, #0284c7 0%, #38bdf8 100%)';
      startBtn.style.boxShadow = '0 6px 20px rgba(56, 189, 248, 0.45)';

      if (progressBox) progressBox.style.display = 'block';
      if (readyBox) readyBox.style.display = 'none';
      if (progressBar) progressBar.style.width = '5%';
      if (progressStatus) progressStatus.textContent = dlTrimSourceId ? 'Trimming selected range...' : 'Initializing high-speed download...';
      if (progressPercent) progressPercent.textContent = '5%';

      try {
        const payload = { mode: dlSelectedMode, quality, start: ts, end: te };
        if (dlTrimSourceId) payload.source_id = dlTrimSourceId;
        else payload.url = url;
        const { job } = await request('/downloader/start', payload);

        for (;;) {
          const s = await request('/status/' + job);
          if (progressStatus) progressStatus.textContent = s.stage || (s.status === 'running' ? 'Downloading media...' : s.status);
          const pct = Math.round((s.progress || 0) * 100);
          if (progressBar) progressBar.style.width = Math.max(5, pct) + '%';
          if (progressPercent) progressPercent.textContent = pct + '%';

          if (s.status === 'error') throw Error(s.error || 'Download failed.');
          if (s.status === 'done') {
            if (readyBox) readyBox.style.display = 'block';
            if (fileSizeBadge) fileSizeBadge.textContent = (s.size_mb || 0) + ' MB · ' + (s.ext || '').toUpperCase();
            if (directLink) {
              directLink.href = apiUrl(s.download_url || ('/download/' + s.file));
              directLink.download = s.file;
              directLink.textContent = '⬇ Download Ready · Save ' + (s.ext || 'File').toUpperCase() + ' (' + s.size_mb + ' MB)';
            }
            if (sendStudioBtn) {
              if (s.ext === 'mp4' && s.source_id) {
                sendStudioBtn.style.display = 'flex';
                sendStudioBtn.innerHTML = '<span>🚀 Launch in Studio ClipCut →</span>';
                sendStudioBtn.onclick = () => {
                  setSource({ id: s.source_id, w: 1920, h: 1080, duration: s.duration || 60 });
                  const edBtn = document.querySelector('[data-view="editor"]');
                  if (edBtn) edBtn.click();
                  const st1 = document.getElementById('step-01');
                  if (st1) st1.scrollIntoView({ behavior: 'smooth' });
                  status('Source video loaded into Studio! Pick your framing in Step 02 & 03.');
                };
              } else {
                sendStudioBtn.style.display = 'none';
              }
            }
            startBtn.innerHTML = '<span>✓ Download Ready Below!</span>';
            startBtn.style.background = 'linear-gradient(135deg, #10b981 0%, #059669 100%)';
            setDlStatus('Download complete! Click the green button below to save to your computer.');
            break;
          }
          await sleep(1000);
        }
      } catch (e) {
        setDlStatus(e.message, true);
        startBtn.innerHTML = '<span>⬇ Download Media Now</span>';
        startBtn.style.background = 'linear-gradient(135deg, #38bdf8 0%, #0284c7 40%, #7c3aed 100%)';
      } finally {
        startBtn.disabled = false;
      }
    };
  }

  // Batch Downloader Controller
  const batchStartBtn = document.getElementById('dl-batch-start-btn');
  const batchTextarea = document.getElementById('dl-batch-textarea');
  const batchMode = document.getElementById('dl-batch-mode');
  const batchQuality = document.getElementById('dl-batch-quality');
  const batchQueueWrap = document.getElementById('dl-batch-queue-wrap');
  const batchCountEl = document.getElementById('dl-batch-count');
  const batchItemsList = document.getElementById('dl-batch-items-list');

  if (batchStartBtn && batchTextarea) {
    batchStartBtn.onclick = async () => {
      const text = batchTextarea.value.trim();
      const urls = text.split('\n').map(l => l.trim()).filter(l => l && (l.startsWith('http://') || l.startsWith('https://')));
      if (!urls.length) { alert('Please enter at least one valid video/audio URL.'); return; }

      batchStartBtn.disabled = true;
      batchStartBtn.textContent = '⏳ Starting Batch Downloads...';
      if (batchQueueWrap) batchQueueWrap.style.display = 'block';
      if (batchCountEl) batchCountEl.textContent = urls.length;
      if (batchItemsList) batchItemsList.replaceChildren();

      try {
        const res = await request('/downloader/batch-start', {
          urls,
          mode: batchMode ? batchMode.value : 'video',
          quality: batchQuality ? batchQuality.value : 'best'
        });

        const batchId = res.batch_id;
        for (;;) {
          const bInfo = await request('/downloader/batch-status/' + batchId);
          if (batchItemsList && bInfo.items) {
            batchItemsList.innerHTML = bInfo.items.map((it, idx) => {
              const isDone = it.status === 'done';
              const isErr = it.status === 'error';
              const pct = Math.round((it.progress || 0) * 100);
              return `
                <div style="background:#fff;border:1px solid #e2e8f0;border-radius:10px;padding:12px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;">
                  <div style="flex:1;min-width:240px;">
                    <div style="font-weight:700;font-size:14px;color:#0f172a;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:400px;">
                      #${idx + 1} · ${it.title || it.url}
                    </div>
                    <div style="font-size:12px;color:${isErr ? '#ef4444' : isDone ? '#10b981' : '#64748b'};margin-top:2px;">
                      ${isErr ? ('Error: ' + it.error) : isDone ? (`Ready (${it.size_mb} MB)` ) : (it.stage || `Downloading ${pct}%`)}
                    </div>
                  </div>
                  <div>
                    ${isDone ? `<a href="${apiUrl(it.download_url)}" download="" style="padding:6px 14px;background:#059669;color:#fff;border-radius:6px;font-size:13px;font-weight:700;text-decoration:none;">⬇ Download ${it.ext.toUpperCase()}</a>` :
                      `<span style="padding:4px 10px;background:${isErr ? '#fef2f2' : '#f0f9ff'};color:${isErr ? '#991b1b' : '#0369a1'};border-radius:6px;font-size:12px;font-weight:700;">${it.status.toUpperCase()}</span>`}
                  </div>
                </div>
              `;
            }).join('');
          }

          if (bInfo.status === 'done' || bInfo.completed >= bInfo.total) {
            batchStartBtn.textContent = '✓ Batch Download Complete!';
            break;
          }
          await sleep(1500);
        }
      } catch (e) {
        alert(e.message || 'Batch download failed.');
      } finally {
        batchStartBtn.disabled = false;
      }
    };
  }
}

// Dedicated Normal Video ClipCut Logic
let ncCurrentSourceId = null;
let ncSelectedMode = 'interval';
let ncSelectedDur = 30;
let ncSelectedAspect = '9:16';
let ncSelectedStyle = 'hormozi';

function initNormalClipCut() {
  const urlInput = document.getElementById('nc-url-input');
  const fileInput = document.getElementById('nc-file-input');
  const sourceBadge = document.getElementById('nc-source-badge');
  const sourceName = document.getElementById('nc-source-name');

  const modeIntervalBtn = document.getElementById('nc-mode-interval');
  const modeViralBtn = document.getElementById('nc-mode-viral');
  const intervalWrap = document.getElementById('nc-interval-wrap');
  const viralWrap = document.getElementById('nc-viral-wrap');

  const durPills = document.querySelectorAll('.nc-dur-pill');
  const clipCount = document.getElementById('nc-clip-count');

  const aspectPills = document.querySelectorAll('.nc-aspect-pill');
  const stylePills = document.querySelectorAll('.nc-style-pill');
  const subsToggle = document.getElementById('nc-subs-toggle');

  const startBtn = document.getElementById('nc-start-btn');
  const progressBox = document.getElementById('nc-progress-box');
  const progressBar = document.getElementById('nc-progress-bar');
  const progressStatus = document.getElementById('nc-progress-status');
  const progressPct = document.getElementById('nc-progress-pct');

  const resultsWrap = document.getElementById('nc-results-wrap');
  const resultsCount = document.getElementById('nc-results-count');
  const ncGrid = document.getElementById('nc-grid');

  if (fileInput) {
    fileInput.onchange = async () => {
      if (!fileInput.files || !fileInput.files[0]) return;
      const f = fileInput.files[0];
      status('Uploading video file...');
      updatePreviewCard('nc', { loading: true });
      try {
        const form = new FormData();
        form.append('file', f);
        const res = await fetch(apiUrl('/upload'), { method: 'POST', body: form });
        const j = await res.json();
        if (!res.ok) throw Error(j.detail || 'Upload failed');
        ncCurrentSourceId = j.id;
        if (sourceBadge) sourceBadge.style.display = 'none';
        updatePreviewCard('nc', {
          videoUrl: apiUrl('/media/' + j.id),
          duration: j.duration,
          duration_formatted: fmt(j.duration),
          title: f.name,
          uploader: 'Uploaded Local MP4',
          meta: (j.width || 1920) + '×' + (j.height || 1080) + ' · ' + (j.duration || 0).toFixed(0) + 's',
          badge: 'Source Video Uploaded & Ready'
        });
        status('Uploaded video file ready for Video ClipCut!');
      } catch (e) {
        alert(e.message || 'File upload error');
        updatePreviewCard('nc', { error: e.message });
      }
    };
  }

  if (urlInput) {
    urlInput.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter' && urlInput._ensurePreviewLoaded) {
        ev.preventDefault();
        urlInput._ensurePreviewLoaded();
      }
    });
  }

  attachAutoFetch('nc-url-input', 'nc', (info) => {
    // When URL info is loaded in Video ClipCut
    ncCurrentSourceId = null;
    if (info && info.thumbnail) {
      const mThumb = document.getElementById('nc-mock-thumb');
      const mBg = document.getElementById('nc-mock-bg');
      const bgInp = document.getElementById('nc-bg-upload');
      if (mThumb) mThumb.src = info.thumbnail;
      if (mBg && (!bgInp || !bgInp.files || !bgInp.files.length)) {
        mBg.style.backgroundImage = `url('${info.thumbnail}')`;
      }
    }
  });

  if (modeIntervalBtn && modeViralBtn) {
    modeIntervalBtn.onclick = () => {
      ncSelectedMode = 'interval';
      modeIntervalBtn.classList.add('active');
      modeViralBtn.classList.remove('active');
      if (intervalWrap) intervalWrap.style.display = 'block';
      if (viralWrap) viralWrap.style.display = 'none';
    };

    modeViralBtn.onclick = () => {
      ncSelectedMode = 'viral';
      modeViralBtn.classList.add('active');
      modeIntervalBtn.classList.remove('active');
      if (intervalWrap) intervalWrap.style.display = 'none';
      if (viralWrap) viralWrap.style.display = 'block';
    };
  }

  // Duration Presets & Custom Clip Timer (Hour, Min, Sec)
  const timerHr = document.getElementById('nc-timer-hr');
  const timerMin = document.getElementById('nc-timer-min');
  const timerSec = document.getElementById('nc-timer-sec');
  const timerDisplay = document.getElementById('nc-timer-display');

  function updateTimerFromInputs() {
    const hr = Math.max(0, parseInt(timerHr ? timerHr.value : 0) || 0);
    const min = Math.max(0, parseInt(timerMin ? timerMin.value : 0) || 0);
    const sec = Math.max(0, parseInt(timerSec ? timerSec.value : 0) || 0);
    let totalSec = hr * 3600 + min * 60 + sec;
    if (totalSec < 5) totalSec = 5;
    ncSelectedDur = totalSec;

    // Update active pill state
    durPills.forEach(p => {
      const pDur = Number(p.dataset.dur);
      p.classList.toggle('active', pDur === totalSec);
    });

    if (timerDisplay) {
      let txt = 'Selected Duration: ';
      if (hr > 0) txt += `${hr} hr `;
      if (min > 0) txt += `${min} min `;
      txt += `${sec} sec (${totalSec}s)`;
      timerDisplay.textContent = txt;
    }
  }

  durPills.forEach(pill => {
    pill.onclick = () => {
      const dur = Number(pill.dataset.dur) || 30;
      ncSelectedDur = dur;
      if (timerHr) timerHr.value = Math.floor(dur / 3600);
      if (timerMin) timerMin.value = Math.floor((dur % 3600) / 60);
      if (timerSec) timerSec.value = dur % 60;
      updateTimerFromInputs();
    };
  });

  [timerHr, timerMin, timerSec].forEach(inp => {
    if (inp) {
      inp.addEventListener('input', updateTimerFromInputs);
      inp.addEventListener('change', updateTimerFromInputs);
    }
  });

  // Framing, Aspect Ratio & Interactive Phone Mockup
  const phoneMockup = document.getElementById('nc-phone-mockup');
  const mockBg = document.getElementById('nc-mock-bg');
  const mockFg = document.getElementById('nc-mock-fg');
  const mockSub = document.getElementById('nc-mock-sub');
  const mockLabel = document.getElementById('nc-mock-label');
  const bgUpload = document.getElementById('nc-bg-upload');
  const bgReset = document.getElementById('nc-bg-reset');
  const bgFilename = document.getElementById('nc-bg-filename');

  aspectPills.forEach(pill => {
    pill.onclick = () => {
      aspectPills.forEach(p => p.classList.remove('active'));
      pill.classList.add('active');
      ncSelectedAspect = pill.dataset.aspect || '9:16';

      if (phoneMockup) {
        if (ncSelectedAspect === '9:16') {
          phoneMockup.style.width = '180px';
          phoneMockup.style.height = '320px';
          phoneMockup.style.borderRadius = '24px';
          if (mockFg) { mockFg.style.width = '94%'; mockFg.style.aspectRatio = '16/9'; }
          if (mockSub) { mockSub.style.bottom = '36px'; mockSub.style.fontSize = '10px'; }
          if (mockLabel) mockLabel.textContent = '9:16 Shorts with Auto Blur Pad';
        } else if (ncSelectedAspect === '1:1') {
          phoneMockup.style.width = '210px';
          phoneMockup.style.height = '210px';
          phoneMockup.style.borderRadius = '16px';
          if (mockFg) { mockFg.style.width = '92%'; mockFg.style.aspectRatio = '1/1'; }
          if (mockSub) { mockSub.style.bottom = '18px'; mockSub.style.fontSize = '9.5px'; }
          if (mockLabel) mockLabel.textContent = '1:1 Square (Instagram Feed Post)';
        } else if (ncSelectedAspect === '16:9') {
          phoneMockup.style.width = '260px';
          phoneMockup.style.height = '160px';
          phoneMockup.style.borderRadius = '14px';
          if (mockFg) { mockFg.style.width = '100%'; mockFg.style.aspectRatio = '16/9'; }
          if (mockSub) { mockSub.style.bottom = '12px'; mockSub.style.fontSize = '9px'; }
          if (mockLabel) mockLabel.textContent = '16:9 Landscape (Widescreen Video)';
        }
      }
    };
  });

  let ncCustomBgDataUrl = null;
  if (bgUpload) {
    bgUpload.onchange = () => {
      if (!bgUpload.files || !bgUpload.files[0]) return;
      const file = bgUpload.files[0];
      const reader = new FileReader();
      reader.onload = (e) => {
        ncCustomBgDataUrl = e.target.result;
        if (mockBg) {
          mockBg.style.backgroundImage = `url('${ncCustomBgDataUrl}')`;
          mockBg.style.filter = 'none';
        }
        if (bgFilename) bgFilename.textContent = '✓ ' + file.name;
        status('Custom background image applied to layout preview!');
      };
      reader.readAsDataURL(file);
    };
  }

  if (bgReset) {
    bgReset.onclick = () => {
      ncCustomBgDataUrl = null;
      if (bgUpload) bgUpload.value = '';
      if (mockBg) {
        mockBg.style.backgroundImage = "url('/assets/mock_sample.jpg')";
        mockBg.style.filter = 'blur(10px) brightness(0.65)';
      }
      if (bgFilename) bgFilename.textContent = '';
      status('Reset background to default blur pad.');
    };
  }

  // Clean White-Frame Subtitle Preview
  const subSampleText = document.getElementById('nc-subtitle-sample-text');
  const subPillBg = document.getElementById('nc-subtitle-pill-bg');
  const subStyleInfo = document.getElementById('nc-subtitle-style-info');

  function updateSubtitleVisualizer(styleKey) {
    if (!subSampleText) return;
    const cfg = {
      hormozi: { color: '#facc15', bg: '#0f172a', info: '🟡 Bold Yellow · Crisp high-contrast yellow caption text', border: 'none' },
      mrbeast: { color: '#ffedd5', bg: '#9a3412', info: '🟠 White & Orange · Warm energetic creator emphasis', border: 'none' },
      gta:     { color: '#22d3ee', bg: '#0f172a', info: '🩵 Neon Cyan · Bright aqua caption for gaming & clips', border: 'none' },
      bold:    { color: '#4ade80', bg: '#052e16', info: '🟢 Fresh Green · Crisp high-visibility green caption', border: 'none' },
      clean:   { color: '#0f172a', bg: '#f1f5f9', info: '⚪ Clean White · Minimal dark text on soft light frame', border: '1px solid #cbd5e1' }
    }[styleKey] || { color: '#facc15', bg: '#0f172a', info: '🟡 Bold Yellow · Crisp high-contrast yellow caption text', border: 'none' };

    subSampleText.style.color = cfg.color;
    subSampleText.style.webkitTextStroke = '0px';
    subSampleText.style.textShadow = 'none';
    if (subPillBg) {
      subPillBg.style.background = cfg.bg;
      subPillBg.style.border = cfg.border;
    }
    if (subStyleInfo) subStyleInfo.textContent = cfg.info;
    if (mockSub) {
      mockSub.style.color = styleKey === 'clean' ? '#ffffff' : cfg.color;
      mockSub.style.webkitTextStroke = '0px';
      mockSub.style.textShadow = '0 1px 4px rgba(0,0,0,0.9)';
      mockSub.textContent = 'Watch this next clip!';
    }
  }
  updateSubtitleVisualizer(ncSelectedStyle);

  stylePills.forEach(pill => {
    pill.onclick = () => {
      stylePills.forEach(p => p.classList.remove('active'));
      pill.classList.add('active');
      ncSelectedStyle = pill.dataset.style || 'hormozi';
      updateSubtitleVisualizer(ncSelectedStyle);
    };
  });

  if (startBtn) {
    startBtn.onclick = async () => {
      const url = urlInput ? urlInput.value.trim() : '';
      if (!url && !ncCurrentSourceId) {
        alert('Please paste a video link first.');
        return;
      }
      const intervalCount = document.getElementById('nc-interval-count');
      const startAtInp = document.getElementById('nc-start-at');
      const partLabelChk = document.getElementById('nc-part-label');
      const musicToggle = document.getElementById('nc-music-toggle');
      const musicTrack = document.getElementById('nc-music-track');
      const countVal = ncSelectedMode === 'interval'
        ? (intervalCount ? Number(intervalCount.value) : 3)
        : (clipCount ? Number(clipCount.value) : 5);
      const payload = {
        source_id: ncCurrentSourceId || undefined,
        url: url || undefined,
        mode: ncSelectedMode,
        interval: ncSelectedDur,
        aspect: ncSelectedAspect,
        subtitles: subsToggle ? subsToggle.checked : false,
        show_part_label: partLabelChk ? partLabelChk.checked : (ncSelectedMode === 'interval'),
        caption_style: ncSelectedStyle,
        count: countVal,
        start_at: startAtInp ? startAtInp.value.trim() : '',
        bg_image: ncCustomBgDataUrl || undefined,
        music_track: (musicToggle && musicToggle.checked) ? (musicTrack ? musicTrack.value : 'lofi') : ''
      };
      try {
        await runNormalClipJob(payload, { startBtn, progressBox, progressBar, progressStatus, progressPct, resultsWrap, resultsCount, grid: ncGrid });
      } catch (e) {
        alert(e.message || 'Error running Video Link Clipping');
      }
    };
  }
}

async function runNormalClipJob(payload, ui) {
  const { startBtn, progressBox, progressBar, progressStatus, progressPct, resultsWrap, resultsCount, grid } = ui;
  startBtn.disabled = true;
  if (progressBox) progressBox.style.display = 'block';
  if (resultsWrap) resultsWrap.style.display = 'none';
  if (progressBar) progressBar.style.width = '5%';
  if (progressStatus) progressStatus.textContent = 'Initializing ClipCut engine...';
  if (progressPct) progressPct.textContent = '5%';
  try {
    const res = await request('/normal-clipcut/start', payload);
    const jobId = res.job;
    for (;;) {
      const s = await request('/status/' + jobId);
      if (progressStatus) progressStatus.textContent = s.stage || 'Rendering clips...';
      const pct = Math.round((s.progress || 0) * 100);
      if (progressBar) progressBar.style.width = Math.max(5, pct) + '%';
      if (progressPct) progressPct.textContent = pct + '%';
      if (s.clips && s.clips.length) {
        if (resultsWrap) resultsWrap.style.display = 'block';
        if (resultsCount) resultsCount.textContent = s.clips.length;
        if (grid) {
          grid.innerHTML = s.clips.map(c => `
            <article class="clip-card" style="margin:0;">
              <div style="position:relative;width:100%;aspect-ratio:${c.aspect === '9:16' ? '9/16' : c.aspect === '1:1' ? '1/1' : '16/9'};background:#000;border-radius:10px;overflow:hidden;">
                <video src="${apiUrl(c.url)}" controls preload="metadata" style="width:100%;height:100%;object-fit:cover;"></video>
                <span style="position:absolute;top:8px;right:8px;background:rgba(0,0,0,0.85);color:#fff;font-size:11px;font-weight:700;padding:2px 6px;border-radius:4px;">${c.duration}s</span>
              </div>
              <h3 style="font-size:14px;font-weight:800;color:#0f172a;margin:8px 0 4px;line-height:1.3;">${c.title}</h3>
              <div class="card-links" style="margin-top:8px;">
                <a class="capsule-link dl-btn" href="${apiUrl(c.download_url)}" download="${c.file}">↓ MP4</a>
                <button class="capsule-link cover-btn" type="button" onclick="document.querySelector('[data-view=\\'library\\']').click()">▦ My Clips</button>
              </div>
            </article>
          `).join('');
        }
      }
      if (s.status === 'error') throw Error(s.error || 'ClipCut process failed');
      if (s.status === 'done') {
        if (progressStatus) progressStatus.textContent = 'All clips exported and added to My Clips!';
        (s.clips || []).forEach(c => {
          if (c.id || c.file) {
            const cid = c.id || String(c.file).replace(/\.mp4$/i, '');
            window.ClipCutDrive?.maybeAutoUpload?.({
              id: cid,
              title: c.title || 'ClipCut clip',
              downloadUrl: apiUrl(c.download_url || c.url || ('/media/' + cid)),
              duration: c.duration,
              aspect: c.aspect,
            });
          }
        });
        refreshLibrary().catch(() => {});
        status('ClipCut complete! ' + (s.total_clips || s.clips.length) + ' clips generated.');
        break;
      }
      await sleep(1200);
    }
  } finally {
    startBtn.disabled = false;
  }
}

// Dedicated Upload Your Video Clipping View (Zero Link Input + Background & Logo Upload)
let uvSourceMeta = null;
function initUploadClipCut() {
  const dropzone = document.getElementById('uv-dropzone');
  const fileInp = document.getElementById('uv-file-input');
  const card = document.getElementById('uv-preview-card');
  const vidPrev = document.getElementById('uv-video-preview');
  const fileTitle = document.getElementById('uv-file-title');
  const fileMeta = document.getElementById('uv-file-meta');
  const badge = document.getElementById('uv-badge');
  const startBtn = document.getElementById('uv-start-btn');
  const splitBtn = document.getElementById('uv-split-btn');
  const progressBox = document.getElementById('uv-progress-box');
  const progressBar = document.getElementById('uv-progress-bar');
  const progressStatus = document.getElementById('uv-progress-status');
  const progressPct = document.getElementById('uv-progress-pct');
  const resultsWrap = document.getElementById('uv-results-wrap');
  const resultsCount = document.getElementById('uv-results-count');
  const uvGrid = document.getElementById('uv-grid');

  const bgUpload = document.getElementById('uv-bg-upload');
  const bgFilename = document.getElementById('uv-bg-filename');
  const logoUpload = document.getElementById('uv-logo-upload');
  const logoFilename = document.getElementById('uv-logo-filename');
  const logoPosSel = document.getElementById('uv-logo-pos');
  const mediaResetBtn = document.getElementById('uv-media-reset');
  const phoneMock = document.getElementById('uv-phone-mockup');
  const mockBg = document.getElementById('uv-mock-bg');
  const mockFg = document.getElementById('uv-mock-fg');
  const mockLogo = document.getElementById('uv-mock-logo');
  const mockSub = document.getElementById('uv-mock-sub');
  const mockNote = document.getElementById('uv-mock-note');
  const aspSel = document.getElementById('uv-aspect');
  const stySel = document.getElementById('uv-style');
  const subChk = document.getElementById('uv-subs-toggle');

  let uvBgDataUrl = null;
  let uvLogoDataUrl = null;

  const syncPhoneMock = () => {
    const asp = aspSel ? aspSel.value : '9:16';
    const sty = stySel ? stySel.value : 'hormozi';
    const pos = logoPosSel ? logoPosSel.value : 'tr';
    if (phoneMock) {
      if (asp === '9:16') {
        phoneMock.style.width = '170px'; phoneMock.style.height = '300px'; phoneMock.style.borderRadius = '22px';
        if (mockFg) { mockFg.style.width = '94%'; mockFg.style.aspectRatio = '16/9'; }
        if (mockNote) mockNote.textContent = uvBgDataUrl ? '9:16 Shorts · Custom Background' : '9:16 Shorts · Blur Pad';
      } else if (asp === '1:1') {
        phoneMock.style.width = '200px'; phoneMock.style.height = '200px'; phoneMock.style.borderRadius = '16px';
        if (mockFg) { mockFg.style.width = '92%'; mockFg.style.aspectRatio = '1/1'; }
        if (mockNote) mockNote.textContent = '1:1 Square Feed Post';
      } else {
        phoneMock.style.width = '240px'; phoneMock.style.height = '148px'; phoneMock.style.borderRadius = '12px';
        if (mockFg) { mockFg.style.width = '100%'; mockFg.style.aspectRatio = '16/9'; }
        if (mockNote) mockNote.textContent = '16:9 Widescreen';
      }
    }
    if (mockLogo) {
      mockLogo.style.top = pos.startsWith('t') ? '22px' : 'auto';
      mockLogo.style.bottom = pos.startsWith('b') ? '20px' : 'auto';
      mockLogo.style.left = pos.endsWith('l') ? '10px' : 'auto';
      mockLogo.style.right = pos.endsWith('r') ? '10px' : 'auto';
    }
    if (mockSub) {
      mockSub.hidden = subChk ? !subChk.checked : false;
      const col = { hormozi: '#facc15', mrbeast: '#ffedd5', gta: '#22d3ee', bold: '#4ade80', clean: '#ffffff' }[sty] || '#facc15';
      mockSub.style.color = col;
    }
  };

  if (aspSel) aspSel.addEventListener('change', syncPhoneMock);
  if (stySel) stySel.addEventListener('change', syncPhoneMock);
  if (logoPosSel) logoPosSel.addEventListener('change', syncPhoneMock);
  if (subChk) subChk.addEventListener('change', syncPhoneMock);

  if (bgUpload) {
    bgUpload.onchange = () => {
      if (!bgUpload.files?.[0]) return;
      const f = bgUpload.files[0];
      const reader = new FileReader();
      reader.onload = (e) => {
        uvBgDataUrl = e.target.result;
        if (mockBg) { mockBg.style.backgroundImage = `url('${uvBgDataUrl}')`; mockBg.style.filter = 'none'; }
        if (bgFilename) bgFilename.textContent = '✓ Background: ' + f.name;
        syncPhoneMock();
      };
      reader.readAsDataURL(f);
    };
  }

  if (logoUpload) {
    logoUpload.onchange = () => {
      if (!logoUpload.files?.[0]) return;
      const f = logoUpload.files[0];
      const reader = new FileReader();
      reader.onload = (e) => {
        uvLogoDataUrl = e.target.result;
        if (mockLogo) { mockLogo.src = uvLogoDataUrl; mockLogo.hidden = false; }
        if (logoFilename) logoFilename.textContent = '✓ Logo: ' + f.name;
        syncPhoneMock();
      };
      reader.readAsDataURL(f);
    };
  }

  if (mediaResetBtn) {
    mediaResetBtn.onclick = () => {
      uvBgDataUrl = null; uvLogoDataUrl = null;
      if (bgUpload) bgUpload.value = '';
      if (logoUpload) logoUpload.value = '';
      if (bgFilename) bgFilename.textContent = '';
      if (logoFilename) logoFilename.textContent = '';
      if (mockBg) { mockBg.style.backgroundImage = "url('/assets/mock_sample.jpg')"; mockBg.style.filter = 'blur(10px) brightness(0.65)'; }
      if (mockLogo) { mockLogo.src = ''; mockLogo.hidden = true; }
      syncPhoneMock();
    };
  }
  syncPhoneMock();

  const handleUpload = async (fileObj) => {
    if (!fileObj) return;
    if (card) card.style.display = 'block';
    if (badge) badge.textContent = 'Uploading video...';
    if (fileTitle) fileTitle.textContent = fileObj.name;
    if (fileMeta) fileMeta.textContent = 'Preparing local upload...';
    try {
      const form = new FormData();
      form.append('file', fileObj);
      const res = await fetch(apiUrl('/upload'), { method: 'POST', body: form });
      const ct = (res.headers.get('content-type') || '').toLowerCase();
      if (!ct.includes('application/json')) throw Error('Connect cloud backend or start local ClipCut engine to upload and cut local MP4 files.');
      const j = await res.json();
      if (!res.ok) throw Error(j.detail || 'Upload failed');
      uvSourceMeta = j;
      if (vidPrev) vidPrev.src = apiUrl('/media/' + j.id);
      if (badge) badge.textContent = 'Uploaded Video Ready';
      if (fileMeta) fileMeta.textContent = (j.w || 1920) + '×' + (j.h || 1080) + ' · ' + Math.round(j.duration || 0) + 's';
    } catch (e) {
      uvSourceMeta = null;
      if (badge) badge.textContent = '⚠ Upload paused';
      if (fileMeta) fileMeta.textContent = e.message;
    }
  };

  if (fileInp) {
    fileInp.onchange = () => { if (fileInp.files && fileInp.files[0]) handleUpload(fileInp.files[0]); };
  }
  if (dropzone) {
    dropzone.ondragover = (e) => { e.preventDefault(); dropzone.classList.add('dragover'); };
    dropzone.ondragleave = () => dropzone.classList.remove('dragover');
    dropzone.ondrop = (e) => {
      e.preventDefault();
      dropzone.classList.remove('dragover');
      if (e.dataTransfer?.files?.[0]) handleUpload(e.dataTransfer.files[0]);
    };
  }

  if (startBtn) {
    startBtn.onclick = async () => {
      if (!uvSourceMeta || !uvSourceMeta.id) {
        alert('Please upload a video file first.');
        return;
      }
      const modeEl = document.getElementById('uv-mode');
      const durEl = document.getElementById('uv-dur');
      const cntEl = document.getElementById('uv-count');
      const partChk = document.getElementById('uv-part-label');
      const payload = {
        source_id: uvSourceMeta.id,
        mode: modeEl ? modeEl.value : 'interval',
        interval: durEl ? Number(durEl.value) : 30,
        count: cntEl ? Number(cntEl.value) : 3,
        aspect: aspSel ? aspSel.value : '9:16',
        caption_style: stySel ? stySel.value : 'hormozi',
        subtitles: subChk ? subChk.checked : false,
        show_part_label: partChk ? partChk.checked : true,
        bg_image: uvBgDataUrl || undefined,
        logo_image: uvLogoDataUrl || undefined,
        logo_pos: logoPosSel ? logoPosSel.value : 'tr'
      };
      try {
        await runNormalClipJob(payload, { startBtn, progressBox, progressBar, progressStatus, progressPct, resultsWrap, resultsCount, grid: uvGrid });
      } catch (e) {
        alert(e.message || 'Error clipping uploaded video');
      }
    };
  }

  if (splitBtn) {
    splitBtn.onclick = () => {
      if (!uvSourceMeta || !uvSourceMeta.id) {
        alert('Please upload a video file first.');
        return;
      }
      setSource(uvSourceMeta);
      const edNav = document.querySelector('[data-view="editor"]');
      if (edNav) edNav.click();
      setTimeout(() => {
        const s2 = document.getElementById('step-02');
        if (s2) s2.scrollIntoView({ behavior: 'smooth' });
      }, 150);
    };
  }
}
