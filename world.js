/* PORT MERCER / fixed district. Coordinates are world units; +x east, +y south. */
(function (root, build) {
  const world = build();
  if (typeof module !== "undefined" && module.exports) module.exports = world;
  (root.Midnight || (root.Midnight = {})).World = world;
})(globalThis, function () {
  "use strict";
  const width = 1250, height = 950, waterline = 1120;
  // Every marked stop is on a connected street; world boundaries include the quay wall.
  const streetsX = [125,385,640,865,1070], streetsY = [120,340,580,820];
  const roads = streetsX.map((x,i) => ({x1:x,y1:48,x2:x,y2:902,width:i===4?55:58, name:["Breakwater","Rook","Signal","Union","Quayside"][i]}))
    .concat(streetsY.map((y,i) => ({x1:42,y1:y,x2:1100,y2:y,width:i===2?66:58,name:["North Cross","Hollis","Lamp Street","Market"][i]})));
  const buildings = [];
  function b(x,y,w,h,z,tone,name) { buildings.push({x,y,w,h,height:z,tone,name}); }
  b(173,167,82,61,39,"#4b4557","Aster Hotel"); b(267,167,74,133,28,"#344c59","Eastline");
  b(175,244,77,58,21,"#6a5450","Corner Mart");
  b(430,166,75,128,46,"#535267","Meridian House"); b(518,167,75,60,25,"#3c5355","Relay Print"); b(520,240,75,56,29,"#614d59","No. 41");
  b(687,165,132,65,38,"#575065","Tern Rooms"); b(700,250,119,52,25,"#39515d","Rook Records");
  b(908,162,117,134,49,"#50384c","Velvet Room");
  b(170,387,74,143,28,"#525058","Hollis Lofts"); b(260,389,76,62,29,"#465b69","Signal Laundry"); b(261,466,76,64,23,"#645454","Fern Bar");
  b(430,387,109,91,29,"#59475e","Idle Hour Arcade"); b(550,389,44,88,25,"#494e59","Fuse");
  b(433,493,159,38,20,"#3f545b","Arcade Annex");
  b(687,390,64,138,49,"#504d62","Morrow Tower"); b(766,389,53,70,33,"#50575b","Jetty");
  b(768,472,51,57,27,"#695951","Dock Café"); b(911,399,111,128,38,"#475b61","Transit Works");
  b(170,630,163,52,28,"#534b52","Port Flats"); b(172,699,80,74,22,"#4c5159","Auto Parts"); b(269,697,65,76,32,"#64534f","Mason Supply");
  b(432,628,63,146,34,"#485863","Union Storage"); b(512,630,77,74,28,"#635057","Shortwave"); b(512,719,81,54,20,"#455554","Signal Works");
  b(688,633,130,63,32,"#534c5c","Exchange"); b(700,713,117,59,23,"#575050","Market Hall");
  b(911,633,112,146,32,"#3c5657","Port Receiver");
  // Edge lots anchor the district and preserve an open, connected ring route.
  b(183,19,142,53,36,"#4b515e","North Pier"); b(444,15,145,52,34,"#4d4355","Orpheum");
  b(701,16,107,51,23,"#535858","Rook Motors"); b(915,18,108,50,29,"#515c61","North Crane");
  b(17,168,62,135,32,"#474957","West Annex"); b(16,393,62,136,41,"#51515c","Marlowe");
  b(20,626,61,143,30,"#485355","Fuel Depot"); b(175,868,155,64,23,"#524a4b","Brindle");
  b(432,868,158,65,26,"#454d5b","Orion"); b(691,872,132,58,24,"#555457","South Baths");
  b(915,864,109,66,22,"#55565a","Freight House");
  const pois = [
    {id:"arcade", x:399, y:420, label:"Idle Hour Arcade", color:"#e2bc68", kind:"pickup"},
    {id:"receiver", x:1058, y:733, label:"Port Receiver", color:"#88daca", kind:"delivery"},
    {id:"venue", x:937, y:134, label:"Velvet Room", color:"#e596ac", kind:"delivery"}
  ];
  return {width,height,waterline,metersPerUnit:0.20,roads,buildings,pois,spawn:{x:244,y:580,angle:0}};
});
