<?php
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
function cameraSource($in){
    if(!is_array($in))fail('Dados da câmera inválidos');
    $ip=trim($in['ip']??'');
    $port=filter_var($in['port']??0,FILTER_VALIDATE_INT);
    $protocol=$in['protocol']??'';
    $path=trim($in['path']??'');
    $user=trim($in['user']??'');
    if(!filter_var($ip,FILTER_VALIDATE_IP,FILTER_FLAG_IPV4)||!preg_match('/^(10\\.|192\\.168\\.|172\\.(1[6-9]|2\\d|3[01])\\.|127\\.0\\.0\\.1$)/D',$ip))
        fail('Informe um IPv4 da rede local.');
    if(!$port||$port<1||$port>65535||!in_array($protocol,['http','https','rtsp'],true))fail('Porta ou protocolo inválido');
    if(!str_starts_with($path,'/')||str_starts_with($path,'//')||strlen($path)>500||str_contains($path,'\\')||preg_match('/[\\x00-\\x20#@]/',$path)||preg_match('/[?&](pass(word)?|token|user(name)?)=/i',$path))fail('Caminho da câmera inválido');
    $password=$in['password']??'';
    if(!is_string($password)||strlen($password)>300||strlen($user)>120||preg_match('/[\\x00-\\x1f]/',$user.$password))fail('Credenciais inválidas');
    return compact('ip','port','protocol','path','user','password');
}
