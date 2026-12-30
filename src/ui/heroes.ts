type Mood = 'idle' | 'happy' | 'sad' | 'tie';

const ink = '#201333', milk = '#fffaff', light = '#ffeda9', ice = '#a7eaff', lilac = '#dfbbff';
const p = (d: string, fill: string, stroke = ink, w = 2.5) =>
  `<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${w}"/>`;
const line = (d: string, color = ink, w = 2) => p(d, 'none', color, w);
const patch = (d: string, color: string) => p(d, color, 'none');
const oval = (x: number, y: number, rx: number, ry: number, fill: string, stroke = 'none', w = 2) =>
  `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${fill}" stroke="${stroke}" stroke-width="${w}"/>`;
const dot = (x: number, y: number, r: number, fill: string, stroke = 'none') => oval(x,y,r,r,fill,stroke);
const group = (name: string, content: string, transform = '') =>
  `<g class="hp-${name}"${transform ? ` transform="${transform}"` : ''}>${content}</g>`;
const star = (x: number, y: number, r: number, fill: string) =>
  group('star', p('M0-12 3-4 12-3 5 3 7 11 0 7-8 11-6 2-12-4-4-5Z',fill)
    + line('M-6-3h4l2-5',milk,1.4), `translate(${x} ${y}) scale(${r})`);
const glint = (x: number, y: number, r: number, color = light) =>
  group('glint', patch('M0-12Q1-1 9 0 1 1 0 12-1 1-9 0-1-1 0-12',color), `translate(${x} ${y}) scale(${r})`);

function expression(mood: Mood, beard: boolean, cat: boolean) {
  const eyes = [55,90].map((x,i) => {
    const y = i && mood === 'tie' ? 66 : 69;
    if (mood === 'happy') return line(`M${x-7} 71q6-13 14-1`,ink,4);
    if (mood === 'sad') return line(`M${x-6} 71q6 4 12-1`,ink,3.5);
    return oval(x,y,7.3,9.3,milk) + oval(x-1,y,6,8,ink)
      + oval(x-1,y+4,4,2.8,'#8750bd') + dot(x-3,y-3,2.5,milk) + dot(x+1,y+3,1.1,milk);
  }).join('');
  const mouth = {
    idle: cat ? line('M64 82q3 6 8 0 4 6 9-1',ink,2.6) : line('M66 83q7 6 14-2',ink,2.8),
    happy: p('M62 81q11 2 21-1-2 14-12 12-7-1-9-11Z',ink)
      + patch('M66 87q7-4 13 0-6 9-13 0','#ff879e'),
    sad: line('M65 87q7-8 15 0',ink,3),
    tie: oval(74,84,4.3,5,ink) + oval(74,86,2.4,1.7,'#ff879e'),
  };
  return oval(44,78,8,4.6,'#fa698e88') + oval(101,78,8,4.6,'#fa698e88')
    + line('M40 77l-1 2m5-2-1 2m55-2-1 2m5-2-1 2',milk,1.2)
    + line(mood === 'sad' ? 'M48 61q8 0 13-6m23 0q5 6 13 6'
      : mood === 'tie' ? 'M48 58l12 2m24-6q7-5 14-1' : 'M47 58q6-5 12-1m26 0q6-5 13 0',ink,2.7)
    + group('eyes',eyes)
    + (mood === 'sad' ? p('M48 74q-10 12-1 12 7-1 1-12',ice,milk,1.2) : '')
    + group('mouth',mouth[mood],beard ? 'translate(0 6)' : '');
}

let serial = 0;
export function heroPortrait(id: string, mood: Mood): string {
  const prefix = `hp${++serial}-`;
  let defs = '';
  function shade(name: string, top: string, mid: string, dark: string) {
    defs += `<radialGradient id="${prefix}${name}" cx="30%" cy="17%" r="88%">
      <stop stop-color="${top}"/><stop offset=".58" stop-color="${mid}"/><stop offset=".94" stop-color="${dark}"/><stop offset="1" stop-color="${mid}"/></radialGradient>`;
    return `url(#${prefix}${name})`;
  }
  const snow = shade('fur',milk,'#e3f6ff','#a296e2');
  const grape = shade('knit','#e3a9ff','#a855f7','#552891');
  const gold = shade('gold','#fff6bd','#ffca62','#d97338');
  const night = shade('velvet','#8163aa','#493371','#29183f');
  const berry = shade('berry','#ffabb3','#f24c76','#992662');
  const frost = shade('ice',milk,ice,'#6674ee');
  const elder = id === 'dedmoroz' || id === 'santa';
  const ghost = id === 'prizrak', cat = id === 'player', snowman = id === 'snezhok';
  const skin = ghost ? frost : snowman ? snow : shade('face','#fff3d4','#ffdab9','#e59192');
  const gem = (x: number,y: number,r: number,c: string) =>
    dot(x,y,r,c,ink) + dot(x-r*.32,y-r*.35,r*.26,milk);
  const boots = p('M47 145h26l-3 30q-19 7-40 1-3-15 17-16Zm36 3h24l3 13q17 2 15 15-17 6-39 0Z',night)
    + line('M34 173q15 4 32 0m24 0q15 4 30 0',lilac,2.5)
    + line('M36 167q3-4 10-3m66 0 5 2',milk,2.4);
  const scarf = p('M92 101q25 1 37-19l15 15q-16 20-49 14Z',grape)
    + line('M126 90l10 11m-16-6 9 11',lilac,3)
    + p('M39 92q33 11 69-2 10 6 3 17-28 15-71 3-7-10-1-18Z',grape)
    + line('M46 100q27 10 59-2','#f7d8ff',2)
    + line('M48 105l3 4 3-3m5 1 3 4 3-3m5 0 3 4 3-4m6-1 3 4 3-5',lilac,1.6);
  const bow = p('M74 107q-25-18-20 1-4 19 20 4 27 16 21-4 4-18-21-1Z',berry)
    + line('M62 108l8 2m11 0 8-3',light) + gem(75,109,6,gold);
  const fur = p('M31 55q-7-6 0-11-2-7 9-7 4-7 15-5 7-6 16-2 12-5 19 1 9-3 15 4 12-1 12 8 8 7 0 14-7 5-13-1-25-8-56 0-10 6-17-1Z',snow)
    + line('M34 47q1-6 10-5m6-3 9-2m10-1 10-1',milk,3);
  const beard = p('M32 71q8 18 24 11l17-4 21 5q16 4 22-13 9 27-5 35 1 12-11 11-1 10-13 8l-13 11-13-11q-15 2-15-9-12 0-10-12-10-10-4-32Z',snow)
    + line('M42 96q3 10 12 9m2 3q2 9 10 8m32-14q-1 8-8 9m-19 9 4 5','#9d93d5',2.2);
  const moustache = p('M73 80Q64 72 54 81q-7 7-13 2 8 17 32 3 23 14 32-3-7 5-14-2-9-9-18-1Z',elder ? snow : night,ink,1.8)
    + oval(72,78,9,5.6,'#ff9b94','#ae526d',1.5) + oval(69,76,3,1.5,milk);
  let coat = grape, glove = night, back = '', hair = '', hat = '', face = '', trim = '', prop = '', suit = '';
  let pivot = '50% 50%';
  switch (id) {
    case 'elochik':
      coat = shade('fir','#8af7cb','#29b19b','#15506c');
      hat = p('M72 12Q58 35 39 38l11 4Q38 56 18 59l15 6-18 17q16 5 27-5l-1-13 16-14 17 7 15-10 17 15 4 18 23-1-16-16 15-3q-22-9-30-21l10-3Q93 32 72 12Z',coat)
        + line('M38 52q34 4 58-19',light,2.3) + line('M52 34l11-6m40 23 11 6','#acffe2',3)
        + gem(51,53,5,berry) + gem(82,45,5,gold) + gem(111,58,5,grape) + star(72,18,1.12,gold);
      trim = scarf + p('M39 119q32 13 73-3l11 25-18-2 4 12-31-9-28 10 2-12-22 4Z',coat)
        + line('M41 126q29 21 69-3',light) + gem(61,135,6,berry) + gem(94,132,5,grape);
      prop = line('M129 82q-7-6 0-12t0-9m9 22q6-5 0-11',milk,2.4)
        + oval(143,102,9,9,night,light,4) + p('M113 91h31l-2 17q-2 12-24 6Z',berry)
        + oval(128,91,16,4,night,light) + glint(132,104,.65);
      break;
    case 'dvornik':
      coat = shade('denim','#9ac7ff','#5565ac','#382453');
      glove = gold;
      hat = p('M26 80Q8 10 71 16q68-6 51 65l-17 4-3-40-57 2-2 38Z',night)
        + p('M30 55q-7-7-2-14-1-10 10-10 35-11 69-1 13 1 11 11 5 11-4 14-41-10-84 0Z',snow)
        + line('M34 41q24-9 53-7',milk,4) + star(72,39,.85,gold)
        + line('M30 60l3 15m82-14-2 14',lilac,4);
      face = moustache;
      trim = p('M43 93 70 122v34l-39-5Zm61 0-23 29v34l40-5Z',gold)
        + line('M39 133l25 3m23 0 25-4',milk,6) + line('M46 142l14 2m31 0 14-2',ink,1.5);
      prop = line('M144 44 117 151',ink,9) + line('M144 44 117 151','#dc905f',5)
        + line('M143 45l-8 33',light,1.8)
        + p('M113 137l15 4q-1 20 11 37l-15-2-4-6-2 5-23-6q13-12 18-32Z',gold)
        + line('M112 144l15 4m-12 5-9 15m15-14-3 11m7-9 4 16','#904147',2.4);
      pivot = '60% 51%';
      break;
    case 'chasovshik':
      coat = night;
      hat = p('M42 48 32 17Q76 4 114 14l-6 34Z',night,lilac,2)
        + p('M39 34q33-7 72-4l-3 17H42Z',grape) + line('M44 20l2 9m5-10 2 9',lilac,2.4)
        + p('M22 51q1-11 99-10 18 8-29 9-64 8-70 1Z',gold)
        + gem(84,36,9,gold) + line('M84 30v6l4 2');
      face = dot(90,69,13,'#c7e9ff35',ink) + dot(90,69,11.3,'none',light)
        + line('M101 76q20 41-2 53',light,1.7);
      trim = p('M46 96l28 47 28-46Z',snow) + bow + line('M75 132q8 25 33 4',light)
        + gem(75,127,3,gold) + gem(75,143,3,gold);
      prop = dot(132,77,6,'none',light) + gem(132,102,22,gold) + dot(132,102,16,milk,ink)
        + line('M132 89v2m13 11h-2m-11 13v-2m-13-11h2M132 94v8l8 4',ink,2.4) + dot(132,102,2.7,berry);
      break;
    case 'snezhok':
      coat = snow;
      glove = grape;
      suit = oval(76,134,48,45,snow,ink,2.8) + line('M47 157q6 10 26 12',milk,4);
      trim = scarf + gem(73,128,5,night) + gem(71,148,5,night);
      hat = p('M24 53Q25 23 63 18q40-4 53 31Z',grape)
        + line('M62 24Q43 30 41 44m28-20-5 18m13-18q13 6 15 16',lilac,2.4)
        + p('M22 56V44q45-13 96-3l3 13q-43-9-99 2Z',grape)
        + line('M31 46l1 5m7-7 1 5m8-6 1 5m8-7 1 5m8-6 1 5m9-5 1 5m9-5 1 5m9-4 1 5m9-4 1 5',milk)
        + gem(63,17,11,snow);
      face = p('M73 72 41 79 73 81q8-5 0-9Z',gold) + line('M60 76l1 3m6-5 1 2','#b96047',1.6);
      prop = line('M116 132l16-45',ink,9) + gem(133,75,20,frost) + dot(133,75,15,night)
        + line('M123 73q2-9 11-9',milk,2.5) + glint(137,79,.75,ice);
      pivot = '29% 78%';
      break;
    case 'dedmoroz':
      coat = shade('royal',ice,'#6258da','#30226c');
      glove = frost;
      suit = boots + p('M43 94Q36 129 20 161q52 17 108 1l-22-68Z',coat)
        + line('M75 114v47M29 158q43 12 91 0',milk,10);
      trim = star(50,137,.7,frost) + star(101,136,.7,frost);
      hat = p('M33 46Q39 18 73 9q35 6 44 37Z',coat) + fur + star(73,30,1,gold);
      face = moustache;
      prop = line('M134 39v137',ink,9) + line('M134 39v137',ice,5)
        + line('M134 14v45m-18-33 36 21m-36 0 36-21',ice,4)
        + p('M134 18 147 36 134 54 121 36Z',frost,milk,2) + glint(134,35,1,milk)
        + line('M129 60h10m-10 6h10m-10 104h10',light,3);
      pivot = '50% 63%';
      break;
    case 'santa':
      coat = berry;
      back = p('M44 94 13 65l16 1 8-8 4 32q-66 78 28 67Z',grape)
        + line('M19 140q-10-14 5-32',lilac,3);
      suit = boots + p('M42 96q-58 73 33 70 86 0 30-70Z',coat)
        + line('M34 153q35 17 79 0',milk,8);
      trim = p('M28 126q41 13 92 0v13q-40 13-91 0Z',night)
        + p('M65 132h22v15H65Z',ink,light,4) + line('M77 139h8',light,3);
      hat = p('M33 47Q57-13 127 26l10 32-32-26 8 20Z',berry)
        + line('M59 22q17-13 42-5','#ffc3c0',3) + gem(136,58,13,snow) + fur;
      face = dot(55,69,11,'none',night) + dot(90,69,11,'none',night) + line('M66 69h13') + moustache;
      prop = gem(134,124,6,gold) + line('M126 85l4 14',light,6)
        + p('M112 126q8-8 6-18 7-23 23-6 3 11 12 14Z',gold)
        + line('M117 121l29-7m-22-4q-2-5 2-8',light,3);
      pivot = '42% 23%';
      break;
    case 'prizrak':
      coat = glove = frost;
      suit = p('M32 67Q46 133 9 147q19 15 41-3 3 28 33 7 18 20 34-4l17 4q-17-19-17-84Z',frost,ice)
        + patch('M17 148q22-7 31-30l3 17q-13 17-34 13',milk)
        + glint(65,136,.9,milk) + glint(101,128,.5,milk);
      hat = p('M39 47 17 21l26 7L52 9l13 17 20-15-5 29Z',gold)
        + line('M40 41l34-7',light,3) + gem(54,31,6,grape);
      trim = bow;
      prop = [0,1,2].map(i => oval(125+i*5,120+i*11,5,8,'none',lilac,3)).join('')
        + gem(136,159,16,night) + star(136,159,.75,gold);
      pivot = '30% 8%';
      break;
    case 'dirizher':
      hair = p('M34 90Q6 83 21 62 3 44 27 35q-7-21 24-16Q68 0 89 19q34-17 30 12 29 5 9 32 9 19-17 27Z',snow);
      coat = night;
      glove = snow;
      trim = p('M44 98 75 147 107 97Z',snow) + bow + gem(75,124,3,night)
        + p('M41 144l-14 26 32-15m51-13 12 28-29-15',coat) + line('M47 112l14 23m41-24-15 24',lilac);
      hat = p('M30 67q-5-38 34-37 46-29 57 29L96 44Q72 60 51 49l16-9Z',snow)
        + line('M58 34q-16 0-22 13m41-15q15-9 25-5',milk,3);
      prop = line('M117 124 146 36',milk,3.6) + star(146,35,.79,gold) + line('M117 125l7-21',light,6);
      pivot = '20% 85%';
      back = line('M15 87V65l14-4v21',light,3) + dot(11,87,5,gold) + dot(25,82,5,gold);
      break;
    default:
      hair = p('M25 92Q14 61 19 15l37 17q23-7 40 0l32-19q10 43-4 79Z',night,lilac)
        + p('M26 27l21 13-20 17Zm95-2-19 14 19 16Z',berry);
      hat = p('M22 70Q23 19 72 29q44-12 54 40L93 47 73 56 54 47Z',grape)
        + line('M35 44q9-11 25-10',lilac,3) + star(73,41,.93,gold);
      face = p('M68 77h8l-4 4Z',berry,ink,1.5) + line('M45 77l-19-5m18 10-19 3m76-8 20-5m-19 10 18 3',ink,1.6);
      trim = scarf + star(74,135,1.3,gold);
      back = p('M102 143q33 15 27-12-1-19 14-15 20 14-1 42-16 19-44 1Z',night,lilac);
      prop = star(132,86,1.45,gold) + glint(144,70,.6,milk) + glint(119,66,.4);
  }
  const clothes = suit || boots + p('M46 92q-14 15-14 61 42 13 86 0-2-48-15-61Z',coat)
    + line('M39 148q34 10 72 0','#ffffff80',2.5);
  const head = hair + p('M30 67Q32 29 73 30q45-2 45 38 1 34-45 33-46 0-43-34Z',skin,ghost ? ice : ink,2.8)
    + (elder ? beard : '') + hat + expression(mood,elder || id === 'dvornik',cat) + face;
  const tilt = { idle: -3, happy: 5, sad: -8, tie: 8 }[mood];
  const lift = { idle: 0, happy: 83, sad: -24, tie: 50 }[mood];
  const arm = p('M48 103Q35 94 17 121l15 15q12-4 19-16',coat)
    + line('M24 114l-4 6',milk,2) + p('M15 122l6-8 19 11-6 10Z',snow)
    + p('M30 130q11-1 6 8-10 15-24 3-9-12 6-18Z',glove)
    + line('M14 134q0-5 5-6',milk,2.3);
  const grip = p('M100 104q8-12 25 7l-4 19q-17-1-22-12',coat)
    + p('M109 109l9-2 4 23-10 1Z',snow)
    + `<g class="hp-prop" style="transform-origin:${pivot}">${prop}</g>`
    + p('M114 116q-3-13 8-7 15-3 13 11-2 13-18 9-7-4-3-13Z',glove)
    + line('M124 113q6-1 6 4',milk,2.2);
  const sparks = glint(15,46,.65) + glint(143,146,.7,ice) + glint(129,22,.55,milk)
    + (mood === 'happy' ? star(20,27,.65,gold) + star(143,143,.7,gold) + glint(27,156,.95) + glint(101,12,.65) : '');
  const torso = back + clothes + trim
    + group('pose',group('arm hp-arm-l',arm),`rotate(${lift} 44 110)`)
    + group('pose',group('head',head),`translate(0 ${mood === 'sad' ? 6 : 0}) rotate(${tilt} 73 81)`)
    + group('pose',group('arm hp-arm-r',grip),`translate(0 ${mood === 'tie' ? -6 : 0})`);
  const shadow = oval(77,179,60,8,'#a855f745') + oval(77,179,47,5,'#0a08128c');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 192" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <defs>${defs}</defs>${group('shadow',shadow)}
    ${group(`root hp-${mood}${ghost ? ' hp-floating' : ''}`,group('body',torso) + group('fx',sparks))}
  </svg>`;
}

export function playerPortrait(mood: Mood): string {
  return heroPortrait('player',mood);
}
