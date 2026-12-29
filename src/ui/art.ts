const white = '#f4f7ff', gold = '#ffd98a', red = '#e5484d', green = '#2aa868'
const ink = '#161c47', brass = '#bd672b', snow = 'url(#snow)', light = 'url(#light)'

const repeat = (n: number, draw: (i: number) => string) => Array.from({ length: n }, (_, i) => draw(i)).join('')
const path = (d: string, fill: string) => `<path d="${d}" fill="${fill}"/>`
const box = (x: number, y: number, w: number, h: number, fill: string, r = 0) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}"/>`
const oval = (x: number, y: number, rx: number, ry: number, fill: string, opacity = 1) =>
  `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${fill}" opacity="${opacity}"/>`
const dot = (x: number, y: number, r: number, fill: string, opacity = 1) => oval(x,y,r,r,fill,opacity)
const glow = (x: number, y: number, r: number) => dot(x,y,r,'url(#glow)')
const at = (x: number, y: number, body: string, scale = 1, angle = 0) =>
  `<g transform="translate(${x} ${y}) rotate(${angle}) scale(${scale})">${body}</g>`
const star = (x: number, y: number, size: number) => at(x,y,
  glow(0,0,24) + path('M0-11 3-3 11-3 5 2 7 10 0 6-7 10-5 2-11-3-3-3Z','#ffdf66') +
  path('M0-11V0L-11-3H-3Z','#fff6bd'),size)

function gradient(id: string, ...colors: string[]) {
  return `<linearGradient id="${id}" x2="0" y2="1">` +
    colors.map((color,i) => `<stop offset="${i/(colors.length-1)}" stop-color="${color}"/>`).join('') +
    '</linearGradient>'
}

function frame(id: string, body: string, wide = false) {
  const defs = gradient('sky','#0a1030','#1b2a6b','#3b2f7a') + gradient('snow',white,'#c3cff3') +
    gradient('light','#ffae41','#fff4ba') + gradient('ice','#637bd1','#a5dafa','#869deb') +
    gradient('wood','#50213a','#7a3b1f','#ffb347') +
    '<radialGradient id="glow"><stop stop-color="#ffcf6b" stop-opacity=".85"/><stop offset="1" stop-color="#ffb347" stop-opacity="0"/></radialGradient>'
  return `<svg viewBox="0 0 ${wide ? '800 240' : '400 200'}" xmlns="http://www.w3.org/2000/svg" focusable="false">` +
    (`<defs>${defs}</defs>` + body).replaceAll('id="',`id="${id}-`).replaceAll('url(#',`url(#${id}-`) + '</svg>'
}

function flakes(w: number, h: number, seed: number, stars = false) {
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647
  return repeat(stars ? Math.round(w/8) : 39, i => {
    const x = Math.floor(random()*w), y = Math.floor(random()*h)
    if (stars && !(i%8)) return at(x,y,path('M0-4 1-1 3 0 1 1 0 4-1 1-3 0-1-1Z',gold),.8)
    return dot(x,y,(stars ? .3 : .6) + Math.round(random()*(stars ? 6 : 14))/10,white,.3+Math.round(random()*7)/10)
  })
}

function sky(seed: number, moon = 0, horizon = 145, width = 400) {
  const h = width === 800 ? 240 : 200
  return box(0,0,width,h,'url(#sky)') + flakes(width,horizon,seed,true) +
    (moon ? at(moon,width===800 ? 61 : 39,glow(0,0,52)+dot(0,0,15,'#fff3c4'),width===800 ? 1.45 : 1) : '') +
    at(0,horizon,repeat(width/400,i=>at(i*400,0,
      path('M0-38Q70-70 171-32T400-38V60H0Z','#1b2459') +
      repeat(21,j=>at(j*20-4, -(j*13%27),
        box(0,-26,24,65,'#212965') + path('M-2-26 12-38 26-26Z','#212965') +
        box(6,-18,3,5,j%3 ? '#99759b' : gold)+box(15,-18,3,5,'#786594'))))))
}

function windowPane(x: number,y: number,s = 1) {
  return at(x,y,glow(0,0,21)+box(-6,-8,12,16,light,2)+box(-.6,-8,1.2,16,'#8a483b')+
    box(-6,-3,12,1.3,'#8a483b')+box(-8,8,16,2,white,1),s)
}

function house(x: number, y: number, s: number, i: number) {
  return at(x,y,box(-30,-45,60,55,i%2 ? '#262d66':'#2c3472')+
    box(13,-63,8,21,'#453058')+box(11,-65,12,4,white,2)+
    path('M-35-43 0-71 35-43Z',i%2 ? '#7a1f2b':'#2a3a8a') +
    path('M-37-44-3-72Q0-75 4-72L37-44Q31-40 23-47L0-63-25-46Q-32-40-37-44',snow)+
    dot(0,-52,4,gold) + repeat(3,j=>windowPane(j*19-19,-26,.8)),s)
}

function street(y: number, count = 8) {
  return repeat(count,i=>house(14+i*55,y+(i*11%9),.84+(i*7%5)*.081,i))
}

function ground(y = 152) {
  return at(0,y,path('M0 0Q91-10 197 1T400-4V100H0Z',snow))
}

function garland(x: number,y: number,w: number,drop: number,n: number) {
  return at(x,y,path(`M0 0q${w/2} ${drop*2} ${w} 0v1.6q-${w/2} ${drop*2} -${w} 0Z`,ink)+
    repeat(n,i=>{
      const t = (i+.5)/n
      return at(Math.round(t*w),Math.round(4*t*(1-t)*drop),
        box(-.8,0,1.6,4,ink)+glow(0,6,9)+dot(0,6,2.6,i%4===0 ? '#ff6056':i%4===2 ? '#74f6c3':'#fff4a8'))
    }))
}

function tree(x: number,y: number,s: number,festive = false) {
  return at(x,y,oval(0,0,36,5,'#8596d9',.48)+box(-5,-21,10,21,'#6a3941')+
    repeat(3,i=>at(0,-8-i*24,
      path('M0-57Q-14-24-36-3Q0 6 36-3Q14-24 0-57',i===0 ? '#126556':i===1 ? '#198556':green)+
      path('M0-57Q4-27-12 0Q14 2 36-3Q14-24 0-57','#11635855')+
      path('M-36-3Q-27-12-22-20Q-21-10-12-14Q-15-6-4-7Q13-13 18-9L23-17 36-3Q22 1 11-3Q2 3-10-2Q-22 2-36-3',snow)+
      (festive ? path('M-17-24Q0-12 17-24Q0-9-17-24',gold)+
        repeat(5,j=>at(j*9-18,-18-(j-2)**2*1.6,glow(0,0,8)+dot(0,0,3.2,(i+j)%3 ? '#ffe472':red))) : ''),
      1-i*.157)) + (festive ? star(0,-98,.98):''),s)
}

function lamp(x: number,y: number,s = 1) {
  return at(x,y,oval(0,0,25,5,'#8293d1',.5)+oval(0,0,29,7,'url(#glow)')+
    box(-2,-62,4,62,ink)+box(-6,-8,12,9,ink,2)+box(-4,-49,8,3,gold)+
    path('M-11-72 0-84 11-72 6-54H-6Z',ink)+path('M-8-70H8L5-57H-5Z',light)+
    path('M-12-72 0-84 12-72Q7-70 0-75Q-7-70-12-72',white)+glow(0,-64,30)+dot(0,-64,4,'#fff8c7'),s)
}

function face(midnight: boolean) {
  return dot(0,0,31,brass)+dot(0,0,29,gold)+dot(0,0,26,'#fff6d8')+
    repeat(12,i=>at(0,0,box(-1,-24,2,i%3 ? 3 : 6,ink,.6),1,i*30))+
    at(0,0,box(-1.3,-21,2.6,24,ink,1),1,midnight ? 0 : -12)+
    at(0,0,box(-2,-15,4,18,ink,1),1,midnight ? 0 : -1)+dot(0,0,3,red)
}

// Origin at the base; the finial stands 180 units above it.
function tower(x: number,y: number,s: number,midnight = false) {
  return at(x,y,box(-40,-117,80,120,'#384482')+box(-39,-117,9,120,'#25285b')+
    box(30,-117,9,120,'#25285b')+box(-42,-50,84,6,'#697aca')+box(-43,-52,86,3,white)+
    repeat(3,i=>at(i*21-21,-25,glow(0,0,20)+box(-5,-12,10,26,light,5)))+
    box(-24,-146,48,35,ink,6)+box(-24,-146,5,35,'#92708a')+box(19,-146,5,35,'#92708a')+
    glow(0,-128,24)+dot(0,-118,3,gold)+path('M-13-120Q-8-123-8-131Q-8-140 0-140Q8-140 8-131Q8-123 13-120Z',light)+
    box(-14,-122,28,3,gold,1)+box(-47,-116,94,6,'#862a3e')+box(-48,-118,96,4,snow,2)+
    path('M-36-142 0-172 36-142Z','#a22c43')+path('M0-172 36-142H10Z','#7a1f2b')+
    path('M-36-142 0-173 36-142Q29-139 22-146L0-163-23-145Q-30-139-36-142',snow)+
    box(-1,-179,2,12,gold)+glow(0,-178,16)+dot(0,-178,4,gold)+at(0,-82,face(midnight),.93),s)
}

function gear(x: number,y: number,s: number,color = gold) {
  return at(x,y,repeat(12,i=>at(0,0,box(-3,-25,6,9,color,1),1,i*30))+
    `<circle r="17" stroke="${color}" stroke-width="6" fill="none"/>`+
    repeat(6,i=>at(0,0,box(-2,-16,4,14,color),1,i*60))+dot(0,0,6,color)+dot(0,0,3,brass),s)
}

function gift(x: number,y: number,s: number,color = red) {
  return at(x,y,box(-14,-20,28,20,color,2)+box(-16,-23,32,6,color,2)+box(-3,-23,6,23,gold)+
    path('M0-22Q-19-24-11-30Q-5-34 0-23Q6-34 11-30Q19-24 0-22',gold),s)
}

export function headerScene(): string {
  return frame('header',sky(145,704,202,800)+street(210,16)+tower(400,216,.61)+
    ground(208)+at(400,0,ground(208))+tree(69,217,.88)+tree(134,219,.6)+tree(524,216,.96,true)+
    gift(556,218,.8)+tree(754,221,1)+lamp(258,222,.8)+lamp(647,220,.76)+
    path('M0 226Q138 210 376 231T800 219V240H0Z',white)+flakes(800,240,823),true)
}

function market() {
  return sky(115)+street(153)+ground()+box(72,10,4,144,ink)+box(326,10,4,60,ink)+
    repeat(6,i=>tree(i*39,147,.61+(i*7%4)*.12))+
    tree(50,173,1.16)+tree(119,163,1.21,true)+tree(179,176,.96)+tree(213,162,.64)+
    at(286,164,box(-51,-87,102,87,'#793242')+box(-46,-69,92,42,'url(#wood)')+
      repeat(4,i=>gift(-32+i*21,-25,.63,i%2 ? green : red))+
      box(-55,-27,110,5,gold)+box(-52,-22,104,22,'#ac4834')+box(-52,-16,104,4,'#813343')+
      repeat(9,i=>at(i*13-58,0,path('M0-69 1-91H14L13-69V-66Q6-55 0-66Z',i%2 ? '#fff3d4':red)))+
      box(-58,-94,118,7,snow,4)+garland(-46,-62,92,10,7))+
    tree(388,170,1.3)+lamp(23,185,.87)+lamp(356,181,.91)+
    garland(-60,10,134,25,9)+garland(74,10,254,18,18)+garland(328,10,146,19,10)+
    path('M0 179Q80 170 200 191Q336 170 400 179V200H0Z',snow)+gift(90,182,.78)
}

function smoke(x: number,y: number,s = 1) {
  return at(x,y,repeat(8,i=>dot(i*i*2,-i*6,5+i*2,white,.43-i*.049)),s)
}

function home() {
  const man = oval(0,0,30,4,'#96abe2')+path('M-16-19-35-36-30-34-31-43-28-34-13-24 M12-20 34-32 31-27 37-27 12-16','#603b45')+
    dot(0,-19,21,snow)+dot(0,-48,16,snow)+box(-15,-38,30,7,red,3)+box(6,-35,7,18,red,2)+
    dot(-7,-50,2,ink)+dot(3,-50,2,ink)+path('M0-47-21-44 0-42','#ff7628')+
    dot(-2,-24,2,ink)+dot(-2,-14,2,ink)+box(-17,-62,34,7,green,3)+box(-12,-74,24,14,'#146651',6)+dot(1,-75,5,white)
  return sky(84,62)+street(155)+ground()+tree(39,164,1.3)+tree(355,161,1.1)+
    smoke(238,34,.76)+box(226,34,24,44,'#813541')+box(223,31,30,7,white,3)+
    box(87,82,193,81,'#7a3b36')+repeat(7,i=>box(87,89+i*11,193,2,'#592939'))+
    path('M69 85 180 19 299 85Z','#7a1f2b')+path('M99 81 180 34 266 81Z','#aa4840')+
    path('M67 83 174 17Q180 14 188 18L301 83Q301 90 287 87L180 29 82 88Q67 91 67 83',snow)+
    dot(180,58,14,ink)+dot(180,58,11,light)+glow(180,58,34)+star(180,58,.69)+
    box(105,101,39,62,ink,4)+windowPane(124,121,1.47)+dot(137,144,2,gold)+
    glow(211,119,82)+box(158,95,107,51,'#481f37',3)+box(162,99,99,43,light)+
    repeat(2,i=>box(177+i*66,98,4,44,'#903e2b'))+box(163,108,97,3,'#903e2b')+
    glow(213,121,29)+gear(213,121,.73,'#fffaaf')+box(155,141,114,6,snow,2)+
    box(238,118,12,23,red,3)+box(238,115,12,7,ink,2)+box(238,122,12,3,white)+
    garland(76,84,100,10,8)+garland(176,84,116,8,9)+
    path('M0 157Q60 151 131 166Q315 148 400 161V200H0Z',snow)+
    repeat(2,i=>at(i*295,0,box(0,155,108,7,'#562d44')+
      repeat(7,j=>at(j*16,0,box(0,146,11,30,'#8e4542',3)+box(-1,144,13,6,white,3)))))+
    path('M0 174Q140 160 204 181T400 171V200H0Z',snow)+lamp(75,182,.91)+at(305,182,man)
}

function bunny(x: number,y: number,s: number,scarf: string) {
  return at(x,y,oval(0,1,20,3,'#5364ac',.45)+dot(12,-11,5,white)+
    oval(0,-11,11,13,snow)+oval(-8,-2,7,3,white)+oval(7,-2,7,3,white)+
    repeat(2,i=>at(-6+i*9,-30,oval(0,-8,4,13,white)+oval(0,-9,2,9,'#ffb1ad'),1,i ? 20:-14))+
    dot(-2,-25,11,white)+dot(-8,-26,1.5,ink)+dot(0,-26,1.5,ink)+dot(-5,-23,1.5,'#c6646b')+
    box(-10,-19,18,5,scarf,2)+path('M6-18Q15-14 20-21L23-15Q13-8 6-14',scarf),s)
}

function crossing() {
  return sky(181,104,104)+at(0,0,street(145,11),.73)+tower(264,107,.53)+
    ground(107)+box(0,112,400,88,'url(#ice)')+
    repeat(25,i=>box(i*71%394,115+i*23%84,8+i*7%43,1+i%2,i%4 ? '#dbfaff':'#6d91d1',2))+
    path('M0 181 254 112H305L98 200H0 M334 200 400 177V200','#def9ff65')+
    path('M0 104Q55 103 184 112Q33 129 0 170 M400 106Q321 123 278 119Q370 138 400 175',snow)+
    tree(4,148,1.02)+repeat(4,i=>lamp(158-i*39,114+i*i*4,.28+i*.23))+
    lamp(372,148,.84)+
    bunny(259,144,.68,green)+bunny(216,162,.88,'#8452dc')+bunny(150,179,1.12,red)+
    path('M0 153Q37 143 96 200H0 M252 200Q315 177 400 159V200',snow)+tree(393,191,.79)
}

function machinery() {
  const spring = repeat(8,i=>at(0,i*6,path('M-10 2Q-8-4 9-5L11-2Q-4 0-8 5Z',gold)))
  return sky(337,329)+street(161)+ground(162)+tree(22,171,1.14)+tree(374,165,1.16)+
    garland(-30,43,202,32,14)+garland(229,52,216,34,14)+tower(200,190,1)+
    path('M0 178Q83 151 205 185T400 170V200H0Z',snow)+
    repeat(2,i=>at(i ? 275:124,155,
      at(i ? 47:-47,-20,spring,.94,i ? 28:-28)+
      gear(i ? 30:-30,-35,.82,'#e3923a')+gear(0,0,1.34)+gear(i ? 46:-46,8,.64,'#dc8231')))+
    lamp(24,184,.8)+lamp(376,184,.8)
}

function burst(x: number,y: number,s: number,color: string) {
  return at(x,y,glow(0,0,28)+repeat(18,i=>at(0,0,
    path('M0-7Q-4-25 0-44Q0-26 2-20Z',i%3 ? color:white)+dot(0,-49,1.8,color)+
    dot(3,-55,1,white),i%2 ? .74:1,i*20)),s)
}

function square(perfect: boolean) {
  return sky(perfect ? 987:120)+burst(76,55,1,perfect ? gold:'#ff7794')+
    burst(323,51,.93,perfect ? '#fa7995':gold)+burst(perfect ? 244:202,36,.51,'#7bf8f6')+
    street(153)+tower(perfect ? 282:158,157,perfect ? .57:.83,true)+ground()+
    garland(-14,50,perfect ? 170:148,32,11)+garland(perfect ? 300:266,65,161,27,11)+
    tree(24,165,.81)+tree(388,168,.85)+lamp(67,173,.85)+lamp(340,173,.85)+
    at(perfect ? 181:247,179,tree(0,0,perfect ? 1.49:1.04,true)+
      gift(-41,1,.87)+gift(25,2,1.09,'#8755be')+gift(49,5,.7))+
    path('M0 187Q61 172 208 191T400 178V200H0Z',snow)+
    (perfect ? garland(-15,-4,215,23,16)+garland(200,-4,215,23,16) : '')
}

export function sceneArt(sceneId: string): string {
  let body: string
  switch (sceneId) {
    case 'market': body = market(); break
    case 'home': body = home(); break
    case 'crossing': body = crossing(); break
    case 'tower': body = machinery(); break
    case 'midnight': body = square(false); break
    default: return ''
  }
  return frame(sceneId,body+flakes(400,200,sceneId.charCodeAt(0)*17))
}

function warm() {
  const cup = dot(9,-9,6,gold)+dot(9,-9,3,'#9b402c')+box(-9,-16,18,16,white,5)+
    oval(0,-14,8,2,'#63313c')+box(-9,-9,18,3,red)+oval(0,0,14,2,gold)
  const kettle = dot(-22,-36,10,gold)+dot(-22,-36,6,'#803228')+
    dot(22,-36,10,gold)+dot(22,-36,6,'#803228')+
    box(-10,-62,20,61,'#bf6128',4)+box(-15,-65,30,6,gold,2)+
    path('M-21-46H21Q26-20 8-11H-8Q-26-20-21-46',light)+
    box(-24,-51,48,7,gold,3)+box(-16,-5,32,5,gold,2)+box(-20,-41,40,4,brass)+
    dot(0,-25,6,brass)+box(-2,-30,4,14,'#713127')+box(-6,-31,12,4,'#713127',2)
  return box(0,0,400,200,'url(#wood)')+repeat(10,i=>box(i*43,0,3,167,'#672535'))+
    box(0,163,400,37,'#60253a')+box(146,24,139,92,'#482034',4)+box(152,29,127,81,'url(#sky)')+
    at(152,29,flakes(127,81,495,true)+flakes(127,81,432))+glow(249,51,29)+dot(249,51,11,'#fffada')+
    house(187,103,.46,1)+box(152,98,127,12,snow)+box(211,28,6,86,'#ab5932')+
    box(151,67,130,5,'#ab5932')+box(139,109,153,9,gold,3)+
    box(43,0,61,72,'#b34c31')+box(14,47,114,124,'#d9693d',5)+
    repeat(8,i=>box(14,52+i*15,114,2,'#943832'))+box(7,40,128,12,'#ffc075',4)+
    box(29,76,83,94,'#67202a',36)+box(35,82,71,82,'#35192a',32)+glow(70,126,69)+
    path('M46 147Q33 135 55 108L56 126Q81 106 71 87Q113 127 92 147Z','#ff8427')+
    path('M57 148Q48 134 76 116Q74 128 86 137L82 148Z','#fff2a1')+
    box(38,146,65,10,'#672034',4)+box(8,165,124,10,'#ffb25d',3)+
    box(300,85,96,98,'#852939',17)+box(294,129,114,45,'#c74440',12)+
    at(310,92,box(0,0,52,84,'#16534c',6)+repeat(4,i=>box(i*13+2,0,4,84,'#338574'))+
      repeat(6,i=>box(0,i*14+4,52,4,'#c6904a'))+repeat(9,i=>box(i*6,82,3,8,gold)),1,6)+
    garland(-10,-3,151,23,11)+garland(141,-3,154,22,12)+garland(295,-3,115,31,9)+
    box(126,161,182,40,'#70202e')+box(117,154,198,13,'#c46530',4)+box(117,154,198,4,gold,2)+
    at(209,154,kettle)+at(154,154,cup)+at(254,154,cup)+box(281,128,11,26,'#ffebc1',2)+
    glow(286,122,32)+path('M286 129Q277 127 288 111Q296 128 286 129','#fffaae')
}

function rush() {
  const sled = path('M-60-8H50Q68-8 63-24Q81-5 53-2H-60Z',brass)+
    box(-42,-21,6,16,brass)+box(26,-21,6,16,brass)+
    path('M-63-53Q-45-24-10-28H33Q48-29 51-39Q61-14 29-14H-44Z','#ae203e')+
    box(-52,-26,100,7,red,3)+box(-52,-27,100,3,gold)+gift(-26,-27,1.35,green)+gift(8,-27,.95,'#ac58ba')+
    bunny(30,-29,.88,red)
  return sky(656,241,120)+at(140,12,street(155,7),.76)+tower(315,155,.71)+
    tree(31,83,.95)+tree(92,99,.74)+tree(385,150,.85)+
    path('M0 65Q163 103 400 179V200H0Z',snow)+
    at(180,126,oval(0,3,92,8,'#879add',.65)+
      repeat(6,i=>box(-195+i*16,-49+9*i,72+i*3,2,i%2 ? white:'#b5cafa',1))+
      sled+repeat(32,i=>dot(-47-i*47%90,-(i*13%31),1+i%4,white,.84)),1.28,16)+
    path('M0 127Q173 155 268 200H0Z',white)+tree(15,197,.88)+tree(367,199,.5)
}

function surprise() {
  const alarm = (x: number,y: number,s: number,color: string,angle: number) => at(x,y,
    repeat(2,i=>at(0,0,box(-3,-35,6,77,brass,2)+path('M-15-34Q-14-55 0-51Q14-55 15-34Z',color),1,i ? 35:-35))+
    dot(0,0,36,color)+face(true)+at(0,0,box(-2,-17,4,17,ink,1),1,120),s,angle)
  return sky(848,353)+street(155)+ground()+garland(-24,0,287,29,21)+
    tree(266,179,1.57,true)+tree(384,163,.85)+gift(352,166,1.27)+gift(174,167,1,green)+
    at(42,181,path('M0 0-22-81H22Z',red)+path('M-19-69-16-58 20-76 22-81H6 M-12-43-9-33 12-44 16-57 M-6-21-3-12 5-18 8-29',gold)+oval(0,-81,22,6,'#7a1f2b'),1.08,42)+
    repeat(34,i=>at(88+(i*53)%122,44+i*31%65,box(-2,-4,4,8,i%3 ? i%2 ? red:green:gold,1),1,i*31))+
    star(132,76,.88)+star(184,40,.65)+star(73,98,.51)+
    alarm(200,158,.68,red,-10)+alarm(268,151,.91,'#3588c2',7)+alarm(328,167,.52,green,12)
}

function secret() {
  const wagon = box(0,-62,95,58,'#9f2940',6)+box(-2,-66,99,9,snow,4)+
    repeat(4,i=>windowPane(14+i*22,-39,1.36))+box(0,-17,95,4,gold)
  const engine = box(0,-86,80,85,'#127365',5)+box(-6,-91,92,10,snow,5)+
    repeat(2,i=>windowPane(21+i*36,-59,1.84))+
    box(66,-54,108,52,'#284478',18)+box(133,-79,19,29,ink)+path('M126-89H159L152-72H133Z',ink)+
    box(125,-91,35,6,red,2)+repeat(3,i=>box(83+i*32,-54,6,52,'#bb8036'))+
    oval(166,-28,18,27,ink)+path('M173-36 311-78V34L173-21','#ffe59655')+
    glow(176,-29,63)+dot(176,-29,13,gold)+dot(176,-29,9,'#fff9ce')+
    box(-12,-9,200,11,red,2)+path('M165 2H182L201 20H170Z','#8d2a35')
  return sky(143)+street(140)+ground(136)+tree(371,161,1.39)+
    path('M0 156 400 183V192L0 164Z','#675078')+repeat(16,i=>box(i*26,160+i*1.72,12,12,'#776094'))+
    at(111,145,at(143,-95,repeat(14,i=>dot(-i*i*1.7,-Math.min(i*6,27),6+i*2,white,.53-i*.032)))+
      at(-201,0,wagon)+at(-103,0,wagon)+engine+
      repeat(7,i=>at(i*41-102,3,dot(0,0,19,ink)+gear(0,0,.63,'#b77738')+dot(0,0,6,red)))+
      box(-20,4,164,5,gold,2)+garland(-103,-60,98,22,9),1,4)+
    path('M0 172Q68 163 174 186T400 172V200H0Z',snow)+
    repeat(23,i=>at(i*73%400,i*47%200,oval(0,0,6+i%8,.8,white,.48),1,-16))
}

export function endingArt(endingId: string): string {
  let body: string
  switch (endingId) {
    case 'perfect': body = square(true); break
    case 'warm': return frame(endingId,warm())
    case 'rush': body = rush(); break
    case 'surprise': body = surprise(); break
    case 'secret': body = secret(); break
    default: return ''
  }
  return frame(endingId,body+flakes(400,200,endingId.charCodeAt(0)*31))
}
