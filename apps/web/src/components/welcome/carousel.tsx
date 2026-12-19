'use client';

import { useEffect, useState } from 'react';
import { CalendarClock, FileText, FolderOpen, MessageCircle, Pause, Play, Repeat2, Search, ShieldCheck } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Dots } from './dots';
import './carousel.css';

const slides = [
  { title: 'chat', text: 'chatText', left: MessageCircle, right: Search },
  { title: 'files', text: 'filesText', left: FolderOpen, right: FileText },
  { title: 'tasks', text: 'tasksText', left: CalendarClock, right: Repeat2 },
] as const;

export function SmallDots() {
  return <div className="welcome-compact"><Dots /></div>;
}

export function WelcomeCarousel({ privacy }: { privacy?: string }) {
  const t = useTranslations('Welcome');
  const [index, select] = useState(0);
  const [paused, pause] = useState(false);
  const [still, reduce] = useState(true);
  const [visible, show] = useState(false);
  useEffect(() => {
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    const viewport = matchMedia('(min-width: 820px)');
    function update() {
      reduce(motion.matches);
      show(!document.hidden && viewport.matches);
    }
    update();
    motion.addEventListener('change', update);
    viewport.addEventListener('change', update);
    document.addEventListener('visibilitychange', update);
    return () => {
      motion.removeEventListener('change', update);
      viewport.removeEventListener('change', update);
      document.removeEventListener('visibilitychange', update);
    };
  }, []);
  const playing = !paused && !still && visible;
  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(() => select(current => (current + 1) % slides.length), 5000);
    return () => clearInterval(timer);
  }, [playing]);
  const slide = slides[index] ?? slides[0];
  return (
    <aside className="welcome-panel" data-feature={slide.title}>
      <div className="welcome-art" aria-hidden="true">
        <div className="welcome-ring" />
        <Dots paused={!playing} />
        <div className="welcome-charms" key={slide.title}>
          <span><slide.left /></span><span><slide.right /></span>
        </div>
      </div>
      <div className="welcome-copy" aria-live={playing ? 'off' : 'polite'}>
        <div key={slide.title}>
          <h2>{t(slide.title)}</h2>
          <p>{t(slide.text)}</p>
        </div>
      </div>
      <div className="welcome-pages">
        {slides.map(({ title }, i) => <button key={title} type="button" aria-label={t(title)} aria-current={i === index || undefined}
          onClick={() => { select(i); pause(true); }}><span /></button>)}
        {!still && <button className="welcome-pause" type="button" aria-label={t(paused ? 'play' : 'pause')}
          onClick={() => pause(!paused)}>{paused ? <Play /> : <Pause />}</button>}
      </div>
      {privacy && <p className="welcome-privacy"><ShieldCheck aria-hidden="true" />{privacy}</p>}
    </aside>
  );
}
