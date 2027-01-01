<?php
require __DIR__.'/../web/core.php';
function check($value){if(!$value)throw new Exception('Assertion failed');}
$s=settings(defaults());
check(measure(.21667,$s)[1]==0);
check(measure(.87292,$s)[1]==150000);
check(measure(.99,$s)[0]===null);
$s['points']=[[.2,0],[.4,15],[.8,30]];
$s['table']=[[0,0],[15,50000],[30,150000]];
check(measure(.4,$s)[1]==50000);
$s['zero']=2;$s['full']=28;
check(levelPct(1,$s)===0.0&&levelPct(2,$s)===0.0);
check(levelPct(15,$s)===50.0&&levelPct(28,$s)===100.0&&levelPct(29,$s)===100.0);
check(measure(.4,$s)[2]===50.0&&measure(.4,$s)[1]==50000);
foreach([-1=>'Caindo',0=>'Estável',1=>'Subindo'] as $sign=>$label){
 $rows=[];
 for($i=0;$i<=15;$i++)$rows[]=['ts'=>2000-60*$i,'pct'=>50-$sign*$i,'liters'=>75000-1500*$i*$sign];
 check(trend($rows,$s)['label']===$label);
 check(trend(array_slice($rows,0,6),$s)['label']==='Indeterminado');
}
echo "Math OK\n";
