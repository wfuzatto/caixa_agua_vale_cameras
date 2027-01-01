"""Coletor de câmera. Exige Python 3.10+, OpenCV, Requests e Node 20+."""
import json, time, sys, uuid, base64, subprocess, os
from pathlib import Path
from urllib.parse import urlsplit
os.environ['OPENCV_LOG_LEVEL']='SILENT'
import cv2
import requests
import numpy as np

ROOT = Path(__file__).resolve().parent

def analyze(pic, regions=None, geometry=None):
    h,w=pic.shape[:2]
    h=round(480*h/w)
    small=cv2.resize(pic,(480,h),interpolation=cv2.INTER_AREA)
    data=cv2.cvtColor(small,cv2.COLOR_BGR2RGB).tobytes()
    cmd=['node',str(ROOT/'analyze.cjs'),json.dumps([480,h,regions or [],1,geometry or []])]
    return json.loads(subprocess.check_output(cmd,input=data,timeout=15))

def analyze_sequence(frames,regions,geometry):
    h,w=frames[0].shape[:2]
    height=round(480*h/w)
    data=b''.join(cv2.cvtColor(cv2.resize(pic,(480,height),interpolation=cv2.INTER_AREA),cv2.COLOR_BGR2RGB).tobytes() for pic in frames)
    cmd=['node',str(ROOT/'analyze.cjs'),json.dumps([480,height,regions,len(frames),geometry])]
    return json.loads(subprocess.check_output(cmd,input=data,timeout=30))

def encode(pic):
    h,w=pic.shape[:2]
    if w>960:
        pic=cv2.resize(pic,(960,round(h*960/w)),interpolation=cv2.INTER_AREA)
    return base64.b64encode(cv2.imencode('.jpg',pic,[cv2.IMWRITE_JPEG_QUALITY,82])[1]).decode()

def capture(source):
    if isinstance(source,str) and source.startswith(('http://','https://')):
        response=requests.get(source,timeout=10)
        response.raise_for_status()
        return cv2.imdecode(np.frombuffer(response.content,np.uint8),1)
    cam=cv2.VideoCapture(source)
    try:
        return cam.read()[1]
    finally:
        cam.release()

def collect(cfg,regions,reader=capture):
    start=int(time.time())
    frames=[]
    for i in range(3):
        if i: time.sleep(1)
        pic=reader(cfg['source'])
        if pic is None: raise ValueError('Imagem ausente')
        frames.append(pic)
    pic=frames[1]
    v=analyze_sequence(frames,regions,cfg.get('geometry',[]))
    return dict(uid=uuid.uuid4().hex,tank=cfg['tank'],ts=start,vision=v,image=encode(pic))

def run(cfg,once=False,reader=capture):
    queue=ROOT/'queue'/str(int(cfg['tank']))
    queue.mkdir(parents=True,exist_ok=True)
    api=cfg['url'].rstrip('/')+'/api.php'
    target=urlsplit(api)
    local=target.scheme=='http' and target.hostname in ('127.0.0.1','localhost','::1')
    if target.scheme!='https' and not local:
        raise ValueError('Use HTTPS fora do computador local')
    headers={'X-Collector':cfg['token']}
    regions=cfg.get('regions',[])
    version=None
    geometry=[]
    while True:
        t=time.monotonic()
        try:
            r=requests.get(api,params=dict(action='regions',tank=cfg['tank']),headers=headers,allow_redirects=False,timeout=6)
            r.raise_for_status()
            regions=r.json()['regions']
            version=r.json()['version']
            geometry=r.json().get('geometry',[])
        except requests.RequestException: pass
        failed=False
        try:
            record=collect(dict(cfg,geometry=geometry),regions,reader)
            if version is not None: record['version']=version
            if 'camera_rev' in cfg:record['camera_rev']=cfg['camera_rev']
            path=queue/(str(record['ts'])+'-'+record['uid']+'.tmp')
            path.write_text(json.dumps(record))
            os.replace(path,path.with_suffix('.json'))
        except Exception as e:
            failed=True
            print('Falha de captura:',type(e).__name__,flush=True)
        for path in sorted(queue.glob('*.json'))[:100]:
            try:
                r=requests.post(api+'?action=save',headers=headers,allow_redirects=False,json=json.loads(path.read_text()),timeout=12)
                r.raise_for_status()
                if not r.json().get('ok'): raise ValueError()
                path.unlink()
                print('Sincronizado',path.stem,flush=True)
            except Exception as e:
                failed=True
                print('Envio pendente:',type(e).__name__,flush=True)
                break
        if once: return int(failed)
        time.sleep(max(1,cfg.get('interval',60)-(time.monotonic()-t)))

if __name__=='__main__':
    sys.exit(run(json.loads(Path(sys.argv[1]).read_text(encoding='utf-8-sig')),'--once' in sys.argv))
