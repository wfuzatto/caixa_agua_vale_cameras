<?php
declare(strict_types=1);
require_once __DIR__.'/zap.php';
function fail(string $msg,int $code=422):never {
    http_response_code($code);
    echo json_encode(['error'=>$msg]); exit;
}
function sql($query,...$args){
    global $db;
    $q=$db->prepare($query); $q->execute($args); return $q;
}
function one($query,...$args){return sql($query,...$args)->fetch()?:null;}
function audit($tank,$event,$data){
    sql('INSERT INTO audit(ts,actor,tank,event,detail) VALUES(?,?,?,?,?)',time(),$_SESSION['login']??'coletor',$tank,$event,json_encode($data));
}
function defaults(){
    return ['height'=>30,'capacity'=>150000,'diameter'=>0,'critical'=>10,'low'=>25,'high'=>98,
        'zero'=>0,'full'=>30,'tolerance'=>0.9,'interval'=>60,'points'=>[[0.21667,0],[0.87292,30]],'table'=>[],
        'fixedRegions'=>false,'jetRefs'=>[],'geometry'=>[],'geometryRefs'=>[],'regions'=>[],'limits'=>[[25,98],[25,98]],'retention'=>30];
}
function settings($input){
    if(!is_array($input))fail('Configuração ausente');
    $s=array_intersect_key($input,defaults());
    $s['zero']??=0;$s['full']??=$s['height']??0;
    foreach(['height','capacity','diameter','critical','low','high','interval','tolerance','retention','zero','full'] as $k){
        if(!is_numeric($s[$k]??null)||!is_finite((float)$s[$k])||$s[$k]<0)fail('Valor inválido em '.$k);
        $s[$k]=(float)$s[$k];
    }
    if($s['zero']>=$s['full']||$s['full']>$s['height'])fail('O nível de 0% deve ficar abaixo do nível de 100%, dentro da altura da caixa.');
    if($s['height']<=0||$s['capacity']<=0||$s['critical']>=$s['low']||$s['low']>=$s['high']||
       $s['high']>100||$s['interval']<10||$s['interval']>300||$s['retention']<1||$s['tolerance']>100)fail('Confira dimensões, intervalo e limites');
    $s['fixedRegions']=(bool)($s['fixedRegions']??false);
    $s['jetRefs']??=[];
    if(!is_array($s['jetRefs'])||!array_is_list($s['jetRefs'])||!in_array(count($s['jetRefs']),[0,2],true))fail('Selecione as duas referências de jato');
    foreach($s['jetRefs'] as $ref){
        if(!is_array($ref)||!is_int($ref['id']??null)||$ref['id']<1||!is_array($ref['signature']??null)||count($ref['signature'])!==1024||!array_is_list($ref['signature']))fail('Referência de jato inválida');
        foreach($ref['signature'] as $v)if(!is_int($v)||$v<0||$v>255)fail('Assinatura inválida');
    }
    if(count($s['jetRefs'])===2&&$s['jetRefs'][0]['id']===$s['jetRefs'][1]['id'])fail('Escolha fotos diferentes');
    $s['geometry']??=[];
    $s['geometryRefs']??=[];
    if(!is_array($s['geometryRefs'])||!array_is_list($s['geometryRefs'])||!in_array(count($s['geometryRefs']),[0,2],true))fail('Referências inválidas');
    foreach($s['geometryRefs'] as $rid)if(!is_int($rid)||$rid<1)fail('Referência inválida');
    if(!is_array($s['geometry'])||!array_is_list($s['geometry'])||!in_array(count($s['geometry']),[0,2],true))fail('Marque os dois extremos');
    foreach($s['geometry'] as $g){
        if(!is_array($g)||!in_array(count($g),[4,5],true))fail('Elipse inválida');
        foreach(array_slice($g,0,4) as $v)if(!is_numeric($v)||$v<=0||$v>1)fail('Coordenada inválida');
        if(isset($g[4])){
            if(!is_array($g[4])||count($g[4])!==4)fail('Textura inválida');
            foreach($g[4] as $v)if(!is_numeric($v)||$v<0||$v>1)fail('Textura inválida');
        }
        if($g[2]<.05||$g[3]<.025)fail('Elipse muito pequena');
    }
    if($s['geometry']&&$s['geometry'][0][2]>=$s['geometry'][1][2])fail('A elipse de 0% deve ser menor que a de 100%');
    foreach(['points','table','regions','limits'] as $key){
        if(!is_array($s[$key]??null)||!array_is_list($s[$key])||count($s[$key])>100)fail('Lista inválida');
        foreach($s[$key] as $row){
            if(!is_array($row)||!array_is_list($row)||count($row)!==($key==='regions'?4:2))fail('Formato inválido em '.$key);
            foreach($row as $v)if(!(is_int($v)||is_float($v))||!is_finite($v))fail('Use números na calibração');
        }
    }
    if(count($s['regions'])>2||count($s['limits'])!==2)fail('Confira as duas entradas');
    foreach($s['limits'] as [$a,$b])if($a<0||$a>=$b||$b>100)fail('Limites das boias inválidos');
    foreach($s['regions'] as [$a,$b,$c,$d])if($a>=$c||$b>=$d||min($a,$b)<($s['fixedRegions']?0:-1)||max($c,$d)>1)fail('Região inválida');
    foreach(['points','table'] as $k){
        $p=$s[$k]; if(!$p&&$k==='table')continue;
        if(count($p)<2)fail('Inclua ao menos dois pontos');
        $x=$y=-1;
        foreach($p as [$a,$b]){
            if($a<0||$b<0||$a<=$x||$b<=$y||$a>($k==='points'?1:$s['height'])||$b>($k==='points'?$s['height']:$s['capacity']))fail('Pontos fora de ordem ou de escala');
            [$x,$y]=[$a,$b];
        }
        if($k==='table'&&($p[0]!=[0,0]||$x!=$s['height']||$y!=$s['capacity']))fail('Tabela deve ir de zero à capacidade máxima');
    }
    return $s;
}
function interpolate($x,$points,$perspective=false){
    for($i=1;$i<count($points);$i++){
        [$a,$b]=$points[$i-1]; [$c,$d]=$points[$i];
        if($x>=$a&&$x<=$c){
            $t=($x-$a)/($c-$a);
            if($perspective&&$a>0)$t*=$c/$x;
            return $b+($d-$b)*$t;
        }
    }
    return null;
}
function levelPct($h,$s){
    $low=$s['zero']??0;
    $high=$s['full']??$s['height'];
    return round(max(0,min(100,100*($h-$low)/($high-$low))),3);
}
// A foto pode ter contorno visível antes de existir uma escala física.
function readingValues($vision,$settings,$requiresGeometry){
    if($vision['size']===null)return [null,null,null,$vision['reason']??'Inconclusivo'];
    if($requiresGeometry&&empty($settings['geometry']))
        return [null,null,null,'Contorno detectado. Calibre as fotos de 0% e 100% para medir o nível.'];
    return measure($vision['size'],$settings);
}
function measure($size,$s){
    $p=$s['points'];$a=$p[0][0];$b=end($p)[0];
    // Tolerância de quantização das referências (até 3 pixels em 480).
    if(abs($size-$a)<=.006251)$size=$a;
    if(abs($size-$b)<=.006251)$size=$b;
    $h=interpolate($size,$p,true);
    if($h===null)return [null,null,null,'Fora da faixa calibrada'];
    $l=$s['table']?interpolate($h,$s['table']):$s['capacity']*$h/$s['height'];
    return [round($h,4),round($l,2),levelPct($h,$s),null];
}
function median($a){sort($a);$n=count($a);return ($a[intdiv($n,2)]+$a[intdiv($n-1,2)])/2;}
function trend($rows,$s){
    $unknown=['label'=>'Indeterminado','delta'=>null,'rate'=>null];
    if(!$rows||$rows[0]['pct']===null)return $unknown;
    $end=$rows[0]['ts']; $early=$late=$seen=[];
    foreach($rows as $r){
        $age=$end-$r['ts'];
        if($age>900)break;
        $slot=(int)floor($age/$s['interval']);
        if($r['pct']===null||isset($seen[$slot]))continue;
        $seen[$slot]=1;
        if($age>=720)$early[]=$r;
        if($age<=180)$late[]=$r;
    }
    $min=$s['interval']<=90?2:1;
    if(count($early)<$min||count($late)<$min||count($seen)<ceil(630/$s['interval']))return $unknown;
    $diff=fn($k)=>median(array_column($late,$k))-median(array_column($early,$k));
    $p=100*$diff('liters')/$s['capacity'];
    return ['label'=>abs($p)<=$s['tolerance']?'Estável':($p>0?'Subindo':'Caindo'),
        'delta'=>round($diff('liters')),'rate'=>round(3600*$diff('liters')/$diff('ts'))];
}
function recent($id,$version){
    $rows=sql("SELECT id,ts,pct,liters,vision,reason FROM readings WHERE tank=? AND version=? AND source<>'referencia' ORDER BY ts DESC,id DESC LIMIT 120",$id,$version)->fetchAll();
    foreach($rows as &$r)$r['vision']=json_decode($r['vision'],true);
    return $rows;
}
function evaluate($id,$s,$rows,$now){
    global $db;
    $first=$rows[0]??null;
    $stale=!$first||$now-$first['ts']>=3*$s['interval'];
    $trend=trend($rows,$s);
    $conditions=['Sem atualização'=>$stale&&($first||one("SELECT id FROM readings WHERE tank=? AND source='camera' LIMIT 1",$id))];
    $check=function($count,$fn)use($rows,$s){
        if(count($rows)<$count)return null;
        for($i=0;$i<$count;$i++){
            if($i&&$rows[$i-1]['ts']-$rows[$i]['ts']>1.6*$s['interval'])return null;
            $v=$fn($rows[$i]);if($v===null)return null;
            if(!$v)return false;
        }
        return true;
    };
    if($first&&!$stale){
        $conditions['Leitura indisponível']=$check(3,fn($r)=>$r['pct']===null);
        $conditions['Risco de vazamento']=$check(2,fn($r)=>$r['pct']===null?null:(float)$r['pct']>=100);
        foreach(['Reserva crítica'=>'critical','Reserva baixa'=>'low','Nível alto'=>'high'] as $name=>$key)
            $conditions[$name]=$check(2,fn($r)=>$r['pct']===null?null:($key==='high'?$r['pct']>=$s[$key]:$r['pct']<=$s[$key]));
        foreach($s['limits'] as $i=>[$lo,$hi]){
            $name=$i?'B':'A';
            foreach([false,true] as $on){
                $conditions['Entrada '.$name.($on?' • verificar fechamento':' • verificar abertura')]=$check($on?3:1+(int)ceil(300/$s['interval']),function($r)use($i,$lo,$hi,$on){
                    $j=$r['vision']['jets'][$i];
                    if($r['pct']===null||$j===null)return null;
                    return $j===$on&&($on?$r['pct']>=$hi:$r['pct']<=$lo);
                });
            }
        }
        $conditions['Reposição insuficiente']=$trend['delta']===null?null:($trend['label']==='Caindo'?$check((int)ceil(900/$s['interval']),function($r)use($s){
            $jets=array_slice($r['vision']['jets']??[],0,count($s['regions']??[]));
            if(in_array(true,$jets,true))return true;
            return !$jets||in_array(null,$jets,true)?null:false;
        }):false);
    }
    foreach($conditions as $kind=>$active){
        if($active===null)continue;
        $open=one('SELECT id FROM alerts WHERE tank=? AND kind=? AND ended IS NULL',$id,$kind);
        if($active&&!$open){
            sql('INSERT INTO alerts(tank,kind,started,evidence) VALUES(?,?,?,?)',$id,$kind,$now,$first['id']??null);
            $alert=$db->lastInsertId();
            zapEnqueue((int)one('SELECT tenant FROM tanks WHERE id=?',$id)['tenant'],(int)$alert,'aberto');
        }
        if(!$active&&$open){
            sql('UPDATE alerts SET ended=? WHERE id=?',$now,$open['id']);
            zapEnqueue((int)one('SELECT tenant FROM tanks WHERE id=?',$id)['tenant'],(int)$open['id'],'encerrado');
        }
    }
    return [$stale,$trend];
}
