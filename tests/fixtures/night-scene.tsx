// Development-only visual fixture. No forecast requests or saved preferences.
// Open /tests/fixtures/night-scene.html, optionally ?safe=59 for an iPhone inset.
import React, {type CSSProperties} from 'react';
import {createRoot} from 'react-dom/client';
import {Search, Moon} from 'lucide-react';
import {Environment} from '../../src/Environment';
import {worlds} from '../../src/worlds';
import '../../src/astra.css';

const night = worlds.find(world => world.id === 'night')!;
const safe = Number(new URLSearchParams(location.search).get('safe'));
const style = safe > 0 ? {'--safe-top': `${safe}px`} as CSSProperties : undefined;

createRoot(document.getElementById('root')!).render(
  <div className="astra-desktop">
    <div className="astra-app atmosphere-automatic" data-world="night" style={style}>
      <Environment world="night" atmosphere="automatic" motion={true} data={null} />
      <header className="astra-toolbar">
        <button className="astra-brand">Weather</button>
        <button className="round-control" aria-label="Find a place"><Search size={17} /></button>
      </header>
      <main className="astra-content">
        <section className="astra-screen screen-scroll home-scroll">
          <div className="home-screen">
            <div className="home-intro">
              <p className="greeting">A quiet night.</p>
              <h1>{night.title.split('\n').map(line => <span key={line}>{line}</span>)}</h1>
              <p className="home-date">Night layout preview · not live weather</p>
            </div>
            <div className="weather-peek"><Moon size={24} /><span>Clear sky</span></div>
            <div className="home-stillness"><p>{night.quote.split('\n').map(line => <span key={line}>{line}</span>)}</p></div>
          </div>
        </section>
      </main>
    </div>
  </div>,
);
