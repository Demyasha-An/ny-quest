const white = '#f4f7ff', gold = '#ffd98a', red = '#e5484d', green = '#2aa868'
const ink = '#161c47', brass = '#bd672b', snow = 'url(#snow)', light = 'url(#light)'
const repeat = (n: number, draw: (i: number) => string) => Array.from({length:n}, (_,i)=>draw(i)).join('')
const path = (d: string, fill: string) => `<path d="${d}" fill="${fill}"/>`
const line = (d: string, color: string, width: number) =>
  `<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`
const box = (x: number,y: number,w: number,h: number,color: string,r = 0) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${color}" rx="${r}"/>`
const oval = (x: number,y: number,w: number,h: number,color: string,a = 1) =>
  `<ellipse cx="${x}" cy="${y}" rx="${w}" ry="${h}" fill="${color}" opacity="${a}"/>`
const dot = (x: number,y: number,r: number,color: string,a = 1) => oval(x,y,r,r,color,a)
const glow = (x: number,y: number,r: number) => dot(x,y,r,'url(#glow)')
const at = (x: number,y: number,body: string,s = 1,a = 0) =>
  `<g transform="translate(${x} ${y}) rotate(${a}) scale(${s})">${body}</g>`
const shadow = (x: number,y: number,r: number) => oval(x,y,r,r*.14,'#7387ce',.5)

function gradient(id: string,...colors: string[]) {
  return `<linearGradient id="${id}" x2="0" y2="1">`+
    colors.map((c,i)=>`<stop offset="${i/(colors.length-1)}" stop-color="${c}"/>`).join('')+'</linearGradient>'
}

function frame(id: string,body: string,seed: number) {
  const defs = gradient('sky','#0a1030','#1b2a6b','#3b2f7a')+gradient('snow',white,'#c3cff3')+
    gradient('light','#ffae41','#fff4ba')+gradient('wood','#50213a','#7a3b1f','#ffb347')+
    '<radialGradient id="glow"><stop stop-color="#ffcf6b" stop-opacity=".85"/><stop offset="1" stop-color="#ffb347" stop-opacity="0"/></radialGradient>'
  return '<svg viewBox="0 0 400 200" xmlns="http://www.w3.org/2000/svg" focusable="false">'+
    (`<defs>${defs}</defs>`+body+(seed ? flakes(seed):'')).replaceAll('id="',`id="${id}-`).replaceAll('url(#',`url(#${id}-`)+'</svg>'
}

function flakes(seed: number,w = 400,h = 200,stars = false) {
  const pick = (n: number) => Math.floor((seed = seed*16807%2147483647)*n/2147483647)
  return repeat(stars ? Math.ceil(w/7):38,i=>{
    const x = pick(w), y = pick(h)
    if (stars && i%7===0) return at(x,y,path('M0-4 1-1 3 0 1 1 0 4-1 1-3 0-1-1Z',gold),.85)
    return dot(x,y,stars ? .35+pick(7)/10:.6+pick(15)/10,white,(3+pick(8))/10)
  })
}

function night(seed: number,moon: number) {
  return box(0,0,400,200,'url(#sky)')+flakes(seed,400,115,true)+
    (moon ? glow(moon,36,53)+dot(moon,36,14,'#fff3c4'):'')+
    path('M0 94Q52 53 160 90T400 73V160H0Z','#1b2459')+
    repeat(29,i=>at(i*15,127, path('M0-65-13-25H-9L-19 6H19L9-25H13Z','#232a5c'),.48+i*17%8/11))
}

const ground = (y: number) => at(0,y,path('M0 0Q82-12 202 0T400-6V100H0Z',snow))
const drift = path('M0 177Q63 167 177 187T400 172V200H0Z',snow)
const wind = repeat(18,i=>at(i*73%400,i*47%200,oval(0,0,6+i%10,.85,white,.42),1,-16))

function pane(x: number,y: number,s = 1) {
  return at(x,y,glow(0,0,22)+box(-6,-8,12,16,light,2)+box(-.6,-8,1.2,16,'#8a483b')+
    box(-6,-3,12,1.3,'#8a483b')+box(-8,8,16,2,white,1),s)
}

function house(x: number,y: number,s: number,i: number) {
  return at(x,y,box(-30,-45,60,55,i%2 ? '#262d66':'#2c3472')+
    box(13,-63,8,21,'#453058')+box(11,-65,12,4,white,2)+
    path('M-35-43 0-71 35-43Z',i%2 ? '#7a1f2b':'#2a3a8a')+
    path('M-37-44-3-72Q0-75 4-72L37-44Q31-40 23-47L0-63-25-46Q-32-40-37-44',snow)+
    dot(0,-52,4,gold)+repeat(3,j=>pane(j*19-19,-26,.8)),s)
}

const street = (y: number) => repeat(8,i=>house(14+i*55,y+i*11%9,.84+i*7%5*.081,i))
function garland(x: number,y: number,w: number,drop: number,n: number) {
  return at(x,y,line(`M0 0q${w/2} ${drop*2} ${w} 0`,ink,1.6)+repeat(n,i=>{
    const t = (i+.5)/n
    return at(Math.round(t*w),Math.round(4*t*(1-t)*drop),
      box(-.8,0,1.6,4,ink)+glow(0,6,9)+dot(0,6,2.6,i%4===0 ? '#ff6056':i%4===2 ? '#74f6c3':'#fff4a8'))
  }))
}

const star = glow(0,0,24)+path('M0-11 3-3 11-3 5 2 7 10 0 6-7 10-5 2-11-3-3-3Z','#ffdf66')+
  path('M0-11V0L-11-3H-3Z','#fff6bd')
function tree(x: number,y: number,s: number,festive = false) {
  return at(x,y,shadow(0,0,36)+box(-5,-21,10,21,'#6a3941')+
    repeat(3,i=>at(0,-8-i*24,
      path('M0-57Q-14-24-36-3Q0 6 36-3Q14-24 0-57',i===0 ? '#126556':i===1 ? '#198556':green)+
      path('M0-57Q4-27-12 0Q14 2 36-3Q14-24 0-57','#11635855')+
      path('M-36-3Q-27-12-22-20Q-21-10-12-14Q-15-6-4-7Q13-13 18-9L23-17 36-3Q22 1 11-3Q2 3-10-2Q-22 2-36-3',snow)+
      (festive ? line('M-17-24Q0-12 17-24',gold,1.3)+
        repeat(5,j=>at(j*9-18,-18-(j-2)**2*1.6,glow(0,0,8)+dot(0,0,3.2,(i+j)%3 ? '#ffe472':red))):''),
      1-i*.157))+(festive ? at(0,-98,star):''),s)
}

function lamp(x: number,y: number,s = 1) {
  return at(x,y,shadow(0,0,25)+oval(0,0,29,7,'url(#glow)')+
    box(-2,-62,4,62,ink)+box(-6,-8,12,9,ink,2)+box(-4,-49,8,3,gold)+
    path('M-11-72 0-84 11-72 6-54H-6Z',ink)+path('M-8-70H8L5-57H-5Z',light)+
    path('M-12-72 0-84 12-72Q7-70 0-75Q-7-70-12-72',white)+glow(0,-64,30)+dot(0,-64,4,'#fff8c7'),s)
}

const wheel = dot(0,0,16,ink)+dot(0,0,12,brass)+dot(0,0,10,'#75283a')+
  repeat(4,i=>at(0,0,box(-1,-10,2,20,gold),1,i*45))+dot(0,0,5,red)
function carriage(festive = false) {
  return box(0,-62,96,60,'#a42540',6)+box(-2,-66,100,9,snow,4)+
    (festive ? box(8,-53,43,38,'#353661',4)+glow(30,-34,29)+tree(30,-16,.34,true)+pane(72,-36,1.6):
      repeat(4,i=>pane(15+i*22,-36,1.34)))+
    box(0,-12,96,4,gold)+box(-5,-4,106,7,ink)+at(19,5,wheel,.76)+at(76,5,wheel,.76)
}

function station() {
  const clock = glow(0,0,40)+dot(0,0,22,brass)+dot(0,0,20,gold)+dot(0,0,18,'#fff6d8')+
    repeat(12,i=>at(0,0,box(-.8,-17,1.6,i%3 ? 2:4,ink),1,i*30))+
    line('M-7-7 0 0 2-13',ink,2.5)+dot(0,0,2,red)
  return night(125,318)+street(145)+ground(144)+box(24,78,217,72,'#394480')+
    path('M12 85 43 57H226L253 85Z','#7a1f2b')+box(38,54,190,7,snow,4)+
    box(12,81,240,7,snow,3)+repeat(4,i=>pane(41+i*26+(i>1 ? 103:0),116,1.5))+
    path('M85 148V58L133 21 181 58V148Z','#262d66')+
    line('M77 62 133 18 189 62','#7a1f2b',12)+line('M75 58 133 14 191 58',snow,7)+
    at(133,60,clock)+box(106,93,54,55,ink,5)+box(111,97,44,46,light,2)+
    box(131,97,4,46,'#823244')+box(111,108,44,4,'#823244')+
    box(77,85,112,7,snow,3)+garland(78,92,110,7,9)+
    box(0,146,400,15,'#56629a')+box(0,144,400,6,snow)+box(0,166,400,5,ink)+
    at(221,151,carriage()+at(104,0,carriage()))+tree(8,157,1.2)+
    path('M0 151Q135 148 228 179T400 177V200H0Z',snow)+lamp(58,177,1.1)+
    at(156,176,shadow(0,0,28)+line('M-7-22V-28H7V-22',ink,3)+box(-20,-23,40,23,'#974135',4)+
      repeat(2,i=>box(i*23-13,-23,4,23,gold))+box(-3,-16,6,6,brass,1),1,-5)
}

function train() {
  const engine = box(0,-83,64,84,'#127365',5)+box(-5,-88,74,9,snow,4)+pane(18,-58,1.58)+pane(46,-58,1.58)+
    box(55,-51,88,49,'#284478',15)+box(105,-73,17,26,ink)+path('M99-83H129L122-68H105Z',ink)+
    box(98,-86,32,5,red,2)+repeat(3,i=>box(65+i*27,-51,5,48,'#bb8036'))+
    oval(137,-27,15,24,ink)+path('M142-32 240-72V22L142-22Z','#ffe59655')+
    glow(145,-27,55)+dot(145,-27,12,gold)+dot(145,-27,8,'#fff9ce')+
    box(-8,-8,166,10,red,2)+path('M137 2H152L170 21H142Z','#8d2a35')+
    repeat(4,i=>at(16+i*35,4,wheel))+box(14,6,110,4,gold,2)
  return night(622,76)+ground(125)+tree(25,126,1.04)+tree(370,133,1.2)+tree(335,129,.8)+
    repeat(17,i=>box(i*24,158,12,19,'#776094',2))+box(0,161,400,5,ink)+box(0,172,400,4,'#675078')+
    at(213,145,at(114,-91,repeat(15,i=>dot(-i*i*.98,-Math.min(i*6,28),6+i*1.6,white,(55-i*3)/100)))+
      at(-208,0,carriage(true))+at(-104,0,carriage())+engine)+
    path('M0 170Q82 152 160 177Q255 191 300 160Q327 138 352 146Q372 121 400 119V200H0Z',snow)+
    drift+wind
}

function forest() {
  const fox = shadow(3,0,27)+path('M8-3Q25-20 41-12Q32 5 8-3','#f27a35')+
    path('M30-14Q36-15 41-12Q37-5 31-4L32-8 27-9',white)+oval(0,-12,10,13,'#ec692c')+
    oval(-3,-10,5,9,white)+path('M-17-39-7-33H2L11-39 9-22-3-15-16-22Z','#ff8939')+
    path('M-16-24Q-6-24-3-19Q2-25 9-24L-3-15Z',white)+dot(-3,-18,2,ink)+dot(-10,-27,1.6,ink)+dot(3,-27,1.6,ink)
  return night(456,194)+house(214,115,.56,1)+ground(113)+
    repeat(12,i=>i===6 ? '':tree(i*37,118+i%3*3,.48+i*7%5*.1))+
    path('M0 123Q105 104 202 123T400 118V200H0Z',snow)+
    path('M214 116C127 137 313 141 104 200H263C345 137 157 137 218 116','#a7b9ed')+
    tree(137,139,1.07)+tree(277,138,1.08)+tree(61,154,1.51)+tree(345,159,1.55)+
    lamp(170,159,1.06)+at(291,176,fox,1.07)+
    path('M0 160Q77 153 126 200H0 M259 200Q345 163 400 173V200',snow)+tree(5,192,1.4)+tree(399,194,1.25)
}

function road() {
  const sign = shadow(0,0,30)+box(-5,-87,10,87,'#763e39')+box(-7,-89,14,6,white,3)+
    at(0,-71,path('M-34-10H23L37 0 23 10H-34Z','#ad4c33')+box(-36,-12,61,5,snow,2)+line('M-17 0H19M14-4 19 0 14 4',gold,3),1,-6)+
    at(0,-47,path('M-37 0-23-10H34V10H-23Z','#256c60')+box(-25,-12,61,5,snow,2)+line('M17 0H-19M-14-4-19 0-14 4',white,3),1,6)
  return night(789,256)+at(65,36,street(138),.58)+ground(115)+
    path('M183 108C334 125 82 141 51 200H338C169 154 369 119 192 108','#94a7dc')+
    line('M192 111C323 128 125 150 111 200M198 111C333 126 176 148 265 200','#c4d2f8',3)+
    tree(58,129,1.18)+tree(108,124,.74)+tree(358,138,1.33)+tree(307,126,.83)+
    lamp(219,119,.38)+lamp(266,129,.57)+lamp(182,140,.72)+lamp(296,170,1.18)+
    lamp(105,173,1.17)+at(344,182,sign,1.09,4)+tree(5,179,1.57)+
    path('M0 163Q61 164 112 200H0 M290 200Q331 173 400 174V200',snow)+wind
}

function gear(x: number,y: number,s: number,color = gold) {
  return at(x,y,repeat(12,i=>at(0,0,box(-3,-25,6,9,color,1),1,i*30))+
    `<circle r="17" stroke="${color}" stroke-width="6" fill="none"/>`+
    repeat(6,i=>at(0,0,box(-2,-16,4,14,color),1,i*60))+dot(0,0,6,color)+dot(0,0,3,brass),s)
}

function workshop() {
  const hammer = box(-4,-10,8,50,'#ce7432',3)+box(-17,-15,34,13,snow,3)+box(-16,-14,5,11,'#8997ca')
  const wrench = box(-4,-5,8,43,snow,3)+path('M-5-17V-6H5V-17A11 11 0 1 1-5-17',white)+dot(0,34,2,ink)
  const lampArm = line('M0 0-19-29 14-54',ink,8)+line('M0 0-19-29 14-54',gold,3)+
    dot(-19,-29,7,ink)+dot(-19,-29,4,gold)+box(-21,-6,42,7,ink,3)
  return box(0,0,400,200,'url(#wood)')+repeat(11,i=>box(i*39,0,3,160,'#672535'))+
    at(0,0,box(18,30,125,83,'#411f34',5)+box(23,35,115,73,'#783744',3)+
    repeat(8,i=>repeat(5,j=>dot(31+i*14,43+j*14,1.3,'#562236')))+
    at(46,57,hammer,1,-7)+at(86,59,wrench,1,7)+box(114,47,4,48,snow)+box(109,73,14,26,red,4),.84)+
    gear(165,59,1.1)+gear(203,83,.75,'#ef9542')+
    box(245,22,141,98,'#482034',4)+box(251,28,129,86,'url(#sky)')+
    at(251,28,flakes(367,129,76,true)+glow(98,22,31)+dot(98,22,10,'#fffada')+
      house(32,79,.62,1)+house(79,79,.45,0)+box(0,76,129,10,snow)+flakes(238,129,83))+
    box(312,27,6,88,'#ab5932')+box(250,65,132,5,'#ab5932')+box(239,111,153,9,gold,3)+
    garland(-9,-5,154,23,11)+garland(145,-5,116,22,9)+garland(261,-5,152,19,10)+
    box(0,156,400,44,'#70202e')+repeat(3,i=>box(10+i*130,171,120,31,'#964032',4)+box(55+i*130,180,30,5,gold,2))+
    box(0,151,400,15,'#c46530')+box(0,151,400,5,gold)+
    at(41,151,lampArm+
      path('M25-38 122 0H19Z','#ffe58044')+glow(35,-33,53)+dot(32,-33,10,light)+
      at(25,-47,box(-6,-18,12,16,ink,3)+path('M-24 10Q-16-18 0-12Q16-18 24 10Z',green)+box(-25,8,50,5,gold,2),1,-34))+
    gear(133,124,1.15)+gear(181,131,.84,'#ee892e')+gear(214,139,.52)+
    at(272,137,hammer,.92,84)+
    at(351,151,repeat(4,i=>at(0,0,box(-2,-54,4,39,white)+box(-5,-63,10,22,i%2 ? red:green,4),1,i*14-21))+
      box(-19,-39,38,39,'#2c3472',4)+box(-21,-40,42,6,gold,2)+at(0,-18,star,.72))
}

function square() {
  const gift = (x: number,y: number,s: number,color: string) => at(x,y,shadow(0,0,18)+
    box(-14,-20,28,20,color,2)+box(-16,-23,32,6,color,2)+box(-3,-23,6,23,gold)+
    path('M0-22Q-19-24-11-30Q-5-34 0-23Q6-34 11-30Q19-24 0-22',gold),s)
  return night(555,309)+street(147)+ground(145)+
    garland(-10,11,203,32,15)+garland(207,11,203,32,15)+
    garland(-8,55,206,29,14)+garland(202,55,206,29,14)+
    tree(4,160,1)+tree(393,162,.95)+lamp(57,171,1.18)+lamp(340,171,1.18)+
    tree(200,177,1.53,true)+gift(148,179,1.12,red)+gift(178,181,.74,'#8852b9')+
    gift(243,182,1.25,'#9b4eab')+gift(267,180,.82,red)+drift
}

const envelope = box(-16,-11,32,22,'#fff3d4',2)+line('M-15-9 0 2 15-9M-15 10-4 0M15 10 4 0',brass,1.5)+dot(0,2,3,red)
function shop(bakery: boolean) {
  const pretzel = 'M-19 10C-4 2 7-22 20-12S25 16 0 15-32 0-22-12-5 4 18 10'
  return night(bakery ? 432:345,337)+street(151)+ground(149)+tree(34,161,1.23)+tree(372,153,1.09)+
    box(83,68,227,96,bakery ? '#933c39':'#374581')+repeat(8,i=>box(83,75+i*11,227,2,'#281c4b50'))+
    box(101,35,20,34,'#813541')+box(98,32,26,6,white,3)+
    path('M66 70 106 40H287L327 70Z',bakery ? '#7a1f2b':'#2a3a8a')+
    line('M69 68 106 38H287L325 68',snow,7)+
    box(66,66,261,8,snow,4)+
    box(102,90,44,74,ink,5)+pane(124,113,1.85)+dot(137,140,2.4,gold)+
    glow(228,117,86)+box(157,87,139,61,'#481f37',3)+box(162,91,129,52,light)+
    box(154,142,145,7,snow,3)+
    (bakery ? repeat(15,i=>at(69+i*17,0,path('M0 85V72H17V85Q8 98 0 85Z',i%2 ? red:'#fff1d2'))):
      repeat(3,i=>box(192+i*34,91,4,51,'#763841'))+box(162,106,129,4,'#763841'))+
    garland(73,73,123,8,9)+garland(196,73,125,8,9)+
    at(196,42,glow(0,0,58)+box(-41,-25,82,50,gold,22)+box(-38,-22,76,44,bakery ? '#792037':'#1b6359',20)+
      (bakery ? line(pretzel,'#bf5b22',8)+line(pretzel,gold,5)+repeat(5,i=>dot(i*6-12,14,1,white)):at(0,0,envelope,1.48)))
}

function post() {
  const sack = path('M-11-44-5-34Q-28-3-7 0H12Q28-6 7-34L13-44Q3-39-11-44','#d89951')+
    box(-9,-36,18,4,red,2)+at(0,-15,envelope,.7,-9)
  const sled = shadow(0,1,64)+line('M-56-2H46Q65-3 60-16',brass,5)+
    box(-40,-17,5,15,brass)+box(31,-17,5,15,brass)+
    at(-30,-18,sack,1,-8)+at(25,-17,sack,1.1,12)+at(-3,-16,sack,.91,4)+
    box(-54,-21,103,9,red,4)+box(-52,-20,99,3,gold)
  const mailbox = shadow(0,0,32)+box(-5,-42,10,42,ink)+box(-23,-75,46,54,'#ae2537',9)+
    box(-23,-70,38,49,red,6)+box(-24,-76,47,8,snow,4)+box(-17,-62,26,5,ink,2)+at(-4,-41,envelope,.67)
  return shop(false)+at(65,179,mailbox)+at(272,182,sled)+lamp(364,176,1.14)+drift
}

function bakery() {
  const loaf = oval(0,0,15,8,'#a54423')+oval(0,-2,15,7,'#e88a31')+
    repeat(3,i=>line(`M${i*7-9}-7l4 6`,gold,2.4))
  const cake = box(-10,-5,20,12,'#b84931',3)+box(-10,0,20,2,'#fff4cd')+
    repeat(3,i=>dot(i*6-6,-5,4,white))+dot(0,-10,3,red)
  const basket = repeat(4,i=>at(i*8-12,-12,box(-6,-51,12,54,'#ed9334',6)+
    repeat(4,j=>line(`M-3 ${j*8-44}l6 4`,gold,2.5)),1,i*14-21))+
    path('M-27-33H27L20 0H-20Z','#a4512c')+box(-29,-35,58,6,gold,3)+repeat(3,i=>box(-21,-26+i*8,42,3,'#da7c3e'))
  return shop(true)+repeat(4,i=>at(178+i*32,108,i%2 ? loaf:cake,.91)+at(178+i*32,134,i%2 ? cake:loaf,.95))+
    box(162,116,129,4,'#853729')+box(224,90,4,53,'#853729')+
    path('M162 92H179L162 119 M235 92H250L219 142H204Z','#fff7cc44')+
    lamp(62,177,1.22)+shadow(325,178,38)+at(325,178,basket)+drift
}

export const illustrations: Record<string, () => string> = {
  station: ()=>frame('station',station(),171),
  train: ()=>frame('train',train(),356),
  forest: ()=>frame('forest',forest(),217),
  road: ()=>frame('road',road(),833),
  workshop: ()=>frame('workshop',workshop(),0),
  square: ()=>frame('square',square(),667),
  post: ()=>frame('post',post(),971),
  bakery: ()=>frame('bakery',bakery(),123),
}
