import { illustrations } from '../art-c.ts'

document.querySelector('main')!.innerHTML = Object.entries(illustrations).map(([name,render]) =>
  `<figure>${render()}<figcaption>${name}</figcaption></figure>`).join('')
