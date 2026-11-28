import { setIcon } from 'obsidian';
import { useEffect, useRef } from 'react';

export function Icon({ name }: { name: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (ref.current) {
      ref.current.empty();
      setIcon(ref.current, name);
    }
  }, [name]);
  return <span ref={ref} className="dgs-icon" aria-hidden="true" />;
}
