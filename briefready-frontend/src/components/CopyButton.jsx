import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { copyText } from '../utils/helpers';
import { useToast } from '../hooks/ToastContext';

export default function CopyButton({ text, label = 'Copy', className = 'btn-secondary', toastTitle }) {
  const [state, setState] = useState('idle');
  const { toast } = useToast();

  async function onClick() {
    const ok = await copyText(typeof text === 'function' ? text() : text);
    setState(ok ? 'done' : 'failed');
    if (ok) {
      toast(toastTitle || 'Copied to clipboard', { tone: 'success', duration: 2200 });
    } else {
      toast('Could not copy to clipboard', { tone: 'error', duration: 2600 });
    }
    setTimeout(() => setState('idle'), 1800);
  }

  return (
    <button type="button" onClick={onClick} className={className}>
      {state === 'done' ? <Check className="h-3.5 w-3.5 text-[#25D98A]" /> : <Copy className="h-3.5 w-3.5" />}
      <span>{state === 'done' ? 'Copied' : state === 'failed' ? 'Failed' : label}</span>
    </button>
  );
}
