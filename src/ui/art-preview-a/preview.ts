import { illustrations } from '../art-a.ts'

document.body.innerHTML = Object.entries(illustrations).map(([name,render])=>
  `<figure>${render()}<figcaption>${name}</figcaption></figure>`).join('')
