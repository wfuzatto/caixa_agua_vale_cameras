"""Ephemeral CI only. Refuse to overwrite a real installation."""
import cv2,json,secrets,os
import numpy as np
from pathlib import Path
assert os.getenv('GITHUB_ACTIONS')=='true'
token=secrets.token_hex(32)
with open('web/local.php','x') as f:
    f.write("<?php return ['dsn'=>'mysql:host=127.0.0.1;dbname=caixa_agua_qa;charset=utf8mb4','user'=>'root','password'=>'','token'=>'"+token+"'];")
with open('qa.local.json','x') as f:
    json.dump(dict(login='admin',password=secrets.token_hex(18),token=token),f)
pic=np.full((524,480,3),(35,75,100),np.uint8)
cv2.circle(pic,(235,320),140,(90,70,20),-1)
pic=cv2.add(pic,np.random.default_rng(12).integers(0,26,pic.shape,dtype=np.uint8))
pic[309:341,315:353]=np.random.default_rng(34).integers(0,60,(32,38,1))+np.array([190,165,140])
cv2.imwrite('middle.png',pic)
