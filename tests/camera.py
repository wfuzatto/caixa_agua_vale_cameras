"""Simulate an authenticated camera on loopback for the isolated QA installation."""
import json,sys,subprocess,threading,time,base64,secrets,tempfile
from pathlib import Path
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
import requests
url,creds,photos=sys.argv[1:]
assert '_qa/' in url
auth=json.loads(Path(creds).read_text())
photo=(Path(photos)/'middle.png').read_bytes()
password=secrets.token_hex(10)
basic='Basic '+base64.b64encode(('vale:'+password).encode()).decode()
class Camera(BaseHTTPRequestHandler):
    def log_message(self,*args): pass
    def do_GET(self):
        if self.headers.get('Authorization')!=basic:
            self.send_response(401);self.send_header('WWW-Authenticate','Basic realm="QA"');self.end_headers();return
        if self.path!='/snapshot.jpg':self.send_error(404);return
        self.send_response(200);self.send_header('Content-Type','image/png');self.end_headers();self.wfile.write(photo)
server=ThreadingHTTPServer(('127.0.0.1',0),Camera)
threading.Thread(target=server.serve_forever,daemon=True).start()
s=requests.Session()
s.headers['X-Monitor']='1'
def api(action,**data):
    r=s.post(url+'api.php?action='+action,json=data)
    r.raise_for_status()
    return r.json()
api('login',login=auth['login'],password=auth['password'])
tank=api('create',name='CAM QA '+secrets.token_hex(4),height=30,diameter=2.52,capacity=150000,
         camera=dict(ip='192.168.1.20',port=80,protocol='http',path='/snapshot',user='',password=''))['id']
with tempfile.TemporaryDirectory() as temp:
    config=Path(temp)/'camera.local.json'
    config.write_text(json.dumps(dict(url=url,token=auth['token'],test_loopback=True)))
    process=subprocess.Popen([sys.executable,'collector/panel.py',str(config)])
    try:
        time.sleep(2)
        assert process.poll() is None
        data=json.dumps(dict(url=url,login=auth['login'],password=auth['password'],tank=tank,port=server.server_port,secret=password))
        subprocess.run(['node','tests/camera.cjs'],input=data,text=True,check=True,timeout=100)
        assert password not in str(api('camInfo',tank=tank))
        assert password not in str(api('state',tank=tank))
        print('Camera QA OK')
    finally:
        if api('camInfo',tank=tank)['enabled']:
            api('camToggle',tank=tank,rev=api('camInfo',tank=tank)['rev'])
        process.terminate()
        process.wait()
        server.shutdown()
