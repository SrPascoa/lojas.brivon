'use client';

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

// O iframe dá à montra um viewport próprio para sm/lg, vw e svh. A escala
// adapta o resultado ao painel sem voltar a compor o texto ou cortar a imagem.
export function HeroViewport({ mobile, themeStyle, children }: {
  mobile: boolean; themeStyle: CSSProperties; children: ReactNode;
}) {
  const width = mobile ? 390 : 1440;
  const height = mobile ? 844 : 900;
  const container = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const [body, setBody] = useState<HTMLElement | null>(null);
  const [availableWidth, setAvailableWidth] = useState(0);
  const [contentHeight, setContentHeight] = useState(0);
  const scale = Math.min(1, availableWidth / width);

  useEffect(() => {
    const doc = frame.current?.contentDocument;
    const host = container.current;
    if (!doc || !host) return;
    doc.documentElement.lang = document.documentElement.lang;
    doc.documentElement.className = document.documentElement.className;
    doc.documentElement.style.overflow = 'hidden';
    const styles = Array.from(document.querySelectorAll('link[rel="stylesheet"], style'), (node) => node.cloneNode(true));
    doc.head.append(...styles);
    setBody(doc.body);
    const observer = new ResizeObserver(([entry]) => setAvailableWidth(entry.contentRect.width));
    observer.observe(host);
    return () => {
      observer.disconnect();
      for (const node of styles) node.parentNode?.removeChild(node);
    };
  }, []);

  useEffect(() => {
    if (!body || !content.current) return;
    const observer = new ResizeObserver(([entry]) => setContentHeight(entry.contentRect.height));
    observer.observe(content.current);
    return () => observer.disconnect();
  }, [body]);

  return (
    <div ref={container} className="relative mx-auto w-full overflow-hidden"
      style={{ maxWidth: width, height: Math.ceil(contentHeight * scale) }}>
      <iframe ref={frame} title={mobile ? 'Banner principal em telemóvel' : 'Banner principal em computador'}
        tabIndex={-1} className="pointer-events-none absolute left-0 top-0 origin-top-left border-0"
        style={{ width, height: Math.max(height, Math.ceil(contentHeight)), transform: `scale(${scale})` }} />
      {body && createPortal(<div ref={content} inert className="flow-root" style={themeStyle}>{children}</div>, body)}
    </div>
  );
}
