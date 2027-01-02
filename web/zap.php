<?php
// Endpoint fixo para impedir o envio do token a servidores externos.
function zapCall($token,$name,$arguments=[]){
    $url='https://zapapi.inf.br/mcp';
    $session=null;$seq=0;
    $request=function($method,$params,$notification=false)use($token,$url,&$session,&$seq){
        $body=['jsonrpc'=>'2.0','method'=>$method,'params'=>(object)$params];
        if(!$notification)$body['id']=++$seq;
        $headers=['Authorization: Bearer '.$token,'Content-Type: application/json',
            'Accept: application/json, text/event-stream','MCP-Protocol-Version: 2025-11-25'];
        if($session)$headers[]='Mcp-Session-Id: '.$session;
        $ch=curl_init($url);
        curl_setopt_array($ch,[CURLOPT_POST=>true,CURLOPT_POSTFIELDS=>json_encode($body),
            CURLOPT_HTTPHEADER=>$headers,CURLOPT_RETURNTRANSFER=>true,CURLOPT_CONNECTTIMEOUT=>8,
            CURLOPT_TIMEOUT=>120,CURLOPT_FOLLOWLOCATION=>false,
            CURLOPT_HEADERFUNCTION=>function($ch,$line)use(&$session){
                if(stripos($line,'Mcp-Session-Id:')===0)$session=trim(substr($line,15));
                return strlen($line);
            }]);
        $raw=curl_exec($ch);$code=curl_getinfo($ch,CURLINFO_RESPONSE_CODE);curl_close($ch);
        if($raw===false||$code<200||$code>=300)throw new RuntimeException('ZapAPI indisponível ou acesso negado (HTTP '.$code.').');
        if($notification)return [];
        $result=json_decode($raw,true);
        if(!is_array($result)){
            foreach(preg_split('/\r?\n/',$raw) as $line){
                if(str_starts_with($line,'data:')){
                    $candidate=json_decode(trim(substr($line,5)),true);
                    if(is_array($candidate)&&isset($candidate['id'])&&$candidate['id']===$seq)$result=$candidate;
                }
            }
        }
        if(!is_array($result)||isset($result['error'])||!isset($result['result']))throw new RuntimeException('Resposta MCP inválida ou operação recusada.');
        return $result['result'];
    };
    $request('initialize',['protocolVersion'=>'2025-11-25','capabilities'=>(object)[],
        'clientInfo'=>['name'=>'vale-agua','version'=>'1.0']]);
    $request('notifications/initialized',[],true);
    $result=$request('tools/call',['name'=>$name,'arguments'=>(object)$arguments]);
    if(!empty($result['isError']))throw new RuntimeException('ZapAPI recusou a operação. Confira token, escopos e template.');
    $data=json_decode($result['content'][0]['text']??'',true);
    if(!is_array($data))throw new RuntimeException('Resposta da ferramenta MCP inválida.');
    return $data;
}
function zapConfig($tenant){
    $r=one('SELECT * FROM zap_settings WHERE tenant=?',$tenant);
    if(!$r)return ['enabled'=>false,'destination'=>'','template'=>'','language'=>'pt_BR','variables'=>[]];
    $secret=openCamera($r['secret']??'','zap-'.$tenant);
    return ['enabled'=>(bool)$r['enabled'],'destination'=>$r['destination'],'template'=>$r['template'],
        'language'=>$r['language'],'variables'=>json_decode($r['variables'],true)?:[],
        'token'=>$secret['token']??''];
}
function zapTemplates($token){
    $templates=[];$after=null;$seen=[];
    do{
        $args=['limit'=>100];if($after!==null)$args['after']=$after;
        $data=zapCall($token,'templates_list',$args);
        foreach($data['data']??[] as $t)if(($t['status']??'')==='APPROVED')$templates[]=$t;
        $after=$data['paging']['cursors']['after']??null;
        if(!$after||empty($data['paging']['next'])||isset($seen[$after]))break;
        $seen[$after]=true;
    }while(count($seen)<100);
    return $templates;
}
function zapEnqueue($tenant,$alert,$event){
    $cfg=one('SELECT enabled FROM zap_settings WHERE tenant=?',$tenant);
    if(!$cfg||!$cfg['enabled'])return;
    sql('INSERT IGNORE INTO zap_outbox(tenant,alert_id,event,created,next_try) VALUES(?,?,?,?,?)',
        $tenant,$alert,$event,time(),time());
}
function zapDispatch($tenant){
    global $db;
    $cfg=zapConfig($tenant);
    if(!$cfg['enabled'])return;
    // Reserva curta evita dois processos enviando a mesma ocorrência.
    $db->beginTransaction();
    $job=one("SELECT o.*,a.kind,a.started,a.ended,t.name FROM zap_outbox o
        JOIN alerts a ON a.id=o.alert_id JOIN tanks t ON t.id=a.tank AND t.tenant=o.tenant
        WHERE o.tenant=? AND o.status='pending' AND o.next_try<=? ORDER BY o.id LIMIT 1 FOR UPDATE",$tenant,time());
    if(!$job){$db->commit();return;}
    sql('UPDATE zap_outbox SET next_try=?,attempts=attempts+1 WHERE id=?',time()+180,$job['id']);
    $db->commit();
    try{
        $values=['caixa'=>$job['name'],'alerta'=>$job['kind'],
            'status'=>$job['event']==='aberto'?'Aberto':'Encerrado',
            'data'=>date('d/m/Y H:i:s',(int)($job['event']==='aberto'?$job['started']:$job['ended']))];
        $template=['name'=>$cfg['template'],'language'=>['code'=>$cfg['language']]];
        if($cfg['variables'])$template['components']=[['type'=>'body','parameters'=>array_map(
            fn($key)=>['type'=>'text','text'=>$values[$key]],$cfg['variables'])]];
        $result=zapCall($cfg['token'],'messages_send',[
            'idempotency_key'=>'vale-'.$tenant.'-'.$job['alert_id'].'-'.$job['event'],
            'message'=>['to'=>$cfg['destination'],'type'=>'template','template'=>$template]]);
        $status=$result['status']??'';
        if(!in_array($status,['done','sent','accepted'],true))throw new RuntimeException('Envio ainda não aceito pela ZapAPI.');
        sql("UPDATE zap_outbox SET status='accepted',job_id=?,sent=?,error=NULL WHERE id=?",
            (string)($result['job_id']??''),time(),$job['id']);
    }catch(Throwable $e){
        sql('UPDATE zap_outbox SET error=?,next_try=? WHERE id=?',
            substr($e instanceof RuntimeException?$e->getMessage():'Falha no envio.',0,200),
            time()+min(3600,60*(2**min(6,(int)$job['attempts']))),$job['id']);
    }
}
