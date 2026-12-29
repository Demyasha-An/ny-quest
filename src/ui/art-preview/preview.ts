import { endingArt, headerScene, sceneArt } from '../art.ts'

function tile(name: string, svg: string) {
  return `<figure>${svg}<figcaption>${name}</figcaption></figure>`
}

document.querySelector('main')!.innerHTML = tile('Шапка',headerScene()) +
  ['market','home','crossing','tower','midnight'].map(id=>tile(id,sceneArt(id))).join('') +
  ['perfect','warm','rush','surprise','secret'].map(id=>tile(id,endingArt(id))).join('')
