import { AgentAvatar } from '../agent-avatar';
import { cast } from '../../lib/public-avatars';

export function Dots({ paused = false }: { paused?: boolean }) {
  return <div aria-hidden className="dot-scene">
    <svg viewBox="0 0 274 120" fill="none">
      <ellipse cx="137" cy="68" rx="125" ry="33" stroke="currentColor" opacity=".14" strokeDasharray="3 5" transform="rotate(-8 137 68)"/>
      <path d="M66 2Q66 13 77 13Q66 13 66 24Q66 13 55 13Q66 13 66 2" fill="#ffb132"/>
      <path d="M250 74Q250 83 259 83Q250 83 250 92Q250 83 241 83Q250 83 250 74" fill="#8d75ef"/>
      <circle cx="199" cy="19" r="4" fill="#3ec3a0"/><circle cx="15" cy="53" r="3" fill="#648ef9"/><circle cx="86" cy="111" r="3" fill="#ff8b67"/>
    </svg>
    {[cast.documents,cast.research,cast.automations].map((cycle,i)=><span key={i} className={'friend'+(i+1)}>
      <AgentAvatar className="size-full" agentId={'welcome-'+i} cycle={cycle} animated paused={paused}/>
    </span>)}
  </div>;
}
