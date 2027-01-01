<?php
// Included only after API authentication.
if(!isset($role,$db,$action))exit;
if(!$post || !in_array($role,['admin','coletor'],true))fail('Acesso restrito',403);
if(empty($_SERVER['HTTPS'])&&!in_array($_SERVER['REMOTE_ADDR'],['127.0.0.1','::1'],true))
    fail('Use HTTPS ou abra o painel em localhost para configurar câmeras.',403);
function cameraKey(){
    global $c;
    if(strlen($c['token'])<32)fail('Configure o token do coletor',503);
    return hash_hkdf('sha256',$c['token'],32,'vale-camera-v1');
}
function sealCamera($source,$tank){
    $iv=random_bytes(12);
    $cipher=openssl_encrypt(json_encode($source,JSON_THROW_ON_ERROR),'aes-256-gcm',cameraKey(),OPENSSL_RAW_DATA,$iv,$tag,(string)$tank);
    if($cipher===false)fail('Falha ao proteger a câmera',500);
    return base64_encode($iv.$tag.$cipher);
}
function openCamera($raw,$tank){
    $b=base64_decode($raw,true);
    $json=openssl_decrypt(substr($b,28),'aes-256-gcm',cameraKey(),OPENSSL_RAW_DATA,substr($b,0,12),substr($b,12,16),(string)$tank);
    if($json===false)fail('Verifique a chave do coletor',503);
    return json_decode($json,true);
}
$now=time();
$db->beginTransaction();
sql('DELETE FROM camera_tests WHERE expires<?',$now);
if($agent&&$action==='camPoll'){
    sql('INSERT INTO camera_worker(id,seen) VALUES(1,?) ON DUPLICATE KEY UPDATE seen=VALUES(seen)',$now);
    $job=one("SELECT * FROM camera_tests WHERE status='pending' AND expires>? ORDER BY expires LIMIT 1 FOR UPDATE",$now);
    $test=null;
    if($job){
        sql("UPDATE camera_tests SET status='running' WHERE ticket=?",$job['ticket']);
        $test=['ticket'=>$job['ticket'],'camera'=>openCamera($job['secret'],$job['tank'])];
    }
    $active=[];
    foreach(sql('SELECT c.*,t.settings FROM cameras c JOIN tanks t ON t.id=c.tank WHERE c.enabled=1')->fetchAll() as $row){
        $item=['tank'=>$row['tank'],'rev'=>$row['rev'],'interval'=>json_decode($row['settings'],true)['interval']];
        if(($in['known'][$row['tank']]??null)!=$row['rev'])$item['camera']=openCamera($row['secret'],$row['tank']);
        $active[]=$item;
    }
    out(compact('active','test'));
}
if($agent&&$action==='camResult'){
    $pic=base64_decode($in['image']??'',true);
    $info=$pic?@getimagesizefromstring($pic):false;
    $ok=$info&&$info[2]===IMAGETYPE_JPEG&&strlen($pic)<1800000;
    $error=match($in['error']??''){
        'auth'=>'A câmera recusou o usuário ou a senha.',
        'path'=>'Caminho da imagem não encontrado.',
        'image'=>'A resposta não contém uma foto válida.',
        'tls'=>'Não foi possível validar o certificado HTTPS.',
        'address'=>'Endereço fora das redes permitidas pelo coletor.',
        default=>'Sem imagem. Confira IP, porta, protocolo, caminho e acesso à câmera.'
    };
    sql("UPDATE camera_tests SET status=?,image=?,message=? WHERE ticket=? AND status='running'",
        $ok?'ready':'error',$ok?$pic:null,$ok?'':$error,$in['ticket']);
    out(['ok'=>true]);
}
if($agent)fail('Operação inválida',403);
$id=(int)($in['tank']??0);
if(!one('SELECT id FROM tanks WHERE id=? FOR UPDATE',$id))fail('Caixa inválida');
$current=one('SELECT * FROM cameras WHERE tank=?',$id);
$rev=(int)($current['rev']??0);
$old=$current?openCamera($current['secret'],$id):null;
$owner=hash('sha256',session_id());
$online=(one('SELECT seen FROM camera_worker WHERE id=1')['seen']??0)>$now-15;
if($action==='camInfo'){
    $saved=!empty($old['password']);
    unset($old['password']);
    out(['camera'=>$old,'saved'=>$saved,'enabled'=>(bool)($current['enabled']??false),'online'=>$online,'rev'=>$rev]);
}
if($action==='camTest'){
    if(!$online)fail('Coletor local desconectado. Inicie o coletor e tente novamente.',503);
    $ip=trim($in['ip']??'');
    $port=filter_var($in['port']??0,FILTER_VALIDATE_INT);
    $protocol=$in['protocol']??'';
    $path=trim($in['path']??'');
    $user=trim($in['user']??'');
    if(!filter_var($ip,FILTER_VALIDATE_IP,FILTER_FLAG_IPV4)||!preg_match('/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|127\.0\.0\.1$)/D',$ip))
        fail('Informe um IPv4 da rede local.');
    if(!$port||$port<1||$port>65535||!in_array($protocol,['http','https','rtsp'],true))fail('Porta ou protocolo inválido');
    if(!str_starts_with($path,'/')||str_starts_with($path,'//')||strlen($path)>500||str_contains($path,'\\')||preg_match('/[\x00-\x20#@]/',$path)||preg_match('/[?&](pass(word)?|token|user(name)?)=/i',$path))fail('Use um caminho iniciado por / e informe as credenciais nos campos próprios.');
    $source=compact('ip','port','protocol','path','user');
    $password=$in['password']??'';
    if(!is_string($password)||strlen($password)>300||strlen($user)>120||preg_match('/[\x00-\x1f]/',$user.$password))fail('Credenciais inválidas');
    if($in['reuse']??false){
        if(!$old||array_diff_assoc($source,$old))fail('Informe a senha para testar o novo endereço ou usuário.');
        $password=$old['password'];
    }
    $source['password']=$password;
    $ticket=bin2hex(random_bytes(20));
    sql('DELETE FROM camera_tests WHERE owner=? AND tank=?',$owner,$id);
    sql("INSERT INTO camera_tests(ticket,owner,tank,secret,status,expires,rev) VALUES(?,?,?,?,'pending',?,?)",
        $ticket,$owner,$id,sealCamera($source,$id),$now+180,$rev);
    out(compact('ticket'));
}
if($action==='camToggle'){
    if(!$current||$rev!==($in['rev']??null))fail('Atualize o cadastro antes de alterar a captura.');
    sql('UPDATE cameras SET enabled=1-enabled,rev=rev+1 WHERE tank=?',$id);
    audit($id,'Captura automática alterada',['ativa'=>!$current['enabled']]);out(['ok'=>true]);
}
$job=one('SELECT * FROM camera_tests WHERE owner=? AND tank=? AND ticket=?',$owner,$id,$in['ticket']??'');
if(!$job)fail('Teste expirado. Teste a conexão novamente.');
if($action==='camPreview'){
    if($job['status']==='error')fail($job['message']);
    out(['image'=>$job['image']?base64_encode($job['image']):null]);
}
if($action==='camSave'&&$job['status']==='ready'&&$job['rev']==$rev){
    sql('INSERT INTO cameras(tank,secret,enabled,rev) VALUES(?,?,1,?) ON DUPLICATE KEY UPDATE secret=VALUES(secret),enabled=1,rev=VALUES(rev)',$id,$job['secret'],$rev+1);
    sql('DELETE FROM camera_tests WHERE tank=?',$id);
    audit($id,'Câmera salva',['revisao'=>$rev+1]);
    out(['ok'=>true]);
}
fail('Faça um novo teste antes de salvar.',409);
