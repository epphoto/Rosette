import { brand, dialog, icon } from './ui.ts'

const examples = [
  { title: 'Pacific Coast Run', format: 'Highlight film', file: 'film', shape: 'Landscape', duration: '0:06' },
  { title: 'Coastline', format: 'Social clip', file: 'vertical', shape: 'Vertical', duration: '0:05' },
]

export function homeView(root: HTMLElement) {
  root.innerHTML = `
    <div class="folio-home">
      <header class="home-nav">
        <a class="brand-link" href="/" aria-label="Folio home">${brand()}</a>
        <nav aria-label="Account"><a class="home-signin" href="#signin">Sign in</a><a class="primary" href="#signup">Get started</a></nav>
      </header>
      <main class="home-grid">
        <section class="home-intro">
          <h1>Your films,<br>ready to <em>share.</em></h1>
          <p>Keep footage and edits in one private workspace. Deliver the finished film and social clips in a gallery with your studio’s name on it.</p>
          <div class="home-actions"><a class="primary" href="#signup">Create your workspace</a><a class="textlink" href="/g/sample">Explore the sample gallery</a></div>
        </section>
        <section class="home-showcase" aria-label="Sample delivery from Westward Studio">
          <div class="showcase-top"><span class="studio-initials" aria-hidden="true">W</span><b>Westward Studio</b><span>Sample gallery</span></div>
          <button class="showcase-screen" type="button" aria-label="Play sample film">
            <img src="/sample/film.jpg" alt=""><span class="showcase-play">${icon('play',24)}</span>
          </button>
          <div class="showcase-caption"><h2></h2><span></span></div>
          <div class="showcase-switch" role="group" aria-label="Choose a sample">
            ${examples.map((item, i) => `<button type="button" data-example="${i}" aria-pressed="${i === 0}">${icon(i === 0 ? 'film' : 'layers',16)}${item.format}</button>`).join('')}
          </div>
        </section>
      </main>
      <section class="home-workflow" aria-label="How Folio works">
        <article>${icon('drive',21)}<div><h2>Store the shoot</h2><p>Drop in original footage and pick up interrupted uploads where you left off.</p></div></article>
        <article>${icon('folder',21)}<div><h2>Organize the edit</h2><p>Keep raw files, working edits, and final deliverables together for each client.</p></div></article>
        <article>${icon('link',21)}<div><h2>Deliver one link</h2><p>Choose the films your client can watch and the originals they can download.</p></div></article>
      </section>
    </div>`
  let selected = 0
  const screen = root.querySelector<HTMLButtonElement>('.showcase-screen')!
  const poster = screen.querySelector('img')!
  const buttons = root.querySelectorAll<HTMLButtonElement>('[data-example]')
  function select(index: number) {
    selected = index
    const item = examples[index]
    screen.classList.toggle('vertical-sample', index === 1)
    screen.setAttribute('aria-label', 'Play ' + item.title)
    poster.src = '/sample/' + item.file + '.jpg'
    root.querySelector('.showcase-caption h2')!.textContent = item.title
    root.querySelector('.showcase-caption span')!.textContent = item.shape + ' · ' + item.duration
    buttons.forEach((button, i) => button.setAttribute('aria-pressed', String(i === index)))
  }
  buttons.forEach((button, index) => { button.onclick = () => select(index) })
  screen.onclick = () => {
    const item = examples[selected]
    const modal = dialog(item.title, `<div class="modal-player"><video class="full-media" playsinline controls autoplay poster="/sample/${item.file}.jpg" src="/sample/${item.file}.mp4"></video></div><div class="dialog-actions"><a class="secondary" href="/g/sample">Open sample gallery</a></div>`)
    modal.addEventListener('close', () => modal.querySelector('video')?.pause(), { once: true })
  }
  select(0)
}
