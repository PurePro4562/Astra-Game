/* Original, compressed layout inspired by Times Square, New York City. */
(function(root){
  "use strict";
  const width=920,height=785;
  const roads=[
    {x1:414,y1:12,x2:414,y2:776,width:68,name:"Seventh Avenue"},
    {x1:342,y1:45,x2:616,y2:748,width:42,name:"Broadway"},
    {x1:142,y1:12,x2:142,y2:776,width:46,name:"Eighth Avenue"},
    {x1:760,y1:12,x2:760,y2:776,width:46,name:"Sixth Avenue"},
    ...[120,283,462,640].map((y,i)=>({x1:12,y1:y,x2:908,y2:y,width:44,name:"West "+[47,46,45,44][i]+"th Street"}))
  ];
  const buildings=[];
  function add(x,y,w,h,height,tone,name,sign,side){
    const landmark=/Idle Hour|Broadcast Tower|North Crown|Marquee Plaza|Ward Tower/.test(name);
    const grain=(x*13+y*7)%19-9;
    const spine=x+w>267&&x<548;
    const rise=name==="West End Theater"?68:Math.max(42,Math.round(height*(landmark?.47:.38))+grain)+(spine?(landmark?21:12):0);
    buildings.push({x,y,w,h,height:height+rise,artHeight:height,tone,name,sign,side,hero:!!sign});
  }
  add(170,16,91,75,125,"#4f505d","Fulton Building");
  add(267,18,51,74,84,"#63555a","Duffy Tower");
  add(445,15,98,79,155,"#525364","North Tower","MIDTOWN",2);
  add(557,15,175,82,96,"#4d5259","Hotel North");
  add(18,18,95,72,138,"#4e4650","Rankin Lofts");
  add(795,15,109,78,134,"#585361","Hudson Tower");
  add(16,147,95,111,96,"#595763","Apartment Row");
  add(171,148,110,117,115,"#514951","Westerline");
  add(289,149,62,113,91,"#645763","Shubert Court","NYC LIVE",1);
  add(471,146,63,111,138,"#54465f","North Crown","BROADWAY",2);
  add(543,147,104,104,147,"#625764","Marquee Plaza","NYC LIVE",3);
  add(662,147,71,111,95,"#534953","Edge Studios");
  add(791,148,113,111,124,"#595962","Wellington");
  add(18,314,91,120,112,"#514e59","Bennett House");
  add(169,312,93,110,88,"#524f59","Sullivan Hotel");
  add(271,316,99,112,126,"#554a57","Idle Hour Arcade","IDLE HOUR",1);
  add(544,311,87,120,152,"#4c4359","Palace","AFTER DARK",3);
  add(642,314,92,113,94,"#615763","Chelsea Club");
  add(789,314,116,119,119,"#53545c","Midtown East");
  add(15,492,99,117,96,"#585159","Wells Court");
  add(172,502,85,109,124,"#535666","Brill Annex");
  add(270,497,98,110,98,"#5f5059","West End Theater","TONIGHT",1);
  add(603,491,129,117,148,"#4b4f61","Broadcast Tower","SIGNAL",3);
  add(793,494,113,116,94,"#625461","Press Arcade");
  add(20,680,88,84,88,"#554955","Hart Building");
  add(173,674,99,87,104,"#534953","Park House");
  add(278,672,92,90,135,"#575665","Ward Tower","NIGHT SHIFT",1);
  add(448,673,102,89,116,"#545363","One Broadway","TIMES SQUARE",0);
  add(651,671,82,86,126,"#635465","Metro House");
  add(791,674,106,89,96,"#514d56","Union Exchange");
  const pois=[
    {id:"arcade",x:383,y:354,label:"Idle Hour Arcade",color:"#f4c668",kind:"pickup"},
    {id:"receiver",x:677,y:440,label:"Midtown Dispatch",color:"#88daca",kind:"delivery"},
    {id:"venue",x:429,y:143,label:"Velvet Room",color:"#f193bc",kind:"delivery"}
  ];
  const plaza={x:451,y:321,w:24,h:54};
  const world={name:"Times Square",width,height,waterline:width,roads,buildings,pois,plaza,metersPerUnit:.2,
    spawn:{x:413,y:532,angle:-Math.PI/2}};
  if(typeof module!=="undefined"&&module.exports)module.exports=world;
  (root.Midnight||(root.Midnight={})).World3D=world;
})(globalThis);
