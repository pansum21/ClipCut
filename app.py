from pathlib import Path
import json, subprocess, uuid, threading, shutil
import sys
import time
import os
import compat    # first: PyAV 19 shim and a portable FFmpeg when none is installed
import ytdl      # then: keeps yt-dlp fresh before it is imported, and handles YouTube's bot check
import report    # local error log + "Report a problem"
import encoders  # picks NVENC / VideoToolbox / x264 by what works on this computer
import languages
import yt_dlp
from standalone import attach, source_height, source_format, quality_label
from fastapi import FastAPI, UploadFile, File, HTTPException, Request
from fastapi.responses import HTMLResponse, FileResponse
from fastapi.middleware.cors import CORSMiddleware
import uvicorn
import math
from layouts import CATALOG, geometry, render_graph, text_positions, output_settings
from captions import transcribe, large_v3, write as write_captions, ANIMS, ascii_fold, collapse_repeats
import styling
import brands
import hooks
import curation
import facecam_detect
import cloudbackup
ROOT=Path(__file__).resolve().parent
DATA=Path(os.environ.get('CLIPCUT_DATA_DIR',str(ROOT/'data'))).resolve();DATA.mkdir(parents=True,exist_ok=True)
app=FastAPI()
app.add_middleware(CORSMiddleware, allow_origins=['*'], allow_credentials=False, allow_methods=['*'], allow_headers=['*'])
state={}
import watchdog;watchdog.start(state,report.log_error)      # flags a job that has not moved for 15 minutes and logs where it waits

def _start_retention_cleaner():
 """Automatically prune temporary files (6h) and clips/uploads older than CLIPCUT_RETENTION_HOURS (default 48h) so disk never fills up."""
 retention_h = max(1.0, float(os.environ.get('CLIPCUT_RETENTION_HOURS', '48')))
 temp_h = max(0.5, float(os.environ.get('CLIPCUT_TEMP_HOURS', '6')))
 def _loop():
  while True:
   try:
    now = time.time()
    active_ids = {k for k, v in list(state.items()) if isinstance(v, dict) and v.get('status') in ('running', 'starting', 'recording')}
    active_ids.update(k for k, v in list(globals().get('LIVE', {}).items()) if getattr(v, 'state', {}).get('status') in ('starting', 'recording'))
    for p in list(DATA.iterdir()):
     try:
      name = p.name
      if any(aid in name for aid in active_ids):
       continue
      age_h = (now - p.stat().st_mtime) / 3600.0
      # never prune the cached speech models / huggingface cache, they are expensive to re-download
      if p.is_dir() and name in ('hf', 'cache', 'models', 'data'):
       continue
      is_temp = p.is_dir() or name.startswith(('dl_', 'live_')) or name.endswith(('_bg.png', '_logo.png', '.request.json', '.ass', '.words.json', '.part'))
      limit = temp_h if is_temp else retention_h
      if age_h >= limit:
       if p.is_dir(): shutil.rmtree(p, ignore_errors=True)
       else: p.unlink(missing_ok=True)
     except Exception:
      pass
   except Exception:
    pass
   time.sleep(900)
 threading.Thread(target=_loop, daemon=True).start()

_start_retention_cleaner()
threading.Thread(target=cloudbackup.sweeper,args=(DATA,),daemon=True).start()   # copies any clip the bucket is still missing

@app.get('/cloud/status')
def cloud_status():
 disk = shutil.disk_usage(DATA)
 active = sum(1 for v in list(state.values()) if isinstance(v, dict) and v.get('status') in ('running', 'starting', 'recording'))
 return {'ok': True, 'retention_hours': float(os.environ.get('CLIPCUT_RETENTION_HOURS', '48')), 'active_jobs': active, 'disk_free_gb': round(disk.free / (1024**3), 2), 'backup': cloudbackup.status(DATA)}
def probe(p):
 r=subprocess.run(['ffprobe','-v','error','-show_streams','-show_format','-of','json',str(p)],capture_output=True,text=True,check=True)
 j=json.loads(r.stdout);v=next(x for x in j['streams'] if x['codec_type']=='video')
 return {'w':v['width'],'h':v['height'],'duration':float(j['format']['duration'])}
@app.get('/')
def home():return HTMLResponse((ROOT/'index.html').read_text(encoding='utf-8'))
@app.get('/link-downloader')
@app.get('/downloader.html')
@app.get('/video-trimmer')
def link_downloader_page():return HTMLResponse((ROOT/'downloader.html').read_text(encoding='utf-8'))
@app.get('/robots.txt')
def robots_txt():return FileResponse(ROOT/'robots.txt',media_type='text/plain')
@app.get('/sitemap.xml')
def sitemap_xml():return FileResponse(ROOT/'sitemap.xml',media_type='application/xml')
@app.get('/ads.txt')
def ads_txt():return FileResponse(ROOT/'ads.txt',media_type='text/plain')
@app.get('/llms.txt')
def llms_txt():return FileResponse(ROOT/'llms.txt',media_type='text/plain')
@app.get('/site.webmanifest')
def site_manifest():return FileResponse(ROOT/'site.webmanifest',media_type='application/manifest+json')
@app.get('/humans.txt')
def humans_txt():return FileResponse(ROOT/'humans.txt',media_type='text/plain')
@app.get('/.well-known/security.txt')
@app.get('/security.txt')
def security_txt():return FileResponse(ROOT/'.well-known'/'security.txt',media_type='text/plain')
attach(app,DATA,state,probe)
@app.get('/layouts')
def native_layouts(top:float=.32,aspect:str='vertical',resolution:int=1080):
 try:
  width,height,_=output_settings({'aspect':aspect,'resolution':resolution})
  return [{'id':key,'name':name,'description':description,**geometry(key,top,width,height),**text_positions(key,top,width=width,height=height)} for key,name,description in CATALOG]
 except ValueError as e:raise HTTPException(400,str(e))

@app.post('/upload')
async def upload(file:UploadFile=File(...)):
 id=uuid.uuid4().hex;p=DATA/(id+'.mp4')
 with p.open('wb') as out:
  while b:=await file.read(4*1024*1024):out.write(b)
 try:m=probe(p)
 except Exception:
  p.unlink(missing_ok=True);raise HTTPException(400,'Choose a playable video file.')
 return {'id':id,**m}
@app.get('/upload/state/{upload_id}')
def upload_state(upload_id:str):
 """How many bytes of this upload already reached the disk (0 when it is not here)."""
 clean=''.join(c for c in upload_id if c.isalnum())
 p=DATA/(clean+'.mp4') if clean else None
 return {'id':clean,'bytes':p.stat().st_size if p and p.exists() else 0}
@app.post('/upload/stream')
async def upload_stream(request:Request, name:str='', id:str='', offset:int=0, total:int=0):
 """Raw-body upload: the browser streams the file straight into the data folder in 1 MB chunks.
 No multipart copy, no full file in memory -- a 2 GB file only ever costs a few MB of RAM.
 Bad Wi-Fi? Send the same ?id= with ?offset=<bytes already here> and only the rest is written."""
 clean=''.join(c for c in id if c.isalnum())
 if clean:
  id=clean;p=DATA/(id+'.mp4');have=p.stat().st_size if p.exists() else 0
  if offset!=have:raise HTTPException(409,{'detail':f'Upload continues from byte {have}.','id':id,'offset':have})
  written=have
 else:
  id=uuid.uuid4().hex;p=DATA/(id+'.mp4');written=0
 try:
  with p.open('ab' if clean else 'wb') as out:
   async for chunk in request.stream():
    if chunk:out.write(chunk);written+=len(chunk)
 except Exception:
  p.unlink(missing_ok=True);raise HTTPException(400,'Upload interrupted. Check your connection and try again.')
 if not written:
  p.unlink(missing_ok=True);raise HTTPException(400,'The upload was empty. Pick the video file again.')
 if total and written<total:
  return {'id':id,'name':name[:120],'bytes':written,'partial':True}   # keep the bytes; the rest is on its way
 try:m=probe(p)
 except Exception:
  p.unlink(missing_ok=True);raise HTTPException(400,'Choose a playable video file.')
 return {'id':id,'name':name[:120],'bytes':written,**m}
@app.api_route('/media/{id}', methods=['GET', 'HEAD'])
def media(id:str):
 clean_id = ''.join(c for c in id if c.isalnum() or c in '-_.')
 if not clean_id or '..' in clean_id:raise HTTPException(404)
 for p in [DATA/(clean_id+'.mp4'), DATA/(clean_id+'.mp3'), DATA/clean_id]:
  if p.is_file():
   return FileResponse(p, media_type='audio/mpeg' if p.suffix=='.mp3' else 'video/mp4')
 raise HTTPException(404)

@app.api_route('/download/{file}', methods=['GET', 'HEAD'])
def download_media_file(file:str):
 clean_name=os.path.basename(file)
 p=DATA/clean_name
 if not p.is_file():raise HTTPException(404,'File not found')
 ext=p.suffix.lower()
 media_type='audio/mpeg' if ext=='.mp3' else ('audio/mp4' if ext=='.m4a' else 'video/mp4')
 return FileResponse(p,media_type=media_type,filename=clean_name)
@app.get('/cover/{id}')
def cover_image(id:str):
 """JPEG cover (a frame plus the clip title) for a finished clip."""
 if not id.isalnum():raise HTTPException(404)
 import cover
 from reedit import latest_file,read_record
 try:
  file=latest_file(DATA,id);settings=read_record(DATA,file)['settings']
  path=cover.make(DATA,file,str(settings.get('title') or ''),str(settings.get('hook') or ''),cover.hook_until(settings))
 except HTTPException:raise
 except Exception as e:raise HTTPException(404,'No cover for this clip: '+str(e)[-120:])
 return FileResponse(path,media_type='image/jpeg')
@app.get('/assets/{name}')
def assets(name:str):
 if name == 'pansum_upi_qr.jpg':return FileResponse(ROOT/'assets'/'pansum_upi_qr.jpg',media_type='image/jpeg')
 if name == 'pansum_logo.svg':return FileResponse(ROOT/'assets'/'pansum_logo.svg',media_type='image/svg+xml')
 if (ROOT/'assets'/name).is_file():return FileResponse(ROOT/'assets'/name)
 if name in ('app.js','style.css','extras.js','transcripts.js','vision.js','report.js','firebase-drive.js','downloader-page.js','autopost.js') and (ROOT/name).is_file():return FileResponse(ROOT/name)
 raise HTTPException(404)
@app.get('/text/{id}/{kind}')
def text_file(id:str,kind:str):
 if not id.isalnum() or kind not in ('srt','ass','vtt'):raise HTTPException(404)
 p=DATA/(id+'.'+kind)
 if not p.exists():raise HTTPException(404)
 return FileResponse(p,filename='clipcut-'+id+'.'+kind)
@app.get('/library')
def library():
 records=[]
 groups=app.reedit_groups()
 for f in DATA.glob('*.json'):
  if f.name.endswith(('.state.json','.request.json','.words.json')):continue
  try:
   j=json.loads(f.read_text());result=j.get('result',{})
   if result.get('status')=='done' and not j.get('superseded_by') and (DATA/(f.stem+'.mp4')).exists():
    records.append({'id':f.stem,'title':j.get('settings',{}).get('title') or 'ClipCut clip','created':f.stat().st_mtime,'meta':result.get('meta',{}),'settings':j.get('settings',{}),'srt':bool(result.get('srt')) and (DATA/(f.stem+'.srt')).exists(),'backed_up':bool((result.get('backup') or {}).get('key')),'backup_error':(result.get('backup') or {}).get('error'),**app.reedit_metadata(f.stem,j,groups)})
  except (ValueError,OSError):pass
 return sorted(records,key=lambda j:j['created'],reverse=True)

@app.get('/library/backup')
def library_backup():
 """Download every finished clip (plus its SRT and a manifest) as one ZIP, so clips can be kept
 after the 48h cleanup or after the free host restarts with an empty disk."""
 import tempfile,zipfile
 from starlette.background import BackgroundTask
 clips=library()
 if not clips:raise HTTPException(404,'No finished clips to back up yet.')
 fd,path=tempfile.mkstemp(prefix='clipcut-backup-',suffix='.zip');os.close(fd)
 manifest={'exported':time.strftime('%Y-%m-%dT%H:%M:%SZ',time.gmtime()),'clips':[]}
 try:
  with zipfile.ZipFile(path,'w',zipfile.ZIP_STORED,allowZip64=True) as z:
   for c in clips:
    mp4=DATA/(c['id']+'.mp4')
    if not mp4.exists():continue
    z.write(mp4,'clips/'+c['id']+'.mp4')
    row={'file':c['id']+'.mp4','title':c.get('title'),'created':c.get('created'),'meta':c.get('meta',{}),'settings':{k:v for k,v in (c.get('settings') or {}).items() if k!='words'}}
    srt=DATA/(c['id']+'.srt')
    if srt.exists():z.write(srt,'clips/'+c['id']+'.srt');row['srt']=c['id']+'.srt'
    manifest['clips'].append(row)
   z.writestr('manifest.json',json.dumps(manifest,indent=1,default=str))
 except Exception as e:
  Path(path).unlink(missing_ok=True);raise HTTPException(500,'Could not build the backup: '+str(e)[-200:])
 return FileResponse(path,media_type='application/zip',filename='clipcut-backup-'+time.strftime('%Y%m%d-%H%M')+'.zip',headers={'Cache-Control':'no-store'},background=BackgroundTask(lambda: Path(path).unlink(missing_ok=True)))

@app.post('/cloud/retry')
def cloud_retry():
 return cloudbackup.retry_failed(DATA)

@app.post('/cloud/prune')
def cloud_prune():
 """Delete the oldest off-site copies: everything past BACKUP_S3_KEEP_DAYS (default 30 days),
 and more when the bucket nears its quota. Local clips are never touched."""
 return cloudbackup.prune(DATA)
@app.get('/library/cloud')
def library_cloud():
 """What the off-site bucket holds right now (the uploader keeps a small _index.json there)."""
 return cloudbackup.cloud_list(DATA)

@app.post('/library/restore')
def library_restore(b:dict):
 """Bring one backed-up clip (mp4 + srt + its edit settings) back into the studio's library."""
 try:return cloudbackup.restore(DATA,b.get('id') or b.get('key') or '')
 except ValueError as e:raise HTTPException(400,str(e))

@app.post('/library/delete')
def library_delete(b:dict):
 """Delete one local clip (used after a user has saved it directly to their own Google Drive)."""
 cid=str(b.get('id') or '').strip()
 if not cid or not cid.isalnum():raise HTTPException(400,'Invalid clip id.')
 removed=0
 for ext in ('.mp4','.json','.srt','.vtt','.ass','.cover.jpg','.request.json'):
  p=DATA/(cid+ext)
  if p.is_file():
   try:p.unlink();removed+=1
   except OSError:pass
 return {'ok':True,'id':cid,'removed':removed}

def source_range(b):
 id=str(b.get('id',''))
 if not id.isalnum() or not (DATA/(id+'.mp4')).exists():raise HTTPException(400,'Wait for source download, or upload a video.')
 src=DATA/(id+'.mp4');m=probe(src)
 try:start=float(b.get('start',0));end=float(b.get('end',min(30,m['duration'])))
 except (TypeError,ValueError):raise HTTPException(400,'Invalid time range.')
 if not all(map(math.isfinite,(start,end))) or not 0<=start<end<=m['duration']+.1:raise HTTPException(400,'Check start and end times.')
 if end-start>600:raise HTTPException(400,'Choose a clip shorter than 10 minutes.')
 return id,src,m,start,end

@app.post('/transcribe')
def caption_job(b:dict):
 id,src,m,start,end=source_range(b);job=uuid.uuid4().hex
 state[job]={'status':'running','message':'Starting local captions'}
 language=b.get('language') or None
 if not languages.valid(language):raise HTTPException(400,'Choose Auto, Hinglish or a language from the list.')
 def work():
  try:
   result=transcribe(src,start,end,DATA,lambda msg:state[job].update(message=msg),language)
   state[job]={'status':'done',**result,'source_id':id,'start':start,'end':end}
  except Exception as e:state[job]={'status':'error','error':'Caption generation failed: '+str(e)[-500:]}
 threading.Thread(target=work,daemon=True).start();return {'job':job}

@app.post('/export')
def export(b:dict, job:str='', resumed:bool=False):
 id,src,m,start,end=source_range(b)
 layout=b.get('layout','stack')
 if layout not in {x[0] for x in CATALOG}:raise HTTPException(400,'Choose a valid layout.')
 style=b.get('caption_style','gta')
 if style not in ('gta','bold','clean','hormozi','mrbeast'):raise HTTPException(400,'Choose a valid caption style.')
 if (b.get('caption_anim') or 'highlight') not in ANIMS:raise HTTPException(400,'Choose a valid caption animation.')
 try:
  top=float(b.get('top',.32));position=int(b.get('caption_y',1450))
  if not math.isfinite(top) or not .2<=top<=.5 or not 400<=position<=1750:raise ValueError()
  rects=[]
  for key in ['cam','game']:
   r=b[key];values=[float(r[k]) for k in ('x','y','w','h')]
   if not all(map(math.isfinite,values)) or min(values)<0 or values[2]<.01 or values[3]<.01:raise ValueError()
   x=max(0,min(m['w']-2,int(values[0]*m['w'])));y=max(0,min(m['h']-2,int(values[1]*m['h'])))
   w=max(2,min(m['w']-x,int(values[2]*m['w'])));h=max(2,min(m['h']-y,int(values[3]*m['h'])))
   rects.append((x,y,w,h))
 except (KeyError,ValueError,TypeError,OverflowError):raise HTTPException(400,'Check crop regions, face height and caption position.')
 try:width,height,fps=output_settings(b)
 except (ValueError,TypeError,OverflowError) as e:raise HTTPException(400,str(e))
 if b.get('captions') and 'words' in b:
  try:b={**b,'words':subtitles.validate_words(b['words'],end-start)}
  except (ValueError,KeyError,TypeError,OverflowError) as e:raise HTTPException(400,str(e))
 import camfx
 try:cam_fx=camfx.filter(b)
 except (ValueError,TypeError,OverflowError) as e:raise HTTPException(400,str(e))
 punch_zoom=bool(b.get('punch_zoom'))
 graph=render_graph(layout,rects,top,width,height,cam_fx,punch_zoom=punch_zoom)
 try:brands.appearance(b)
 except (ValueError,TypeError,OverflowError) as e:raise HTTPException(400,str(e))
 try:hooks.settings(b)
 except (ValueError,TypeError,OverflowError) as e:raise HTTPException(400,str(e))
 try:plan=styling.plan(b,DATA)
 except ValueError as e:raise HTTPException(400,str(e))
 job=job or uuid.uuid4().hex;out=DATA/(job+'.mp4');state[job]={'status':'running','message':'Resuming export after a restart' if resumed else 'Preparing export'}
 # the request stays on disk until the mp4 exists, so a restart can pick the same job up again
 req=DATA/(job+'.request.json')
 try:req.write_text(json.dumps({'body':b,'at':time.time()}),encoding='utf-8')
 except OSError:pass
 def work():
  try:
   words=[]
   if b.get('captions',False):
    if isinstance(b.get('words'),list):
     for word in b['words']:
      a=float(word['start']);z=float(word['end']);text=str(word['text'])[:100]
      if math.isfinite(a) and math.isfinite(z) and 0<=a<z<=end-start+.1:words.append({'start':a,'end':z,'text':text})
    else:words=transcribe(src,start,end,DATA,lambda msg:state[job].update(message=msg),b.get('language') or None)['words']
   dur=end-start;g2=graph
   if plan:plan.data=DATA;plan.job=job;g2=plan.graph(graph,src,width,height,dur)
   placement=text_positions(layout,top,position,width,height);hook_y=placement['hook_y'];caption_pos=placement['caption_y'];hook_text=str(b.get('hook',''))
   if plan and plan.template!='none':caption_pos=plan.template_caption_y;hook_text=''
   ass,srt=write_captions(words,style,DATA,job,hook_text,caption_pos,hook_y,width,height,b.get('caption_anim') or 'highlight',b)
   if words:
    (DATA/(job+'.vtt')).write_text(subtitles.write_track(subtitles.parse_track((DATA/srt).read_text(encoding='utf-8'),allow_overlap=True),'vtt',allow_overlap=True),encoding='utf-8')
   if plan:styling.append_ass(DATA/ass,plan,dur)
   fc=g2+f';[base]ass=filename={ass}[v]'
   af,amap=plan.audio(dur) if plan else (None,None)
   if af:fc+=';'+af
   vmap='[v]';fade_af=None
   if hooks.fade_on(b) and dur>1.2:
    fc+=f';[v]fade=t=in:st=0:d=0.25,fade=t=out:st={max(0,dur-0.3):.2f}:d=0.3[vfade]';vmap='[vfade]'
    if not af:fade_af=f'afade=t=in:st=0:d=0.25,afade=t=out:st={max(0,dur-0.3):.2f}:d=0.3'
   state[job].update(message='Rendering vertical clip with '+style+' captions' if words else 'Rendering vertical clip',progress=0.0)
   # ffmpeg writes machine-readable progress to this file, so a long render shows a real
   # percentage and the seconds done instead of a frozen bar (see follow_ffprogress below).
   ffprog=DATA/(job+'.ffprogress');ffprog.unlink(missing_ok=True)
   stop_ffprogress=threading.Event()
   def follow_ffprogress():
    while not stop_ffprogress.wait(.6):
     if state.get(job,{}).get('status')!='running':return
     try:
      lines=ffprog.read_text(encoding='utf-8',errors='ignore').splitlines()
      done_s=next((int(l.split('=',1)[1])/1e6 for l in reversed(lines) if l.startswith('out_time_us=') and l.split('=',1)[1].strip().lstrip('-').isdigit()),None)
      if done_s is None:continue
      done_s=min(float(dur),max(0.0,done_s))
      state[job].update(progress=round(min(.99,done_s/dur),3) if dur else 0,message=f'Rendering clip {done_s:.0f}s / {dur:.0f}s')
     except Exception:pass
   threading.Thread(target=follow_ffprogress,daemon=True).start()
   base=['ffmpeg']+(['-threads','1'] if os.environ.get('CLIPCUT_CLOUD')=='1' else [])+['-progress',str(ffprog),'-nostats','-y','-v','error','-ss',str(start),'-t',str(end-start),'-i',str(src),*(plan.inputs if plan else []),'-filter_complex',fc,'-map',vmap,'-map',amap or '0:a?',*(['-af',fade_af] if fade_af else []),'-t',str(dur),'-c:a','aac','-b:a','160k','-movflags','+faststart']
   if fps:base+=['-r',str(fps),'-fps_mode','cfr']
   target_cq = 18 if int(b.get('resolution', 1080)) >= 1440 else 20
   for encoder in encoders.h264(cq=target_cq,x264_preset='veryfast',nv_preset='p4'):
    # NVIDIA: also decode the source on the GPU (4K VP9/AV1 on the CPU is what pinned it at 100%); retry on the CPU if that fails.
    for hw in ((['-hwaccel','auto'],[]) if encoder[1]!='libx264' and encoder[1]!='h264_videotoolbox' else ([],)):
     r=subprocess.run(base[:4]+hw+base[4:]+encoder+['-pix_fmt','yuv420p',str(out)],capture_output=True,text=True,cwd=str(DATA))
     if r.returncode==0:break
    if r.returncode==0:break
   stop_ffprogress.set()
   if r.returncode:raise RuntimeError(r.stderr[-900:])
   finished={'status':'done','file':job,'meta':probe(out),'encoder':encoder[1],'caption_words':len(words),'srt':f'/text/{job}/srt' if words else None}
   (DATA/(job+'.json')).write_text(json.dumps({'source':id,'settings':{**b,'words':words},'result':finished},indent=2),encoding='utf-8')
   state[job]=finished
   req.unlink(missing_ok=True)
   cloudbackup.backup_async(DATA,job)   # no-op unless BACKUP_S3_* env vars are set
  except Exception as e:state[job]={'status':'error','error':str(e)};req.unlink(missing_ok=True)
 threading.Thread(target=work,daemon=True).start();return {'job':job}
try:LIVE_AUTO_HOURS=max(.25,float(os.environ.get('CLIPCUT_LIVE_AUTO_HOURS','3')))   # unattended creator-watch sessions stop after this many hours
except ValueError:LIVE_AUTO_HOURS=3.0
PAD=4.0         # seconds fetched before a section: yt-dlp cuts on a keyframe, export trims exactly
FAST_OVER=600   # seconds: longer videos go audio-first, short ones are downloaded whole
def _yt(opts):
 return ytdl.YDL({'noplaylist':True,'quiet':True,'no_warnings':True,'socket_timeout':20,'retries':3,'fragment_retries':3,'concurrent_fragment_downloads':8,**opts})
def _dur(p):
 r=subprocess.run(['ffprobe','-v','error','-show_entries','format=duration','-of','csv=p=0',str(p)],capture_output=True,text=True,check=True);return float(r.stdout.strip())

def _pcm(path,start=None,length=None):
 import numpy as np
 cmd=['ffmpeg','-v','error']+(['-ss',f'{max(0,start):.2f}'] if start is not None else [])+(['-t',f'{length:.2f}'] if length else [])+['-i',str(path),'-vn','-ac','1','-ar','8000','-f','s16le','pipe:1']
 return np.frombuffer(subprocess.run(cmd,capture_output=True).stdout,dtype=np.int16).astype('float32')
def section_start(audio_file,section_file,expected):
 """Where the downloaded section really begins in the source (it is cut on a keyframe), found by matching its sound to the audio track."""
 import numpy as np
 needle=_pcm(section_file,0,25)
 if len(needle)<8000*5 or float(np.abs(needle).mean())<20:return expected
 a0=max(0,expected-20);hay=_pcm(audio_file,a0,20+20+len(needle)/8000+2)
 if len(hay)<len(needle):return expected
 size=1<<(len(hay)+len(needle)).bit_length()
 corr=np.fft.irfft(np.fft.rfft(hay,size)*np.conj(np.fft.rfft(needle,size)),size)[:len(hay)-len(needle)+1]
 return a0+int(np.argmax(corr))/8000

def axes(f):
 """Four readable 0-100 axes from the scoring features (None = not measured for this clip)."""
 def mean(keys):
  v=[f[k] for k in keys if f.get(k) is not None]
  return round(100*sum(v)/len(v)) if v else None
 return {'energy':mean(('loud','shout')),'action':mean(('motion','flash','strobe')),'words':mean(('words',)),'ai':mean(('llm',)),'chat':mean(('chat',))}

def ai_found(moments,yt_words,duration):
 """Candidates built from moments the user pasted from a chatbot (see aiparts.py) instead of the local finder."""
 import captions_yt
 out=[]
 for m in moments:
  try:s=float(m['start']);e=float(m['end'])
  except (KeyError,TypeError,ValueError):continue
  if not(math.isfinite(s) and math.isfinite(e)) or not 0<=s<e or s>=duration or e-s>180:continue
  e=min(e,duration);w=captions_yt.window(yt_words,s,e) if yt_words else None
  out.append({'start':s,'end':e,'score':50,'rank':.5,'title':str(m.get('title') or '')[:90],'hook':str(m.get('hook') or '')[:90],'words':w or None,'features':{'llm':.85},'reason':'Picked from your AI answer','language':None})
 if not out:raise RuntimeError('None of the pasted moments fit inside this video.')
 return out,'AI answer'

@app.post('/make')
def make(b:dict):
 """One click. Short video: download, smart highlights, export. Long video (PeakCut-style): download AUDIO only, pick moments from
 audio + transcript, then fetch just those video sections. Clips stream into state[job]['clips']."""
 url,src0=app.clipcut['new_source'](b);save=app.clipcut['save']
 try:
  count=max(1,min(12,int(b.get('count',4))));raw_max=float(b.get('max_len',b.get('length',60)));raw_min=float(b.get('min_len',30))
  if not (math.isfinite(raw_max) and math.isfinite(raw_min)):raise ValueError()
  max_len=max(10,min(180,raw_max));min_len=max(5,min(max_len,raw_min))
 except (TypeError,ValueError,OverflowError):raise HTTPException(400,'Choose a valid clip count and length range.')
 if raw_min>raw_max:raise HTTPException(400,'Minimum clip length is longer than the maximum. Make the minimum smaller or the maximum bigger.')
 moments=b.get('moments')
 if moments is not None:
  if not isinstance(moments,list) or not 1<=len(moments)<=40 or not all(isinstance(m,dict) for m in moments):raise HTTPException(400,'Moments must be a list of 1 to 40 items with start and end.')
  count=min(24,len(moments))
 mode='deep' if b.get('mode')=='deep' else 'fast'
 src_h=source_height(b.get('source_height'))     # how sharp the downloaded source is: 1080p by default, 4K or 720p on request
 profile=b.get('moment_profile','balanced')
 if profile not in curation.PROFILES:raise HTTPException(400,'Choose Balanced, Action or Dialogue moments.')
 try:focus_brief,include_phrases,exclude_phrases=curation.focus_settings(b)
 except ValueError as error:raise HTTPException(400,str(error))
 acc='best' if b.get('accurate')=='best' else 'fast'     # the turbo/"accurate" local model was removed: its captions were worse than YouTube's. Only Best Hindi (large-v3) uses a local model on purpose.
 layout=b.get('layout','blur');style=b.get('caption_style','gta');language=b.get('language') or None
 if not languages.valid(language):raise HTTPException(400,'Choose Auto, Hinglish or a language from the list.')
 from translit import to_hinglish
 top_h=b.get('top');cam=b.get('cam') or {'x':0,'y':0,'w':.25,'h':.3};game=b.get('game') or {'x':.25,'y':0,'w':.75,'h':1}
 job=uuid.uuid4().hex;save(job,{'id':job,'status':'running','stage':'Starting','progress':0,'clips':[],'source':{'url':url}})
 def work():
  began=time.monotonic()
  try:
   from smart import find
   fast=False;title='';yt_words=None;video_lang=''
   if url:
    save(job,{'stage':'Reading video info','progress':.01})
    with _yt({'skip_download':True}) as y:info=y.extract_info(url,download=False)
    if info.get('is_live') or info.get('live_status') in ('is_live','is_upcoming'):
     raise RuntimeError('This stream is live right now. Use the Live clipping panel to clip it while it is on, or wait until it ends and use Make clips on the finished video.')
    video_lang=str(info.get('language') or '')
    fast=float(info.get('duration') or 0)>FAST_OVER and not info.get('is_live') and mode=='fast';title=info.get('title') or ''
    try:
     from captions_yt import from_info
     yt_words=from_info(info);save(job,{'transcript_source':'YouTube captions' if yt_words else 'speech model'})
    except Exception:yt_words=None
   if not url and src0:
    try:
     import transcripts
     yt_words=transcripts.cached_source(DATA,src0,language)
     if yt_words:save(job,{'transcript_source':'Saved full-source transcript'})
    except (OSError,ValueError):pass
   save(job,{'fast_path':fast,'title':title})
   import learn, action
   import vision
   from concurrent.futures import ThreadPoolExecutor as _TP
   W=curation.profile_weights(learn.load_weights(DATA),profile)
   def lowres_section(u,c):
    """A tiny 144p copy of just this candidate, only for looking at the action (motion, flashes, light strobes)."""
    from yt_dlp.utils import download_range_func
    name='lr_'+uuid.uuid4().hex
    with _yt({'format':'worst[ext=mp4]/bv*[height<=240][ext=mp4]/worst','outtmpl':str(DATA/(name+'.%(ext)s')),'merge_output_format':'mp4',
              'download_ranges':download_range_func(None,[(max(0,c['start']),c['end'])])}) as y:y.download([u])
    f=next(x for x in DATA.glob(name+'.*') if x.suffix not in ('.part','.ytdl'))
    return f,0.0
   def choose(pool_clips,locate):
    """Look at the action in the best candidates, re-rank with the learned weights, keep `count`."""
    K=min(len(pool_clips),count*2)
    top=pool_clips[:K];save(job,{'stage':'Checking action in the best moments','progress':.5})
    def one(c):
     tmp=None
     try:
      f,off=locate(c)
      tmp=f if str(f).startswith(str(DATA)) and Path(f).name.startswith('lr_') else None
      c['_act']=action.analyze(f,off,c['end']-c['start'])
      if b.get('vision_review'):
       try:c['visual_review']=vision.review(f,off,c['end']-c['start'],DATA,lambda message:save(job,{'stage':message}))
       except Exception as error:c['visual_error']=str(error)[-160:]
     except Exception as e:c['_act']=None;c['reason']=c.get('reason','')+' (no action check)'
     finally:
      if tmp:Path(tmp).unlink(missing_ok=True)
    with _TP(max_workers=4) as ex:list(ex.map(one,top))
    for key in ('motion','flash','strobe','cuts'):
     vals=[c['_act'][key] for c in top if c.get('_act')]
     if not vals:continue
     lo,hi=min(vals),max(vals)
     for c in top:
      if c.get('_act'):
       v=c['_act'][key];c['features'][key]=round(.5*v+.5*((v-lo)/(hi-lo) if hi>lo else v),3)
    for c in top:
     if c.get('visual_review'):
      try:
       import smart
       observations='\n'.join(frame['description'] for frame in c['visual_review']['frames'])
       judged=smart._judge(c['visual_review']['model'],(c.get('transcript') or '[No speech]')+'\n[Sampled visual observations; uncertain, do not infer unseen events]\n'+observations,focus_brief)
       old=c['features'].get('llm');c['features']['llm']=judged['score']/10 if old is None else .7*old+.3*judged['score']/10
       if focus_brief:c['focus_match']=judged['focus_match']
      except Exception as error:c['visual_error']=str(error)[-160:]
     c['rank']=curation.focus_rank(learn.score(c['features'],W),c.get('focus_match'));c['score']=round(c['rank']*100)
     cues=[n for n,k,t in (('shouting','shout',.6),('loud jump','loud',.6),('exclamations','words',.5),('fast motion','motion',.7),('explosion/flash','flash',.5),('police-light flicker','strobe',.5)) if (c['features'].get(k) or 0)>=t]
     c['reason']=(('Cues: '+', '.join(cues)) if cues else 'Steady energy')+(f" · AI {c['llm']:g}/10" if c.get('llm') else '')
     if c.get('visual_review'):c['reason']+=' · 3 visual frames reviewed'
     elif c.get('visual_error'):c['reason']+=' · visual review unavailable; using transcript/activity'
     c.pop('_act',None)
    top.sort(key=lambda c:-c['rank'])
    return top[:count] if moments else curation.select(top,count,profile)
   sections=None
   if fast:
    def hook(d):
     t=d.get('total_bytes') or d.get('total_bytes_estimate')
     if t and d.get('status')=='downloading':save(job,{'stage':f"Downloading audio {d['downloaded_bytes']/1048576:.0f}/{t/1048576:.0f} MB",'progress':.02+.1*d['downloaded_bytes']/t})
    with _yt({'format':'ba[ext=m4a]/ba/worst','outtmpl':str(DATA/(job+'.audio.%(ext)s')),'progress_hooks':[hook]}) as y:y.download([url])
    p=next(f for f in DATA.glob(job+'.audio.*') if f.suffix not in ('.part','.ytdl'));duration=_dur(p);sid=job
    save(job,{'meta':{'duration':duration},'stage':'Finding moments in audio','progress':.12})
    beat={'live':True,'seen':time.monotonic()}
    def scan_report(f,m):beat['seen']=time.monotonic();save(job,{'stage':m,'progress':.12+.4*f})
    def heartbeat():
     t0=time.monotonic()
     while beat['live']:
      time.sleep(4)
      if beat['live'] and time.monotonic()-beat['seen']>=4:save(job,{'stage':f'Finding moments in audio · working {int(time.monotonic()-t0)}s (long videos take a few minutes)'})
    threading.Thread(target=heartbeat,daemon=True).start()
    try:found,engine=ai_found(moments,yt_words,duration) if moments else find(p,duration,count,max_len,scan_report,language,DATA,min_len,False,yt_words,False,W,False,profile,focus_brief,include_phrases,exclude_phrases)
    finally:beat['live']=False
    found=choose(found,lambda c:lowres_section(url,c))
    if not found:
     save(job,{'status':'done','stage':'No moments matched the transcript filters. Broaden the focus or required phrases.','progress':1,'clips':[],'elapsed_seconds':round(time.monotonic()-began,2)});return
    save(job,{'engine':engine+' (audio-first)','stage':'Fetching only the chosen sections','progress':.58,'candidates':len(found)})
    from concurrent.futures import ThreadPoolExecutor
    from yt_dlp.utils import download_range_func
    def section(i,c):
     name=uuid.uuid4().hex
     for attempt in range(3):     # an FFmpeg crash on one section (seen on some FFmpeg 9.1 builds) must not lose the whole video
      try:
       with _yt({'format':source_format(src_h),'merge_output_format':'mp4','outtmpl':str(DATA/(name+'.%(ext)s')),
                 'download_ranges':download_range_func(None,[(max(0,c['start']-PAD),c['end']+1)])}) as y:y.download([url])
       return name
      except Exception:
       if attempt==2:raise
       time.sleep(3*(attempt+1))
    pool=ThreadPoolExecutor(max_workers=3);sections=[pool.submit(section,i,c) for i,c in enumerate(found)]
   else:
    if url:
     save(job,{'stage':'Downloading source ('+quality_label(src_h)+')','progress':.02});sid,p=app.clipcut['download'](url,job,src_h)
    else:sid,p=src0.stem,src0
    meta=probe(p);duration=meta['duration'];save(job,{'source_id':sid,'meta':meta,'stage':'Finding moments','progress':.1})
    found,engine=ai_found(moments,yt_words,duration) if moments else find(p,duration,count,max_len,lambda f,m:save(job,{'stage':m,'progress':.1+.5*f}),language,DATA,min_len,True,yt_words,mode=='deep',W,False,profile,focus_brief,include_phrases,exclude_phrases)
    found=choose(found,lambda c:(p,c['start']))
    if not found:
     save(job,{'status':'done','stage':'No moments matched the transcript filters. Broaden the focus or required phrases.','progress':1,'clips':[],'elapsed_seconds':round(time.monotonic()-began,2)});return
    save(job,{'engine':engine,'stage':'Rendering clips','progress':.6,'candidates':len(found)})
   done=[];cam_use,game_use,cam_checked=cam,game,not b.get('cam_auto')
   uploader=str((info.get('channel') or info.get('uploader') or '')) if url else ''
   for i,c in enumerate(found):
    base_p=.6+.4*i/len(found);step_p=.4/len(found)   # this clip's slice of the 60-100% band
    if not moments and c.get('transcript') and b.get('hook_enabled') is not False:
     try:
      import smart
      model=smart._model(profile!='action' or mode=='deep')
      if model:
       save(job,{'stage':f'Writing opening heading {i+1}/{len(found)}','progress':round(base_p+step_p*.05,3)})
       c['hook']=smart._heading(model,c['transcript'])
     except Exception:pass
    if sections:
     sid2=sections[i].result();real=section_start(p,DATA/(sid2+'.mp4'),max(0,c['start']-PAD));start=max(0,c['start']-real);end=min(_dur(DATA/(sid2+'.mp4')),start+c['end']-c['start']);words=c.get('words')
    else:sid2=sid;start=c['start'];end=c['end'];words=c.get('words')
    if not cam_checked:
     cam_checked=True
     try:
      fc=facecam_detect.detect(DATA/(sid2+'.mp4'))
      save(job,{'facecam':{k:fc.get(k) for k in ('found','confidence','method','cam','reason')}})
      if fc.get('found'):cam_use,game_use=fc['cam'],fc['game']
     except Exception as e:save(job,{'facecam':{'found':False,'reason':'detection failed: '+str(e)[:80]}})
    lang=language or ('hinglish' if (video_lang.startswith('hi') or c.get('language')=='hi') else None)
    body={'id':sid2,'start':start,'end':end,'layout':layout,'top':(top_h if isinstance(top_h,(int,float)) and .2<=top_h<=.5 else .32),'captions':True,'caption_style':style,'language':language,'hook':(' '.join(to_hinglish(w) for w in c.get('hook','').split()) if lang=='hinglish' else c.get('hook','')),
          'aspect':b.get('aspect','vertical'),'resolution':b.get('resolution',1080),'fps':b.get('fps',0),'title':c.get('title',''),'post_caption':c.get('title',''),'batch_id':job,'source_url':url,'cam':cam_use,'game':game_use,'features':c.get('features'),'weights_used':W,'moment_profile':profile,'focus_brief':focus_brief,'focus_match':c.get('focus_match'),'visual_review':c.get('visual_review')}
    for k in styling.KEYS+brands.KEYS+hooks.KEYS:
     if b.get(k) not in (None,''):body[k]=b[k]
    if b.get('credit_auto') and uploader and not body.get('credit'):body['credit']='Clip: '+uploader[:40]
    if acc!='fast' or not c.get('words'):
     # local speech model: only when you ask for Accurate / Best, or the video has no YouTube captions (local files, Twitch)
     save(job,{'stage':f'Accurate captions {i+1}/{len(found)}','progress':round(base_p+step_p*.25,3)})
     body['words']=transcribe(DATA/(sid2+'.mp4'),start,end,DATA,(lambda m,i=i:save(job,{'stage':f'Accurate captions {i+1}/{len(found)} · {m}'})),lang,(large_v3() if acc=='best' else None))['words']
    else:
     ws=c['words']       # YouTube's own captions: better than a local model on game audio, and no waiting
     if lang=='hinglish':
      ws=collapse_repeats([dict(w,text=ascii_fold(to_hinglish(w['text'])).strip()) for w in ws if str(w.get('text','')).strip()])
      ws=[w for w in ws if w['text']]
     body['words']=ws
     save(job,{'caption_source':'YouTube captions' if url else 'Saved full-source transcript'})
    body['words']=subtitles.clean_words(body.get('words'),end-start)
    ej=export(body)['job']
    while state.get(ej,{}).get('status')=='running':
     sub=state.get(ej) or {};sp=sub.get('progress')
     stage=f'Clip {i+1}/{len(found)} · '+(sub.get('message') or 'rendering')
     if isinstance(sp,(int,float)):save(job,{'stage':stage,'progress':round(base_p+step_p*(.45+.5*min(1.0,max(0.0,sp))),3)})
     else:save(job,{'stage':stage,'progress':round(base_p+step_p*.45,3)})
     time.sleep(.7)
    r=state[ej]
    done.append({'viral':min(99,c['score']),'axes':axes(c.get('features') or {}),'file':ej,'start':c['start'],'end':c['end'],'title':c.get('title') or 'Clip %d'%(i+1),'hook':c.get('hook',''),'score':c['score'],'reason':c.get('reason',''),
                 'error':r.get('error'),'srt':r.get('srt'),'visual_review':c.get('visual_review')})
    save(job,{'clips':list(done),'stage':f'Rendered {i+1}/{len(found)}','progress':.6+.4*(i+1)/len(found)})
   save(job,{'status':'done','stage':'Clips ready','progress':1,'elapsed_seconds':round(time.monotonic()-began,1)})
  except Exception as e:save(job,{'status':'error','error':str(e)[-600:]})
 threading.Thread(target=work,daemon=True).start();return {'job':job}
LIVE={}

def live_render(sess,start,dur,why,chat_feature):
 """Cut the backdated window out of the growing recording, caption it, write a hook, export with the user's layout."""
 import learn,excite
 from translit import to_hinglish
 o=sess.opts;name=uuid.uuid4().hex;out=DATA/(name+'.mp4');T={};_t=time.time()
 def lap(k):
  nonlocal _t;T[k]=round(time.time()-_t,1);_t=time.time()
 for enc in encoders.h264(cq=21,x264_preset='veryfast',nv_preset='p4'):
  r=subprocess.run(['ffmpeg','-y','-v','error','-ss',f'{start:.2f}','-i',str(sess.rec),'-t',f'{dur:.2f}',*enc,'-c:a','aac','-b:a','160k',str(out)],capture_output=True,text=True)
  if r.returncode==0 and out.exists() and out.stat().st_size>10000:break
 else:raise RuntimeError('Could not cut the clip from the recording: '+r.stderr[-150:])
 real=_dur(out);lap('cut')
 lang=o.get('language') or None;want_caps=o.get('captions',True) is not False
 if want_caps:
  res=transcribe(out,0,real,DATA,lambda m:None,('hinglish' if lang=='hinglish' else lang),'base')
  words=res['words']
  if res.get('language')=='hi' and lang in (None,'hinglish'):
   words=[dict(w,text=to_hinglish(w['text'])) for w in words]
 else:words=[]
 text=' '.join(w['text'] for w in words);lap('captions')
 title,hook,llm='Live clip','',None
 try:
  import smart
  m=smart._model()
  if m and len(text.split())>=4:
   sc,t,h=smart._ask(m,text);title,hook,llm=t or title,h,sc/10
 except Exception:pass
 loud=None
 try:
  import numpy as np
  from highlights import _audio
  rms,hf=_audio(out)
  if len(rms)>4:
   base=float(np.median(rms))+1e-4;loud=float(min(1.0,max(0.0,(float(np.percentile(rms,95))/base-1.0)/3.0)))
 except Exception:pass
 hm=o.get('hook_mode','ai');stream_title=str(sess.state.get('title') or '')
 if hm=='title' and stream_title:hook=stream_title[:70]
 elif hm=='custom' and o.get('hook_text'):hook=str(o['hook_text'])[:70]
 feats={'chat':chat_feature,'words':excite.window_score(words,real),'llm':llm,'loud':loud}
 W=learn.load_weights(DATA);viral=min(99,round(100*learn.score(feats,W)))
 body={'id':name,'start':0,'end':real,'layout':o.get('layout','blur'),'captions':want_caps,'caption_style':o.get('caption_style','gta'),'language':None,'hook':hook,
       'aspect':o.get('aspect','vertical'),'resolution':o.get('resolution',1080),'fps':o.get('fps',0),'title':title,'post_caption':title,'cam':o['cam'],'game':o['game'],'top':o.get('top',.32),'words':words,'features':feats,'weights_used':W,'creator':o.get('creator')}
 for k in styling.KEYS+brands.KEYS+hooks.KEYS:
  if o.get(k) not in (None,''):body[k]=o[k]
 lap('score')
 ej=export(body)['job']
 while state.get(ej,{}).get('status')=='running':time.sleep(.3)
 r=state[ej]
 if r.get('error'):raise RuntimeError(r['error'])
 lap('render')
 return {'secs':T,'file':ej,'title':title,'hook':hook,'why':why,'viral':viral,'axes':axes(feats),'at':int(sess.now()),'reason':why,'start':round(start),'end':round(start+real)}

def start_live(target,opts,creator=None,before=24,after=14):
 """Start one live-clipping session (used by the Live panel and by the creator watcher). Only one runs at a time."""
 import live_session
 for s_ in LIVE.values():
  if s_.state['status'] in ('starting','recording'):raise RuntimeError('A live session is already running. Stop it first.')
 sess=live_session.LiveSession(target,DATA,live_render,before,after)
 sess.creator=creator;sess.auto=bool(creator);sess.max_seconds=LIVE_AUTO_HOURS*3600 if creator else None
 sess.opts={'layout':opts.get('layout','blur'),'caption_style':opts.get('caption_style','gta'),'language':opts.get('language') or None,
            'cam':opts.get('cam') or {'x':0,'y':0,'w':.25,'h':.3},'game':opts.get('game') or {'x':.25,'y':0,'w':.75,'h':1},
            'aspect':opts.get('aspect','vertical'),'resolution':opts.get('resolution',1080),'fps':opts.get('fps',0),'top':opts.get('top') if isinstance(opts.get('top'),(int,float)) else .32,'creator':creator,
            'captions':opts.get('captions',True) is not False,'hook_mode':opts.get('hook_mode') if opts.get('hook_mode') in ('ai','title','custom') else 'ai','hook_text':str(opts.get('hook_text') or '')[:70]}
 for k in styling.KEYS+brands.KEYS+hooks.KEYS:
  if opts.get(k) not in (None,''):sess.opts[k]=opts[k]
 LIVE[sess.id]=sess;sess.start();return sess.id

@app.post('/live/start')
def live_start(b:dict):
 import live_session
 try:target=live_session.parse_target(str(b.get('url','')))
 except ValueError as e:raise HTTPException(400,str(e))
 before=max(4,min(60,float(b.get('before',24))));after=max(2,min(40,float(b.get('after',14))))
 try:sid=start_live(target,b,None,before,after)
 except RuntimeError as e:raise HTTPException(400,str(e))
 return {'live':sid}

@app.get('/live-active')
def live_active():
 """The running live session, if any, so the page can re-attach to it after a reload."""
 for s_ in LIVE.values():
  if s_.state['status'] in ('starting','recording'):return {'live':s_.id}
 return {'live':None}

@app.get('/live/{lid}')
def live_state(lid:str):
 if lid not in LIVE:raise HTTPException(404,'Live session not found (the app was restarted).')
 return LIVE[lid].state

@app.post('/live/{lid}/clip-now')
def live_clip_now(lid:str,b:dict=None):
 if lid not in LIVE:raise HTTPException(404,'Live session not found.')
 try:secs=max(5,min(60,int((b or {}).get('seconds',30))))
 except (TypeError,ValueError):raise HTTPException(400,'seconds must be a number.')
 try:LIVE[lid].clip_now(secs)
 except RuntimeError as e:raise HTTPException(400,str(e))
 return {'ok':True}

@app.post('/live/{lid}/stop')
def live_stop(lid:str):
 if lid not in LIVE:raise HTTPException(404,'Live session not found.')
 LIVE[lid].stop();return {'ok':True}

@app.get('/supporters')
def supporters():
 """Names shown under 'Our supporters' (supporters.json). Only plain short text is served; add a person only with their OK."""
 try:raw=json.loads((ROOT/'supporters.json').read_text(encoding='utf-8')).get('supporters',[])
 except (OSError,ValueError,AttributeError):raw=[]
 out=[]
 for r in raw if isinstance(raw,list) else []:
  if not isinstance(r,dict):continue
  name=' '.join(str(r.get('name') or '').split())[:40]
  if not name:continue
  amount=' '.join(str(r.get('amount') or '').split())[:14]
  out.append({'name':name,'amount':amount})
 return {'supporters':out[:300]}

@app.get('/donate')
def donate():
 return {
     'upi_id': 'pandeysumit21@sbi',
     'upi_name': 'SUMIT KUMAR PANDEY',
     'qr_image': '/assets/pansum_upi_qr.jpg',
     'upi_intent': 'upi://pay?pa=pandeysumit21@sbi&pn=SUMIT%20KUMAR%20PANDEY&cu=INR',
     'dodo_payments': 'https://dodo.pe/pansum-clipper',
     'instagram': 'https://www.instagram.com/PANDEY_SUMIT21/',
     'github': 'https://github.com/pansum21/PANSUM-ClipCut',
     'razorpay': 'https://dodo.pe/pansum-clipper'
 }

@app.post('/feedback')
def feedback(b:dict):
 """A star rating (1-5) for a finished clip. Stored locally; the scoring weights are refitted from the ratings (learn.py)."""
 import learn
 file=str(b.get('file',''))
 try:rating=int(b.get('rating',0))
 except (TypeError,ValueError):rating=0
 if not file.isalnum() or not 1<=rating<=5:raise HTTPException(400,'Choose 1 to 5 stars for a finished clip.')
 f=DATA/(file+'.json')
 if not f.exists():raise HTTPException(404,'Clip not found.')
 m=json.loads(f.read_text(encoding='utf-8')).get('settings',{})
 if not m.get('features'):raise HTTPException(400,'This clip has no scoring data (made before ratings existed).')
 try:return learn.record(DATA,file,rating,m['features'],{'layout':m.get('layout'),'style':m.get('caption_style')})
 except ValueError as error:raise HTTPException(400,str(error))

@app.get('/feedback/summary')
def feedback_summary():
 import learn
 return learn.refit(DATA)

REQUEST_SUFFIX='.request.json'

def resume_export(job:str)->bool:
 """A free instance restarts often. While the mp4 is missing the request file is still on
 disk, so the same job is re-run under the same id and a polling page never sees an error."""
 job=''.join(c for c in str(job) if c.isalnum())
 if not job:return False
 if state.get(job,{}).get('status')=='running':return True
 path=DATA/(job+REQUEST_SUFFIX)
 if not path.exists():return False
 try:body=(json.loads(path.read_text(encoding='utf-8')) or {}).get('body') or {}
 except (OSError,ValueError):return False
 if not isinstance(body,dict) or not body:return False
 state[job]={'status':'running','message':'Resuming export after a restart','progress':0.0,'resumed':True}
 def run():
  try:export(body,job,resumed=True)
  except Exception as e:state[job]={'status':'error','error':str(e)[:500]};path.unlink(missing_ok=True)
 threading.Thread(target=run,daemon=True).start();return True

def _resume_pending(delay=12.0):
 """Called once at boot: re-queue anything the previous process left half-rendered."""
 try:
  time.sleep(delay)
  for path in DATA.glob('*'+REQUEST_SUFFIX):
   job=path.name[:-len(REQUEST_SUFFIX)]
   mp4=DATA/(job+'.mp4')
   if mp4.exists() and mp4.stat().st_mtime>=path.stat().st_mtime:path.unlink(missing_ok=True);continue
   report.log_error('resume',job)
   resume_export(job)
 except Exception:pass

if os.environ.get('CLIPCUT_RESUME','1')!='0':threading.Thread(target=_resume_pending,daemon=True).start()

@app.get('/make/{job}')
def make_status(job:str):
 if job not in state and not resume_export(job):raise HTTPException(404,'Job unavailable after restart. Please retry.')
 row=report.note_job_error(state[job])
 if isinstance(row,dict) and isinstance(row.get('progress'),(int,float)):row={**row,'percent':round(100*row['progress'])}
 return row
@app.get('/status/{id}')
def status(id:str):
 if id not in state and resume_export(id):return report.note_job_error(state[id])
 return report.note_job_error(state.get(id,{'status':'error','error':'Server restarted. Paste the link again to retry.'}))

# ---- Report a problem (all user-triggered; see report.py)
@app.get('/report/info')
def report_info(note:str=''):
 return {'diagnostics':report.diagnostics(note),'issue_url':report.issue_url(note),'can_send':bool(report.report_url())}
@app.get('/report/download')
def report_download(note:str=''):
 from fastapi.responses import PlainTextResponse
 return PlainTextResponse(report.diagnostics(note,errors=40),headers={'Content-Disposition':'attachment; filename="clipcut-diagnostics.txt"'})
@app.post('/report/send')
def report_send(b:dict):
 if b.get('consent') is not True:raise HTTPException(400,'Tick the box to allow sending first.')
 ok,message=report.send(str(b.get('note') or '')[:600])
 return {'ok':ok,'message':message}
@app.post('/report/log')
def report_log(b:dict):
 """The page reports errors it caught itself (a request that failed)."""
 report.log_error(str(b.get('stage') or 'page')[:80],str(b.get('error') or '')[:700]);return {'ok':True}
@app.get('/readiness')
def readiness():
 """One-line health of everything ClipCut needs, each with a plain fix, shown at the top of the page."""
 import compat,ytdl,encoders,smart
 items=[]
 def add(key,label,ok,detail,fix=''):items.append({'key':key,'label':label,'ok':bool(ok),'detail':detail,'fix':fix})
 add('ffmpeg','FFmpeg',compat.ffmpeg_ready(),'found' if compat.ffmpeg_ready() else 'not found','Run ClipCut-Setup.bat again, or install it with: winget install Gyan.FFmpeg')
 try:enc=encoders.describe()
 except Exception:enc='libx264'
 add('encoder','Encoder',True,{'h264_nvenc':'NVIDIA GPU','h264_amf':'AMD GPU','h264_qsv':'Intel GPU','h264_videotoolbox':'Apple GPU'}.get(enc,'CPU'))
 runtimes=sorted(ytdl.js_runtimes())
 add('youtube','YouTube',bool(runtimes),'JS runtime: '+', '.join(runtimes) if runtimes else 'no JS runtime','Install Deno (winget install DenoLand.Deno) so YouTube shows every quality, then restart ClipCut.')
 model=smart._model(False)
 add('ai','AI model',bool(model),(model[6:]+' (cloud)') if model and model.startswith('cloud:') else (model or 'Ollama not running (optional)'),'Optional: install Ollama and run: ollama pull llama3.2:3b for smarter titles and moment picking.')
 try:free=shutil.disk_usage(DATA).free/1024**3
 except Exception:free=0
 add('disk','Disk',free>=5,f'{free:.0f} GB free','Free some disk space (clips and downloads need several GB).')
 return {'items':items,'ok':all(i['ok'] for i in items if i['key'] in ('ffmpeg','disk'))}

@app.get('/llm/settings')
def llm_settings_get():
 import llm
 return llm.public()
@app.post('/llm/settings')
def llm_settings_set(b:dict):
 """Cloud AI on/off, provider address, model and key. The key is stored in data/llm.json and never sent back to the page."""
 import llm
 try:return llm.save(bool(b.get('enabled')),b.get('base_url'),b.get('model'),b.get('api_key'))
 except ValueError as e:raise HTTPException(400,str(e))
@app.post('/llm/forget-key')
def llm_forget_key():
 import llm
 llm.clear_key();return llm.public()
@app.post('/llm/test')
def llm_test():
 import llm
 return llm.test()

@app.get('/ytdl/settings')
def ytdl_settings_get():
 import ytdl
 browser,cookie_file,proxy,po_token=ytdl._config()
 return {'cookies_browser':browser,'cookie_file':bool(Path(cookie_file).is_file()),'proxy':proxy,'po_token':po_token,'js_runtime':sorted(ytdl.js_runtimes())}
@app.post('/ytdl/settings')
def ytdl_settings_set(b:dict):
 """Which browser's YouTube login to borrow when YouTube shows its bot check ('' turns it off)."""
 import ytdl
 browser=str(b.get('cookies_browser') or '').strip().lower()
 if browser not in ('','chrome','edge','firefox','brave','opera','vivaldi','chromium'):raise HTTPException(400,'Choose Chrome, Edge, Firefox, Brave, Opera or Vivaldi.')
 path=ytdl.DATA/'ytdl.json'
 try:cfg=json.loads(path.read_text(encoding='utf-8'))
 except (OSError,ValueError):cfg={}
 if browser:cfg['cookies_browser']=browser
 else:cfg.pop('cookies_browser',None)
 proxy=str(b.get('proxy') or '').strip()
 if proxy:cfg['proxy']=proxy
 else:cfg.pop('proxy',None)
 po_token=str(b.get('po_token') or '').strip()
 if po_token:cfg['po_token']=po_token
 else:cfg.pop('po_token',None)
 ytdl.DATA.mkdir(parents=True,exist_ok=True);path.write_text(json.dumps(cfg),encoding='utf-8')
 return {'ok':True,'cookies_browser':browser,'proxy':bool(proxy),'po_token':bool(po_token)}
@app.post('/ytdl/cookies')
def ytdl_cookies_set(b:dict):
 """Accept Netscape cookies.txt or JSON cookie exports and save normalized Netscape format as data/youtube_cookies.txt."""
 import ytdl
 raw=str(b.get('cookies') or '')
 try:normalized=ytdl.normalize_cookies_to_netscape(raw)
 except ValueError as e:raise HTTPException(400,str(e))
 ytdl.DATA.mkdir(parents=True,exist_ok=True)
 (ytdl.DATA/'youtube_cookies.txt').write_text(normalized,encoding='utf-8')
 return {'ok':True,'saved':True}

@app.get('/update/status')
def update_status():
 import updater
 busy=any(row.get('status') in ('running','queued','starting','recording') for row in list(state.values()))
 return updater.status(ROOT,busy)
@app.post('/update/apply')
def update_apply():
 return {'ok':True,'message':'PANSUM ClipCut is managed locally.'}

@app.get('/runtime')
def runtime():
 return {'active':[{'id':job,'status':row.get('status'),'stage':row.get('stage') or row.get('message','')} for job,row in list(state.items()) if row.get('status') in ('running','queued','starting','recording')]}

def _format_dur(s):
 s=int(round(s or 0))
 m,sec=divmod(s,60)
 h,m=divmod(m,60)
 return f"{h}:{m:02d}:{sec:02d}" if h else f"{m}:{sec:02d}"

def _youtube_fast_info(url: str, note: str = ''):
 import html as _html, json as _json, re as _re, urllib.parse as _up, urllib.request as _ur
 yt_m = _re.search(r'(?:youtu\.be/|youtube\.com/(?:watch\?(?:.*&)?v=|live/|shorts/|embed/))([A-Za-z0-9_-]{11})', url)
 if not yt_m:
  return None
 yt_id = yt_m.group(1)
 is_live_hint = '/live/' in url
 title = ''
 uploader = ''
 thumb = f'https://i.ytimg.com/vi/{yt_id}/hqdefault.jpg'
 dur = 0.0
 view_count = None
 try:
  oe_url = 'https://www.youtube.com/oembed?url=' + _up.quote(f'https://www.youtube.com/watch?v={yt_id}', safe='') + '&format=json'
  req = _ur.Request(oe_url, headers={'User-Agent': 'Mozilla/5.0'})
  with _ur.urlopen(req, timeout=5) as resp:
   oe = _json.loads(resp.read().decode('utf-8'))
  title = (oe.get('title') or '').strip()
  if not title and oe.get('html'):
   im = _re.search(r'title="([^"]+)"', str(oe.get('html')))
   if im:
    title = _html.unescape(im.group(1)).strip()
  uploader = (oe.get('author_name') or '').strip()
  thumb = oe.get('thumbnail_url') or thumb
 except Exception:
  pass
 try:
  wreq = _ur.Request(f'https://www.youtube.com/watch?v={yt_id}', headers={'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36', 'Accept-Language': 'en-US,en;q=0.9'})
  with _ur.urlopen(wreq, timeout=5) as wresp:
   whtml = wresp.read(900000).decode('utf-8', 'ignore')
  lm = _re.search(r'"isLive(?:Now)?"\s*:\s*(true|false)', whtml)
  if lm:
   is_live_hint = lm.group(1) == 'true'
  dm = _re.search(r'"lengthSeconds"\s*:\s*"(\d+)"', whtml)
  if dm:
   dur = float(dm.group(1))
  vm = _re.search(r'"viewCount"\s*:\s*"(\d+)"', whtml)
  if vm:
   view_count = int(vm.group(1))
  if not title:
   tm = _re.search(r'<meta\s+name="title"\s+content="([^"]+)"', whtml, _re.I) or _re.search(r'<title>([^<]+)</title>', whtml, _re.I)
   if tm:
    title = _html.unescape(_re.sub(r'\s*-\s*YouTube\s*$', '', tm.group(1), flags=_re.I)).strip()
  if not uploader:
   cm = _re.search(r'"ownerChannelName"\s*:\s*"([^"]+)"', whtml)
   if cm:
    uploader = _html.unescape(cm.group(1)).strip()
 except Exception:
  pass
 if title or uploader:
  res = {
   'ok': True,
   'title': title or 'YouTube Video',
   'thumbnail': thumb,
   'duration': 0 if is_live_hint else dur,
   'duration_formatted': '🔴 LIVE' if is_live_hint else (_format_dur(dur) if dur else '–'),
   'is_live': is_live_hint,
   'uploader': uploader or 'YouTube Creator',
   'view_count': view_count,
   'resolutions': [720, 480, 360] if is_live_hint else [1080, 720, 480, 360],
   'embed_url': f'https://www.youtube.com/embed/{yt_id}?rel=0',
   'url': url
  }
  if note:
   res['note'] = note[:140]
  return res
 return None

@app.post('/downloader/info')
def downloader_info(b: dict):
 url = str(b.get('url') or '').strip()
 if not url:raise HTTPException(400, 'Enter a video URL.')
 is_cloud = os.environ.get('CLIPCUT_CLOUD') == '1'
 if is_cloud:
  _, cookie_file, proxy, _ = ytdl._config()
  if not proxy and not ytdl._valid_cookie_file(cookie_file):
   fast = _youtube_fast_info(url)
   if fast:
    return fast
 try:
  with _yt({'skip_download': True, 'socket_timeout': 8, 'cloud_fast': is_cloud}) as y:
   info = y.extract_info(url, download=False)
  dur = float(info.get('duration') or 0)
  is_live = bool(info.get('is_live'))
  formats = info.get('formats') or []
  heights = sorted({int(f['height']) for f in formats if f.get('height') and f['height'] >= 240}, reverse=True)
  embed_url = ''
  ext_key = str(info.get('extractor_key') or '').lower()
  vid_id = str(info.get('id') or '')
  if 'youtube' in ext_key and vid_id:
   embed_url = f'https://www.youtube.com/embed/{vid_id}?rel=0'
  elif 'twitch' in ext_key and vid_id:
   if vid_id.startswith('v') and vid_id[1:].isdigit():
    embed_url = f'https://player.twitch.tv/?video={vid_id[1:]}&parent=127.0.0.1&autoplay=false'
   else:
    embed_url = f'https://player.twitch.tv/?channel={vid_id}&parent=127.0.0.1&autoplay=false'
  return {
   'ok': True,
   'title': info.get('title') or 'Untitled Video',
   'thumbnail': info.get('thumbnail') or '',
   'duration': 0 if is_live else dur,
   'duration_formatted': '🔴 LIVE' if is_live else (_format_dur(dur) if dur else '–'),
   'is_live': is_live,
   'uploader': info.get('uploader') or info.get('channel') or '',
   'view_count': info.get('view_count'),
   'resolutions': heights or [1080, 720, 480, 360],
   'embed_url': embed_url,
   'url': url
  }
 except Exception as e:
  fast = _youtube_fast_info(url, note=str(e)[:140])
  if fast:
   return fast
  raise HTTPException(400, f'Could not read link info: {str(e)[:180]}')

@app.post('/downloader/start')
def downloader_start(b: dict):
 url = str(b.get('url') or '').strip()
 source_id = ''.join(c for c in str(b.get('source_id') or '') if c.isalnum())
 if not url and not source_id:raise HTTPException(400, 'Enter a valid video URL or choose a local video file.')
 if source_id and not (DATA / f'{source_id}.mp4').is_file():raise HTTPException(404, 'Uploaded source video not found.')
 mode = b.get('mode', 'video') # 'video' or 'audio'
 quality = str(b.get('quality') or ('1080' if mode == 'video' else '320')).strip()
 try: t_start = float(b.get('start')) if b.get('start') is not None else None
 except (TypeError, ValueError): t_start = None
 try: t_end = float(b.get('end')) if b.get('end') is not None else None
 except (TypeError, ValueError): t_end = None
 if (t_start is not None or t_end is not None) and (t_start is None or t_end is None or t_end <= t_start):
  raise HTTPException(400, 'Invalid trim range. End time must be greater than Start time.')
 job = uuid.uuid4().hex
 state[job] = {'status': 'running', 'stage': 'Starting trim...' if source_id else 'Starting download...', 'progress': 0.05, 'mode': mode, 'quality': quality}
 
 def dl_worker():
  try:
   if source_id:
    src_mp4 = DATA / f'{source_id}.mp4'
    ext = 'mp3' if mode == 'audio' else 'mp4'
    out_file = DATA / f'dl_{job}.{ext}'
    state[job].update(progress=0.35, stage='Trimming video cleanly with FFmpeg...')
    in_seek = ['-ss', f'{max(0.0, t_start):.3f}'] if (t_start is not None and t_end is not None) else []
    dur_args = ['-t', f'{max(0.1, t_end - max(0.0, t_start)):.3f}'] if (t_start is not None and t_end is not None) else []
    if mode == 'audio':
     br = quality if quality in ('320', '256', '192', '128') else '320'
     cmd = ['ffmpeg', '-y', '-hide_banner', '-loglevel', 'error', *in_seek, '-i', str(src_mp4), *dur_args, '-vn', '-c:a', 'libmp3lame', '-b:a', f'{br}k', str(out_file)]
     subprocess.run(cmd, check=True)
    else:
     fast_cmd = ['ffmpeg', '-y', '-hide_banner', '-loglevel', 'error', *in_seek, '-i', str(src_mp4), *dur_args, '-c', 'copy', '-avoid_negative_ts', 'make_zero', '-movflags', '+faststart', str(out_file)]
     fast_res = subprocess.run(fast_cmd, capture_output=True, text=True)
     if fast_res.returncode != 0 or not out_file.is_file() or out_file.stat().st_size < 1024:
      th = '1' if os.environ.get('CLIPCUT_CLOUD') == '1' else '2'
      enc_cmd = ['ffmpeg', '-y', '-hide_banner', '-loglevel', 'error', *in_seek, '-i', str(src_mp4), *dur_args, '-threads', th, '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '22', '-c:a', 'aac', '-movflags', '+faststart', str(out_file)]
      subprocess.run(enc_cmd, check=True)
    info = {'title': 'Trimmed ClipCut Video', 'duration': (t_end - max(0.0, t_start)) if (t_start is not None and t_end is not None) else probe(out_file).get('duration', 0)}
   else:
    def phook(d):
     if d.get('status') == 'downloading':
      tot = d.get('total_bytes') or d.get('total_bytes_estimate') or 0
      cur = d.get('downloaded_bytes') or 0
      if tot > 0:
       p = min(0.92, 0.05 + 0.85 * (cur / tot))
       state[job].update(progress=round(p, 2), stage=f"Downloading {round(cur/1048576, 1)}MB / {round(tot/1048576, 1)}MB")
     elif d.get('status') == 'finished':
      state[job].update(progress=0.95, stage='Converting / Finalizing media file...')

    if mode == 'audio':
     opts = {
      'format': 'ba/b',
      'outtmpl': str(DATA / f'dl_{job}.%(ext)s'),
      'postprocessors': [{'key': 'FFmpegExtractAudio', 'preferredcodec': 'mp3', 'preferredquality': quality if quality in ('320','256','192','128') else '320'}],
      'progress_hooks': [phook]
     }
     if t_start is not None and t_end is not None:
      try:
       from yt_dlp.utils import download_range_func
       opts['download_ranges'] = download_range_func(None, [(max(0.0, t_start), t_end)])
      except Exception: pass
    else:
     if quality == 'best':
      f_spec = 'bv*[ext=mp4]+ba[ext=m4a]/b[ext=mp4]/best'
     else:
      try:qh = int(quality)
      except ValueError:qh = 1080
      f_spec = f'bv*[height<={qh}][ext=mp4]+ba[ext=m4a]/b[height<={qh}][ext=mp4]/best'
     opts = {
      'format': f_spec,
      'outtmpl': str(DATA / f'dl_{job}.%(ext)s'),
      'merge_output_format': 'mp4',
      'progress_hooks': [phook]
     }
    if t_start is not None and t_end is not None:
     try:
      from yt_dlp.utils import download_range_func
      opts['download_ranges'] = download_range_func(None, [(max(0.0, t_start), t_end)])
     except Exception: pass
    if os.environ.get('CLIPCUT_CLOUD') == '1':
     opts.update({'socket_timeout': 10, 'retries': 1, 'cloud_fast': True})
    with _yt(opts) as y:
     info = y.extract_info(url, download=True)
    ext = 'mp3' if mode == 'audio' else 'mp4'
    out_file = DATA / f'dl_{job}.{ext}'
    if not out_file.exists():
     cands = list(DATA.glob(f'dl_{job}.*'))
     if cands:
      out_file = cands[0]
      ext = out_file.suffix.replace('.', '')
     else:raise RuntimeError('Output file not found.')
   title = info.get('title') or 'Downloaded Media'
   size_b = out_file.stat().st_size
   if ext == 'mp4':
    src_link = DATA / f'{job}.mp4'
    if not src_link.exists():
     try:shutil.copyfile(out_file, src_link)
     except Exception:pass
   state[job].update(
    status='done', progress=1.0, stage='Ready!', file=out_file.name,
    title=title, size_mb=round(size_b / (1024 * 1024), 2),
    download_url=f'/download/{out_file.name}', ext=ext,
    source_id=job if ext == 'mp4' else None,
    duration=float(info.get('duration') or 0)
   )
  except Exception as e:
   state[job].update(status='error', error=str(e)[:250])

 threading.Thread(target=dl_worker, daemon=True).start()
 return {'job': job}

batch_state = {}

@app.post('/downloader/batch-start')
def downloader_batch_start(b: dict):
 urls = [u.strip() for u in b.get('urls', []) if u.strip()]
 if not urls:
  raw_text = str(b.get('text') or '').strip()
  urls = [line.strip() for line in raw_text.splitlines() if line.strip() and ('http://' in line or 'https://' in line)]
 if not urls:
  raise HTTPException(400, 'Enter at least one video URL.')
 mode = b.get('mode', 'video')
 quality = str(b.get('quality') or ('1080' if mode == 'video' else '320')).strip()
 batch_id = 'batch_' + uuid.uuid4().hex[:10]
 items = []
 for u in urls[:20]:
  item_job = uuid.uuid4().hex
  state[item_job] = {'status': 'queued', 'stage': 'Queued in batch...', 'progress': 0.0, 'mode': mode, 'quality': quality, 'url': u}
  items.append({'job': item_job, 'url': u})

 batch_state[batch_id] = {'batch_id': batch_id, 'status': 'running', 'mode': mode, 'quality': quality, 'total': len(items), 'items': items}

 def batch_worker():
  for it in items:
   j = it['job']
   u = it['url']
   try:
    state[j].update(status='running', stage='Starting download...', progress=0.05)
    def phook(d):
     if d.get('status') == 'downloading':
      tot = d.get('total_bytes') or d.get('total_bytes_estimate') or 0
      cur = d.get('downloaded_bytes') or 0
      if tot > 0:
       p = min(0.92, 0.05 + 0.85 * (cur / tot))
       state[j].update(progress=round(p, 2), stage=f"Downloading {round(cur/1048576, 1)}MB / {round(tot/1048576, 1)}MB")
     elif d.get('status') == 'finished':
      state[j].update(progress=0.95, stage='Converting / Finalizing...')
    if mode == 'audio':
     opts = {
      'format': 'ba/b',
      'outtmpl': str(DATA / f'dl_{j}.%(ext)s'),
      'postprocessors': [{'key': 'FFmpegExtractAudio', 'preferredcodec': 'mp3', 'preferredquality': quality if quality in ('320','256','192','128') else '320'}],
      'progress_hooks': [phook], 'quiet': True
     }
    else:
     if quality == 'best':
      f_spec = 'bv*[ext=mp4]+ba[ext=m4a]/b[ext=mp4]/best'
     else:
      try: qh = int(quality)
      except ValueError: qh = 1080
      f_spec = f'bv*[height<={qh}][ext=mp4]+ba[ext=m4a]/b[height<={qh}][ext=mp4]/best'
     opts = {
      'format': f_spec,
      'outtmpl': str(DATA / f'dl_{j}.%(ext)s'),
      'merge_output_format': 'mp4',
      'progress_hooks': [phook], 'quiet': True
     }
    with _yt(opts) as y:
     info = y.extract_info(u, download=True)
    ext = 'mp3' if mode == 'audio' else 'mp4'
    out_file = DATA / f'dl_{j}.{ext}'
    if not out_file.exists():
     cands = list(DATA.glob(f'dl_{j}.*'))
     if cands:
      out_file = cands[0]
      ext = out_file.suffix.replace('.', '')
     else: raise RuntimeError('Output file not found.')
    title = info.get('title') or 'Downloaded Media'
    size_b = out_file.stat().st_size
    state[j].update(
     status='done', progress=1.0, stage='Ready!', file=out_file.name,
     title=title, size_mb=round(size_b / (1024 * 1024), 2),
     download_url=f'/download/{out_file.name}', ext=ext,
     duration=float(info.get('duration') or 0)
    )
   except Exception as e:
    state[j].update(status='error', error=str(e)[:180])
  batch_state[batch_id]['status'] = 'done'

 threading.Thread(target=batch_worker, daemon=True).start()
 return {'ok': True, 'batch_id': batch_id, 'jobs': items}

@app.get('/downloader/batch-status/{batch_id}')
def downloader_batch_status(batch_id: str):
 b = batch_state.get(batch_id)
 if not b: raise HTTPException(404, 'Batch not found.')
 job_statuses = []
 for it in b['items']:
  j = it['job']
  s = state.get(j, {})
  job_statuses.append({
   'job': j,
   'url': it['url'],
   'status': s.get('status', 'queued'),
   'stage': s.get('stage', ''),
   'progress': s.get('progress', 0.0),
   'title': s.get('title', ''),
   'size_mb': s.get('size_mb', 0),
   'download_url': s.get('download_url', ''),
   'ext': s.get('ext', ''),
   'error': s.get('error', '')
  })
 return {
  'batch_id': batch_id,
  'status': b['status'],
  'total': b['total'],
  'completed': sum(1 for x in job_statuses if x['status'] in ('done', 'error')),
  'items': job_statuses
 }

@app.post('/normal-clipcut/start')
def normal_clipcut_start(b: dict):
 sid = str(b.get('source_id') or '').strip()
 url = str(b.get('url') or '').strip()
 use_sample = bool(b.get('use_sample'))
 src_path = None

 if use_sample or (not sid and not url):
  cand = DATA / '2e766f31dc71458c94ca728797a3890c.mp4'
  if not cand.exists():
   mp4s = list(DATA.glob('*.mp4'))
   if mp4s: cand = mp4s[0]
   else: raise HTTPException(400, 'No video found. Please upload or paste a link.')
  src_path = cand
  sid = cand.stem
 elif sid:
  src_path = DATA / f'{sid}.mp4'
  if not src_path.exists(): raise HTTPException(400, f'Source video {sid} not found.')

 mode = b.get('mode', 'interval')
 interval = max(5, min(600, float(b.get('interval', 30))))
 aspect = b.get('aspect', '9:16')
 subtitles_on = bool(b.get('subtitles', False))
 show_part_label = bool(b.get('show_part_label', mode == 'interval'))
 caption_style = str(b.get('caption_style', 'hormozi')).lower()
 if caption_style not in ('gta', 'bold', 'hormozi', 'mrbeast', 'clean'): caption_style = 'hormozi'
 max_count = max(1, min(30, int(b.get('count', 12))))
 def _parse_start(v):
  if v is None or v == '': return 0.0
  try: return max(0.0, float(v))
  except Exception: pass
  parts = [p for p in str(v).strip().split(':') if p]
  try:
   nums = [float(p) for p in parts]
   if len(nums) == 2: return max(0.0, nums[0] * 60 + nums[1])
   if len(nums) == 3: return max(0.0, nums[0] * 3600 + nums[1] * 60 + nums[2])
  except Exception: pass
  return 0.0
 start_at = _parse_start(b.get('start_at'))

 parent_job = uuid.uuid4().hex
 state[parent_job] = {'status': 'running', 'stage': 'Preparing Video ClipCut...', 'progress': 0.05, 'clips': []}

 def _save_data_img(raw_val, suffix):
  if not raw_val or not isinstance(raw_val, str) or ',' not in raw_val: return None
  try:
   import base64
   head, b64 = raw_val.split(',', 1)
   if 'image/' not in head: return None
   p = DATA / f'{parent_job}_{suffix}.png'
   p.write_bytes(base64.b64decode(b64))
   return p
  except Exception:
   return None

 bg_img_path = _save_data_img(b.get('bg_image'), 'bg')
 logo_img_path = _save_data_img(b.get('logo_image'), 'logo')
 logo_pos = str(b.get('logo_pos') or 'tr').lower()
 music_track = str(b.get('music_track') or '').strip().lower()
 if music_track not in ('lofi', 'phonk', 'ambient'):
  music_track = ''

 def _ensure_preset_music(kind):
  import wave, numpy as np
  d = DATA / 'assets'
  d.mkdir(parents=True, exist_ok=True)
  out_wav = d / f'preset_{kind}.wav'
  if out_wav.exists():
   return out_wav
  sr = 44100
  dur_s = 8.0
  t = np.linspace(0, dur_s, int(sr * dur_s), endpoint=False, dtype=np.float32)
  sig = np.zeros_like(t)
  if kind == 'phonk':
   chords = [(55.0, 82.41, 110.0), (49.0, 73.42, 98.0)]
   beat = np.exp(-((t % 0.5) * 9.0))
   for i, (f1, f2, f3) in enumerate(chords):
    mask = ((t >= i * 4.0) & (t < (i + 1) * 4.0)).astype(np.float32)
    sig += mask * (0.55 * np.sin(2 * np.pi * f1 * t) * beat + 0.25 * np.sin(2 * np.pi * f2 * t) + 0.18 * np.sin(2 * np.pi * f3 * t))
  elif kind == 'ambient':
   for f in (130.81, 196.00, 246.94, 329.63):
    sig += 0.22 * np.sin(2 * np.pi * f * t + 0.4 * np.sin(2 * np.pi * 0.25 * t))
  else:  # lofi chill
   chords = [(174.61, 220.0, 261.63, 329.63), (164.81, 196.0, 246.94, 293.66)]
   lfo = 0.65 + 0.35 * np.sin(2 * np.pi * 1.0 * t)
   for i, freqs in enumerate(chords):
    mask = ((t >= i * 4.0) & (t < (i + 1) * 4.0)).astype(np.float32)
    for f in freqs:
     sig += mask * 0.18 * np.sin(2 * np.pi * f * t) * lfo
  sig = np.clip(sig * 0.65, -0.9, 0.9)
  pcm = (sig * 32767.0).astype(np.int16)
  with wave.open(str(out_wav), 'wb') as wf:
   wf.setnchannels(1); wf.setsampwidth(2); wf.setframerate(sr); wf.writeframes(pcm.tobytes())
  return out_wav

 def normal_worker():
  try:
   nonlocal sid, src_path
   window = None
   display_offset = 0.0
   if url:
    vid_dur = 0.0
    try:
     state[parent_job].update(stage='Checking video length...', progress=0.07)
     with _yt({'skip_download': True}) as y_meta:
      m_info = y_meta.extract_info(url, download=False)
     vid_dur = float(m_info.get('duration') or 0)
    except Exception:
     vid_dur = 0.0
    if mode == 'interval':
     need_dur = max_count * interval + 12.0
     if vid_dur > 0 and (start_at > 0 or vid_dur > need_dur + 30.0):
      w_start = min(start_at, max(0.0, vid_dur - 15.0))
      w_end = min(vid_dur, w_start + need_dur)
      window = (w_start, w_end)
      display_offset = w_start
    elif vid_dur > 3600 or start_at > 0:
     w_start = min(start_at, max(0.0, (vid_dur - 60.0) if vid_dur > 60 else start_at))
     w_end = min(vid_dur, w_start + 1800.0) if vid_dur > 0 else (w_start + 1800.0)
     window = (w_start, w_end)
     display_offset = w_start
    stage_msg = f"Downloading segment ({_format_dur(window[0])} – {_format_dur(window[1])})..." if window else 'Downloading source video...'
    state[parent_job].update(stage=stage_msg, progress=0.1)
    sid, src_path = app.clipcut['download'](url, parent_job, 1080, window=window)

   meta = probe(src_path)
   dur = meta['duration']
   state[parent_job].update(stage='Analyzing timeline & calculating slices...', progress=0.2)

   slices = []
   if mode == 'viral':
    try:
     from smart import find
     import learn
     W = curation.profile_weights(learn.load_weights(DATA), 'balanced')
     found, _ = find(src_path, dur, max_count, 60, lambda f, m: state[parent_job].update(stage=f"AI Highlights: {m}", progress=0.2 + 0.3 * f), None, DATA, 15, True, None, False, W)
     for i, c in enumerate(found[:max_count]):
      slices.append((c['start'], c['end'], c.get('title') or f"Viral Moment #{i+1}"))
    except Exception:
     slices = []

   if not slices:
    t = 0.0 if window else min(start_at, max(0.0, dur - 5.0))
    idx = 1
    while t < dur - 2.0 and len(slices) < max_count:
     t_end = min(dur, t + interval)
     lbl = f"Part {idx}" if show_part_label else f"Clip {idx}"
     slices.append((t, t_end, f"{lbl} ({_format_dur(t + display_offset)} - {_format_dur(t_end + display_offset)})"))
     t += interval
     idx += 1

   total_slices = len(slices)
   generated_clips = []

   for s_idx, (s_start, s_end, s_title) in enumerate(slices):
    clip_dur = s_end - s_start
    clip_id = uuid.uuid4().hex
    out_path = DATA / f'{clip_id}.mp4'
    state[parent_job].update(
     stage=f"Processing {s_title} ({s_idx+1}/{total_slices})...",
     progress=round(0.3 + 0.65 * (s_idx / total_slices), 2)
    )

    words = []
    ass_file = None
    part_hook = f"PART {s_idx + 1}" if show_part_label else ''
    w_out = 1080 if aspect != '16:9' else 1920
    h_out = 1920 if aspect == '9:16' else 1080
    cap_y = 1500 if aspect == '9:16' else (900 if aspect == '16:9' else 850)
    hook_y = 120 if aspect == '9:16' else 70
    if subtitles_on:
     try:
      state[parent_job].update(stage=f"Generating captions for {s_title} ({s_idx+1}/{total_slices})...", progress=round(0.32 + 0.6 * (s_idx / total_slices), 2))
      trans_res = transcribe(src_path, s_start, s_end, DATA, lambda m: state[parent_job].update(stage=f"{s_title}: {m}"), None)
      words = trans_res.get('words', [])
     except Exception:
      words = []
    if words or part_hook:
     try:
      ass_file, _ = write_captions(
       words, caption_style, DATA, clip_id, part_hook, cap_y, hook_y, w_out, h_out, 'highlight',
       {'hook_style': 'banner', 'hook_duration': min(60, max(2, round(clip_dur, 1)))} if part_hook else {}
      )
     except Exception:
      ass_file = None

    state[parent_job].update(stage=f"Rendering video {s_title} ({s_idx+1}/{total_slices})...", progress=round(0.38 + 0.55 * (s_idx / total_slices), 2))
    extra_inputs = []
    out_w, out_h = (1080, 1920) if aspect == '9:16' else ((1080, 1080) if aspect == '1:1' else (1920, 1080))
    if bg_img_path and bg_img_path.exists() and aspect in ('9:16', '1:1'):
     bg_idx = 1
     extra_inputs.extend(['-i', str(bg_img_path)])
     filter_str = f'[{bg_idx}:v]scale={out_w}:{out_h}:force_original_aspect_ratio=increase,crop={out_w}:{out_h}[bg_b];[0:v]scale={out_w}:-2[fg_s];[bg_b][fg_s]overlay=(W-w)/2:(H-h)/2[base]'
    elif aspect == '9:16':
     filter_str = '[0:v]split=2[bg][fg];[bg]scale=270:480:force_original_aspect_ratio=increase,crop=270:480,format=yuv444p,boxblur=6:2,format=yuv420p,scale=1080:1920:flags=fast_bilinear[bg_b];[fg]scale=1080:-2[fg_s];[bg_b][fg_s]overlay=(W-w)/2:(H-h)/2[base]'
    elif aspect == '1:1':
     filter_str = '[0:v]split=2[bg][fg];[bg]scale=270:270:force_original_aspect_ratio=increase,crop=270:270,format=yuv444p,boxblur=6:2,format=yuv420p,scale=1080:1080:flags=fast_bilinear[bg_b];[fg]scale=1080:-2[fg_s];[bg_b][fg_s]overlay=(W-w)/2:(H-h)/2[base]'
    else:
     filter_str = '[0:v]scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2[base]'

    cur_stream = '[base]'
    if logo_img_path and logo_img_path.exists():
     logo_idx = 1 + (len(extra_inputs) // 2)
     extra_inputs.extend(['-i', str(logo_img_path)])
     pos_map = {'tl': '36:36', 'tr': 'W-w-36:36', 'bl': '36:H-h-36', 'br': 'W-w-36:H-h-36'}
     xy = pos_map.get(logo_pos, 'W-w-36:36')
     filter_str += f';[{logo_idx}:v]scale=160:-1[wm];{cur_stream}[wm]overlay={xy}[wm_out]'
     cur_stream = '[wm_out]'

    if ass_file and (DATA / ass_file).exists():
     clean_ass = str(ass_file).replace('\\', '/').replace(':', '\\:')
     filter_str += f';{cur_stream}ass={clean_ass}[v]'
     vmap = '[v]'
    else:
     vmap = cur_stream

    amap = '0:a?'
    music_wav = _ensure_preset_music(music_track) if music_track else None
    if music_wav and music_wav.exists():
     music_idx = 1 + (len(extra_inputs) // 2)
     extra_inputs.extend(['-stream_loop', '-1', '-i', str(music_wav)])
     has_src_audio = False
     try:
      pr = subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'a', '-show_entries', 'stream=index', '-of', 'csv=p=0', str(src_path)], capture_output=True, text=True, timeout=10)
      has_src_audio = bool(pr.stdout.strip())
     except Exception:
      has_src_audio = True
     filter_str += f';[{music_idx}:a]atrim=0:{clip_dur:.2f},asetpts=PTS-STARTPTS,volume=0.14[bgmus]'
     if has_src_audio:
      filter_str += ';[0:a]aresample=48000[srcaud];[srcaud][bgmus]amix=inputs=2:duration=first:normalize=0[aout]'
     else:
      filter_str += ';[bgmus]anull[aout]'
     amap = '[aout]'

    cloud_flags = ['-threads', '1'] if os.environ.get('CLIPCUT_CLOUD') == '1' else []
    base_cmd = [
     'ffmpeg', '-y', '-v', 'error',
     *cloud_flags,
     '-ss', f'{s_start:.2f}', '-t', f'{clip_dur:.2f}',
     '-i', str(src_path),
     *extra_inputs,
     '-filter_complex', filter_str,
     '-map', vmap, '-map', amap,
     '-c:a', 'aac', '-b:a', '160k',
     '-movflags', '+faststart'
    ]

    encoded = False
    for encoder in encoders.h264(cq=20, x264_preset='veryfast', nv_preset='p4'):
     hw_flags = ['-hwaccel', 'auto'] if encoder[1] not in ('libx264', 'h264_videotoolbox') else []
     cmd = base_cmd[:4] + hw_flags + base_cmd[4:] + encoder + ['-pix_fmt', 'yuv420p', str(out_path)]
     r = subprocess.run(cmd, capture_output=True, text=True, cwd=str(DATA))
     if r.returncode == 0 and out_path.exists():
      encoded = True
      break

    if not encoded or not out_path.exists():
     continue

    clip_meta = probe(out_path)
    result_info = {'status': 'done', 'file': clip_id, 'meta': clip_meta, 'srt': f'/text/{clip_id}/srt' if words else None}
    (DATA / f'{clip_id}.json').write_text(json.dumps({
     'source': sid,
     'settings': {
      'title': s_title,
      'layout': f'normal-{aspect}',
      'source_id': sid,
      'start': s_start,
      'end': s_end,
      'aspect': aspect,
      'words': words
     },
     'result': result_info
    }, indent=2), encoding='utf-8')

    clip_entry = {
     'id': clip_id,
     'title': s_title,
     'start': round(s_start, 1),
     'end': round(s_end, 1),
     'duration': round(clip_dur, 1),
     'aspect': aspect,
     'url': f'/media/{clip_id}',
     'download_url': f'/download/{clip_id}.mp4',
     'file': f'{clip_id}.mp4'
    }
    generated_clips.append(clip_entry)
    state[parent_job]['clips'] = list(generated_clips)

   state[parent_job].update(
    status='done', progress=1.0, stage='ClipCut Complete!',
    clips=generated_clips, total_clips=len(generated_clips)
   )
  except Exception as e:
   state[parent_job].update(status='error', error=str(e)[:300])

 threading.Thread(target=normal_worker, daemon=True).start()
 return {'job': parent_job}
from reedit import attach as attach_reedit
attach_reedit(app,DATA,state,probe,export,app.clipcut['save'])

import bundles
bundles.attach(app,DATA)

import jobs
jobs.attach(app,DATA,state,{'make':make,'export':export,'transcribe':caption_job})

styling.attach(app,DATA)
import phone
phone.attach(app,DATA,ROOT)
import subtitles,facecam_detect,aiparts
subtitles.attach(app)
aiparts.attach(app)
facecam_detect.attach(app,DATA)
brands.attach(app,DATA)
hooks.attach(app)
import transcripts
transcripts.attach(app,DATA,state,probe,transcribe)
import vision
vision.attach(app,DATA,state,probe)

import creators
creators.attach(app,DATA,LIVE,lambda target,opts,cid:start_live(target,opts,cid))

import autopost
autopost.attach(app,DATA)

if __name__=='__main__':
 port=int(os.environ.get('PORT') or os.environ.get('CLIPCUT_PORT','8770'))
 lan=os.environ.get('CLIPCUT_LAN')=='1' or bool(os.environ.get('PORT'))      # phone remote / cloud server: listen on 0.0.0.0 when CLIPCUT_LAN=1 or PORT is set
 if os.environ.get('CLIPCUT_LAN')=='1':
  import phone as _ph;print('Phone access ON. Open one of these on your phone (same Wi-Fi):',', '.join(f"http://{ip}:{port}/m" for ip in _ph.lan_ips()) or '(no Wi-Fi address found)')
 uvicorn.run(app,host='0.0.0.0' if lan else '127.0.0.1',port=port)
