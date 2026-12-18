import { Brain, KeyRound, MessageCircle, Network, ShieldCheck, UserPlus } from 'lucide-react';
import { BrandMark } from './brand-mark';

const symbols = { signIn: KeyRound, signUp: UserPlus, recover: ShieldCheck, home: Network };

export function BrandOrbit({ mode }: { mode: keyof typeof symbols }) {
  const Symbol = symbols[mode];
  return (
    <div aria-hidden="true" className="brand-orbit">
      <BrandMark className="horizon-bot" />
      <span><MessageCircle /></span>
      <span><Brain /></span>
      <span><Symbol /></span>
    </div>
  );
}
