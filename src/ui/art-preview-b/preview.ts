import { illustrations } from '../art-b.ts'

for (const [name, draw] of Object.entries(illustrations)) {
  const figure = document.createElement('figure')
  figure.innerHTML = `${draw()}<figcaption>${name}</figcaption>`
  document.body.append(figure)
}
