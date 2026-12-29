const white = '#f4f7ff', gold = '#ffd98a', red = '#e5484d', green = '#2aa868', ink = '#161c47'
const snow = 'url(#snow)', light = 'url(#light)', night = 'url(#sky)', wood = 'url(#wood)'
const repeat = (n: number, draw: (i: number) => string) => Array.from({length:n}, (_,i)=>draw(i)).join('')
const at = (x: number,y: number,body: string,s = 1,a = 0) =>
  `<g transform="translate(${x} ${y}) rotate(${a}) scale(${s})">${body}</g>`
const box = (x: number,y: number,w: number,h: number,c: string,r = 0) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${c}" rx="${r}"/>`
const path = (d: string,c: string) => `<path d="${d}" fill="${c}"/>`
const line = (d: string,c: string,w = 2) => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round"/>`
const oval = (x: number,y: number,w: number,h: number,c: string,o = 1) =>
  `<ellipse cx="${x}" cy="${y}" rx="${w}" ry="${h}" fill="${c}" opacity="${o}"/>`
const dot = (x: number,y: number,r: number,c: string,o = 1) => oval(x,y,r,r,c,o)
const glow = (x: number,y: number,r: number) => dot(x,y,r,'url(#glow)')
const gradient = (id: string,...colors: string[]) => `<linearGradient id="${id}" x2="0" y2="1">`+
  colors.map((c,i)=>`<stop offset="${i/(colors.length-1)}" stop-color="${c}"/>`).join('')+'</linearGradient>'

function frame(id: string,body: string) {
  const defs = gradient('sky','#0a1030','#1b2a6b','#3b2f7a')+gradient('snow',white,'#c3cff3')+
    gradient('light','#ffae41','#fff4ba')+gradient('wood','#50213a','#7a3b1f','#ffb347')+
    gradient('ice','#5167bf','#96dafa','#869deb')+gradient('glass','#315496','#65bec1','#ffe294')+
    '<radialGradient id="glow"><stop stop-color="#ffcf6b" stop-opacity=".85"/><stop offset="1" stop-color="#ffb347" stop-opacity="0"/></radialGradient>'
  return '<svg viewBox="0 0 400 200" xmlns="http://www.w3.org/2000/svg" focusable="false">'+
    (`<defs>${defs}</defs>`+body).replaceAll('id="',`id="${id}-`).replaceAll('url(#',`url(#${id}-`)+'</svg>'
}

function flakes(seed: number,w = 400,h = 200,stars = false) {
  const rand = (max: number) => Math.floor((seed = seed*48271%2147483647)/2147483647*max)
  return repeat(stars ? Math.ceil(w/8):38,i=>{
    const x = rand(w), y = rand(h)
    if (stars && i%8===0) return at(x,y,path('M0-4 1-1 3 0 1 1 0 4-1 1-3 0-1-1Z',gold))
    return dot(x,y,stars ? .7 : .6+rand(14)/10,white,.3+rand(8)/10)
  })
}

function sky(seed: number,moon = 0,h = 150) {
  return box(0,0,400,200,night)+flakes(seed,400,h,true)+
    (moon ? glow(moon,37,48)+dot(moon,37,14,'#fff3c4'):'')+
    at(0,h,path('M0-36Q75-72 205-32T400-44V40H0Z','#1b2459')+
      repeat(21,i=>at(i*20,-(i*17%29),box(-11,-22,23,60,'#232a5c')+
        path('M-13-22 0-34 13-22Z','#232a5c')+box(-6,-18,3,5,i%3 ? '#917aa5':gold)+box(3,-18,3,5,'#786594'))))
}
const ground = path('M0 148Q85 138 200 151T400 146V200H0Z',snow)
const drift = path('M0 179Q80 166 192 189Q330 163 400 178V200H0Z',snow)
const star = glow(0,0,22)+path('M0-11 3-3 11-3 5 2 7 10 0 6-7 10-5 2-11-3-3-3Z','#ffdf66')+
  path('M0-11V0L-11-3H-3Z','#fff6bd')
const pane = glow(0,0,24)+box(-7,-11,14,22,light,5)+box(-.7,-11,1.4,22,'#893e31')+
  box(-7,-4,14,1.5,'#893e31')+box(-9,10,18,3,snow,1)
const lamp = oval(0,0,23,5,'#8293d1',.5)+box(-2,-62,4,62,ink)+box(-6,-8,12,9,ink,2)+
  box(-4,-49,8,3,gold)+path('M-11-72 0-84 11-72 6-54H-6Z',ink)+path('M-8-70H8L5-57H-5Z',light)+
  path('M-12-72 0-84 12-72Q7-70 0-75Q-7-70-12-72',white)+glow(0,-64,30)+dot(0,-64,4,'#fff8c7')

function garland(x: number,y: number,w: number,h: number,n: number,flags = false) {
  return at(x,y,line(`M0 0q${w/2} ${2*h} ${w} 0`,ink)+repeat(n,i=>{
    const t = (i+.5)/n, c = i%4===0 ? '#ff6056':i%4===2 ? '#74f6c3':'#fff4a8'
    return at(Math.round(w*t),Math.round(4*t*(1-t)*h),flags ? path('M-7 0H7L0 15Z',c):
      box(-1,0,2,4,ink)+glow(0,5,10)+dot(0,5,2.7,c),1,flags ? (1-2*t)*30:0)
  }))
}

function tree(x: number,y: number,s: number,festive = false) {
  return at(x,y,oval(0,0,35,5,'#8596d9',.48)+box(-5,-21,10,21,'#6a3941')+
    repeat(3,i=>at(0,-8-i*24,
      path('M0-57Q-14-24-36-3Q0 6 36-3Q14-24 0-57',i===0 ? '#126556':i===1 ? '#198556':green)+
      path('M0-57Q4-27-12 0Q14 2 36-3Q14-24 0-57','#11635855')+
      path('M-36-3-22-20Q-21-10-12-14Q-15-6-4-7Q13-13 18-9L23-17 36-3Q22 1 11-3Q2 3-10-2Q-22 2-36-3',snow)+
      (festive ? line('M-18-24Q0-12 18-24',gold)+repeat(5,j=>at(j*9-18,-18-(j-2)**2*1.6,
        glow(0,0,8)+dot(0,0,3.2,(i+j)%3 ? '#ffe472':red))):''),1-i*.157))+
    (festive ? at(0,-98,star):''),s)
}

function harbor() {
  const ship = path('M78 104H267L295 94L261 142H102Z',ink)+path('M94 129H270L261 142H102Z',red)+
    line('M79 104H267L295 94',gold,4)+repeat(8,i=>at(114+21*i,116,dot(0,0,6,'#465090')+dot(0,0,4,light)+glow(0,0,10)))+
    box(117,81,123,21,snow,3)+box(154,60,67,22,'#9b293c')+box(149,57,78,6,snow,3)+
    repeat(4,i=>box(159+16*i,65,11,13,light,2))+box(110,79,137,5,'#2a3a8a')+
    repeat(7,i=>box(125+i*16,87,10,12,'#293266',2))+
    at(134,79,box(-9,-32,18,32,red)+box(-10,-34,20,7,ink)+box(-9,-23,18,5,white)+
      repeat(9,i=>dot(-i*i,-40-i*4,5+i*1.5,white,.52-.055*i)))+
    box(200,20,3,37,ink)+path('M201 20 172 25 201 32',red)+dot(201,19,3,gold)+
    garland(82,103,119,-4,10)+at(201,25,garland(0,0,89,13,9),1,38)+
    line('M201 25 167 57M114 81 86 103M271 80V101',ink,1.5)+
    at(152,106,dot(0,0,10,white)+repeat(4,i=>at(0,0,box(-3,-10,6,6,red),1,90*i))+dot(0,0,5,ink))
  return sky(103,46,124)+box(0,121,400,79,'url(#ice)')+
    repeat(35,i=>box(i*71%394,124+i*23%74,8+i*7%43,1+i%2,i%5 ? '#dbfaff':gold,2))+
    path('M346 46 175 6V51L346 57 M346 46 400 28V62L346 57','#ffdc7f38')+
    at(344,124,path('M-20 0-10-65H10L20 0Z',snow)+path('M-18-12H18L15-28H-15ZM-13-43H13L10-59H-10Z',red)+
      box(-15,-87,30,23,ink)+box(-11,-84,22,17,light)+box(-19,-67,38,5,ink)+
      path('M-19-87 0-102 19-87',red)+glow(0,-75,43)+dot(0,-75,7,'#fffad1')+box(-4,-41,8,11,ink,4))+
    path('M289 128Q327 108 400 116V144Z',snow)+tree(388,126,.66)+ship+
    path('M80 145 123 135 180 143 254 137 307 145 225 150 171 146Z M274 174 332 156 400 155V169Z',snow)+
    path('M0 148H134L212 187V197H0Z','#70383d')+path('M0 148H134L212 187H0Z',snow)+
    repeat(3,i=>at(62+i*60,154+i*16,box(-7,-26,14,32,'#6b3840')+oval(0,-26,9,4,white)))+
    line('M62 134Q88 162 122 150Q147 182 182 166','#ac6c42',3)+at(28,173,lamp,1.15)
}

function mansion() {
  const turret = box(-25,76,50,82,'#39427f')+box(13,76,12,82,'#2c3472')+
    path('M-34 76Q-12 53 0 16Q12 53 34 76','#7a1f2b')+path('M0 16Q11 54 34 76H11Z','#561b39')+
    path('M0 16Q5 32 12 46L4 42-1 51-6 40-12 46Z',snow)+box(-34,73,68,6,snow,3)+
    box(-1,8,2,12,gold)+dot(0,9,3,gold)+at(-10,96,pane,.9)+at(10,96,pane,.9)+at(0,133,pane,1.4)+
    box(-27,111,54,4,'#6874ae')
  const fence = box(0,142,108,4,ink)+box(0,166,108,4,ink)+repeat(10,i=>at(i*11,133,
    box(-1.5,0,3,43,ink)+path('M0-7 4 0 0 5-4 0Z',gold)))
  return sky(230,52)+ground+tree(61,155,1)+tree(347,156,.95)+
    box(102,79,196,80,'#262d66')+path('M98 82 128 43H272L302 82Z','#2a3a8a')+
    box(128,41,144,6,snow,3)+box(116,80,164,5,white)+
    repeat(2,i=>at(150+i*100,0,at(0,101,pane)+at(0,134,pane,1.12)))+
    box(168,72,64,88,'#39427f')+path('M158 77 200 31 242 77Z','#7a1f2b')+
    line('M158 77 200 31 242 77',white,6)+dot(200,64,10,light)+glow(200,64,20)+
    at(187,92,pane,.95)+at(213,92,pane,.95)+box(181,112,38,46,ink,16)+box(185,117,30,41,light,14)+
    box(199,117,2,41,'#782933')+box(177,154,46,7,white)+box(170,161,60,5,'#97a7d8')+
    at(104,0,turret)+at(296,0,turret)+garland(165,105,70,6,6)+
    path('M170 166H230L296 200H108Z','#aab9e8')+tree(20,170,1.22)+tree(377,166,1.33)+
    repeat(2,i=>at(i*400,0,`<g transform="scale(${i ? -1:1} 1)">`+fence+
      box(105,126,17,54,'#333769')+box(101,123,25,6,snow,3)+glow(114,114,24)+dot(114,114,8,light)+
      line('M121 133Q142 128 166 105V166L121 176Z',ink,4)+
      repeat(5,j=>box(126+j*9,131-j*5,3,43+j*3,ink))+dot(166,104,4,gold)+'</g>'))+
    path('M0 171Q111 163 157 200H0 M400 173Q305 161 247 200H400',snow)
}

function room() {
  return box(0,0,400,200,wood)+repeat(14,i=>box(i*31,0,2,160,'#652739'))+
    box(0,155,400,45,'#692939')+repeat(11,i=>line(`M${200+(i-5)*36} 155L${200+(i-5)*64} 200`,'#481e32',2))+
    box(0,154,400,5,'#4e1f31')
}

function attic() {
  const chest = oval(0,0,62,7,'#37172c',.65)+box(-50,-61,100,61,'#441e30',11)+
    box(-47,-58,94,55,'#ac4e2c',9)+box(-46,-52,92,6,'#da7838',3)+
    repeat(3,i=>box(-47,-12-i*10,94,2,'#76312b'))+box(-50,-37,100,4,'#41172a')+
    repeat(2,i=>at(i*68-34,0,box(-5,-60,10,59,'#e69842',2)+
      repeat(3,j=>dot(0,-8-j*22,2,'#87332b'))))+box(-10,-41,20,19,gold,3)+
    dot(0,-35,3,'#56202a')+box(-1.5,-35,3,9,'#56202a')
  const candle = box(-5,-23,10,23,'#ffe5bf',2)+glow(0,-28,28)+path('M0-22Q-9-24 1-39Q8-23 0-22','#fff9bd')
  return room()+path('M0 0H142L0 102ZM400 0H258L400 102Z','#371b32')+
    line('M-10 115 148-5 M410 115 252-5 M0 91H400','#481c2f',18)+
    line('M-10 125 148 5 M410 125 252 5 M0 100H400','#a64f30',4)+
    glow(200,72,93)+dot(200,71,55,'#552033')+dot(200,71,50,'#df8540')+
    '<defs><clipPath id="port"><circle cx="200" cy="71" r="46"/></clipPath></defs>'+
    '<g clip-path="url(#port)">'+box(154,25,92,92,night)+at(154,25,flakes(316,92,92,true)+flakes(308,92,92))+
    glow(222,50,21)+dot(222,50,10,'#fffada')+tree(177,115,.45)+tree(232,122,.51)+
    path('M150 103Q193 96 250 110V120H150Z',snow)+box(197,23,6,96,'#a24e2d')+box(150,68,100,6,'#a24e2d')+'</g>'+
    garland(-10,6,166,35,12)+garland(244,6,166,35,12)+
    box(22,109,91,56,'#8a392c')+line('M26 112 108 161M26 161 108 112','#c06033',7)+
    at(66,109,chest,.66,-6)+at(324,161,chest,1,-3)+at(101,182,chest,1.28)+
    at(83,104,candle)+at(101,104,candle,.72)+at(346,99,candle)+
    at(221,177,oval(0,0,44,6,'#461f31')+repeat(3,i=>at(i%2*4,-i*12,
      box(-32,-12,64,13,i===0 ? green:i===1 ? red:'#303972',3)+box(-28,-9,60,7,'#ffe4ac')))+
      at(2,-36,candle,1.2))+
    repeat(3,i=>at(284+i*24,176+i%2*6,box(-3,-16,6,7,gold)+dot(0,0,12,i===0 ? green:i===1 ? red:gold)+
      dot(-4,-5,3,white,.7)))+at(370,181,star,1.6,14)
}

function pendant(x: number,y: number,s = 1,length = 100) {
  return at(x,y,box(-1,-length,2,length,ink)+glow(0,7,42)+dot(0,8,9,light)+
    path('M-16 6Q-12-7 0-7Q12-7 16 6','#883439')+box(-17,5,34,4,gold,2)+dot(0,12,4,'#fffada'),s)
}

function greenhouse() {
  const plant = path('M-13-18H13L9 0H-9Z','#9e4031')+box(-16,-21,32,6,'#d9733b',2)+
    repeat(7,i=>at(0,-21,path('M0 0Q-16-18 0-41Q15-18 0 0',i%2 ? '#126556':green)+
      line('M0 0V-30','#82d685',1),i%2 ? 1.18:.85,i*23-69))+
    repeat(3,i=>at(i*14-14,-46-i%2*16,repeat(5,j=>at(0,0,oval(0,-5,4,6,red),1,72*j))+dot(0,0,4,gold)))
  const ribs = '#203b56'
  return sky(418,55)+ground+tree(27,156,.95)+tree(375,152,1.14)+
    path('M50 155V82L200 24 350 82V155Z','url(#glass)')+
    repeat(2,i=>at(i*400,0,`<g transform="scale(${i ? -1:1} 1)">`+
      line('M50 155V82L200 24 M50 82H200 M86 69V154 M120 56V154 M50 110H139',ribs,4)+
      line('M49 79 199 21',snow,6)+pendant(102,80,.72,28)+
      at(75,150,plant,.76)+at(113,153,plant,.88)+
      path('M56 87H69L54 122V95 M92 94V87H111L92 128Z','#e7ffff40')+'</g>'))+
    path('M136 160V80A64 64 0 0 1 264 80V160Z','url(#glass)')+
    line('M136 160V80A64 64 0 0 1 264 80V160 M136 80H264 M200 16V80 M155 35 200 80 245 35',ribs,5)+
    line('M139 55A66 66 0 0 1 261 55',snow,7)+
    box(197,4,6,12,ribs)+dot(200,7,5,gold)+
    pendant(200,60,1,42)+
    path('M173 160V112A27 27 0 0 1 227 112V160Z',ribs)+
    path('M178 160V112A22 22 0 0 1 222 112V160Z',light)+box(198,90,4,70,ribs)+
    box(177,111,46,4,ribs)+box(177,141,46,4,ribs)+dot(192,127,3,'#903e2b')+dot(208,127,3,'#903e2b')+
    at(155,155,plant,.82)+at(245,155,plant,.82)+box(48,151,126,9,ribs)+box(226,151,126,9,ribs)+
    box(165,159,70,6,snow,3)+box(155,165,90,6,'#9babe0',3)+garland(133,76,134,10,10)+
    tree(8,185,1.1)+tree(392,188,.95)+drift+at(66,182,lamp,.84)+at(334,182,lamp,.84)
}

function fireworks() {
  function burst(x: number,y: number,s: number,c: string) {
    return at(x,y,dot(0,0,44,c,.08)+glow(0,0,34)+repeat(24,i=>at(0,0,
      path('M0-4Q-4-23 1-47Q0-32 2-17Z',i%3 ? c:white)+dot(1,-52,2,c)+dot(3,-58,1,white)+
      (i%4 ? '':at(2,-61,star,.35)),i%2 ? .72:1,i*15))+dot(0,0,4,'#fffae2'),s)
  }
  return sky(504,0,165)+line('M172 145Q178 102 201 71M310 140Q321 99 310 66M74 150Q50 96 71 60','#ffd98a88',1.5)+
    burst(68,61,.89,'#ff8198')+burst(132,33,.46,'#86fff0')+burst(201,71,1.04,'#ffcf6b')+
    burst(310,59,.86,'#76fcec')+burst(365,88,.51,'#ff89a1')+
    repeat(10,i=>at(13+i*43,171-(i*17%28),box(-22,-25,44,67,i%2 ? '#262d66':'#2c3472')+
      box(9,-42,6,16,'#232a5c')+path('M-26-25 0-45 26-25Z',i%2 ? '#7a1f2b':'#2a3a8a')+
      line('M-26-25 0-45 26-25',snow,4)+at(-10,-10,pane,.65)+at(10,-10,pane,.65)))+
    path('M0 166Q84 151 212 175T400 159V200H0Z',snow)+
    repeat(14,i=>box(i*32,169,4,25,ink))+box(0,169,400,4,ink)+box(0,182,400,3,ink)+
    repeat(4,i=>garland(i*96,166,96,10,8))+tree(9,189,.94)+tree(390,190,1.05)+
    path('M0 185Q122 172 215 194T400 181V200H0Z',snow)+at(54,191,lamp,.81)+at(346,191,lamp,.81)
}

function school() {
  const man = oval(0,0,29,4,'#96abe2')+
    path('M-16-19-35-36-30-34-31-43-28-34-13-24 M12-20 34-32 31-27 37-27 12-16','#603b45')+
    dot(0,-19,21,snow)+dot(0,-48,16,snow)+box(-15,-38,30,7,red,3)+box(6,-35,7,18,red,2)+
    dot(-7,-50,2,ink)+dot(3,-50,2,ink)+path('M0-47-21-44 0-42','#ff7628')+
    dot(-2,-24,2,ink)+dot(-2,-14,2,ink)+box(-17,-62,34,7,green,3)+box(-12,-74,24,14,'#146651',6)+dot(1,-75,5,white)
  return sky(615)+ground+tree(23,152,.95)+tree(376,156,1.08)+
    box(62,72,276,83,'#8a3941')+box(62,110,276,4,'#d27753')+
    path('M49 74 75 49H325L351 74Z','#2a3a8a')+line('M50 71 75 48H325L350 71',snow,6)+
    repeat(2,i=>at(81+183*i,0,repeat(3,j=>at(j*28,0,at(0,92,pane,1.24)+at(0,132,pane,1.24)))))+
    box(153,63,94,92,'#bf5c45')+path('M140 68 200 23 260 68Z','#7a1f2b')+
    line('M140 68 200 23 260 68',snow,7)+dot(200,58,16,ink)+dot(200,58,13,'#fff6d8')+
    line('M200 48V58L207 61',ink)+dot(200,58,2,red)+
    box(173,98,54,55,ink,3)+repeat(2,i=>box(178+24*i,103,20,35,light,2))+
    box(157,93,7,62,'#ffd3ab')+box(236,93,7,62,'#ffd3ab')+box(147,86,106,10,'#7a1f2b')+
    box(145,84,110,6,snow,3)+garland(152,94,96,10,8)+
    repeat(3,i=>box(159-i*8,152+6*i,82+16*i,6,i%2 ? '#8293d1':snow,2))+
    garland(-22,-7,184,21,11,true)+garland(238,-7,184,27,11,true)+
    tree(80,179,1.43,true)+drift+at(303,186,man,1.09)+at(367,177,lamp,.87)
}

function cafe() {
  const cup = dot(9,-9,6,gold)+dot(9,-9,3,'#9b402c')+box(-9,-16,18,16,white,5)+
    oval(0,-14,8,2,'#63313c')+box(-9,-9,18,3,red)+oval(0,0,14,2,gold)+
    line('M0-21Q-5-25 0-29T0-37','#fff9de90',2)
  const table = oval(0,0,47,5,'#391d30',.65)+box(-4,-38,8,36,'#3a1c30')+box(-22,-5,44,6,'#3a1c30',3)+
    box(-44,-43,88,10,'#af5030',4)+oval(0,-43,44,6,gold)+at(-14,-44,cup)+at(16,-43,cup,.82)
  const cake = oval(0,0,27,3,white)+box(-21,-22,42,22,'#662837',4)+box(-21,-11,42,4,'#ffe7aa')+
    box(-21,-22,42,6,'#ffb1ab',3)+repeat(5,i=>dot(-16+i*8,-22,5,'#fff6dc'))+
    repeat(3,i=>dot(-12+i*12,-28,4,red))
  const muffin = oval(0,0,15,2,white)+path('M-11-14H11L8 0H-8Z',red)+
    box(-13,-18,26,8,gold,4)+box(-9,-23,18,7,'#fff2dc',4)+dot(0,-26,4,red)
  return room()+box(16,25,159,99,'#41182c',6)+box(22,31,147,84,night)+
    at(22,31,flakes(704,147,84,true)+flakes(711,147,84))+glow(136,58,26)+dot(136,58,12,'#fffada')+
    tree(53,115,.67)+tree(83,116,.47)+box(22,107,147,8,snow)+
    box(92,30,6,88,'#a04c2b')+box(20,73,153,5,'#a04c2b')+box(10,115,171,8,gold,3)+
    box(225,33,157,48,'#502135',4)+repeat(5,i=>at(240+i*31,68,cup,.84))+
    box(220,69,166,7,'#ec9045',2)+pendant(194,47,1.18)+pendant(362,35,.93)+
    garland(-10,-3,207,24,15)+garland(197,-3,213,22,15)+
    box(203,83,182,98,'#712338',7)+box(210,90,168,65,wood,3)+
    repeat(4,i=>at(232+i*41,117,muffin,.84))+box(207,118,173,4,gold)+
    repeat(3,i=>at(239+i*55,152,cake,.9))+
    path('M210 90H378V155H210Z','#c6f4ff20')+path('M227 90H239L214 155H210V135ZM324 90H345L317 155H296Z','#fffffc30')+
    box(198,80,192,9,gold,4)+box(198,155,192,7,'#ffb347',3)+box(204,166,180,4,'#ad4f32')+
    box(-8,127,162,50,'#8a273a',13)+box(-8,149,164,22,'#cc4442',9)+
    at(55,191,table,1.17)+at(174,184,table,.88)
}

export const illustrations: Record<string, () => string> = {
  harbor: () => frame('harbor',harbor()+flakes(821)),
  mansion: () => frame('mansion',mansion()+flakes(976)),
  attic: () => frame('attic',attic()),
  greenhouse: () => frame('greenhouse',greenhouse()+flakes(141)),
  fireworks: () => frame('fireworks',fireworks()+flakes(385)),
  school: () => frame('school',school()+flakes(203)),
  cafe: () => frame('cafe',cafe())
}
