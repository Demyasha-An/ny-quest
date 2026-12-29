const white = '#f4f7ff', gold = '#ffd98a', red = '#e5484d', green = '#2aa868'
const ink = '#161c47', wine = '#592039', wood = '#7a3b1f', brass = '#bd672b'
const snow = 'url(#snow)', light = 'url(#light)', sky = 'url(#sky)'
const repeat = (count: number, draw: (i: number) => string) =>
  Array.from({length: count}, (_, i) => draw(i)).join('')
const box = (x: number,y: number,w: number,h: number,c: string,r = 0) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${c}" rx="${r}"/>`
const oval = (x: number,y: number,w: number,h: number,c: string,a = 1) =>
  `<ellipse cx="${x}" cy="${y}" rx="${w}" ry="${h}" fill="${c}" opacity="${a}"/>`
const dot = (x: number,y: number,r: number,c: string,a = 1) => oval(x,y,r,r,c,a)
const glow = (x: number,y: number,r: number) => dot(x,y,r,'url(#glow)')
const path = (d: string,c: string) => `<path d="${d}" fill="${c}"/>`
const line = (d: string,c: string,w: number) =>
  `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`
const at = (x: number,y: number,body: string,s = 1,a = 0) =>
  `<g transform="translate(${x} ${y}) rotate(${a}) scale(${s})">${body}</g>`
const star = (x: number,y: number,s = 1) => at(x,y,glow(0,0,27)+
  path('M0-12 3-4 12-4 5 2 7 10 0 6-7 10-5 2-12-4-3-4Z','#ffe16a')+
  path('M0-12V0L-12-4H-3Z','#fff8c6'),s)

function gradient(id: string,...colors: string[]) {
  return `<linearGradient id="${id}" x2="0" y2="1">`+
    colors.map((c,i)=>`<stop offset="${i/(colors.length-1)}" stop-color="${c}"/>`).join('')+'</linearGradient>'
}

function frame(id: string,body: string) {
  const defs = gradient('sky','#0a1030','#1b2a6b','#3b2f7a')+gradient('snow',white,'#c3cff3')+
    gradient('light','#ffae41','#fff4ba')+gradient('ice','#637bd1','#a5dafa','#869deb')+
    gradient('wall','#50213a',wood,'#ffb347')+gradient('floor','#9d4533','#4c1d34')+
    '<radialGradient id="glow"><stop stop-color="#ffcf6b" stop-opacity=".85"/><stop offset="1" stop-color="#ffb347" stop-opacity="0"/></radialGradient>'
  return '<svg viewBox="0 0 400 200" xmlns="http://www.w3.org/2000/svg" focusable="false">'+
    (`<defs>${defs}</defs>`+body).replaceAll('id="',`id="${id}-`).replaceAll('url(#',`url(#${id}-`)+'</svg>'
}

function flakes(w: number,h: number,seed: number,n = 36,stars = false) {
  const random = () => (seed = seed*16807%2147483647)/2147483647
  return repeat(n,i=>{
    const x = Math.floor(random()*w), y = Math.floor(random()*h)
    if (stars && i%5 === 0) return at(x,y,path('M0-4 1-1 3 0 1 1 0 4-1 1-3 0-1-1Z',gold),w<200?.62:1)
    return dot(x,y,.5+Math.round(random()*(stars?5:w<200?8:15))/10,white,.3+Math.round(random()*7)/10)
  })
}

function lights(x: number,y: number,w: number,h: number,n: number) {
  return at(x,y,line(`M0 0q${w/2} ${2*h} ${w} 0`,ink,1.8)+repeat(n,i=>{
    const t = (i+.5)/n
    return at(Math.round(w*t),Math.round(4*h*t*(1-t)),box(-1,0,2,5,ink)+glow(0,6,11)+
      dot(0,6,2.7,i%2?'#fff5b0':i%4?'#74f6c3':'#ff6558'))
  }))
}

function night(seed: number,moon: number) {
  return box(0,0,400,200,sky)+flakes(400,95,seed,42,true)+glow(moon,39,50)+dot(moon,39,15,'#fff3c4')+
    path('M0 76Q84 47 190 85T400 66V200H0Z','#1b2459')+
    repeat(23,i=>at(i*19,86-i*17%20,box(0,0,19,55,'#232a5c')+path('M-2 0 10-9 21 0','#232a5c')+
      repeat(4,j=>box(4+j%2*8,6+Math.floor(j/2)*10,3,5,(i+j)%3?'#8977ab':gold))))
}

function pine(x: number,y: number,s: number,festive = false) {
  return at(x,y,oval(0,0,36,5,festive?wine:'#8596d9',.48)+box(-5,-21,10,21,wood)+
    repeat(3,i=>at(0,-8-i*24,
      path('M0-57Q-14-24-36-3Q0 6 36-3Q14-24 0-57',i===0?'#126556':i===1?'#198556':green)+
      path('M0-57Q4-27-12 0Q14 2 36-3Q14-24 0-57','#11635855')+
      (festive ? line('M-24-16Q0-3 24-16',gold,1.4)+repeat(7,j=>at(j*8-24,-10-(j-3)**2*.67,
        glow(0,0,7)+dot(0,0,j%2?3.5:1.6,j%2?(i+j)%3?red:'#8f83f6':'#fff6ab')+
        dot(-.8,-1,.8,white)))+dot(6,-24,2.5,gold)+dot(-8,-28,2,red) :
        path('M-36-3-22-20Q-21-10-12-14Q-15-6-4-7Q13-13 18-9L23-17 36-3Q22 1 11-3Q2 3-10-2Q-22 2-36-3',snow)),
      1-i*.157))+(festive?star(0,-98,.85):''),s)
}

function lamp(x: number,y: number,s: number) {
  return at(x,y,oval(0,0,24,4,'#8293d1',.5)+oval(0,0,32,8,'url(#glow)')+
    box(-2,-62,4,62,ink)+box(-6,-8,12,9,ink,2)+box(-4,-49,8,3,gold)+
    path('M-11-72 0-84 11-72 6-54H-6Z',ink)+path('M-8-70H8L5-57H-5Z',light)+
    path('M-12-72 0-84 12-72Q7-70 0-75Q-7-70-12-72',white)+glow(0,-64,30)+dot(0,-64,4,'#fff8c7'),s)
}

function gift(x: number,y: number,s: number,c = red) {
  return at(x,y,box(-14,-20,28,20,c,2)+box(-16,-23,32,6,c,2)+box(-3,-23,6,23,gold)+
    path('M0-22Q-19-24-11-30Q-5-34 0-23Q6-34 11-30Q19-24 0-22',gold),s)
}

function rink() {
  const skater = (x: number,y: number,s: number,c: string) => at(x,y,
    oval(0,1,24,3,'#596cc2',.55)+line('M-14 0h11m7 0h11q4 0 4-3',ink,2)+
    oval(-9,-4,6,3,'#ffae41')+oval(10,-4,6,3,'#ffae41')+
    at(0,-6,path('M-9-24Q-36-19-29-14Q-17-12-6-18M8-22Q28-24 26-32Q16-33 7-29',ink)+
      oval(0,-16,15,19,ink)+oval(3,-14,11,15,white)+dot(0,-38,15,ink)+
      oval(4,-36,11,10,white)+dot(0,-38,2,ink)+dot(10,-38,2,ink)+path('M4-35 17-34 5-30','#ffa129')+
      path('M-9-28Q-22-34-36-29L-34-23Q-22-27-10-20',c)+box(-14,-29,28,6,c,3)+
      path('M-14-46Q-14-61 1-60Q12-59 13-46',c)+dot(-4,-61,5,white)+box(-16,-49,32,6,snow,3),1,10),s)
  return night(32,265)+box(0,106,400,94,snow)+repeat(11,i=>pine(i*41,113,.38+i*7%5*.1))+
    box(25,102,350,28,snow,5)+repeat(14,i=>box(29+i*26,105,3,21,'#869ada'))+box(25,102,350,5,red,2)+
    oval(200,148,192,32,'url(#ice)')+path('M82 153 169 118H211L98 160M210 171 311 124 331 127 252 168','#e4fbff66')+
    repeat(17,i=>box(48+i*73%275,127+i*13%39,8+i*7%35,1.4,'#e6fbff',1))+
    line('M81 148Q86 165 166 162M184 141Q209 149 240 144',white,1.6)+
    skater(236,144,.72,green)+skater(162,162,1.06,red)+
    repeat(2,i=>at(i*400,0,`<g transform="scale(${i?-1:1} 1)">`+
      path('M0 110Q8 163 109 173V190Q30 187 0 162',snow)+line('M0 110Q8 163 109 173',red,5)+
      pine(8,175,1.14)+lamp(58,181,1.04)+'</g>'))+
    repeat(3,i=>box(34+i*165,6,4,99,ink)+dot(36+i*165,6,4,gold))+
    repeat(2,i=>lights(36+i*165,8,165,27,13))+lights(-89,8,125,24,10)+lights(366,8,120,23,9)+
    path('M0 181Q80 170 178 193T400 175V200H0',snow)+flakes(400,200,511)
}

function yard() {
  const man = oval(0,0,30,5,'#96abe2')+line('M-13-24-31-39M-26-35-32-34M15-22 32-35V-42M32-35 39-36',wood,3)+
    dot(0,-19,21,snow)+dot(0,-48,16,snow)+box(-15,-38,30,7,red,3)+box(6,-35,7,18,red,2)+
    dot(-7,-50,2,ink)+dot(3,-50,2,ink)+path('M0-47-21-44 0-42','#ff7628')+
    dot(-2,-24,2,ink)+dot(-2,-14,2,ink)+box(-17,-62,34,7,green,3)+box(-12,-74,24,14,'#146651',6)+dot(1,-75,5,white)
  return night(52,104)+box(172,50,189,102,'#2c3472')+box(172,93,189,4,'#232a5c')+
    box(320,12,15,31,'#7a1f2b')+box(318,10,19,5,white,2)+path('M156 52 190 20H343L374 52Z','#7a1f2b')+
    path('M152 53 187 17H346L378 53Q361 56 342 28H191Q162 59 152 53',snow)+
    repeat(10,i=>at(192+i%5*37,76+Math.floor(i/5)*42,glow(0,0,27)+box(-10,-13,20,26,light,2)+
      box(-1,-13,2,26,wood)+box(-10,-5,20,2,wood)+box(-13,13,26,3,white,1)))+
    lights(165,49,98,9,8)+lights(263,49,103,9,8)+
    path('M0 131Q120 119 244 141T400 133V200H0Z',snow)+pine(147,146,.92)+pine(387,157,1.43)+pine(13,163,1.3)+
    oval(92,162,58,5,'#95a9dc')+repeat(2,i=>at(56+i*72,0,line('M-15 163 0 79 15 163','#993547',5)+
      line(`M${i?-21:21} 81v56`,'#7788b3',2)))+box(49,75,86,7,red,3)+box(48,73,88,4,white,2)+
    box(72,134,40,6,brass,2)+box(72,133,40,3,white,1)+
    oval(280,171,54,5,'#96abe2')+repeat(2,i=>box(248+i*63,138,5,34,ink,2))+
    repeat(3,i=>box(238,139+i*10,88,8,brass,2))+box(237,136,90,5,white,2)+box(234,156,96,6,snow,3)+
    at(197,181,man,1.08)+lamp(351,182,1.27)+path('M0 175Q91 198 180 192T400 180V200H0Z',snow)+flakes(400,200,142)
}

function sleigh() {
  const sack = (x: number,y: number,s: number,c: string,a: number) => at(x,y,
    path('M-5-49-13-63Q-8-67 0-63Q10-69 14-63L6-49Q34-25 23-5Q19 3-17 0Q-39-8-5-49',c)+
    path('M5-47Q12-22 3 0Q46 1 5-47','#58123844')+box(-9,-51,18,5,gold,2)+star(-3,-22,.71),s,a)
  return night(72,248)+path('M0 95Q118 126 222 102T400 102V200H0Z',snow)+
    path('M171 200Q345 144 211 107Q398 139 311 200','#acbfef')+
    repeat(13,i=>pine(i<7?i*29:295+(i-7)*22,111+i%3*6,.45+i%5*.12))+
    pine(392,172,1.58)+repeat(3,i=>lamp(266+i*38,113+i*i*10,.42+i*.24))+pine(33,162,1.6)+lamp(76,171,1.19)+
    at(193,175,oval(0,0,96,9,'#849bdb',.65)+
      line('M-78-4H64Q91-4 90-20Q89-32 78-24M-45-22-50-5M43-22 48-5',brass,6)+
      line('M-78-6H63Q89-6 88-19',gold,2)+sack(-26,-44,1.13,'#a12440',-12)+sack(12,-42,1,green,9)+
      gift(48,-39,1.19,'#9b59c4')+gift(-5,-42,.86)+
      path('M-89-74Q-59-41-10-45H46Q62-45 67-58Q81-17 35-17H-65Z',red)+
      path('M-69-30H63Q57-17 35-17H-65Z','#a12440')+
      line('M-89-74Q-59-41-10-45H46Q62-45 67-58',gold,5)+
      dot(-89,-74,5,gold)+dot(67,-58,5,gold)+repeat(3,i=>star(-43+i*38,-32,.66)))+
    path('M0 158Q81 183 217 195Q336 191 400 161V200H0Z',snow)+pine(8,200,.83)+flakes(400,200,654)
}

function room() {
  return box(0,0,400,200,'url(#wall)')+repeat(13,i=>box(6+i*32,0,2,146,'#59203955'))+
    box(0,142,400,8,wood)+box(0,150,400,50,'url(#floor)')+
    repeat(11,i=>line(`M${i*40} 150l${(i-5)*22} 50`,'#49182c66',2))
}

function windowView(x: number,y: number,w: number,h: number,n: number) {
  return at(x,y,box(-6,-6,w+12,h+12,wine,5)+box(0,0,w,h,sky)+
    flakes(w,h,x,14,true)+flakes(w,h,y*7+x,n)+
    repeat(Math.floor(w/18),i=>at(9+i*18,h-14-i*13%12,
      box(-9,0,18,26,'#262d66')+path('M-9 0 0-8 9 0',snow)+box(-5,5,3,5,gold)+box(3,5,3,5,gold)))+
    box(0,h-4,w,13,snow)+box(w/2-2,0,4,h,wood)+box(0,h*.4,w,4,wood)+box(-10,h,w+20,8,gold,3))
}

function candle(x: number,y: number,s = 1) {
  return at(x,y,box(-4,-21,8,21,'#ffebc1',2)+glow(0,-26,24)+
    path('M0-20Q-8-22 2-35Q7-22 0-20','#fffaae')+box(-7,-3,14,4,brass,2),s)
}

function table(x: number,y: number,w: number) {
  return at(x,y,oval(w/2,43,w*.57,6,'#341332',.5)+repeat(2,i=>box(12+i*(w-31),0,9,45,wood,3))+
    box(0,0,w,30,'#ae2537',3)+box(0,22,w,3,gold)+box(-3,-2,w+6,10,white,4)+
    repeat(10,i=>oval((i+.5)*w/10,6,w/20,7,snow)))
}

function cup(x: number,y: number,s: number) {
  return at(x,y,line('M7-11Q20-13 9-4',white,3)+box(-9,-16,18,16,white,5)+
    oval(0,-14,8,2,'#63313c')+box(-9,-9,18,3,red)+oval(0,0,14,2,gold),s)
}

function hall() {
  return room()+windowView(33,34,81,91,16)+windowView(254,32,97,88,20)+
    repeat(2,i=>at(i*400,0,`<g transform="scale(${i?-1:1} 1)">`+
      path('M0 0H82Q68 58 22 84Q39 131 35 159H0Z','#9b223b')+
      path('M10 0H58Q46 57 16 84L24 159H10Z',red)+box(0,81,26,7,gold,2)+'</g>'))+
    lights(-12,0,158,24,12)+lights(146,0,133,26,10)+lights(279,0,133,20,10)+
    oval(179,174,156,22,'#ac2537')+oval(179,174,143,18,gold)+oval(179,174,139,16,'#c7363a')+
    pine(144,173,1.51,true)+gift(84,176,1.13,'#8553c1')+gift(114,184,.91)+gift(173,180,1.04,green)+
    table(208,135,164)+candle(223,133,1.1)+cup(249,132,.95)+cup(352,133,.93)+
    at(297,133,oval(0,0,36,4,white)+box(-26,-23,52,22,'#a75231',4)+box(-26,-13,52,4,gold)+
      box(-17,-37,34,15,'#bd622f',3)+box(-18,-38,36,6,snow,3)+box(-27,-24,54,7,snow,3)+
      repeat(5,i=>dot(-20+i*10,-24,3,red))+repeat(3,i=>dot(-9+i*9,-39,4,red))+candle(0,-41,.64))+
    gift(382,188,.92)+gift(355,191,.69,'#566acb')
}

function museum() {
  const bust = box(-22,-43,44,43,'#c9b2ad')+box(-14,-38,28,33,'#f8e6ce')+
    box(-25,-48,50,7,white,2)+box(-25,-5,50,6,snow,2)+
    path('M-18-48-22-57Q-18-65-5-67V-77H6V-67Q21-63 21-55L17-48Z',snow)+
    path('M-13-86Q-13-100 0-100Q13-100 12-86L16-79H12Q12-70 4-71L-8-75Z','#fff2da')+
    repeat(7,i=>dot(-11+i*4,-93+(i-3)**2*.67,5,snow))+dot(-10,-81,6,snow)+
    line('M6-87h3M-16-62-4-51M-8-64 4-51','#baa9b3',2)
  const painting = box(-34,-29,68,58,brass,2)+box(-31,-26,62,52,gold)+box(-27,-22,54,44,sky)+
    dot(11,-11,6,white)+path('M-27 13-9-10 5 6 14-1 27 12V22H-27',snow)+pine(-14,18,.24)+pine(-4,20,.17)
  const showcase = (exhibit: string) => box(-43,-86,86,60,'#4e4b7f',4)+box(-40,-83,80,54,'#262d66')+
    box(-44,-29,88,30,wine)+box(-46,-32,92,6,gold,2)+box(-46,-4,92,6,brass,2)+box(-17,-21,34,9,gold,1)+
    glow(0,-56,37)+exhibit+
    path('M-40-55-19-83H-8L-40-39 M11-32 40-72V-59L21-32','#ffffff36')
  const crown = path('M-23-65-12-55 0-73 12-55 23-65 17-40H-17Z',light)+
    box(-19,-44,38,5,gold,2)+dot(0,-53,5,red)+repeat(3,i=>dot(i*23-23,i===1?-73:-65,3,gold))
  const vase = path('M-10-75H10Q3-65 11-61Q22-53 10-39H-10Q-22-53-11-61Q-3-65-10-75',green)+
    box(-12,-77,24,5,gold,2)+box(-13,-41,26,4,gold,2)+star(0,-53,.8)
  return room()+windowView(17,35,48,93,12)+windowView(335,35,48,93,12)+
    at(121,48,painting,.87)+at(279,48,painting,.87)+
    repeat(4,i=>at(78+i*81,0,box(-6,0,12,149,'#edaf72')+box(-6,0,4,149,'#ffe7ab')+
      box(-10,16,20,8,gold,2)+box(-11,140,22,10,gold,2)))+
    box(0,9,400,7,brass)+box(0,14,400,3,gold)+
    at(200,0,box(-2,0,4,70,brass)+glow(0,51,53)+repeat(5,i=>at((i-2)*18,64-(i-2)**2*3,
      line(`M0 0Q0 16 ${(2-i)*18} ${(i-2)**2*3+5}`,gold,3)+candle(0,0,.7)))+
      path('M-5 72 0 85 5 72Z',white)+dot(0,69,6,gold))+
    path('M174 150H226L289 200H111Z','#a12440')+
    repeat(2,i=>at(111+i*178,162,oval(0,0,36,5,wine,.45)+`<g transform="scale(${i?-1:1} 1)">${bust}</g>`,.87))+
    at(200,177,showcase(crown))+at(37,186,showcase(vase),.74)+at(363,186,showcase(vase),.74)+
    repeat(2,i=>at(80+i*167,188,line('M0-30Q37-1 73-30',red,4)+
      repeat(2,j=>at(j*73,0,box(-2,-30,4,30,brass)+dot(0,-31,5,gold)+oval(0,0,8,3,gold)))))
}

function kitchen() {
  const pot = (x: number,y: number,s: number,c: string) => at(x,y,
    line('M-26-17H26',ink,5)+box(-20,-24,40,24,c,7)+box(-20,-20,40,4,gold)+
    path('M-22-24Q0-38 22-24Z',snow)+box(-22,-26,44,4,white,2)+dot(0,-32,4,ink)+
    line('M-9-37q6-5 1-10t0-9M5-39q5-4 0-9','#fff8dc77',3),s)
  return room()+windowView(161,33,106,82,32)+box(30,0,81,74,'#b34c31')+
    box(9,73,125,105,'#d9693d',5)+repeat(6,i=>box(9,79+i*16,125,2,'#943832'))+
    box(4,68,135,11,'#ffbe78',3)+box(27,89,89,86,wine,34)+box(33,95,77,74,'#35192a',31)+
    glow(71,133,67)+path('M47 154Q33 135 55 113L56 132Q81 116 71 99Q113 127 96 154Z','#ff8427')+
    path('M57 155Q48 134 76 122Q74 128 86 137L82 155Z','#fff2a1')+
    box(37,154,68,8,wine,3)+box(5,172,131,10,'#ffb25d',3)+pot(48,68,.83,'#269980')+pot(100,68,1,red)+
    box(292,60,108,7,'#ffbc63',2)+repeat(4,i=>at(306+i*24,60,
      box(-9,-21,18,21,snow,5)+box(-9,-25,18,6,red,2)+box(-9,-15,18,11,i%2?green:brass,2)))+
    repeat(3,i=>at(308+i*37,67,box(-2,0,4,27,gold,2)+dot(0,35,14,ink)+dot(0,35,10,i%2?brass:'#526194')))+
    lights(-12,0,163,13,12)+lights(151,0,134,18,10)+lights(285,0,131,15,10)+
    table(158,149,217)+cup(177,146,.92)+cup(350,146,1.1)+
    oval(235,146,34,5,white)+repeat(6,i=>at(216+i%3*17,141-Math.floor(i/3)*9,oval(0,0,11,6,'#e28a39')+
      line('M-6 0Q0-6 6 0',gold,2)))+
    at(302,147,repeat(5,i=>dot(-16+i*8,-18-i%2*7,8,i%2?red:'#ffa338'))+
      path('M-27-19H27Q22 0 8 0H-8Q-22 0-27-19',green)+box(-28,-20,56,4,gold,2))
}

function studio() {
  const camera = oval(0,0,45,6,ink,.65)+line('M-28 0 0-64 28 0M0-64V0',ink,7)+
    line('M-28 0-15-30M28 0 15-30M0 0V-30','#6374ba',4)+box(-9,-70,18,14,'#5f6caf',3)+
    box(-32,-100,62,36,ink,6)+box(-22,-94,32,23,'#435394',3)+box(-19,-91,26,17,sky)+
    star(-6,-83,.55)+box(-38,-94,9,13,ink,2)+box(-18,-105,28,6,ink,2)+
    glow(18,-99,12)+dot(18,-99,4,red)+path('M25-91 51-101V-64L25-73',ink)+
    oval(51,-82,6,19,'#6374ba')+oval(52,-82,4,14,'#29346c')+oval(53,-87,2,6,'#a1f0ff')
  const spot = box(-15,-6,30,31,ink,4)+path('M-14 16-23 32H23L14 16',ink)+
    path('M-18 31-66 190H66L18 31','#ffe89929')+oval(0,31,22,6,light)+glow(0,33,32)
  return box(0,0,400,200,sky)+repeat(18,i=>box(5+i*23,0,8,145,'#2c3472'))+
    box(0,143,400,57,'#313778')+oval(200,158,143,23,ink)+oval(200,153,143,22,'#849aec')+
    oval(200,151,134,19,'#414692')+oval(200,150,76,15,'url(#glow)')+
    box(79,20,242,113,ink,7)+box(85,26,230,101,'#7788eb',4)+box(88,29,224,95,sky)+
    at(88,29,flakes(224,90,933,24,true)+flakes(224,90,192,29)+
      repeat(14,i=>at(i*16,60-i*17%27,box(0,0,16,29+i*17%27,'#2c3472')+
        repeat(8,j=>box(3+j%2*7,4+Math.floor(j/2)*8,4,5,(i+j)%3?gold:'#fa8671'))))+
      box(0,89,224,6,snow)+lights(0,0,112,22,9)+lights(112,0,112,22,9))+
    pine(142,122,.63,true)+pine(258,122,.63,true)+star(200,57,1.63)+
    box(0,8,400,7,ink)+repeat(2,i=>at(30+i*340,10,spot,1,i?39:-39))+
    repeat(2,i=>at(75+i*250,11,spot,.63,i?24:-24))+
    at(200,162,oval(0,0,19,4,ink)+box(-3,-48,6,48,ink)+box(-1,-48,2,48,'#a0bbff')+
      line('M-16-67V-58Q-16-46 0-46Q16-46 16-58V-67',ink,4)+
      box(-11,-81,22,30,ink,10)+box(-8,-78,16,24,snow,8)+
      repeat(4,i=>box(-8,-72+i*4,16,2,ink,1)))+
    at(62,190,camera)+at(346,182,`<g transform="scale(-1 1)">${camera}</g>`,.87)+
    path('M107 200 122 179H277L292 200',ink)+repeat(12,i=>at(130+i*12.6,185,
      box(-4,0,8,3,i%3?green:red,1)+box(-1,6,2,10,'#6778c6')+box(-4,6+i*7%8,8,3,white,1)))
}

function mall() {
  const shop = (x: number,y: number,i: number) => at(x,y,
    box(0,0,90,58,wine)+box(4,4,82,50,'url(#wall)')+glow(42,30,44)+
    (i%2 ? gift(24,52,.73,green)+gift(46,52,1.18)+gift(68,52,.7,'#7853be') :
      repeat(2,j=>at(26+j*38,36,path('M-6-18Q0-10 6-18L17-9 12-3 9-6 11 12H-11L-9-6-12-3-17-9Z',j?green:red)+
        box(-9,2,18,3,gold)+star(0,-5,.4))))+
    path('M4 35 23 5H34L4 49M58 54 86 13V27L68 54','#ffffff36')+
    repeat(9,j=>at(j*10,0,path('M0-5H10V5Q5 13 0 5Z',j%2?white:i%2?red:green)))+
    box(0,54,90,4,gold))
  const rail = 'M80 167H115L272 62H317'
  return room()+box(0,0,400,48,sky)+flakes(400,42,791,30,true)+flakes(400,42,35,27)+
    repeat(9,i=>box(i*50,0,4,48,brass))+box(0,35,400,7,gold)+
    `<g transform="translate(0 43) scale(1 .76)">${repeat(4,i=>shop(5+i*100,0,i))}</g>`+
    box(0,86,400,15,wine)+box(0,86,400,4,gold)+
    repeat(4,i=>shop(5+i*100,108,i+1))+
    repeat(4,i=>lights(i*100,88,100,10,8))+
    repeat(3,i=>lights(i*140-10,0,140,21,11))+repeat(2,i=>box(126+i*147,0,2,32,gold)+star(127+i*147,32,.89))+
    line('M80 181H115L272 76H317','#384077',17)+
    repeat(16,i=>box(113+i*9.9,166-i*6.6,12,8,ink,1)+box(113+i*9.9,166-i*6.6,12,2,gold))+
    line(rail,'#95c9ed99',15)+line(rail,'#c7e9ff',2)+at(0,-9,line(rail,ink,5))+
    pine(46,178,1.12,true)+gift(22,186,.81)+gift(63,185,.94,'#7353be')+
    pine(370,178,1.02,true)+gift(381,189,.78)+
    repeat(3,i=>at(273+i*30,184+i%2*7,line('M-7-28Q-7-47 0-47Q7-47 7-28',gold,3)+
      path('M-14-32H14L18 0H-18Z',i===1?red:i?green:'#8956c2')+star(0,-16,.62)))
}

export const illustrations: Record<string, () => string> = {
  rink: () => frame('rink',rink()),
  yard: () => frame('yard',yard()),
  hall: () => frame('hall',hall()),
  museum: () => frame('museum',museum()),
  sleigh: () => frame('sleigh',sleigh()),
  kitchen: () => frame('kitchen',kitchen()),
  studio: () => frame('studio',studio()),
  mall: () => frame('mall',mall()),
}
