"""Bridge between the local camera network and the authenticated dashboard."""
import os
os.environ['OPENCV_LOG_LEVEL']='SILENT'
os.environ['OPENCV_FFMPEG_CAPTURE_OPTIONS']='rtsp_transport;tcp|protocol_whitelist;tcp,rtp,udp,rtsp'
import sys, json, time, logging, ipaddress, socket, hashlib
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import urlsplit,quote
from pathlib import Path
import requests
from requests.auth import HTTPDigestAuth,HTTPBasicAuth
import cv2
import numpy as np
import monitor

class CameraError(Exception):
    pass

def snapshot(camera, allow_test=False):
    ip=ipaddress.IPv4Address(camera['ip'])
    allowed=any(ip in ipaddress.ip_network(network) for network in ('10.0.0.0/8','172.16.0.0/12','192.168.0.0/16'))
    if not allowed and not (allow_test and str(ip)=='127.0.0.1'):
        raise CameraError('address')
    protocol=camera['protocol']
    addr=f"{ip}:{int(camera['port'])}{camera['path']}"
    user,password=camera['user'],camera['password']
    if protocol=='rtsp':
        prefix=quote(user,safe='')+':'+quote(password,safe='')+'@' if user else ''
        params=[cv2.CAP_PROP_OPEN_TIMEOUT_MSEC,6000,cv2.CAP_PROP_READ_TIMEOUT_MSEC,6000]
        stream=cv2.VideoCapture('rtsp://'+prefix+addr,cv2.CAP_FFMPEG,params)
        try:
            pic=stream.read()[1]
        finally:
            stream.release()
        if pic is None: raise CameraError('stream')
        return pic
    if protocol not in ('http','https'):raise CameraError('address')
    with requests.Session() as session:
        session.trust_env=False
        url=protocol+'://'+addr
        def get(auth):
            return session.get(url,auth=auth,timeout=(4,6),stream=True,allow_redirects=False)
        response=get(None)
        if response.status_code==401 and user:
            method=HTTPDigestAuth if 'digest' in response.headers.get('WWW-Authenticate','').lower() else HTTPBasicAuth
            response.close()
            response=get(method(user,password))
        with response:
            if response.status_code in (401,403):raise CameraError('auth')
            if response.status_code==404:raise CameraError('path')
            if response.status_code!=200:raise CameraError('stream')
            data=bytearray()
            deadline=time.monotonic()+8
            for part in response.iter_content(65536):
                data.extend(part)
                if len(data)>12000000 or time.monotonic()>deadline: raise CameraError('image')
            if not data.startswith((b'\xff\xd8',b'\x89PNG')):raise CameraError('image')
            pic=cv2.imdecode(np.frombuffer(data,np.uint8),cv2.IMREAD_COLOR)
            if pic is None:raise CameraError('image')
            return pic

def serve(cfg):
    api=cfg['url'].rstrip('/')+'/api.php?action='
    target=urlsplit(api)
    if target.scheme!='https' and not (target.scheme=='http' and target.hostname in ('127.0.0.1','localhost','::1')):
        raise ValueError('Use HTTPS fora do computador local')
    lock=socket.socket()
    lock.bind(('127.0.0.1',42000+int(hashlib.sha256(api.encode()).hexdigest()[:4],16)%10000))
    allow=cfg.get('test_loopback',False) and '_qa/' in api
    def read_camera(source):
        return snapshot(source,allow)
    def call(action,body):
        r=requests.post(api+action,json=body,headers={'X-Collector':cfg['token']},timeout=150 if action=="notifyTick" else 8,allow_redirects=False)
        r.raise_for_status()
        return r.json()
    def preview(job):
        result={'ticket':job['ticket']}
        try:
            result['image']=monitor.encode(snapshot(job['camera'],allow))
        except CameraError as err:result['error']=str(err)
        except requests.exceptions.SSLError:result['error']='tls'
        except Exception:result['error']='connection'
        try:call('camResult',result)
        except Exception:logging.warning('Não foi possível enviar a prévia')
    known,active,pending,next_run={},{},{},{}
    notification=None
    def notify():
        try:call('notifyTick',{})
        except Exception:logging.warning('Notificações indisponíveis')
    next_notify=0
    with ThreadPoolExecutor(max_workers=4) as tests,ThreadPoolExecutor(max_workers=8) as captures:
        while True:
            if time.monotonic()>=next_notify and (notification is None or notification.done()):
                notification=tests.submit(notify)
                next_notify=time.monotonic()+10
            try:
                response=call('camPoll',{'known':known})
                if response['test']:tests.submit(preview,response['test'])
                incoming={}
                for item in response['active']:
                    tank=item['tank']
                    if 'camera' not in item:item['camera']=active[tank]['camera']
                    if known.get(tank)!=item['rev']:next_run[tank]=0
                    incoming[tank]=item
                active=incoming
                known={k:v['rev'] for k,v in active.items()}
            except Exception:
                logging.warning('Painel indisponível')
            for tank,item in active.items():
                if tank in pending and not pending[tank].done():continue
                if time.monotonic()>=next_run.get(tank,0):
                    next_run[tank]=time.monotonic()+item['interval']
                    config=dict(cfg,tank=tank,source=item['camera'],camera_rev=item['rev'])
                    pending[tank]=captures.submit(monitor.run,config,True,read_camera)
            time.sleep(3)

if __name__=='__main__':
    serve(json.loads(Path(sys.argv[1]).read_text(encoding='utf-8-sig')))
