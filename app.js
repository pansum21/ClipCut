const $=id=>document.getElementById(id),v=$('video'),c=$('source'),ctx=c.getContext('2d'),pc=$('preview').getContext('2d');
let id=null,still=null,sourceW=0,sourceH=0,sourceDuration=0,mode='cam',layout='stack',style='gta',drag=null,highlights=[],words=null,wordRange='',pendingImport=null,importToken=0,selectedTime=0;
let rectEdited=false,layoutClicked=false,layoutSpecs={},editingClip=null,layoutLoadSerial=0,savedRange=null;
let rect={cam:{x:0,y:0,w:.25,h:.3},game:{x:.25,y:0,w:.75,h:1}};
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const status=t=>$('status').textContent=t;
async function request(path,body){let response;try{response=await fetch(path,body===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});}catch(e){throw Error('Cannot reach the NeonClipping app. Its window was probably closed or it stopped. Start NeonClipping again from the desktop shortcut and try once more.');}const data=await response.json();if(!response.ok)throw Error(data.detail||'Request failed');return data;}
function signature(){return [id,Number($('start').value),Number($('end').value),$('language').value].join(':');}
function clearWords(){words=null;wordRange='';$('words').replaceChildren();}
function setRange(start,end){$('start').value=start;$('end').value=end;clearWords();}
function setSource(j,seek=0){editingClip=null;$('saved-edit').hidden=true;id=j.id;sourceW=j.w;sourceH=j.h;sourceDuration=j.duration;still=null;v.onloadeddata=()=>{if(seek>0&&seek<v.duration)v.currentTime=seek;};v.src='/media/'+id;c.width=j.w;c.height=j.h;$('empty-source').hidden=true;$('source-mode').textContent='SOURCE READY';}
async function requireSource(){if(pendingImport&&!id){status('Source is downloading. Your layout is saved; this step will continue when ready.');await pendingImport;}if(!id)throw Error('Add a video link or upload a file first.');}
function showFrame(frame,meta,button){const image=new Image();image.onload=()=>{still=image;sourceW=image.naturalWidth;sourceH=image.naturalHeight;c.width=sourceW;c.height=sourceH;sourceDuration=meta.duration;selectedTime=frame.time;$('empty-source').hidden=true;$('source-mode').textContent=frame.kind.includes('storyboard')?'EARLY FRAME · LOW RES':'PREVIEW FRAME';v.pause();document.querySelectorAll('.frame-btn').forEach(b=>b.classList.remove('active'));button.classList.add('active');};image.src=frame.url;}
function addFrames(frames,meta){const current=$('frames').children.length;frames.slice(current).forEach((frame,index)=>{const button=document.createElement('button');button.className='frame-btn';const image=document.createElement('img');image.src=frame.url;image.alt='Source frame at '+frame.time+' seconds';const label=document.createElement('small');label.textContent=frame.time+'s';button.append(image,label);button.onclick=()=>showFrame(frame,meta,button);$('frames').append(button);if(current===0&&index===0&&!id){showFrame(frame,meta,button);if(Number($('end').value)>meta.duration)$('end').value=meta.duration;}});}
const hms=t=>{const p=String(t).trim().split(':').map(Number);if(!p.length||p.length>3||p.some(x=>!isFinite(x)||x<0))return NaN;return p.reduce((a,x)=>a*60+x,0);};
const fmt=s=>{s=Math.round(s);return Math.floor(s/3600)+':'+String(Math.floor(s%3600/60)).padStart(2,'0')+':'+String(s%60).padStart(2,'0');};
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
 try{await operation;}catch(e){$('link-status').textContent=e.message;status(e.message);if(flow){$('clip-flow-text').textContent='⚠ '+e.message;$('clip-flow-pct').textContent='Error';}}finally{if(token===importToken){pendingImport=null;$('link').disabled=false;}}
 if(token===importToken&&id&&$('auto-analyze').checked&&!$('analyze').disabled)await $('analyze').onclick();
};
const handleFileChange=async()=>{const f=$('file');if(!f||!f.files||!f.files[0])return;try{++importToken;pendingImport=null;id=null;still=null;$('link').disabled=false;$('frames').replaceChildren();status('Uploading source…');const form=new FormData();form.append('file',f.files[0]);const response=await fetch('/upload',{method:'POST',body:form});const j=await response.json();if(!response.ok)throw Error(j.detail);$('url').value='';setSource(j);setRange(0,Math.min(30,j.duration));$('link-status').textContent='File ready';status('Draw the facecam and gameplay areas.');}catch(e){status(e.message);}};
if($('file'))$('file').onchange=handleFileChange;
function showHighlights(jobs){highlights=jobs.flatMap(job=>(job.clips||[]).map(clip=>({...clip,job:job.job||job.id,video:job.title})));highlights=highlights.filter(h=>Number.isFinite(h.start)&&Number.isFinite(h.end));const select=$('recent');select.replaceChildren();if(!highlights.length){const option=document.createElement('option');option.textContent='No highlights yet — add a video and Find highlights';select.append(option);}highlights.forEach((h,index)=>{const option=document.createElement('option');option.value=index;option.textContent=h.start.toFixed(1)+'–'+h.end.toFixed(1)+'s · '+h.title+(h.score!==undefined?' · activity '+h.score:'');select.append(option);});}
async function openHighlight(){const h=highlights[Number($('recent').value)];if(!h)return;const j=await request('/highlight-source',{job:h.job});setSource(j,h.start);setRange(h.start,h.end);status('Moment loaded. Review the source and selected areas.');}
$('import').onclick=()=>openHighlight().catch(e=>status(e.message));
$('analyze').onclick=async()=>{const button=$('analyze');button.disabled=true;try{if(!id&&!pendingImport&&$('url').value.trim()){await $('link').onclick();}await requireSource();status('Finding activity highlights locally…');const {job}=await request('/analyze',{id,url:undefined,source_height:Number(($('srcq')||{}).value)||1080,count:Number($('count').value),length:Number($('length').value),min_len:Number($('minlen').value)});for(;;){const s=await request('/analysis/'+job);status((s.stage||s.status)+' · '+Math.round((s.progress||0)*100)+'%');if(s.status==='error')throw Error(s.error);if(s.status==='done'){showHighlights([s]);await openHighlight();status('Highlights ready. Choose a moment, review it and export.');break;}await sleep(900);}}catch(e){status(e.message);}finally{button.disabled=false;}};
['cam','game'].forEach(k=>$(k).onclick=()=>{mode=k;['cam','game'].forEach(x=>$(x).classList.toggle('active',x===k));});
function point(e){const b=c.getBoundingClientRect();return{x:Math.max(0,Math.min(1,(e.clientX-b.left)/b.width)),y:Math.max(0,Math.min(1,(e.clientY-b.top)/b.height))};}
c.onpointerdown=e=>{if(!still&&v.readyState<2)return;drag=point(e);c.setPointerCapture(e.pointerId);};c.onpointermove=e=>{if(!drag)return;rectEdited=true;const p=point(e);rect[mode]={x:Math.min(p.x,drag.x),y:Math.min(p.y,drag.y),w:Math.max(.01,Math.abs(p.x-drag.x)),h:Math.max(.01,Math.abs(p.y-drag.y))};};c.onpointerup=()=>drag=null;c.onpointercancel=()=>drag=null;
$('save').onclick=()=>{localStorage.setItem('ajay-crop',JSON.stringify({rect,top:$('top').value,layout}));status('Layout saved in this browser.');};$('load').onclick=()=>{try{const j=JSON.parse(localStorage.getItem('ajay-crop')||'null');if(j){rect=j.rect;rectEdited=true;$('top').value=j.top;setLayout(j.layout||'stack');status('Saved layout loaded.');}else status('No saved layout yet.');}catch(e){status('Saved layout could not be read.');}};
function setLayout(value){layout=value;if($('edit-top')&&$('top'))$('edit-top').value=$('top').value;document.querySelectorAll('[data-layout]').forEach(b=>b.classList.toggle('active',b.dataset.layout===layout));if($('height-control'))$('height-control').hidden=['blur','fill','game'].includes(layout);}
document.querySelectorAll('[data-layout]').forEach(b=>b.onclick=()=>{layoutClicked=true;setLayout(b.dataset.layout);});document.querySelectorAll('[data-style]').forEach(b=>b.onclick=()=>{style=b.dataset.style;document.querySelectorAll('[data-style]').forEach(x=>x.classList.toggle('active',x===b));});
v.onplay=()=>still=null;v.ontimeupdate=()=>{const end=Number($('end').value);if(end>Number($('start').value)&&v.currentTime>end&&end<v.duration)v.pause();};
['start','end','language'].forEach(key=>$(key).addEventListener('change',()=>{clearWords();if(key==='start'&&id)v.currentTime=Math.max(0,Math.min(v.duration||Infinity,Number($('start').value)));}));
function cover(source,r,x,y,w,h){const sw=r.w*sourceW,sh=r.h*sourceH,ratio=Math.max(w/sw,h/sh),cw=w/ratio,ch=h/ratio;pc.drawImage(source,r.x*sourceW+(sw-cw)/2,r.y*sourceH+(sh-ch)/2,cw,ch,x,y,w,h);}
function captionPreview(){if(!$('captions').checked)return;let line='YOUR NEXT BIG MOMENT';if(words&&wordRange===signature()&&words.length){const time=Math.max(0,v.currentTime-Number($('start').value));let index=words.findIndex(w=>time>=w.start&&time<=w.end);if(index<0)index=0;line=words.slice(Math.floor(index/3)*3,Math.floor(index/3)*3+3).map(w=>w.text).join(' ');}const spec=layoutSpecs[layout];if(!spec)return;const scale=pc.canvas.width/spec.width,fs=(style==='clean'?58:72)*Math.min(spec.width/1080,spec.height/1920)*scale;pc.save();pc.textAlign='center';pc.textBaseline='middle';pc.font='900 '+fs+'px Arial';const max=pc.canvas.width*.9;while(pc.measureText(line).width>max){const size=parseFloat(pc.font.match(/(\d+(?:\.\d+)?)px/)[1]);pc.font='900 '+Math.max(8,size-1)+'px Arial';if(size<=8)break;}const position=Number($('caption-y').value)===1450?spec.caption_y:Number($('caption-y').value)/1920*spec.height;pc.lineWidth=3;pc.strokeStyle='#160b22';pc.shadowBlur=style==='gta'?8:0;pc.shadowColor='#ff4ba5';pc.strokeText(line,pc.canvas.width/2,position*scale);pc.fillStyle=style==='gta'?'#58e8f7':style==='bold'?'#d4fb58':'white';pc.fillText(line,pc.canvas.width/2,position*scale);pc.restore();}
function hookPreview(){const text=$('hook').value.trim();if(!text||($('hook-enabled')&&!$('hook-enabled').checked))return;const spec=layoutSpecs[layout];if(!spec)return;const duration=Number($('hook-duration')?.value||8);if(!still&&v.currentTime-Number($('start').value)>duration)return;const factor=pc.canvas.width/spec.width,scale=Math.min(spec.width/1080,spec.height/1920);let raw=text.slice(0,60).toUpperCase(),lines=[],line='';const width=Math.max(12,Math.floor(spec.width/(82*scale*.6)));for(const word of raw.split(/\s+/)){if(line&&(line+' '+word).length>width){lines.push(line);line=word;}else line+=(line?' ':'')+word;}if(line)lines.push(line);lines=lines.slice(0,3);const size=Math.round((lines.length===1?78:lines.length===2?72:66)*scale)*factor,pad=Math.max(8,Math.round(26*scale))*factor,lh=Math.round(size*1.22);pc.save();pc.font='900 '+size+'px Arial';pc.textAlign='center';pc.textBaseline='top';const boxW=Math.min(pc.canvas.width*.94,Math.max(...lines.map(t=>pc.measureText(t).width))+pad*2),boxH=lh*lines.length+pad*2,y=Math.max(pad,Math.min(spec.hook_y*factor,pc.canvas.height-boxH-pad));if($('hook-background')?.checked!==false){pc.fillStyle='rgba(0,0,0,.88)';pc.fillRect((pc.canvas.width-boxW)/2,y,boxW,boxH);}pc.fillStyle='white';pc.strokeStyle='black';pc.lineWidth=2*factor;lines.forEach((value,i)=>{pc.strokeText(value,pc.canvas.width/2,y+pad+i*lh);pc.fillText(value,pc.canvas.width/2,y+pad+i*lh);});pc.restore();}
function paint(){const source=still||(v.readyState>=2?v:null);if(source){if(!still){sourceW=v.videoWidth;sourceH=v.videoHeight;}if(sourceW&&sourceH){ctx.drawImage(source,0,0,c.width,c.height);['cam','game'].forEach(k=>{const r=rect[k];ctx.strokeStyle=k==='cam'?'#ff4ba5':'#58e8f7';ctx.lineWidth=Math.max(2,c.width/350);ctx.strokeRect(r.x*c.width,r.y*c.height,r.w*c.width,r.h*c.height);});pc.clearRect(0,0,540,960);drawNativeLayout(source);captionPreview();hookPreview();}}if($('height-value')&&$('top'))$('height-value').textContent=$('top').value+'%';requestAnimationFrame(paint);}paint();
function collectWords(){if(words&&wordRange===signature()){const duration=Number($('end').value)-Number($('start').value);if(words.some(w=>!Number.isFinite(w.start)||!Number.isFinite(w.end)||w.start<0||w.end<=w.start||w.end>duration+.1))throw Error('Check edited subtitle start/end times before exporting.');return words;}return null;}
function renderWords(){const editor=$('words');editor.replaceChildren();const timing=$('timing-editor')?.checked;editor.classList.toggle('timing',timing);for(const word of words||[]){const input=document.createElement('input');input.value=word.text;input.title=word.start.toFixed(2)+'–'+word.end.toFixed(2)+'s';input.oninput=()=>word.text=input.value;if(!timing){editor.append(input);continue;}const row=document.createElement('div');row.className='word-timing';row.append(input);for(const key of ['start','end']){const field=document.createElement('input');field.type='number';field.step='.01';field.min='0';field.value=Math.round(word[key]*1000)/1000;field.setAttribute('aria-label',key+' '+word.text);field.onchange=()=>{word[key]=Number(field.value);field.setAttribute('aria-invalid',String(!Number.isFinite(word[key])||word.start<0||word.end<=word.start));};row.append(field);}const merge=document.createElement('button');merge.textContent='Merge next';const index=words.indexOf(word);merge.disabled=index===words.length-1;merge.onclick=()=>{const next=words[index+1];words.splice(index,2,{start:Math.min(word.start,next.start),end:Math.max(word.end,next.end),text:word.text+' '+next.text});renderWords();};const split=document.createElement('button');split.textContent='Split words';split.onclick=()=>{const tokens=word.text.trim().split(/\s+/);if(tokens.length<2){status('Type two or more words in this row to split it.');return;}const total=tokens.reduce((n,t)=>n+t.length+1,0);let time=word.start;const parts=tokens.map(t=>{const start=time;time+=(word.end-word.start)*(t.length+1)/total;return{start,end:time,text:t};});words.splice(index,1,...parts);renderWords();status('Words split with estimated within-cue timings; review them before applying.');};row.append(merge,split);editor.append(row);}}
async function generateSubtitles(){await requireSource();status('Starting local subtitles…');const range=signature();const {job}=await request('/transcribe',{id,start:Number($('start').value),end:Number($('end').value),language:$('language').value});for(;;){const s=await request('/status/'+job);status(s.message||s.status);if(s.status==='error')throw Error(s.error);if(s.status==='done'){if(signature()!==range)throw Error('Selected range changed. Generate subtitles for the current range.');words=s.words;wordRange=range;renderWords();const text=words.map(w=>w.text).join(' ');if(!$('clip-title').value)$('clip-title').value=text.split(/\s+/).slice(0,9).join(' ');if(!$('post-caption').value)$('post-caption').value=text.slice(0,220)+(text.length>220?'…':'')+'\n\n#Gaming #Clips';status(words.length?'Subtitles ready. Edit any word before exporting.':'No speech detected in this range.');return;}await sleep(1100);}}
$('transcribe').onclick=async()=>{$('transcribe').disabled=true;try{await generateSubtitles();}catch(e){status(e.message);}finally{$('transcribe').disabled=false;}};
function exportSettings(source,start,end){const b={id:source,...rect,layout,aspect:$('aspect')?$('aspect').value:'vertical',resolution:$('resolution')?Number($('resolution').value):1080,fps:$('fps')?Number($('fps').value):0,punch_zoom:$('punch-zoom')?$('punch-zoom').checked:false,top:$('top')?Number($('top').value)/100:0.32,start:Number(start||0),end:Number(end||30),captions:$('captions')?$('captions').checked:true,caption_style:style||'gta',caption_y:$('caption-y')?Number($('caption-y').value):1450,language:$('language')?$('language').value:'',hook:$('hook')?$('hook').value:'',title:$('clip-title')?$('clip-title').value:'',post_caption:$('post-caption')?$('post-caption').value:''};if(source===id&&start===Number($('start')?.value||0)&&end===Number($('end')?.value||30)){const edited=collectWords();if(edited!==null)b.words=edited;}return b;}
async function runExport(body,prefix=''){const {job}=await request('/export',body);for(;;){const s=await request('/status/'+job);status(prefix+(s.message||'Rendering…'));if(s.status==='error')throw Error(s.error);if(s.status==='done')return s;await sleep(1000);}}
function showDownload(s){$('vtt').hidden=!s.srt;if(s.srt)$('vtt').href='/text/'+s.file+'/vtt';$('download').href='/media/'+s.file;$('download').hidden=false;$('srt').hidden=!s.srt;if(s.srt)$('srt').href=s.srt;}
$('export').onclick=async()=>{const button=$('export');button.disabled=true;if($('download'))$('download').hidden=true;if($('srt'))$('srt').hidden=true;try{await requireSource();const s=await runExport(exportSettings(id,Number($('start')?.value||0),Number($('end')?.value||30)));showDownload(s);status('Ready · '+s.meta.w+' × '+s.meta.h+' · '+s.encoder+' · '+s.caption_words+' caption words');await refreshLibrary();}catch(e){status(e.message);}finally{button.disabled=false;}};
$('batch').onclick=async()=>{const button=$('batch');button.disabled=true;$('export').disabled=true;try{await requireSource();const selected=highlights[Number($('recent').value)];if(!selected)throw Error('Find highlights first.');const candidates=highlights.filter(h=>h.job===selected.job);const source=await request('/highlight-source',{job:selected.job});for(let i=0;i<candidates.length;i++){const h=candidates[i],body=exportSettings(source.id,h.start,h.end);body.title=($('clip-title').value||'Highlight')+' '+(i+1);const s=await runExport(body,'Clip '+(i+1)+' / '+candidates.length+' · ');showDownload(s);await refreshLibrary();}status(candidates.length+' clips exported. Open My clips to preview and download.');}catch(e){status(e.message);}finally{button.disabled=false;$('export').disabled=false;}};
// Library with many clips: only fetch a video's metadata once it scrolls near the screen.
const lazyObserver=('IntersectionObserver' in window)?new IntersectionObserver(es=>es.forEach(e=>{if(e.isIntersecting){e.target.preload='metadata';e.target.load();lazyObserver.unobserve(e.target);}}),{rootMargin:'400px'}):null;
function ratingMessage(result){return 'Saved · '+result.ratings+' different moment'+(result.ratings===1?'':'s')+' · '+(result.message||(result.fitted?'Preferences updated.':'Rate at least eight different moments.'));}
function appendVisualReview(parent,review){if(!review?.frames?.length)return;const details=document.createElement('details'),title=document.createElement('summary');title.textContent='AI frame observations';details.append(title);const grid=document.createElement('div');grid.className='vision-grid';review.frames.forEach((frame,index)=>{const figure=document.createElement('figure'),image=document.createElement('img'),caption=document.createElement('figcaption');image.loading='lazy';if(/^\/vision\/frame\/[a-f0-9]{64}\/[012]$/.test(frame.image||''))image.src=frame.image;image.alt='Scene sample '+(index+1);caption.textContent=frame.description;figure.append(image,caption);grid.append(figure);});details.append(grid);parent.append(details);}
function lazyVideo(v){if(lazyObserver){v.preload='none';lazyObserver.observe(v);}else v.preload='metadata';}
async function refreshLibrary(){const clips=await request('/library');$('library-count').textContent=clips.length;const host=$('library');host.replaceChildren();if(!clips.length){const empty=document.createElement('div');empty.className='empty-library';empty.textContent='Your first clip belongs here. Export a moment to start your library.';host.append(empty);}for(const clip of clips){const card=document.createElement('article');card.className='clip-card';const video=document.createElement('video');video.src='/media/'+clip.id;video.controls=true;lazyVideo(video);const title=document.createElement('h3');title.textContent=clip.title;const meta=document.createElement('p');meta.textContent=(clip.meta.duration||0).toFixed(1)+' seconds · '+(clip.settings.layout||'stack')+' · '+new Date(clip.created*1000).toLocaleDateString();const links=document.createElement('div');links.className='card-links';const download=document.createElement('a');download.className='capsule-link dl-btn';download.href='/media/'+clip.id;download.download='pansum-clipcut-'+clip.id+'.mp4';download.textContent='↓ MP4';links.append(download);if(clip.srt){const sub=document.createElement('a');sub.className='capsule-link srt-btn';sub.href='/text/'+clip.id+'/srt';sub.textContent='↓ SRT';links.append(sub);}const cover=document.createElement('a');cover.className='capsule-link cover-btn';cover.href='/cover/'+clip.id;cover.target='_blank';cover.rel='noopener';cover.textContent='🖼 Cover';links.append(cover);const edit=document.createElement('button');edit.className='capsule-link edit-btn';edit.type='button';edit.textContent='✏ Edit clip';edit.onclick=()=>openSavedClip(clip.id).catch(e=>status(e.message));links.append(edit);card.append(video,title,meta,links);appendVisualReview(card,clip.settings.visual_review);if(clip.settings.features)liveStars(card,clip.id);host.append(card);}}
document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>{document.querySelectorAll('[data-view]').forEach(x=>x.classList.toggle('active',x===b));const v=b.dataset.view;if($('home-view'))$('home-view').hidden=v!=='home';if($('editor-view'))$('editor-view').hidden=v!=='editor';if($('downloader-view'))$('downloader-view').hidden=v!=='downloader';if($('library-view'))$('library-view').hidden=v!=='library';if($('guide-view'))$('guide-view').hidden=v!=='guide';if($('editor-sub-steps'))$('editor-sub-steps').hidden=v!=='editor';if(v==='library')refreshLibrary().catch(e=>status(e.message));window.scrollTo({top:0,behavior:'smooth'});});$('refresh-library').onclick=()=>refreshLibrary().catch(e=>status(e.message));
document.querySelectorAll('.step-link').forEach(link=>{link.onclick=(e)=>{e.preventDefault();const edBtn=document.querySelector('[data-view="editor"]');if(edBtn&&!edBtn.classList.contains('active'))edBtn.click();const targetId=link.dataset.step;const targetEl=document.getElementById(targetId);if(targetEl){targetEl.scrollIntoView({behavior:'smooth',block:'start'});document.querySelectorAll('.step-link').forEach(x=>x.classList.toggle('active',x===link));}};});
window.addEventListener('scroll',()=>{const steps=['step-01','step-02','step-03','step-04','style-panel'];const cur=steps.find(id=>{const el=document.getElementById(id);if(!el)return false;const r=el.getBoundingClientRect();return r.top<=240&&r.bottom>240;});if(cur){document.querySelectorAll('.step-link').forEach(l=>l.classList.toggle('active',l.dataset.step===cur));}},{passive:true});
request('/highlights').then(showHighlights).catch(e=>status(e.message));refreshLibrary().catch(e=>status(e.message));

$('make').onclick=async()=>{const url=$('url').value.trim();if(!url&&!id){status('Paste a video link or upload a file first.');return;}
 const b=$('make');b.disabled=true;$('make-results').hidden=false;$('make-results').querySelector('.star-ask')?.remove();$('make-grid').replaceChildren();$('make-progress').style.width='2%';
 const flow=$('clip-flow-status');if(flow){flow.style.display='block';$('clip-flow-text').textContent='🎬 Starting viral clip engine: fetching stream & AI detecting moments...';$('clip-flow-bar').style.width='5%';$('clip-flow-pct').textContent='5%';}
 try{const {job}=await request('/make',{...(url?{url}:{id}),count:Number($('count').value),mode:$('mode').value,source_height:Number(($('srcq')||{}).value)||1080,accurate:$('accurate').value,min_len:Number($('minlen').value),max_len:Number($('length').value),layout:makeLayout(),aspect:$('aspect').value,resolution:Number($('resolution').value),fps:Number($('fps').value),cam:rect.cam,game:rect.game,top:Number($('top').value)/100,caption_style:style,language:$('language').value==='auto'?'':$('language').value});
  const shown=new Set();
  for(;;){const s=await request('/make/'+job);
   const pct=Math.round((s.progress||0)*100);
   $('make-status').textContent=(s.stage||s.status)+' · '+pct+'%';$('make-progress').style.width=Math.max(2,pct)+'%';
   if(flow){$('clip-flow-text').textContent=(s.stage||s.status);$('clip-flow-bar').style.width=Math.max(5,pct)+'%';$('clip-flow-pct').textContent=pct+'%';}
   (s.clips||[]).forEach(c=>{if(shown.has(c.file))return;shown.add(c.file);const d=document.createElement('div');d.className='mk';d.dataset.file=c.file;
    if(c.error){d.textContent='Failed: '+c.error.slice(0,120);}else{const vid=document.createElement('video');vid.src='/media/'+c.file;vid.controls=true;vid.preload='metadata';const t=document.createElement('b');t.textContent=c.title;const m=document.createElement('small');m.textContent=Math.round(c.start)+'–'+Math.round(c.end)+'s · score '+c.score+(c.hook?' · "'+c.hook+'"':'');const a=document.createElement('a');a.href='/media/'+c.file;a.download='pansum-clipcut-'+c.file+'.mp4';a.textContent='Download MP4';const rs=document.createElement('small');rs.textContent=c.reason||'';const vb=document.createElement('div');vb.className='viral';const ax=c.axes||{};const fmt=v=>v==null?'–':v;vb.title='Viral score heuristic';vb.innerHTML='<b>🔥 Viral '+(c.viral??'–')+'</b><span>Energy '+fmt(ax.energy)+'</span><span>Action '+fmt(ax.action)+'</span><span>Words '+fmt(ax.words)+'</span><span>AI '+fmt(ax.ai)+'</span>';const stars=document.createElement('div');stars.className='stars';stars.title='Rate this clip';
    for(let n=1;n<=5;n++){const sb=document.createElement('button');sb.textContent='★';sb.setAttribute('aria-label','Rate '+n+' star'+(n===1?'':'s'));sb.onclick=async()=>{try{const r=await request('/feedback',{file:c.file,rating:n});[...stars.children].forEach((x,i)=>x.classList.toggle('on',i<n));fb.textContent=ratingMessage(r);}catch(e){fb.textContent=e.message;}};stars.append(sb);}
    const fb=document.createElement('small');fb.className='fb';fb.textContent='Rate this clip ↑';const edit=document.createElement('button');edit.textContent='Edit clip';edit.onclick=()=>openSavedClip(d.dataset.file).catch(e=>status(e.message));d.append(vid,t,vb,m,rs,a,edit,stars,fb);}
    appendVisualReview(d,c.visual_review);$('make-grid').append(d);});
   if(s.status==='error')throw Error(s.error);if(s.status==='done'){if(!(s.clips||[]).length){$('make-status').textContent=s.stage||'No moments matched. Broaden your filters and try again.';break;}$('make-status').textContent='Done · '+(s.clips||[]).length+' clips ready (divided into 4 columns) · also saved in My clips';if(flow){$('clip-flow-text').textContent='✓ Clips generated! See them below in 4 parts or in My clips.';$('clip-flow-pct').textContent='100%';}refreshLibrary().catch(()=>{});break;}
   await sleep(1000);}}catch(e){$('make-status').textContent=e.message;if(flow){$('clip-flow-text').textContent='⚠ '+e.message;$('clip-flow-pct').textContent='Error';}}finally{b.disabled=false;}};

const PRESETS={tl:{cam:{x:0,y:0,w:.24,h:.32},game:{x:.24,y:0,w:.76,h:1}},tr:{cam:{x:.76,y:0,w:.24,h:.32},game:{x:0,y:0,w:.76,h:1}},
 bl:{cam:{x:0,y:.68,w:.24,h:.32},game:{x:.24,y:0,w:.76,h:1}},br:{cam:{x:.76,y:.68,w:.24,h:.32},game:{x:0,y:0,w:.76,h:1}},bc:{cam:{x:.37,y:.68,w:.26,h:.32},game:{x:0,y:0,w:1,h:.68}}};
let preset=null;
function applyPreset(k,save=true){preset=k;document.querySelectorAll('[data-preset]').forEach(b=>b.classList.toggle('on',b.dataset.preset===k));
 if(k==='none'){$('preset-note').textContent='Blurred full frame, no separate facecam.';document.querySelector('[data-layout=blur]')?.click();}
 else{rectEdited=true;rect={cam:{...PRESETS[k].cam},game:{...PRESETS[k].game}};$('preset-note').textContent='Preset set. Fine-tune by drawing in step 03 if your cam sits a bit differently.';document.querySelector('[data-layout=stack]')?.click();}
 if(save)try{localStorage.setItem('neonclipping-preset',k);}catch(e){}}
document.querySelectorAll('[data-preset]').forEach(b=>b.onclick=()=>applyPreset(b.dataset.preset));
try{const k=localStorage.getItem('neonclipping-preset');if(k)applyPreset(k,false);}catch(e){}

// Make clips uses what the user set up: preset or drawn boxes -> that layout; else the layout they clicked; else blurred full frame.
function makeLayout(){return (layoutClicked||rectEdited)?layout:'blur';}

const PANSUM_LAYOUT_I18N = {
  stack: { hi_name: 'फेस + गेमप्ले', hi_desc: 'एक्शन के ऊपर कैमरा · दोनों क्षेत्र चुनें', en_name: 'Face + gameplay', en_desc: 'Camera above the action · Choose both areas' },
  game_face: { hi_name: 'गेमप्ले + फेस', hi_desc: 'एक्शन नीचे फेसकैम', en_name: 'Gameplay + face', en_desc: 'Camera below the action' },
  blur: { hi_name: 'ब्लर बैकग्राउंड', hi_desc: 'पूरा चौड़ा फ्रेम रखें · ब्लर बैकग्राउंड', en_name: 'Blurred fill', en_desc: 'Keep wider frame · Blurred background' },
  fill: { hi_name: 'पूरी स्क्रीन भरें', hi_desc: 'बोल्ड सेंटर क्रॉप · फुल 9:16 वर्टिकल', en_name: 'Fill screen', en_desc: 'Bold centre crop · Full 9:16 vertical' },
  game: { hi_name: 'केवल गेमप्ले', hi_desc: 'चुना हुआ एरिया इस्तेमाल करें · क्लीन फोकस', en_name: 'Gameplay only', en_desc: 'Use your selected area · Clean focus' },
  pip_tr: { hi_name: 'PiP (ऊपर-दाएँ)', hi_desc: 'गेमप्ले पर ऊपर-दाएँ फेसकैम', en_name: 'PiP Top-right', en_desc: 'Floating facecam top-right' },
  pip_tl: { hi_name: 'PiP (ऊपर-बाएँ)', hi_desc: 'गेमप्ले पर ऊपर-बाएँ फेसकैम', en_name: 'PiP Top-left', en_desc: 'Floating facecam top-left' },
  pip_br: { hi_name: 'PiP (नीचे-दाएँ)', hi_desc: 'गेमप्ले पर नीचे-दाएँ फेसकैम', en_name: 'PiP Bottom-right', en_desc: 'Floating facecam bottom-right' },
  pip_bl: { hi_name: 'PiP (नीचे-बाएँ)', hi_desc: 'गेमप्ले पर नीचे-बाएँ फेसकैम', en_name: 'PiP Bottom-left', en_desc: 'Floating facecam bottom-left' },
  circle_tr: { hi_name: 'सर्कल PiP (ऊपर-दाएँ)', hi_desc: 'गोल फेसकैम ऊपर-दाएँ', en_name: 'Circle Top-right', en_desc: 'Round facecam top-right' },
  circle_br: { hi_name: 'सर्कल PiP (नीचे-दाएँ)', hi_desc: 'गोल फेसकैम नीचे-दाएँ', en_name: 'Circle Bottom-right', en_desc: 'Round facecam bottom-right' }
};

async function loadNativeLayouts(){
 const serial=++layoutLoadSerial;const entries=await request('/layouts?top='+Number($('top').value)/100+'&aspect='+$('aspect').value+'&resolution='+$('resolution').value);if(serial!==layoutLoadSerial)return;pc.canvas.width=540;pc.canvas.height=Math.round(540*entries[0].height/entries[0].width);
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
  card.dataset.file=e.file;const v=card.querySelector('video');if(v){v.src='/media/'+e.file;v.load();}
  const dl=card.querySelector('a[download]');if(dl){dl.href='/media/'+e.file;dl.download='neonclipping-'+e.file+'.mp4';}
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

// PANSUM ClipCut Donate & Support Dialog Wiring:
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
 const vid=document.createElement('video');vid.src='/media/'+c.file;vid.controls=true;vid.preload='metadata';
 const t=document.createElement('b');t.textContent=c.title;
 const ax=c.axes||{},f=v=>v==null?'–':v;const vb=document.createElement('div');vb.className='viral';vb.innerHTML='<b>🔥 Viral '+(c.viral??'–')+'</b><span>Chat '+f(ax.chat)+'</span><span>Energy '+f(ax.energy)+'</span><span>Words '+f(ax.words)+'</span><span>AI '+f(ax.ai)+'</span>';
 const m=document.createElement('small');m.textContent=(c.why||'')+(c.hook?' · "'+c.hook+'"':'');
 const a=document.createElement('a');a.href='/media/'+c.file;a.download='neonclipping-live-'+c.file+'.mp4';a.textContent='Download MP4';
 const edit=document.createElement('button');edit.textContent='Edit clip';edit.onclick=()=>openSavedClip(d.dataset.file).catch(e=>status(e.message));
 d.append(vid,t,vb,m,a,edit);liveStars(d,c.file);return d;}
function liveStatus(s){const mm=String(Math.floor((s.elapsed||0)/60)).padStart(2,'0')+':'+String((s.elapsed||0)%60).padStart(2,'0');
 if(s.status==='error')return '⚠ '+(s.error||'Could not start');
 if(s.status==='starting')return s.stage;
 if(s.status==='recording')return '● Recording '+mm+' · chat '+s.chat_now+' msgs/10 s (normal '+s.baseline+') · chat '+s.chat+' · spikes '+s.spikes+' · clips '+s.clips.length+(s.pending?' · cutting '+s.pending+'…':'');
 return s.stage+' · clips '+s.clips.length;}
async function livePoll(){if(!liveId)return;try{const s=await request('/live/'+liveId);$('live-stats').textContent=liveStatus(s);
 s.clips.forEach((c,i)=>{if(liveShown.has(i))return;liveShown.add(i);$('live-grid').prepend(liveCard(c));});
 if(['stopped','ended','error'].includes(s.status)){clearInterval(liveTimer);liveTimer=null;$('live-start').disabled=false;}}catch(e){$('live-stats').textContent=e.message;clearInterval(liveTimer);$('live-start').disabled=false;}}
$('live-start').onclick=async()=>{const url=$('live-url').value.trim();if(!url){$('live-stats').textContent='Paste a Twitch or YouTube Live link first.';$('live-box').hidden=false;return;}
 $('live-start').disabled=true;$('live-box').hidden=false;$('live-grid').replaceChildren();liveShown.clear();$('live-stats').textContent='Starting the recorder…';
 try{const r=await request('/live/start',{url,layout:makeLayout(),aspect:$('aspect').value,resolution:Number($('resolution').value),fps:Number($('fps').value),cam:rect.cam,game:rect.game,top:Number($('top').value)/100,caption_style:style,language:$('language').value});liveId=r.live;liveTimer=setInterval(livePoll,2000);livePoll();}
 catch(e){$('live-stats').textContent='⚠ '+e.message;$('live-start').disabled=false;if(/already running/.test(e.message)){try{const r=await request('/live-active');if(r.live){liveId=r.live;$('live-start').disabled=true;liveTimer=setInterval(livePoll,2000);livePoll();}}catch(_){}}}};
$('live-now').onclick=async()=>{if(!liveId)return;try{await request('/live/'+liveId+'/clip-now',{});$('live-stats').textContent='Cutting the last 30 s…';}catch(e){$('live-stats').textContent='⚠ '+e.message;}};
$('live-stop').onclick=async()=>{if(!liveId)return;try{await request('/live/'+liveId+'/stop',{});}catch(e){}livePoll();};

// Re-attach to a live session that is already running (after a page reload) so Stop always works.
(async()=>{try{const r=await request('/live-active');if(r.live){liveId=r.live;$('live-box').hidden=false;$('live-start').disabled=true;liveTimer=setInterval(livePoll,2000);livePoll();}}catch(e){}})();

// ---- Creators: a list of streamers that NeonClipping watches and clips automatically when they go live.
const creatorOpts=()=>({layout:makeLayout(),aspect:$('aspect').value,resolution:Number($('resolution').value),fps:Number($('fps').value),cam:rect.cam,game:rect.game,top:Number($('top').value)/100,caption_style:style,language:$('language').value});
let creatorSig='';const creatorFeedOpen=new Set();
function attachLive(id){if(liveId===id)return;liveId=id;liveShown.clear();$('live-grid').replaceChildren();$('live-box').hidden=false;$('live-start').disabled=true;clearInterval(liveTimer);liveTimer=setInterval(livePoll,2000);livePoll();}
function agoText(t){if(!t)return 'never';const m=Math.round((Date.now()/1000-t)/60);return m<1?'just now':m<60?m+' min ago':Math.round(m/60)+' h ago';}
function miniCard(clip){const d=document.createElement('div');d.className='mk';d.dataset.file=clip.id;
 const v=document.createElement('video');v.src='/media/'+clip.id;v.controls=true;lazyVideo(v);
 const t=document.createElement('b');t.textContent=clip.title;const m=document.createElement('small');m.textContent=(clip.meta.duration||0).toFixed(0)+' s · '+new Date(clip.created*1000).toLocaleString();
 const a=document.createElement('a');a.href='/media/'+clip.id;a.download='neonclipping-'+clip.id+'.mp4';a.textContent='Download MP4';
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
 if(!r.creators.length){const p=document.createElement('p');p.className='muted';p.textContent='No creators yet. Add a streamer above and NeonClipping will clip them whenever they go live.';host.append(p);return;}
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

$('download-bundle').onclick=async()=>{try{if(!editingClip)throw Error('Open a saved clip first.');status('Preparing this video’s saved clips — no rendering.');const result=await request('/bundles',{file:editingClip,scope:'video'});const link=$('bundle-link');link.href=result.download;link.hidden=false;link.textContent='Download '+result.clips+' clips + subtitles ZIP';status('Bundle ready. Original MP4s, subtitles and post copy are included.');}catch(e){status(e.message);}};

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

fetch('/healthz').then(r=>r.json()).then(h=>{if(h&&h.ffmpeg===false){const m='FFmpeg is not installed on this computer, so clips cannot be made. Re-run NeonClipping-Setup.bat (it installs FFmpeg), or install it with: winget install Gyan.FFmpeg';status(m);const n=document.getElementById("link-status");if(n)n.textContent=m;}}).catch(()=>{});

['report-side'].forEach(i=>{const b=document.getElementById(i);if(b)b.onclick=()=>{const r=document.getElementById('rp-btn');if(r)r.click();else status('Report tool is still loading, try again in a moment.');};});

// Supporters list removed as per user request


// In-app update: checks GitHub once, offers one click, and can update by itself when nothing is running.
(async()=>{
 const bar=$('update-bar');if(!bar)return;
 let timer=null;
 const waitBack=async()=>{for(let i=0;i<120;i++){await new Promise(r=>setTimeout(r,2500));try{const h=await fetch('/healthz');if(h.ok){location.reload();return;}}catch(e){}}$('update-text').textContent='The app did not come back. Start NeonClipping again from the desktop shortcut.';};
 const run=async()=>{clearInterval(timer);$('update-now').disabled=true;$('update-cancel').hidden=true;$('update-text').textContent='Updating... keep this window open. The page reloads by itself.';
  try{await request('/update/apply',{});}catch(e){$('update-text').textContent=e.message;$('update-now').disabled=false;return;}
  for(let i=0;i<400;i++){await new Promise(r=>setTimeout(r,1500));try{const s=await (await fetch('/update/status')).json();if(s.error){$('update-text').textContent='Update failed: '+s.error;$('update-now').disabled=false;return;}if(s.stage)$('update-text').textContent=s.stage;}catch(e){break;}}
  waitBack();};
 try{
  const s=await request('/update/status');
  if(!s.available)return;
  bar.hidden=false;
  $('update-text').innerHTML='<b>A new version of NeonClipping is ready.</b> It has the latest fixes and features.';
  $('update-now').onclick=run;
  $('update-auto').checked=localStorage.getItem('nc_auto_update')!=='0';
  $('update-auto').onchange=()=>localStorage.setItem('nc_auto_update',$('update-auto').checked?'1':'0');
  if($('update-auto').checked&&!s.busy){let n=8;$('update-cancel').hidden=false;
   $('update-cancel').onclick=()=>{clearInterval(timer);$('update-cancel').hidden=true;$('update-auto').checked=false;localStorage.setItem('nc_auto_update','0');$('update-text').innerHTML='<b>A new version of NeonClipping is ready.</b> Press Update now when you are ready.';};
   timer=setInterval(()=>{n--;$('update-text').innerHTML='<b>Updating NeonClipping in '+n+' s</b> (new fixes and features).';if(n<=0)run();},1000);}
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
(()=>{const add=a=>{try{const m=(a.getAttribute('href')||'').match(/^\/media\/([A-Za-z0-9]+)$/);if(!m||!/MP4/.test(a.textContent||'')||a.dataset.cover)return;a.dataset.cover='1';const c=document.createElement('a');c.href='/cover/'+m[1];c.download='neonclipping-cover-'+m[1]+'.jpg';c.textContent='Cover image';c.className=a.className;c.style.marginLeft='10px';a.after(c);}catch(e){}};
 const scan=r=>{if(r.nodeType!==1)return;if(r.tagName==='A')add(r);r.querySelectorAll&&r.querySelectorAll('a[href^="/media/"]').forEach(add);};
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




// --- PANSUM ClipCut Bilingual Engine (English & हिंदी) ---
const PANSUM_I18N = {
  en: {
    brand_sub: "AI VIRAL CLIP ENGINE",
    nav_ws: "WORKSPACE",
    nav_home: "🏠 &nbsp; Home / Overview",
    nav_editor: "◫ &nbsp; Create clips",
    nav_downloader: "📥 &nbsp; Link Downloader",
    nav_library: "▦ &nbsp; My clips",
    nav_guide: "📖 &nbsp; Studio Guide & Blog",
    hero_cta_title: "⚡ Launch Studio · Create clips",
    hero_cta_sub: "Upload video or paste YouTube / Twitch link →",
    back_overview: "← Back to Overview",
    dl_title: "Universal Link Downloader",
    dl_subtitle: "Paste any video link from YouTube, Twitch, Kick, Twitter, Instagram. Download high quality Video (MP4) or crystal-clear Audio (MP3).",
    dl_fetch: "Fetch Video",
    dl_type_lbl: "DOWNLOAD TYPE",
    dl_vid_opt: "Video + Audio (MP4)",
    dl_aud_opt: "Audio Only (MP3)",
    dl_vidq_lbl: "VIDEO RESOLUTION / QUALITY",
    dl_audq_lbl: "AUDIO BITRATE / QUALITY (MP3)",
    dl_start_text: "⬇ Download Now",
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
    eyebrow: "PANSUM AI CLIPCUT",
    headline: "Long video. <em>Big moments.</em>",
    main_desc: "Paste a link. Get captioned 9:16 clips in about two minutes. Free, local, open-source.",

    sc_title_1: "Facecam + Gameplay",
    sc_desc_1: "Auto-splits streamer facecam & 16:9 gameplay into viral 9:16 vertical shorts.",
    sc_title_2: "Dynamic Word Pop",
    sc_desc_2: "Animated word-by-word captions in GTA Neon, Hormozi, MrBeast & Clean styles.",
    sc_title_3: "AI Highlight Detection",
    sc_desc_3: "Smart motion & audio excitement analysis automatically picks peak viral moments.",
    sc_title_4: "Local GPU Power",
    sc_desc_4: "Zero cloud fees, zero watermarks, complete privacy, unlimited 1080p/4K exports.",

    supp_desc: "<b>Free forever, built by PANSUM.</b> If PANSUM ClipCut saves you time, a small contribution helps pay for GPU compute and new features.",
    donate_btn: "♥ Support via UPI / Dodo",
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
    nav_home: "🏠 &nbsp; होम / ओवरव्यू",
    nav_editor: "◫ &nbsp; क्लिप्स बनाएँ",
    nav_downloader: "📥 &nbsp; लिंक डाउनलोडर",
    nav_library: "▦ &nbsp; मेरी क्लिप्स",
    nav_guide: "📖 &nbsp; स्टूडियो गाइड व ब्लॉग",
    hero_cta_title: "⚡ स्टूडियो खोलें · क्लिप्स बनाएँ",
    hero_cta_sub: "वीडियो अपलोड करें या YouTube / Twitch लिंक पेस्ट करें →",
    back_overview: "← ओवरव्यू पर वापस जाएँ",
    dl_title: "यूनिवर्सल लिंक डाउनलोडर",
    dl_subtitle: "YouTube, Twitch, Kick, Twitter, Instagram से कोई भी लिंक डालें। हाई क्वालिटी वीडियो (MP4) या क्रिस्टल-क्लियर ऑडियो (MP3) डाउनलोड करें।",
    dl_fetch: "विवरण देखें",
    dl_type_lbl: "डाउनलोड का प्रकार",
    dl_vid_opt: "वीडियो + ऑडियो (MP4)",
    dl_aud_opt: "केवल ऑडियो (MP3)",
    dl_vidq_lbl: "वीडियो रेजोल्यूशन / क्वालिटी",
    dl_audq_lbl: "ऑडियो बिटरेट / क्वालिटी (MP3)",
    dl_start_text: "⬇ अभी डाउनलोड करें",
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
    sc_desc_2: "GTA Neon, Hormozi, MrBeast और Clean स्टाइल्स में वर्ड-बाय-वर्ड एनिमेटेड सबटाइटल।",
    sc_title_3: "AI हाइलाइट डिटेक्शन",
    sc_desc_3: "स्मार्ट मोशन और ऑडियो एक्टिविटी स्कैन करके सबसे वायरल मोमेंट्स खुद चुनता है।",
    sc_title_4: "100% लोकल GPU पॉवर",
    sc_desc_4: "ज़ीरो क्लाउड फीस, नो वॉटरमार्क, पूरी प्राइवेसी और अनलिमिटेड 1080p/4K एक्सपोर्ट्स।",

    supp_desc: "<b>हमेशा के लिए मुफ़्त, सुमित पांडे (PANSUM) द्वारा निर्मित।</b> यदि PANSUM ClipCut आपका समय बचाता है, तो GPU और नए फ़ीचर्स के विकास के लिए एक छोटा सा सहयोग दें।",
    donate_btn: "♥ UPI / Dodo से सपोर्ट करें",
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
  setT('i18n-nav-downloader', t.nav_downloader, true);
  const libCountEl = document.getElementById('library-count');
  const countText = libCountEl ? libCountEl.outerHTML : '<span id="library-count">0</span>';
  setT('i18n-nav-library', t.nav_library + ' ' + countText, true);
  setT('i18n-nav-guide', t.nav_guide, true);
  setT('i18n-report-btn', t.report_btn);
  setT('i18n-report-sub', t.report_sub);
  setT('i18n-sig-title', t.sig_title);
  setT('i18n-hero-cta-title', t.hero_cta_title);
  setT('i18n-hero-cta-sub', t.hero_cta_sub);
  setT('i18n-back-overview', t.back_overview);

  // Downloader View
  setT('i18n-dl-title', t.dl_title);
  setT('i18n-dl-subtitle', t.dl_subtitle);
  setT('i18n-dl-fetch', t.dl_fetch);
  setT('i18n-dl-type-lbl', t.dl_type_lbl);
  setT('i18n-dl-vid-opt', t.dl_vid_opt);
  setT('i18n-dl-aud-opt', t.dl_aud_opt);
  setT('i18n-dl-vidq-lbl', t.dl_vidq_lbl);
  setT('i18n-dl-audq-lbl', t.dl_audq_lbl);
  setT('i18n-dl-start-text', t.dl_start_text);
  setT('i18n-sample-stream-btn', t.sample_stream_btn);
  setT('i18n-bg-lbl', t.bg_lbl);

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

  // Step 1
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

  // Background Theme Switcher
  const savedTheme = localStorage.getItem('pansum_bg_theme') || 'plain-slate';
  document.body.className = 'theme-' + savedTheme;

  const bgSelect = document.getElementById('bg-theme-select');
  const bgSelectStudio = document.getElementById('bg-theme-select-studio');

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

  // Sample Stream Button
  const sampleBtn = document.getElementById('load-sample-stream');
  if (sampleBtn) {
    sampleBtn.onclick = () => {
      setSource({ id: '2e766f31dc71458c94ca728797a3890c', w: 1920, h: 1080, duration: 90 });
      setRange(0, 30);
      const flowBox = document.getElementById('clip-flow-status');
      if (flowBox) {
        flowBox.style.display = 'block';
        document.getElementById('clip-flow-text').textContent = '✓ Sample Gaming Stream loaded! Ready to create clips in 11 layouts.';
        document.getElementById('clip-flow-bar').style.width = '100%';
        document.getElementById('clip-flow-pct').textContent = '100%';
      }
      status('Sample gaming video (1080p 90s) loaded! Pick framing or click "⚡ Make clips".');
      const st3 = document.getElementById('step-03');
      if (st3) st3.scrollIntoView({ behavior: 'smooth' });
    };
  }

  initDownloader();
});

// Universal Link Downloader Logic
let dlCurrentInfo = null;
let dlSelectedMode = 'video';

function initDownloader() {
  const fetchBtn = document.getElementById('dl-fetch-btn');
  const urlInput = document.getElementById('dl-url-input');
  const statusBanner = document.getElementById('dl-status-banner');
  const previewCard = document.getElementById('dl-preview-card');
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

  if (modeVidBtn && modeAudBtn) {
    modeVidBtn.onclick = () => {
      dlSelectedMode = 'video';
      modeVidBtn.classList.add('active');
      modeVidBtn.style.border = '2px solid #0284c7';
      modeVidBtn.style.background = '#f0f9ff';
      modeVidBtn.style.color = '#0369a1';

      modeAudBtn.classList.remove('active');
      modeAudBtn.style.border = '2px solid #e2e8f0';
      modeAudBtn.style.background = '#fff';
      modeAudBtn.style.color = '#64748b';

      if (vidWrap) vidWrap.style.display = 'block';
      if (audWrap) audWrap.style.display = 'none';
    };

    modeAudBtn.onclick = () => {
      dlSelectedMode = 'audio';
      modeAudBtn.classList.add('active');
      modeAudBtn.style.border = '2px solid #7c3aed';
      modeAudBtn.style.background = '#f5f3ff';
      modeAudBtn.style.color = '#6d28d9';

      modeVidBtn.classList.remove('active');
      modeVidBtn.style.border = '2px solid #e2e8f0';
      modeVidBtn.style.background = '#fff';
      modeVidBtn.style.color = '#64748b';

      if (vidWrap) vidWrap.style.display = 'none';
      if (audWrap) audWrap.style.display = 'block';
    };
  }

  if (fetchBtn && urlInput) {
    fetchBtn.onclick = async () => {
      const url = urlInput.value.trim();
      if (!url) { setDlStatus('Please paste a video or audio link first.', true); return; }
      fetchBtn.disabled = true;
      fetchBtn.textContent = '⏳ Loading...';
      setDlStatus('Connecting and reading media metadata...');
      try {
        const info = await request('/downloader/info', { url });
        dlCurrentInfo = info;
        setDlStatus('');
        if (previewCard) previewCard.style.display = 'block';
        if (readyBox) readyBox.style.display = 'none';
        if (progressBox) progressBox.style.display = 'none';

        const thumbEl = document.getElementById('dl-thumb');
        if (thumbEl && info.thumbnail) thumbEl.src = info.thumbnail;
        const durEl = document.getElementById('dl-duration-badge');
        if (durEl) durEl.textContent = info.duration_formatted || '–';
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
        setDlStatus(e.message, true);
      } finally {
        fetchBtn.disabled = false;
        const lang = localStorage.getItem('pansum_lang') || 'en';
        fetchBtn.textContent = PANSUM_I18N[lang] ? '🔍 ' + PANSUM_I18N[lang].dl_fetch : '🔍 Fetch Video';
      }
    };
  }

  if (startBtn) {
    startBtn.onclick = async () => {
      const url = urlInput ? urlInput.value.trim() : '';
      if (!url) { setDlStatus('Enter a link first.', true); return; }
      const qualityEl = dlSelectedMode === 'video' ? document.getElementById('dl-video-quality') : document.getElementById('dl-audio-quality');
      const quality = qualityEl ? qualityEl.value : 'best';

      startBtn.disabled = true;
      if (progressBox) progressBox.style.display = 'block';
      if (readyBox) readyBox.style.display = 'none';
      if (progressBar) progressBar.style.width = '5%';
      if (progressStatus) progressStatus.textContent = 'Initializing high-speed stream download...';
      if (progressPercent) progressPercent.textContent = '5%';

      try {
        const { job } = await request('/downloader/start', {
          url,
          mode: dlSelectedMode,
          quality
        });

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
              directLink.href = s.download_url || ('/download/' + s.file);
              directLink.download = s.file;
              directLink.textContent = '⬇ Download ' + (s.ext || 'File').toUpperCase() + ' (' + s.size_mb + ' MB)';
            }
            if (sendStudioBtn) {
              if (s.ext === 'mp4' && s.source_id) {
                sendStudioBtn.style.display = 'block';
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
            setDlStatus('Download complete! File is ready on your PC.');
            break;
          }
          await sleep(1000);
        }
      } catch (e) {
        setDlStatus(e.message, true);
      } finally {
        startBtn.disabled = false;
      }
    };
  }
}
